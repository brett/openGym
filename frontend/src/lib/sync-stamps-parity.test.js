/* api/sync-stamps.js is a hand copy of the stamping rules here (sync-merge.js), for the server's
   PUT /api/data. The two must agree; and what the server stamps for a writer that does not stamp
   its own changes (an older app, an API planner) must hold in this side's merge. */
import { describe, expect, it } from 'vitest'
import * as S from '../../../api/sync-stamps.js'
import { highestStamp, mergeDeletions, mergeEdits, mergeStates, stampChange, stampEntry, stampEdits, stampRestore } from './sync-merge.ts'

const clone = v => JSON.parse(JSON.stringify(v))
function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296 } }

describe('api/sync-stamps.js matches sync-merge.js', () => {
  it('on random records and entries', () => {
    for (let seed = 1; seed < 300; seed++) {
      const R = rng(seed)
      const n = () => Math.floor(R() * 1000) * (R() < 0.3 ? -1 : 1)
      const recs = () => ({ workouts: { a: n(), b: n() }, favEx: { x: n() }, bodyweight: R() < 0.5 ? { '2026-10-01': n() } : undefined })
      const a = recs(), b = recs()
      expect(S.mergeDeletions(a, b)).toEqual(mergeDeletions(a, b))
      const ea = { restSec: n(), 'week.1': n() }, eb = { restSec: n(), queue: n() }
      expect(S.mergeEdits(ea, eb)).toEqual(mergeEdits(ea, eb))
      const doc = { _ts: n(), edited: ea, deleted: a, routines: [{ id: 'r', _ts: n(), _f: { name: n() } }], plates: { kg: { _ts: n() } }, bodyweight: [{ d: '2026-10-01', w: 80, t: n() }], measurements: [{ d: '2026-10-02', waist: 81, t: n() }] }
      expect(S.highestStamp(doc)).toBe(highestStamp(doc))
      const old = { id: 'r', name: 'A', ex: [1], _f: { ex: 5 }, ...(R() < 0.5 ? { _u: { ex: [1, 5, 5] } } : {}) }
      const x = { id: 'r', name: R() < 0.5 ? 'A' : 'B', ex: [1, R() < 0.5 ? 2 : 1], ...(R() < 0.3 ? { _u: { name: [0, 4], ex: [1, 5, 5] } } : {}) }
      expect(S.stampEntry(clone(old), clone(x), 99)).toEqual(stampEntry(clone(old), clone(x), 99))
    }
  })
})

describe('a removal and an add-back with the same stamp', () => {
  // QA round 2 (2026-10-06): two phones lifted their clocks from one highest stamp, so one's Undo
  // (-H-2) and the other's removal (+H-2) tied, and the first argument won: the device (local
  // first) and the server (stored first) kept opposite records.
  const H = 1_800_000_000_000
  it('merges the same in either order, on both sides: the add-back wins', () => {
    const a = { routines: { R: -(H + 2) } }, b = { routines: { R: H + 2 } }
    for (const f of [mergeDeletions, S.mergeDeletions]) {
      expect(f(a, b)).toEqual({ routines: { R: -(H + 2) } })
      expect(f(b, a)).toEqual({ routines: { R: -(H + 2) } })
    }
  })
  it('the routine put back with Undo is kept whichever phone merges first', () => {
    const R = { id: 'R', name: 'Push', ex: [], _ts: H - 10 }
    const base = { _ts: H, unit: 'kg', workouts: [], routines: [R], week: { 1: ['R'] } }
    const A = { ...clone(base), routines: [{ ...R, _ts: H + 2 }], deleted: { routines: { R: -(H + 2) } } }
    const B = { ...clone(base), routines: [], week: {}, deleted: { routines: { R: H + 2 } } }
    const ab = mergeStates(A, B), ba = mergeStates(B, A)
    expect(ab.deleted).toEqual(ba.deleted)
    expect(ab.routines.map(r => r.id)).toEqual(['R'])
    expect(ba.routines.map(r => r.id)).toEqual(['R'])
  })
})

