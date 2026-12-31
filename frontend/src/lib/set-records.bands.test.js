import { describe, expect, it } from 'vitest'
import { recordBaseline, workoutRecordKinds, entryMarks, entryMarksAt, entryRecords, savedEntryMarks, savedWorkoutMarks, setupRecordTable } from './set-records.js'
import { sessionPrs } from './finish-workout.ts'
import { rebuildPrHistory } from './workout-date.ts'
import { setupKey } from './band-fingerprint.ts'

// Band setups PR 5: records per setup. Fingerprinted sets are held against their own setup;
// sets without one keep today's kinds.
const ROW = '1003' // band squat row: bands resist
const BAND_PULLUP = '0970' // band assisted pull-up: bands help
const B = [{ id: 'r', name: 'Red', kg: 10 }, { id: 'y', name: 'Yellow', kg: 5 }, { id: 'u', name: 'Blue', kg: 20 }, { id: 'm', name: 'Mystery' }]
const set = (r, bands, extra = {}) => ({ w: 0, r, done: true, ...(bands ? { bands } : {}), ...extra })
const wo = (id, d, sets, exId = ROW) => ({ id, d, start: Date.parse(d + 'T10:00:00'), entries: [{ id: exId, target: { mode: 'reps' }, sets }] })
const S0 = workouts => ({ unit: 'kg', workouts, bodyweight: [], exWeights: {} })
const base = (S, exId = ROW) => recordBaseline(S, exId, { bands: B, unit: 'kg' })
const marks = (S, sets, exId = ROW, extra = {}) => entryMarks({ id: exId, target: { mode: 'reps' }, sets, ...extra }, base(S, exId))

describe('reps and setup per fingerprint', () => {
  const S = S0([wo('a', '2026-10-01', [set(10, ['r']), set(9, ['r'])])])
  it('more reps at the same setup is a reps record; the same reps is nothing', () => {
    // 11 × Red beats 10 reps at Red and 110 beats the 100 of the biggest Red set.
    expect(marks(S, [set(11, ['r'])])).toEqual([['reps', 'volume']])
    expect(marks(S, [set(10, ['r'])])).toEqual([[]])
  })
  it('the first set at a setup the exercise has not had is setup, a later one there can take reps', () => {
    expect(marks(S, [set(8, ['y']), set(9, ['y']), set(9, ['y'])])).toEqual([['setup'], ['reps'], []])
  })
  it('entryRecords never says setup', () => {
    expect(entryRecords({ id: ROW, sets: [set(8, ['y'])] }, base(S))).toEqual([[]])
  })
  it('an old counted set and the one-each setup seeded from it are different setups', () => {
    const old = S0([wo('a', '2026-10-01', [set(10, ['y'], { rig: { n: { y: 2 } } })])])
    expect(marks(old, [set(8, ['y'])])).toEqual([['setup']])
  })
  it('partials never count, and doubling, gear and added weight are part of the setup', () => {
    expect(marks(S, [set(10, ['r'], { lp: 4 })])).toEqual([[]])
    // Doubled Red is load 20: a new setup and a weight record.
    expect(marks(S, [set(5, ['r'], { rig: { dbl: true } })])).toEqual([['weight', 'setup']])
    expect(marks(S, [set(5, ['r'], { rig: { bar: 'cyberbar' } })])).toEqual([['setup']])
    expect(marks(S, [set(5, ['r'], { w: 10 })])[0]).toContain('setup')
  })
  it('an exercise with no history sets nothing', () => {
    expect(marks(S0([]), [set(10, ['r'])])).toEqual([[]])
  })
  it('a per-side row holds each side against its own weight\'s setup; the better side decides', () => {
    const H = S0([wo('a', '2026-10-01', [set(8, ['r'], { w: 10 }), set(6, ['r'], { w: 20 })])])
    const row = { w: 20, r: 15, done: true, bands: ['r'], sides: { L: { w: 10, r: 9, done: true }, R: { w: 20, r: 6, done: true } } }
    expect(marks(H, [row])).toEqual([['reps']])
  })
})

