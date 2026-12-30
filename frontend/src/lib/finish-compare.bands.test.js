// The finish summary's arrow and the live set arrow read a band set the same way (band setups
// PR 6): the setup's load (bands, doubling, bar, a recorded force) on top of the added weight,
// more band is less on a band that helps, and no arrow across a change of assistance. Each pair
// below is one set last time and one set today, run through both, which must agree.
import { describe, expect, test } from 'vitest'
import { finishCompare } from './finish-compare.js'
import { setTrendsFor } from './set-trend.js'
import { lastEntryFor } from './history.ts'
import { rangedBandsOf } from './bands.js'
import { bandGearOf } from './band-gear.ts'

const S = {
  unit: 'kg',
  bands: [
    { id: 'b-yellow', name: 'Yellow', color: '#f2c94c', kg: 5 },
    { id: 'b-red', name: 'Red', color: '#eb5757', kg: 10 },
    { id: 'b-blue', name: 'Blue', color: '#2f80ed', kg: 20 },
  ],
  bandGear: { bars: [{ id: 'light', name: 'Light bar', kg: 2 }, { id: 'heavy', name: 'Heavy bar', kg: 10 }, { id: 'three', name: 'Three', kg: 3 }] },
  routines: [],
}
const ROW = 'custom-band-row' // not in the catalogue: a plain resisted band exercise
const BAND_PULLUP = '0970' // band assisted pull-up: the bands help
const BENCH = '0025'

const set = (w, r, bands, extra = {}) => ({ w, r, done: true, ...(bands ? { bands } : {}), ...extra })
const entry = (id, sets, more = {}) => ({ id, target: { mode: 'reps' }, sets, ...more })
const workout = (id, d, e) => ({ id, d, start: Date.parse(d + 'T10:00:00'), end: Date.parse(d + 'T11:00:00'), entries: [e] })

// Both answers for sessions of sets: the live arrows' directions (null for none) and the finish trend.
function many(id, prev, cur, { prevMore = {}, curMore = {} } = {}) {
  const then = entry(id, prev, prevMore), now = entry(id, cur, curMore)
  const live = setTrendsFor(now, then, { unit: 'kg', bands: rangedBandsOf(S), gear: bandGearOf(S) }).map(t => (t ? t.dir : null))
  const w1 = workout('w1', '2026-12-01', then), w2 = workout('w2', '2026-12-03', now)
  const [row] = finishCompare({ ...S, workouts: [w1, w2] }, w2)
  return { live, finish: row.trend }
}
// One set a side.
function both(id, prev, cur, more) {
  const r = many(id, [prev], [cur], more)
  return { live: r.live[0], finish: r.finish }
}