describe('what the server stamps holds in the merge', () => {
  const T = 1_800_000_000_000
  const change = (prev, wall, mut) => { const n = clone(prev); mut(n); n._ts = stampChange(prev, n, wall); return n }
  const doc0 = () => ({ _ts: T, restSec: 90, queue: { label: 'US W1' }, edited: { queue: T },
    routines: [{ id: 'r1', name: 'A', ex: [], _ts: T }, { id: 'r2', name: 'B', ex: [], _ts: T }],
    workouts: [{ id: 'w1', d: '2026-10-01', start: T - 2e6, end: T - 1e6 }], favEx: [] })

  it('a planner\'s new week and removed routine survive a phone that reconnects with an older change', () => {
    const cur = doc0()
    const phone = change(cur, T + 60e3, S2 => { S2.workouts.push({ id: 'w2', d: '2026-10-06', start: T, end: T + 60e3 }) })   // offline
    const planned = clone(cur)
    planned.queue = { label: 'US W2' }
    planned.routines = planned.routines.filter(r => r.id !== 'r2')
    planned._ts = T + 30e3
    S.stampPut(cur, planned, { overRead: true, now: T + 30e3 })
    // the phone's later push gets the 409 and merges (phone's _ts is newer)
    const m = mergeStates(phone, planned)
    expect(m.queue).toEqual({ label: 'US W2' })
    expect(m.routines.map(r => r.id)).toEqual(['r1'])
    expect(m.workouts.map(w => w.id).sort()).toEqual(['w1', 'w2'])
  })

  it('an older app\'s offline delete and setting hold against an older change from an updated device', () => {
    const cur = doc0()
    const rc = change(cur, T + 5000, S2 => { S2.restSec = 60 })        // updated device, offline, not pushed yet
    const old = clone(cur); delete old.edited
    old.restSec = 180; old.workouts = []; old._ts = T + 9000              // v1.3.9, later
    S.stampPut(cur, old, { overRead: true, now: T + 9000 })
    const m = mergeStates(rc, old)
    expect(m.restSec).toBe(180)
    expect(m.workouts).toEqual([])
  })

  it('an older app\'s push keeps the removals on record, and an entry it brings back stays', () => {
    const cur = change(doc0(), T + 1000, S2 => { S2.workouts = [] })    // the RC deleted w1
    const old = clone(doc0()); delete old.edited                       // v1.3.9 offline, union brings w1 back
    old.favEx = []; old._ts = T + 2000
    S.stampPut(cur, old, { overRead: true, now: T + 2000 })
    expect(Object.keys(old.deleted.workouts)).toEqual(['w1'])
    expect(old.deleted.workouts.w1).toBeLessThan(0)   // kept, as added back: never flips back and forth
    const rcAgain = change(cur, T + 1500, S2 => { S2.restSec = 70 })
    expect(mergeStates(rcAgain, old).workouts.map(w => w.id)).toEqual(['w1'])
    expect(mergeStates(old, rcAgain).workouts.map(w => w.id)).toEqual(['w1'])
  })

  // RC review 2026-10-07: v1.3.9's exercise sheet saved a routine without the pyramid it does not
  // know, and the updated phone took that on its next merge.
  it('an older app\'s routine save keeps the pyramid on the updated phone too', () => {
    const cur = doc0()
    cur.routines[0].ex = [{ id: 'sq', sets: 4, reps: 12, weight: 40, pyramid: [12, 10, 8, 'max'] }]
    const rc = change(cur, T + 5000, S2 => { S2.restSec = 75 })   // the updated phone, not pushed yet
    const old = clone(cur); delete old.edited
    old.routines[0].ex = [{ id: 'sq', sets: 4, reps: 12, weight: 45 }]; old._ts = T + 9000
    S.stampPut(cur, old, { overRead: true, now: T + 9000 })
    for (const m of [mergeStates(rc, old), mergeStates(old, rc)]) {
      expect(m.routines[0].ex).toEqual([{ id: 'sq', sets: 4, reps: 12, weight: 45, pyramid: [12, 10, 8, 'max'] }])
      expect(m.restSec).toBe(75)
    }
  })

  // RC review 2026-10-07: an older app back from offline set the rest timer back on every device.
  it('an older app\'s older copy after a dead spot does not undo a setting the updated phone changed since', () => {
    const cur = change(doc0(), T + 1000, S2 => { S2.restSec = 60 })     // the updated phone, pushed
    const old = clone(doc0()); old.restSec = 90; old._ts = T + 9000         // v1.3.9 merged its older copy
    old.workouts.push({ id: 'w9', d: '2026-10-07', start: T + 8000, end: T + 9000 })
    S.stampPut(cur, old, { overRead: true, now: T + 9000 })
    expect(old.restSec).toBe(60)
    const later = change(cur, T + 2000, S2 => { S2.queue = { label: 'US W3' } })   // the phone, offline meanwhile
    for (const m of [mergeStates(later, old), mergeStates(old, later)]) {
      expect(m.restSec).toBe(60)
      expect(m.workouts.map(w => w.id).sort()).toEqual(['w1', 'w9'])
    }
  })

  it('per-exercise bandEx from an API client and another offline phone both survive the 409 merge', () => {
    const baseDoc = doc0()
    const cur = change(baseDoc, T + 1000, S2 => { S2.bandEx = { '0043': true } })
    const phoneB = change(baseDoc, T + 500, S2 => { S2.bandEx = { '0027': true } })
    const apiWrite = clone(cur)
    apiWrite.bandEx = { ...apiWrite.bandEx, '0025': true }
    apiWrite._ts = T + 3000
    S.stampPut(clone(cur), apiWrite, { overRead: true, now: T + 3000 })
    expect(apiWrite.edited.bandEx).toBeUndefined()
    expect(apiWrite.edited['bandEx.0025']).toBeGreaterThanOrEqual(T + 3000)
    for (const m of [mergeStates(phoneB, apiWrite), mergeStates(apiWrite, phoneB)]) {
      expect(m.bandEx).toEqual({ '0043': true, '0025': true, '0027': true })
    }
  })
})