describe('weight and volume across setups', () => {
  const S = S0([wo('a', '2026-10-01', [set(10, ['r'])])])
  it('a heavier known load is a weight record; an unknown one says nothing about weight', () => {
    // Red 10 × 10 before (load 10, set volume 100); Red + Yellow is load 15, 15 × 5 = 75.
    expect(marks(S, [set(5, ['r', 'y'])])[0]).toEqual(['weight', 'setup'])
    expect(marks(S, [set(5, ['r', 'm'])])[0]).toEqual(['setup'])
  })
  it('band load and added weight count together', () => {
    expect(marks(S, [set(10, ['y'], { w: 6 })])[0]).toContain('weight')
    expect(marks(S, [set(10, ['y'], { w: 4 })])[0]).not.toContain('weight')
  })
  it('the biggest set is load times full reps', () => {
    expect(marks(S, [set(11, ['r'])])[0]).toEqual(['reps', 'volume'])
  })
  it('no e1RM for a band setup', () => {
    for (const kinds of marks(S, [set(12, ['u'], { w: 50 })])) expect(kinds).not.toContain('e1rm')
  })
  it('on an assisted exercise less band at the same or more weight is a record, more band never is', () => {
    const P = S0([wo('a', '2026-10-01', [set(8, ['r'])], BAND_PULLUP)])
    expect(marks(P, [set(8, ['y'])], BAND_PULLUP)[0]).toContain('weight')
    expect(marks(P, [set(8, ['u'])], BAND_PULLUP)[0]).not.toContain('weight')
    expect(marks(P, [set(8, ['u'])], BAND_PULLUP)[0]).not.toContain('volume')
  })
  it('the same exercise logged as assisted and as resisted never compares across', () => {
    const P = S0([wo('a', '2026-10-01', [set(8, ['r'])], ROW)])
    expect(marks(P, [set(8, ['y'])], ROW, { assisted: true })[0]).toEqual(['setup'])
  })
})

describe('sets without a setup keep today\'s records', () => {
  it('band sets do not count against plain reps, and plain sets not against band reps', () => {
    const S = S0([wo('a', '2026-10-01', [set(10), set(30, ['r'])])])
    expect(marks(S, [set(11)])).toEqual([['reps']])
    expect(marks(S, [set(12, ['r'])])).toEqual([[]])
  })
})

describe('an exercise twice in one workout', () => {
  it('the second entry is held against the first: a setup both introduce is setup, then reps', () => {
    const S = S0([wo('a', '2026-10-01', [set(10, ['r'])])])
    const entries = [
      { id: ROW, target: { mode: 'reps' }, sets: [set(8, ['y'])] },
      { id: '0025', target: { mode: 'reps' }, sets: [set(5, null, { w: 60 })] },
      { id: ROW, target: { mode: 'reps' }, sets: [set(9, ['y'])] },
    ]
    expect(entryMarksAt(entries, 0, base(S))).toEqual([['setup']])
    expect(entryMarksAt(entries, 2, base(S))).toEqual([['reps']])
    const w = { id: 'b', d: '2026-10-02', start: Date.parse('2026-10-02T10:00:00'), entries }
    const S2 = S0([...S.workouts, w])
    expect(savedEntryMarks(S2, w, entries[2], { bands: B, unit: 'kg' })).toEqual([['reps']])
    expect(savedWorkoutMarks(S2, w, { bands: B, unit: 'kg' })).toEqual([[['setup']], [[]], [['reps']]])
  })
  it('an entry switched to assisted keys with A in History too', () => {
    const helped = sets => ({ id: ROW, assisted: true, target: { mode: 'reps' }, sets })
    const a = { ...wo('a', '2026-10-01', []), entries: [helped([set(8, ['r'])])] }
    const b = { ...wo('b', '2026-10-02', []), entries: [helped([set(9, ['r'])])] }
    const S = S0([a, b])
    expect(savedWorkoutMarks(S, b, { bands: B, unit: 'kg' })[0][0]).toEqual(['reps'])
  })
})

describe('the running baseline within a session', () => {
  it('a band set\'s added weight raises the plain weight bar, as bestWeightFor counts it (Decision 3)', () => {
    const S = S0([wo('a', '2026-10-01', [set(5, null, { w: 50 })])])
    expect(marks(S, [set(5, ['r'], { w: 100 }), set(5, null, { w: 75 })])[1]).not.toContain('weight')
  })
  it('an exercise twice in its first workout earns nothing in either entry', () => {
    const entries = [{ id: ROW, target: { mode: 'reps' }, sets: [set(8, ['r'])] }, { id: ROW, target: { mode: 'reps' }, sets: [set(12, ['r'])] }]
    expect(entryMarksAt(entries, 1, base(S0([])))).toEqual([[]])
  })
})