describe('the finish summary agrees with the live set arrow on a band set', () => {
  test('a change of assistance: no arrow on either (10 resisted reps, then 12 assisted)', () => {
    const r = both(ROW, set(0, 10, ['b-red']), set(0, 12, ['b-blue']), { prevMore: { assisted: false }, curMore: { assisted: true } })
    expect(r).toEqual({ live: null, finish: null })
  })
  test('a heavier bar for fewer reps is up on both (10 kg band + 2 kg bar × 10, then + 10 kg bar × 8)', () => {
    const r = both(ROW, set(0, 10, ['b-red'], { rig: { bar: 'light' } }), set(0, 8, ['b-red'], { rig: { bar: 'heavy' } }))
    expect(r).toEqual({ live: 1, finish: 1 })
  })
  test('a heavier bar for far fewer reps is down on both: the estimated 1RM decides, as live (12 kg × 10, then 13 kg × 5)', () => {
    const r = both(ROW, set(0, 10, ['b-red'], { rig: { bar: 'light' } }), set(0, 5, ['b-red'], { rig: { bar: 'three' } }))
    expect(r).toEqual({ live: -1, finish: -1 })
  })
  test('the same setup for more reps is up on both', () => {
    expect(both(ROW, set(0, 8, ['b-red'], { rig: { bar: 'light' } }), set(0, 10, ['b-red'], { rig: { bar: 'light' } }))).toEqual({ live: 1, finish: 1 })
  })
  test('the same estimated 1RM is the same on both (12 kg × 10, then 15 kg × 2)', () => {
    expect(both(ROW, set(2, 10, ['b-red']), set(5, 2, ['b-red']))).toEqual({ live: 0, finish: 0 })
  })
  test('every set up is up, whichever set is the heaviest (10 kg band: 10×10, 9×1, then 9.5×12, 11×1)', () => {
    const r = many(ROW, [set(10, 10, ['b-red']), set(9, 1, ['b-red'])], [set(9.5, 12, ['b-red']), set(11, 1, ['b-red'])])
    expect(r).toEqual({ live: [1, 1], finish: 1 })
  })
  test('the set arrows\' majority decides, then an extra set', () => {
    expect(many(ROW, [set(0, 10, ['b-red']), set(0, 10, ['b-red']), set(0, 10, ['b-red'])], [set(0, 11, ['b-red']), set(0, 11, ['b-red']), set(0, 9, ['b-red'])]))
      .toEqual({ live: [1, 1, -1], finish: 1 })
    expect(many(ROW, [set(0, 10, ['b-red'])], [set(0, 10, ['b-red']), set(0, 6, ['b-red'])])).toEqual({ live: [0, null], finish: 1 })
  })
  test('doubled is the heavier setup', () => {
    const r = both(ROW, set(0, 10, ['b-red']), set(0, 8, ['b-red'], { rig: { dbl: true } }))
    expect(r).toEqual({ live: 1, finish: 1 })
  })
  test('spacers with a lighter band for more reps is down on both', () => {
    const r = both(ROW, set(0, 10, ['b-red']), set(0, 12, ['b-yellow'], { rig: { sp: 2 } }))
    expect(r).toEqual({ live: -1, finish: -1 })
  })
  test('a bar since deleted is a load not known: both read the sets as they are', () => {
    const r = both(ROW, set(0, 12, ['b-red']), set(0, 10, ['b-red'], { rig: { bar: 'gone' } }))
    expect(r).toEqual({ live: -1, finish: -1 })
  })
  test('a load not known on one set leaves the other sets\' arrows standing', () => {
    const r = many(ROW, [set(0, 10, ['b-red']), set(0, 10, ['b-red'], { rig: { bar: 'gone' } })], [set(0, 8, ['b-blue']), set(0, 10, ['b-red'], { rig: { bar: 'gone' } })])
    expect(r).toEqual({ live: [1, 0], finish: 1 })
  })
  test('last time held for time, today reps: no set compares, so no arrow on either', () => {
    const r = many(ROW, [set(0, 10, ['b-red'])], [set(0, 10, ['b-red']), set(0, 10, ['b-red'])], { prevMore: { target: { mode: 'time' } } })
    expect(r).toEqual({ live: [null, null], finish: null })
  })
  test('on bands that help, less band is up on both', () => {
    const r = both(BAND_PULLUP, set(0, 8, ['b-blue']), set(0, 8, ['b-red']))
    expect(r).toEqual({ live: 1, finish: 1 })
  })
  test('a plain lift is as it always was', () => {
    expect(both(BENCH, set(60, 5), set(62.5, 5))).toEqual({ live: 1, finish: 1 })
    expect(both(BENCH, set(60, 6), set(60, 5))).toEqual({ live: -1, finish: -1 })
  })
})