// Band setups PR 1: S.bandSpecs is a plain setting, stamped whole like S.bands on both sides; the
// newest edit wins it whole (not added to OWN_MERGE, PER_KEY or STAMPED_MAPS).
describe('bandSpecs edited on two devices', () => {
  const T = 1_800_000_000_000
  const change = (prev, wall, mut) => { const n = clone(prev); mut(n); n._ts = stampChange(prev, n, wall); return n }
  const doc0 = () => ({ _ts: T, unit: 'kg', bands: [{ id: 'w', name: 'White', color: '#ffffff', kg: 13.61 }], bandSpecs: { w: { lo: 9.072, hi: 18.144, mid: 13.608 } }, workouts: [], routines: [] })

  it('the device stamps it whole, as the server does for a writer that does not stamp', () => {
    const prev = doc0()
    const next = clone(prev)
    next.bandSpecs = { w: { ...next.bandSpecs.w, kit: 'harambe' } }
    stampEdits(prev, next, T + 10)
    expect(next.edited).toEqual({ bandSpecs: T + 10 })
    const sent = clone(prev)
    sent.bandSpecs = { w: { ...sent.bandSpecs.w, kit: 'harambe' } }
    S.stampPut(clone(prev), sent, { overRead: true, now: T + 10 })
    expect(sent.edited.bandSpecs).toBeGreaterThanOrEqual(T + 10)
    expect(Object.keys(sent.edited).filter(k => k.startsWith('bandSpecs'))).toEqual(['bandSpecs'])
  })

  it('the later of two devices\' edits wins the whole map, in either merge order', () => {
    const base = doc0()
    const phone = change(base, T + 1000, S2 => { S2.bandSpecs = { w: { ...S2.bandSpecs.w, kit: 'x3' } } })
    const laptop = change(base, T + 2000, S2 => { S2.bandSpecs = { w: { lo: 10, hi: 20, mid: 15 } }; S2.bands[0].kg = 15 })
    for (const m of [mergeStates(phone, laptop), mergeStates(laptop, phone)]) {
      expect(m.bandSpecs).toEqual({ w: { lo: 10, hi: 20, mid: 15 } })
    }
    // An API writer that does not stamp, after the phone: the server stamps it, and it holds.
    const cur = phone
    const api = clone(cur)
    api.bandSpecs = { w: { lo: 11, hi: 22, mid: 16.5 } }
    api._ts = T + 3000
    S.stampPut(clone(cur), api, { overRead: true, now: T + 3000 })
    for (const m of [mergeStates(laptop, api), mergeStates(api, laptop)]) {
      expect(m.bandSpecs).toEqual({ w: { lo: 11, hi: 22, mid: 16.5 } })
    }
  })
})