describe('saved workouts', () => {
  it('marks a saved set against the workouts before it only', () => {
    const a = wo('a', '2026-10-01', [set(10, ['r'])])
    const b = wo('b', '2026-10-02', [set(12, ['r']), set(6, ['y'])])
    const c = wo('c', '2026-10-03', [set(14, ['r'])])
    const S = S0([a, b, c])
    expect(savedEntryMarks(S, b, b.entries[0], { bands: B, unit: 'kg' })).toEqual([['reps', 'volume'], ['setup']])
  })
})

describe('marks read the stored state only (band setups PR 5, Codex round 6)', () => {
  const CURL = '0315'
  const en = (dbLoad, sets) => ({ id: CURL, target: { mode: 'reps', dbLoad }, sets })
  it('each entry in its own logged meaning, whatever History shows it in', () => {
    // Red (10) + 40 total and Blue (20) + 30 total tie at 50. Read as "each" they would be 30 and 35.
    const a = { ...wo('a', '2026-10-01', []), entries: [en('total', [set(8, ['r'], { w: 40 })])] }
    const b = { ...wo('b', '2026-10-02', []), entries: [en('total', [set(8, ['u'], { w: 30 })])] }
    const S = { ...S0([a, b]), dbLoad: { [CURL]: { mode: 'each', _ts: 1 } } }
    expect(savedWorkoutMarks(S, b, { bands: B })[0][0]).toEqual(['setup'])
  })
  it('stored weights key apart even when a pinned unit shows them alike', () => {
    const a = wo('a', '2026-10-01', [set(8, ['r'], { w: 10 })])
    const b = wo('b', '2026-10-02', [set(9, ['r'], { w: 10.0001 })])
    // Both show as 22.046 lb under exView; stored, they are two setups.
    const S = { ...S0([a, b]), exUnit: { [ROW]: { unit: 'lb', _ts: 1 } } }
    const kinds = savedWorkoutMarks(S, b, { bands: B })[0][0]
    expect(kinds).toContain('setup')
    expect(kinds).not.toContain('reps')
  })
})

describe('dumbbell meanings and setup keys (band setups PR 5, Codex round 4)', () => {
  const CURL = '0315' // two bells
  const en = (dbLoad, sets) => ({ id: CURL, target: { mode: 'reps', dbLoad }, sets })
  const at = (id, d, e) => ({ ...wo(id, d, []), entries: [e] })
  it('an earlier entry in the workout is read in the judged entry\'s meaning', () => {
    const H = S0([at('a', '2026-10-01', en('each', [set(10, null, { w: 20 })]))])
    const entries = [en('total', [set(10, null, { w: 40 })]), en('each', [set(10, null, { w: 25 })])]
    // 40 total is 20 a bell: the bar stays 20, and 25 a bell beats it, as History says.
    expect(entryMarksAt(entries, 1, recordBaseline(H, CURL, { as: 'each', bands: B }))[0]).toContain('weight')
  })
  it('an earlier band entry folds its converted weight, not the stored one', () => {
    const H = S0([at('a', '2026-10-01', en('each', [set(10, null, { w: 20 })]))])
    const entries = [en('total', [set(10, ['r'], { w: 40 })]), en('each', [set(10, null, { w: 25 })])]
    // Red + 40 total is 20 a bell on the plain bar (Decision 3), so 25 a bell still beats it.
    expect(entryMarksAt(entries, 1, recordBaseline(H, CURL, { as: 'each', bands: B }))[0]).toContain('weight')
  })
  it('a setup key is the stored row\'s, whatever meaning the history is read in', () => {
    const old = en('total', [set(10, ['r'], { w: 40 })])
    const H = S0([at('a', '2026-10-01', old)])
    const base = recordBaseline(H, CURL, { as: 'each', bands: B })
    expect([...base.setups.keys()]).toEqual([setupKey(old.sets[0], old)])
    // Red + 20 a bell was never logged under that key: a new setup, not a rep record.
    const kinds = entryMarks(en('each', [set(12, ['r'], { w: 20 })]), base)[0]
    expect(kinds).toContain('setup')
    expect(kinds).not.toContain('reps')
  })
})