// Which session is "last time": the live arrows ask lastEntryFor (the routine's own last session
// first, unless "Last time means" is any workout; this gym's sessions for an exercise kept per
// gym; a session that does not count skipped). A band row at the finish asks the same, for its
// arrow and its "last time" line alike, so the two screens never compare against different days.
describe('a band row at the finish compares with the session the live arrows compare with', () => {
  const at = (id, d, rid, sets, more = {}, wmore = {}) => ({ ...workout(id, d, entry(ROW, sets, { rid, ...more })), ...wmore })
  // The live arrows of the last workout, as the workout screen asks (lastEntryFor on the log
  // before it, by the entry's routine and from where it is done), and the finish row.
  function run(ws, { live: liveMore = {}, finish: finishMore = {} } = {}) {
    const w = ws.at(-1), now = w.entries[0]
    const H = { ...S, workouts: ws.slice(0, -1), ...liveMore }
    const last = lastEntryFor(H, ROW, now.rid)
    const live = setTrendsFor(now, last, { unit: 'kg', bands: rangedBandsOf(S), gear: bandGearOf(S) }).map(t => (t ? t.dir : null))
    const [row] = finishCompare({ ...S, workouts: ws, ...finishMore }, w)
    return { live, finish: row.trend, last: row.last?.map(s => s.r) ?? null }
  }
  test('routine A did 12, then B did 6: A doing 10 is down on both, against A\'s 12', () => {
    const r = run([at('w1', '2026-12-01', 'A', [set(0, 12, ['b-red'])]), at('w2', '2026-12-02', 'B', [set(0, 6, ['b-red'])]), at('w3', '2026-12-03', 'A', [set(0, 10, ['b-red'])])])
    expect(r).toEqual({ live: [-1], finish: -1, last: [12] })
  })
  test('with last time meaning any workout, the newest session decides on both (B\'s 6: up)', () => {
    const ws = [at('w1', '2026-12-01', 'A', [set(0, 12, ['b-red'])]), at('w2', '2026-12-02', 'B', [set(0, 6, ['b-red'])]), at('w3', '2026-12-03', 'A', [set(0, 10, ['b-red'])])]
    expect(run(ws, { live: { lastFrom: 'any' }, finish: { lastFrom: 'any' } })).toEqual({ live: [1], finish: 1, last: [6] })
  })
  test('a session that does not count is skipped on both (12, an excluded 6, then 10: down)', () => {
    const ws = [at('w1', '2026-12-01', 'A', [set(0, 12, ['b-red'])]), at('w2', '2026-12-02', 'A', [set(0, 6, ['b-red'])], { noProg: true }), at('w3', '2026-12-03', 'A', [set(0, 10, ['b-red'])])]
    expect(run(ws)).toEqual({ live: [-1], finish: -1, last: [12] })
  })
  test('an exercise kept per gym reads this gym\'s sessions on both (12 here, 6 at the other gym, then 10 here: down)', () => {
    const g1 = { id: 'g1', name: 'Home' }, g2 = { id: 'g2', name: 'Big gym' }
    const ws = [at('w1', '2026-12-01', 'A', [set(0, 12, ['b-red'])], {}, { gym: g1 }), at('w2', '2026-12-02', 'A', [set(0, 6, ['b-red'])], {}, { gym: g2 }), at('w3', '2026-12-03', 'A', [set(0, 10, ['b-red'])], {}, { gym: g1 })]
    const exGym = { [ROW]: { split: true, _ts: 1 } }
    // Live, the session runs at g1; at the finish it is over and the profile may name another
    // gym: the finished workout's own gym is where its last time is read from.
    expect(run(ws, { live: { exGym, active: { gym: g1 } }, finish: { exGym, activeEquipId: 'g2' } })).toEqual({ live: [-1], finish: -1, last: [12] })
  })
  test('lifted and held in one session: the holds come from the same session, and the arrow is the live arrows\' (none here)', () => {
    // A's last session held 60 s; B's newer one 10 s; today A does band reps and a 30 s hold. The
    // rep set meets a hold and the hold meets nothing, so live shows no arrow; the finish
    // neither, and its holds line is A's 60 s, not B's 10 s.
    const hold = sec => ({ sec, done: true })
    const ws = [at('w1', '2026-12-01', 'A', [hold(60)], { target: { mode: 'time' } }), at('w2', '2026-12-02', 'B', [hold(10)], { target: { mode: 'time' } }), at('w3', '2026-12-03', 'A', [set(0, 10, ['b-red']), hold(30)])]
    expect(run(ws)).toEqual({ live: [null, null], finish: null, last: null })
    const [row] = finishCompare({ ...S, workouts: ws }, ws[2])
    expect(row.lastHolds.map(s => s.sec)).toEqual([60])
  })
  test('held only, a setup only in another routine\'s newer session: the row still reads the live arrows\' session (A\'s 60 s: down)', () => {
    const hold = (sec, bands) => ({ sec, done: true, ...(bands ? { bands } : {}) })
    const time = { target: { mode: 'time' } }
    const ws = [at('w1', '2026-12-01', 'A', [hold(60)], time), at('w2', '2026-12-02', 'B', [hold(10, ['b-red'])], time), at('w3', '2026-12-03', 'A', [hold(30)], time)]
    const r = run(ws)
    const [row] = finishCompare({ ...S, workouts: ws }, ws[2])
    expect({ ...r, lastHolds: row.lastHolds.map(s => s.sec) }).toEqual({ live: [-1], finish: -1, last: null, lastHolds: [60] })
  })
})

// A plain lift keeps the finish summary's own rule (the newest session of the exercise, in any
// routine): only a band row reads last time the live arrows' way.
test('a plain lift at the finish still compares with its newest session in any routine', () => {
  const w1 = { ...workout('w1', '2026-12-01', entry(BENCH, [set(60, 12)], { rid: 'A' })) }
  const w2 = { ...workout('w2', '2026-12-02', entry(BENCH, [set(60, 6)], { rid: 'B' })) }
  const w3 = { ...workout('w3', '2026-12-03', entry(BENCH, [set(60, 10)], { rid: 'A' })) }
  const [row] = finishCompare({ ...S, workouts: [w1, w2, w3] }, w3)
  expect({ trend: row.trend, last: row.last.map(s => s.r) }).toEqual({ trend: 1, last: [6] })
})