// Band setups PR 6: S.bandGear is a plain setting, stamped whole like S.bands and S.bandSpecs; the
// newest edit wins it whole (not added to OWN_MERGE, PER_KEY or STAMPED_MAPS).
describe('bandGear edited on two devices', () => {
  const T = 1_800_000_000_000
  const change = (prev, wall, mut) => { const n = clone(prev); mut(n); n._ts = stampChange(prev, n, wall); return n }
  const doc0 = () => ({ _ts: T, unit: 'lb', bandGear: { bars: [{ id: 'cb', name: 'CyberBar', kg: 4.99 }], platforms: [], ropes: [], dflt: { bar: 'cb' } }, workouts: [], routines: [] })

  it('the device stamps it whole, as the server does for a writer that does not stamp', () => {
    const prev = doc0()
    const next = clone(prev)
    next.bandGear = { ...next.bandGear, ropes: [{ id: 'bk', name: 'Black' }] }
    stampEdits(prev, next, T + 10)
    expect(next.edited).toEqual({ bandGear: T + 10 })
    const sent = clone(prev)
    sent.bandGear = { ...sent.bandGear, ropes: [{ id: 'bk', name: 'Black' }] }
    S.stampPut(clone(prev), sent, { overRead: true, now: T + 10 })
    expect(sent.edited.bandGear).toBeGreaterThanOrEqual(T + 10)
    expect(Object.keys(sent.edited).filter(k => k.startsWith('bandGear'))).toEqual(['bandGear'])
  })

  it('the later of two devices\' edits wins the whole setting, in either merge order', () => {
    const base = doc0()
    const phone = change(base, T + 1000, S2 => { S2.bandGear.ropes = [{ id: 'bk', name: 'Black' }] })
    const laptop = change(base, T + 2000, S2 => { S2.bandGear.bars[0].kg = 5.2 })
    for (const m of [mergeStates(phone, laptop), mergeStates(laptop, phone)]) {
      expect(m.bandGear.bars[0].kg).toBe(5.2)
      expect(m.bandGear.ropes).toEqual([])
    }
    const api = clone(phone)
    api.bandGear = { ...api.bandGear, dflt: {} }
    api._ts = T + 3000
    S.stampPut(clone(phone), api, { overRead: true, now: T + 3000 })
    for (const m of [mergeStates(laptop, api), mergeStates(api, laptop)]) expect(m.bandGear.dflt).toEqual({})
  })
})

// Band setups PR 4: S.setupCopyDown is a plain setting, stamped whole on both sides (not in
// OWN_MERGE, PER_KEY or STAMPED_MAPS).
describe('setupCopyDown is a plain stamped setting', () => {
  it('the device stamps it, as the server does for a writer that does not stamp', () => {
    const T = 1_800_000_000_000
    const prev = { _ts: T, unit: 'kg', workouts: [], routines: [] }
    const next = { ...clone(prev), setupCopyDown: false }
    stampEdits(prev, next, T + 10)
    expect(next.edited).toEqual({ setupCopyDown: T + 10 })
    const sent = { ...clone(prev), setupCopyDown: false }
    S.stampPut(clone(prev), sent, { overRead: true, now: T + 10 })
    expect(sent.edited.setupCopyDown).toBeGreaterThanOrEqual(T + 10)
  })
})

describe('the write ids are no setting', () => {
  it('neither a change nor a restored backup stamps them', () => {
    const prev = { _ts: 1, _wid: 'a', _wids: ['x'], restSec: 90 }
    const next = { ...clone(prev), _wid: 'b', _wids: ['x', 'a'] }
    expect(stampEdits(prev, next, 5).edited).toBeUndefined()
    expect(Object.keys(stampRestore({ _wid: 'b', _wids: ['a'], restSec: 60 }, [], 9).edited)).not.toContain('_wid')
  })
})