describe('one decision for the live marks, the finish summary and an edit save (band setups PR 5)', () => {
  const H = S0([wo('a', '2026-10-01', [set(10, ['r'], { w: 5 })])]) // Red + 5 kg: load 15
  const E = sets => [{ id: ROW, target: { mode: 'reps' }, sets }]
  const opts = { bands: B, unit: 'kg' }
  const live = (S, entries) => entries.map((e, i) => entryMarksAt(entries, i, recordBaseline(S, e.id, { as: 'as', ...opts })))
  it('without stored it is the live marks', () => {
    const entries = [...E([set(8, ['u'])]), ...E([set(9, ['u'])])]
    expect(workoutRecordKinds(H, entries, opts)).toEqual(live(H, entries))
  })
  it('a heavier band at no added weight is a load PR, as its live trophy says', () => {
    expect(sessionPrs(H, E([set(8, ['u'])]), opts).prs).toEqual([ROW])
  })
  it('more added weight on a lighter setup is no PR', () => {
    expect(sessionPrs(H, E([set(8, ['y'], { w: 8 })]), opts).prs).toEqual([])
  })
  it('more reps on a weighted band set is no e1RM PR', () => {
    expect(sessionPrs(H, E([set(12, ['r'], { w: 5 })]), opts).e1prs).toEqual([])
  })
  it('plain sets are judged as before, a first load included', () => {
    const P = S0([wo('p', '2026-10-01', [set(5, null, { w: 80 })], '0025')])
    expect(sessionPrs(P, [{ id: '0025', target: { mode: 'reps' }, sets: [set(5, null, { w: 82.5 })] }], opts).prs).toEqual(['0025'])
    expect(sessionPrs(S0([]), [{ id: '0025', target: { mode: 'reps' }, sets: [set(5, null, { w: 60 })] }], opts).prs).toEqual(['0025'])
  })
  it('a band entry earlier in the workout raises the bar for a later plain entry: live, finish and rebuild agree', () => {
    const P = S0([wo('a', '2026-10-01', [set(5, null, { w: 50 })])])
    const entries = [...E([set(5, ['r'], { w: 100 })]), ...E([set(5, null, { w: 75 })])]
    // Red + 100 kg is the first band set (no band peers): no weight, but it folds 100 into the plain
    // bar (Decision 3), so the plain 75 in the second entry is under it.
    expect(live(P, entries).flat(2)).not.toContain('weight')
    expect(sessionPrs(P, entries, opts).prs).toEqual([])
    const b = { ...wo('b', '2026-10-05', []), entries, prs: [ROW] }
    expect(rebuildPrHistory([P.workouts[0], b], [ROW], null, { state: P, ...opts })[1].prs).toEqual([])
  })
  it('a band set raises no e1RM bar, in the history or earlier in the workout: live, finish and the baseline agree', () => {
    // A band set has no one-rep max (onerm.ts hasNoOneRm), so neither Red + 100 kg logged before
    // nor one earlier in this workout keeps a plain 75 × 5 (87.5) from beating the plain 50 × 5.
    const P = S0([wo('a', '2026-10-01', [set(5, null, { w: 50 }), set(5, ['r'], { w: 100 })])])
    expect(recordBaseline(P, ROW, { as: 'as', ...opts }).e1rm).toBeCloseTo(58.3)
    const entries = [...E([set(5, ['r'], { w: 100 })]), ...E([set(5, null, { w: 75 })])]
    expect(live(P, entries)[1][0]).toContain('e1rm')
    expect(sessionPrs(P, entries, opts).e1prs.map(x => [x.id, x.est])).toEqual([[ROW, 87.5]])
  })
  it('an edit save rebuilds the badge with the same rules', () => {
    const a = wo('a', '2026-10-01', [set(10, ['r'])])
    const b = { ...wo('b', '2026-10-05', [set(8, ['u'])]), prs: [ROW] }
    const c = { ...wo('c', '2026-10-09', [set(8, ['u'])]), prs: [] }
    expect(rebuildPrHistory([a, b, c], [ROW], b, opts)[1].prs).toEqual([ROW])
    // Blue taken down to Yellow on b: it no longer leads, so its badge goes.
    const edited = { ...b, entries: [{ ...b.entries[0], sets: [set(8, ['y'])] }] }
    expect(rebuildPrHistory([a, edited, c], [ROW], edited, opts)[1].prs).toEqual([])
  })
  it('a legacy workout whose load is only its topW keeps its badge on a rebuild (Codex r1)', () => {
    const bench = (id, d, w, extra = {}) => ({ id, d, start: Date.parse(d + 'T10:00:00'), entries: [{ id: '0025', target: { mode: 'reps' }, sets: [{ done: true, r: 5 }], topW: w, ...extra }] })
    const a = bench('a', '2026-10-01', 50)
    const b = { ...bench('b', '2026-10-05', 60), prs: ['0025'] }
    const c = { ...bench('c', '2026-10-09', 55), prs: [] }
    expect(rebuildPrHistory([a, b, c], ['0025'], c, opts)[1].prs).toEqual(['0025'])
    expect(rebuildPrHistory([a, b, c], ['0025'], c, opts)[2].prs).toEqual([])
    // A row that carries a load, even 0, wins over topW, as bestWeightForEntry has it.
    const z = { ...bench('z', '2026-10-05', 60), prs: ['0025'] }
    z.entries[0].sets = [{ done: true, r: 5, w: 0 }]
    expect(rebuildPrHistory([a, z], ['0025'], null, opts)[1].prs).toEqual([])
    // An entry with no rows at all is its topW too (Codex r2).
    const e = { ...bench('e', '2026-10-05', 60), prs: ['0025'] }
    e.entries[0].sets = []
    expect(rebuildPrHistory([a, e], ['0025'], null, opts)[1].prs).toEqual(['0025'])
    delete e.entries[0].sets
    expect(rebuildPrHistory([a, e], ['0025'], null, opts)[1].prs).toEqual(['0025'])
    // On an assistance machine a 0 is no load entered, so topW stands (Codex r3): 20 kg of help
    // after 30 is the record.
    const ASSIST = '1432'
    const m = (id, d, w, sets) => ({ id, d, start: Date.parse(d + 'T10:00:00'), entries: [{ id: ASSIST, target: { mode: 'reps' }, sets, topW: w }] })
    const ma = m('a', '2026-10-01', 30, [{ done: true, r: 5 }])
    const mb = { ...m('b', '2026-10-05', 20, [{ done: true, r: 5, w: 0 }]), prs: [ASSIST] }
    expect(rebuildPrHistory([ma, mb], [ASSIST], null, opts)[1].prs).toEqual([ASSIST])
  })
  it('a live entry whose sets were all unticked earns nothing from the topW an earlier tick left (Codex r4)', () => {
    const P = S0([wo('p', '2026-10-01', [set(5, null, { w: 50 })], '0025')])
    const live = { id: '0025', target: { mode: 'reps' }, topW: 60, sets: [{ w: 60, r: 5, done: false }] }
    expect(sessionPrs(P, [live], opts).prs).toEqual([])
  })
  it('a rebuild reads dumbbells the way the finish summary does', () => {
    const CURL = '0315' // two bells
    const db = (id, d, dbLoad, w) => ({ ...wo(id, d, []), entries: [{ id: CURL, target: { mode: 'reps', dbLoad }, sets: [set(10, null, { w })] }] })
    const a = db('a', '2026-10-01', 'total', 40) // 20 a bell
    const b = { ...db('b', '2026-10-05', 'each', 25), prs: [CURL] }
    expect(sessionPrs(S0([a]), b.entries, opts).prs).toEqual([CURL])
    expect(rebuildPrHistory([a, b], [CURL], null, { state: S0([a]), ...opts })[1].prs).toEqual([CURL])
  })
})

// The per-prefix rebuild Task 3b first shipped: each judged workout held by sessionPrs against
// workouts.slice(0, i). Kept here as the oracle the incremental rebuild must match exactly.
function rebuildByPrefix(workouts, exerciseIds, moved = null, { state, ...opts } = {}) {
  const ids = new Set(exerciseIds || [])
  if (!ids.size) return workouts
  return workouts.map((w, i) => {
    const had = w.prs || []
    const trains = (w.entries || []).some(e => ids.has(e.id))
    if (!trains || (w !== moved && !had.some(id => ids.has(id)))) return w
    const { prs: leads } = sessionPrs({ ...(state || {}), workouts: workouts.slice(0, i) }, w.entries, opts)
    const kept = [...new Set((w.entries || []).map(e => e.id))]
      .filter(id => ids.has(id) && leads.includes(id) && (w === moved || had.includes(id)))
    const prs = [...new Set([...had.filter(id => !ids.has(id)), ...kept])]
    if (prs.length === had.length && prs.every((id, k) => id === had[k])) return w
    return { ...w, prs }
  })
}

describe('the incremental rebuild gives exactly the per-prefix badges', () => {
  // A small deterministic generator (mulberry32), so a failure names its seed.
  const rng = seed => () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  const BENCH = '0025', CURL = '0315', MACHINE = '1432'
  const EX = [ROW, BAND_PULLUP, BENCH, CURL, MACHINE]
  function history(seed, n) {
    const R = rng(seed)
    const pick = list => list[Math.floor(R() * list.length)]
    const int = (lo, hi) => lo + Math.floor(R() * (hi - lo + 1))
    const row = exId => {
      const w = exId === MACHINE ? pick([0, 10, 20, 30, 40]) : exId === BAND_PULLUP || exId === ROW ? pick([0, 0, 5, 10]) : int(4, 20) * 5
      const s = { w, r: int(0, 12), done: R() > 0.15 }
      if ((exId === ROW || exId === BAND_PULLUP) && R() > 0.25) s.bands = R() > 0.5 ? [pick(['r', 'y', 'u', 'm'])] : ['r', pick(['y', 'u'])]
      if (s.bands && R() > 0.8) s.rig = { dbl: true }
      if (R() > 0.9) s.warmup = true
      if (R() > 0.92) { s.sec = 30; delete s.r }
      if (R() > 0.85) s.sides = { L: { w: s.w, r: int(1, 12), done: R() > 0.2 }, R: { w: s.w + pick([0, 5]), r: int(1, 12), done: R() > 0.2 } }
      if (R() > 0.9) s.rir = int(0, 3)
      return s
    }
    const entry = exId => {
      const e = { id: exId, target: { mode: 'reps', ...(exId === CURL ? { dbLoad: pick(['each', 'total']) } : {}) }, sets: Array.from({ length: int(1, 4) }, () => row(exId)) }
      if (exId === ROW && R() > 0.85) e.assisted = true
      if (R() > 0.9) { e.sets = R() > 0.5 ? [] : [{ done: true, r: 5 }]; e.topW = int(2, 30) * 5 } // legacy topW only
      else if (R() > 0.7) e.topW = int(2, 30) * 5 // a stale or matching topW beside loaded rows
      return e
    }
    return Array.from({ length: n }, (_, i) => {
      const d = new Date(Date.UTC(2026, 0, 1) + i * 86400000).toISOString().slice(0, 10)
      const entries = Array.from({ length: int(1, 4) }, () => entry(pick(EX)))
      return { id: 'w' + i, d, start: Date.parse(d + 'T10:00:00Z'), entries, prs: R() > 0.4 ? [...new Set(entries.map(e => e.id))].filter(() => R() > 0.3) : [] }
    })
  }
  const opts = { bands: B, unit: 'kg', formula: 'epley' }
  it('over varied histories, with and without a moved workout', () => {
    let judged = 0
    for (let seed = 1; seed <= 60; seed++) {
      const ws = history(seed, 40)
      const R = rng(seed * 7)
      const moved = R() > 0.3 ? ws[Math.floor(R() * ws.length)] : null
      const ids = EX.filter(() => R() > 0.3)
      const state = S0(ws)
      const want = rebuildByPrefix(ws, ids, moved, { state, ...opts })
      const got = rebuildPrHistory(ws, ids, moved, { state, ...opts })
      expect(got.map(w => w.prs), `seed ${seed}`).toEqual(want.map(w => w.prs))
      judged += want.filter((w, i) => w !== ws[i]).length
    }
    // The histories really move badges, so the comparison is not of two unchanged lists.
    expect(judged).toBeGreaterThan(50)
  })
  it('with the formula and unit read from the state when not given', () => {
    for (let seed = 100; seed <= 110; seed++) {
      const ws = history(seed, 30)
      const state = { ...S0(ws), oneRmFormula: 'brzycki', unit: 'lb' }
      expect(rebuildPrHistory(ws, EX, ws[5], { state, bands: B }).map(w => w.prs), `seed ${seed}`)
        .toEqual(rebuildByPrefix(ws, EX, ws[5], { state, bands: B }).map(w => w.prs))
    }
  })
})

// The history sheet's rep records per setup (task 5).
describe('setupRecordTable', () => {
  it('one row per setup, its best reps and when, newest-used first', () => {
    const S = S0([
      wo('a', '2026-10-01', [set(10, ['r']), set(12, ['r'])]),
      wo('b', '2026-10-05', [set(8, ['y'], { rig: { dbl: true } })]),
      wo('c', '2026-10-09', [set(11, ['r'])]),
    ])
    expect(setupRecordTable(S, ROW, { bands: B })).toEqual([
      { key: '1|b:rx1|S|-|-|-', label: 'Red', r: 12, d: '2026-10-01' },
      { key: '1|b:yx1|D|-|-|-', label: 'Yellow · doubled', r: 8, d: '2026-10-05' },
    ])
  })
  it('is empty without band sets', () => {
    expect(setupRecordTable(S0([wo('a', '2026-10-01', [set(10)])]), ROW, { bands: B })).toEqual([])
  })
  it('a tie keeps the day the best was first reached, whatever order the workouts are stored in', () => {
    const ws = [
      wo('a', '2026-10-01', [set(9, ['r'])]),
      wo('b', '2026-10-05', [set(12, ['r'])]),
      wo('c', '2026-10-09', [set(12, ['r'])]),
    ]
    const want = [{ key: '1|b:rx1|S|-|-|-', label: 'Red', r: 12, d: '2026-10-05' }]
    expect(setupRecordTable(S0(ws), ROW, { bands: B })).toEqual(want)
    expect(setupRecordTable(S0([...ws].reverse()), ROW, { bands: B })).toEqual(want)
  })
  it('newest-used first whatever the stored order', () => {
    const ws = [wo('a', '2026-10-01', [set(9, ['y'])]), wo('b', '2026-10-05', [set(9, ['r'])])]
    const keys = S => setupRecordTable(S, ROW, { bands: B }).map(x => x.key)
    expect(keys(S0(ws))).toEqual(['1|b:rx1|S|-|-|-', '1|b:yx1|S|-|-|-'])
    expect(keys(S0([...ws].reverse()))).toEqual(['1|b:rx1|S|-|-|-', '1|b:yx1|S|-|-|-'])
  })
  it('each side of a per-side row counts on its own key; partials and undone sets never count', () => {
    const row = { w: 20, r: 15, done: true, bands: ['r'], sides: { L: { w: 10, r: 9, done: true }, R: { w: 20, r: 6, done: true } } }
    const S = S0([wo('a', '2026-10-01', [row, set(14, ['r'], { w: 10, done: false }), set(5, ['r'], { w: 20, lp: 6 })])])
    expect(setupRecordTable(S, ROW, { bands: B })).toEqual([
      { key: '1|b:rx1|S|-|-|-|w10', label: 'Red', r: 9, d: '2026-10-01' },
      { key: '1|b:rx1|S|-|-|-|w20', label: 'Red', r: 6, d: '2026-10-01' },
    ])
  })
  it('leaves sets without a setup and other exercises out', () => {
    const S = S0([wo('a', '2026-10-01', [set(20, null, { w: 50 }), set(7, ['r'])]), wo('b', '2026-10-02', [set(30, ['r'])], BAND_PULLUP)])
    expect(setupRecordTable(S, ROW, { bands: B }).map(x => [x.key, x.r])).toEqual([['1|b:rx1|S|-|-|-', 7]])
  })
})

// Band setups PR 6: the bar is part of the key and of the load, read from the stored state handed
// in (H.bandGear), never from the known gear the app sets at boot.
describe('gear in the records (band setups PR 6)', () => {
  const GEAR = { bars: [{ id: 'lt', name: 'Light', kg: 1 }, { id: 'hv', name: 'Heavy', kg: 5 }], platforms: [], ropes: [] }
  const H = workouts => ({ ...S0(workouts), bands: B, bandGear: GEAR })
  const opts = { bands: B, unit: 'kg' }
  it('a heavier bar is a new setup and a heavier load: at finish, in History and in a rebuild alike', () => {
    const before = wo('a', '2026-10-01', [set(10, ['r'], { rig: { bar: 'lt' } })])
    const now = wo('b', '2026-10-02', [set(8, ['r'], { rig: { bar: 'hv' } })])
    const kinds = workoutRecordKinds(H([before]), now.entries, opts)[0][0]
    expect(kinds).toEqual(expect.arrayContaining(['setup', 'weight']))
    expect(savedWorkoutMarks(H([before, now]), now, opts)[0][0]).toEqual(kinds)
    expect(sessionPrs(H([before]), now.entries, opts).prs).toEqual([ROW])
    const moved = { ...now, prs: [] }
    const rebuilt = rebuildPrHistory([before, moved], [ROW], moved, { state: H([before, moved]), ...opts })
    expect(rebuilt[1].prs).toEqual([ROW])
  })
  it('without the stored gear the bar has no known weight, so no weight record', () => {
    const before = wo('a', '2026-10-01', [set(10, ['r'], { rig: { bar: 'lt' } })])
    const now = wo('b', '2026-10-02', [set(8, ['r'], { rig: { bar: 'hv' } })])
    expect(workoutRecordKinds(S0([before]), now.entries, opts)[0][0]).toEqual(['setup'])
    const moved = { ...now, prs: [] }
    expect(rebuildPrHistory([before, moved], [ROW], moved, { state: S0([before, moved]), ...opts })[1].prs).toEqual([])
  })
  it('the same bands with a deleted bar have no known load, so no weight record', () => {
    const before = wo('a', '2026-10-01', [set(10, ['r'], { rig: { bar: 'lt' } })])
    const now = wo('b', '2026-10-02', [set(8, ['r'], { rig: { bar: 'gone' } })])
    expect(workoutRecordKinds(H([before]), now.entries, opts)[0][0]).not.toContain('weight')
  })
  it('a new bandGear object is a new baseline', () => {
    const hist = H([wo('a', '2026-10-01', [set(10, ['r'], { rig: { bar: 'lt' } })])])
    const a = recordBaseline(hist, ROW, opts)
    expect(recordBaseline(hist, ROW, opts)).toBe(a)
    const b = recordBaseline({ ...hist, bandGear: { ...GEAR, bars: [{ id: 'lt', name: 'Light', kg: 3 }] } }, ROW, opts)
    expect([a.bandPts[0].band, b.bandPts[0].band]).toEqual([11, 13])
  })
  it('the setup table names the gear from the state it reads', () => {
    const S = H([wo('a', '2026-10-01', [set(10, ['r'], { rig: { bar: 'lt' } })])])
    expect(setupRecordTable(S, ROW, { bands: B }).map(x => x.label)).toEqual(['Red · Light'])
  })
})

// The badge rebuild over a long band history (whole-branch Codex round 2): every judged band set
// used to scan every earlier one and copy the baseline, 675 ms for 1,000 workouts and 2,165 ms for
// 2,000. A running aggregate per exercise and assistance keeps it one pass. The bound is generous
// (the linear pass takes about 95 ms here, the quadratic one took 460); the ratio catches a quadratic pass on a fast machine.
describe('the badge rebuild stays linear in the history', () => {
  const PULL = BAND_PULLUP
  const long = n => Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(2020, 0, 1) + i * 86400000).toISOString().slice(0, 10)
    const sets = ex => Array.from({ length: 3 }, (_, k) => ({ w: ((i + k) % 3) * 5, r: 5 + ((i * 7 + k) % 8), done: true, bands: [['r', 'y', 'u'][(i + k) % 3]], ...((i + k) % 4 === 0 ? { rig: { dbl: true } } : {}) }))
    return { id: 'w' + i, d, start: Date.parse(d + 'T10:00:00Z'), entries: [{ id: ROW, target: { mode: 'reps' }, sets: sets(ROW) }, { id: PULL, target: { mode: 'reps' }, sets: sets(PULL) }], prs: [ROW, PULL] }
  })
  const timed = n => {
    const ws = long(n)
    const opts = { state: S0(ws), bands: B, unit: 'kg', formula: 'epley' }
    let best = Infinity
    for (let k = 0; k < 3; k++) {
      const t0 = performance.now()
      rebuildPrHistory(ws, [ROW, PULL], null, opts)
      best = Math.min(best, performance.now() - t0)
    }
    return best
  }
  it('2,000 workouts of six band sets each', () => {
    const small = timed(500), big = timed(2000)
    expect(big).toBeLessThan(250)
    // Four times the history: about four times the time when linear, sixteen when quadratic.
    expect(big / Math.max(small, 1)).toBeLessThan(6.5)
  }, 60000)
})
