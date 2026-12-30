// Band setups PR 4 through a planned session start (session-start.js buildPlannedEntry, the builder
// the live start, "log a past workout" and MCP preview_session share): each work row opens with
// last session's whole setup, each band once.
import { describe, expect, it } from 'vitest'
import { buildPlannedEntry } from './session-start.js'
import { applyPrescription } from './progression.ts'
import { isWarmupRow, makeSideSet } from './workout-model.ts'

const BANDS = [{ id: 'y', name: 'Yellow', color: '#f2c94c', kg: 5 }, { id: 'r', name: 'Red', color: '#eb5757', kg: 10 }]
const BAND_EX = '0005' // band alternate biceps curl: its equipment is a band
// A routine with one exercise and last session's sets of it. Each test's last sets fall short of
// the reps, so the bands do not climb.
function stateWith(cfg, sets) {
  const routine = { id: 'A', name: 'A', ex: [cfg] }
  return {
    routine,
    S: {
      unit: 'kg', bands: BANDS, exWeights: {}, routines: [routine], week: {}, dayPlan: {},
      workouts: [{ id: 'w1', d: '2026-12-01', routineIds: ['A'], entries: [{ id: BAND_EX, rid: 'A', target: { ...cfg }, sets }] }],
    },
  }
}
const work = entry => entry.sets.filter(s => !isWarmupRow(s))

describe('a planned session seeds the whole setup (band setups PR 4)', () => {
  it('opens each work row with last session\'s setup at its index, each band once', () => {
    const cfg = { id: BAND_EX, mode: 'reps', sets: 2, reps: 8, weight: 0 }
    const { S, routine } = stateWith(cfg, [
      { w: 0, r: 5, done: true, bands: ['y'], rig: { n: { y: 2 }, dbl: true, bar: 'cyberbar' } },
      { w: 0, r: 5, done: true, bands: ['r'] },
    ])
    const rows = work(buildPlannedEntry(S, cfg, routine))
    expect(rows.map(s => [s.bands, s.rig])).toEqual([[['y'], { dbl: true, bar: 'cyberbar' }], [['r'], undefined]])
  })
})

// Planned set shaping runs after seeding (applyIntensifierPlan): a rest-pause exercise is rebuilt as
// one work row, which used to come out with no bands (Codex, spec round 8).
describe('a planned rest-pause band exercise keeps its seeded setup (band setups PR 4)', () => {
  const restPause = (extra = {}) => ({ id: BAND_EX, mode: 'reps', sets: 3, reps: 8, weight: 0, intensifier: { type: 'restpause', totalReps: 8, restSec: 15 }, ...extra })
  it('plain: the one rest-pause work row has last session\'s doubled band', () => {
    const cfg = restPause()
    const { S, routine } = stateWith(cfg, [{ w: 0, r: 5, done: true, bands: ['y'], rig: { dbl: true } }])
    const rows = work(buildPlannedEntry(S, cfg, routine))
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ type: 'restpause', act: true, bands: ['y'], rig: { dbl: true } })
  })
  it('per side: the row keeps the doubled band, its sides the rest-pause shape', () => {
    const cfg = restPause({ side: true })
    const { S, routine } = stateWith(cfg, [{ w: 0, r: 5, done: true, bands: ['y'], rig: { dbl: true }, sides: { L: { w: 0, r: 3, done: true }, R: { w: 0, r: 2, done: true } } }])
    const rows = work(buildPlannedEntry(S, cfg, routine))
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ bands: ['y'], rig: { dbl: true } })
    expect(rows[0].sides.L).toMatchObject({ type: 'restpause', act: true })
    expect(rows[0].sides.R).toMatchObject({ type: 'restpause', act: true })
  })
  it('a rest-pause lift without bands is rebuilt as it always was', () => {
    const cfg = { id: '0025', mode: 'reps', sets: 3, reps: 8, weight: 60, intensifier: { type: 'restpause', totalReps: 8, restSec: 15 } }
    const routine = { id: 'A', name: 'A', ex: [cfg] }
    const rows = work(buildPlannedEntry({ unit: 'kg', exWeights: {}, routines: [routine], week: {}, dayPlan: {}, workouts: [] }, cfg, routine))
    expect(rows).toHaveLength(1)
    expect('bands' in rows[0]).toBe(false)
    expect('rig' in rows[0]).toBe(false)
  })
})

describe('a per-side row a policy adds keeps the setup (band setups PR 4)', () => {
  it('takes the setup of the row it copies, as a plain row does', () => {
    const seed = { ...makeSideSet({ w: 0, r: 16 }), bands: ['y'], rig: { dbl: true } }
    const side = applyPrescription([seed], { kind: 'up', sets: 2, reps: 16, weight: 0 }, 2.5, 0, false)
    expect(side.map(s => [s.bands, s.rig])).toEqual([[['y'], { dbl: true }], [['y'], { dbl: true }]])
    const plain = applyPrescription([{ w: 0, r: 10, done: false, bands: ['y'], rig: { dbl: true } }], { kind: 'up', sets: 2, reps: 10, weight: 0 }, 2.5, 0, false)
    expect(plain.map(s => [s.bands, s.rig])).toEqual([[['y'], { dbl: true }], [['y'], { dbl: true }]])
  })
})

describe('a bar-only setup seeds (band setups PR 6)', () => {
  it('a row that had a bar and no bands starts with that bar', () => {
    const cfg = { id: BAND_EX, mode: 'reps', sets: 2, reps: 8, weight: 0 }
    const { S, routine } = stateWith(cfg, [
      { w: 0, r: 5, done: true, rig: { bar: 'cb', plat: 'cp' } },
      { w: 0, r: 5, done: true, bands: ['r'], rig: { bar: 'cb' } },
    ])
    const rows = work(buildPlannedEntry(S, cfg, routine))
    expect(rows.map(s => [s.bands, s.rig])).toEqual([[undefined, { bar: 'cb', plat: 'cp' }], [['r'], { bar: 'cb' }]])
  })
})

describe('a plan slot\'s rig seeds a session (band setups PR 6)', () => {
  it('the slot\'s doubling and gear go on each row with the plan\'s bands', () => {
    const cfg = { id: BAND_EX, mode: 'reps', sets: 2, reps: 8, weight: 0, bands: ['r'], rig: { dbl: true, bar: 'cb' } }
    const { S, routine } = stateWith(cfg, [])
    S.workouts = []
    expect(work(buildPlannedEntry(S, cfg, routine)).map(s => [s.bands, s.rig])).toEqual([[['r'], { dbl: true, bar: 'cb' }], [['r'], { dbl: true, bar: 'cb' }]])
  })
  it('a slot without a rig takes the default gear; last session wins over both', () => {
    const cfg = { id: BAND_EX, mode: 'reps', sets: 1, reps: 8, weight: 0, bands: ['r'] }
    const { S, routine } = stateWith(cfg, [])
    S.workouts = []
    S.bandGear = { bars: [{ id: 'cb', name: 'CyberBar', kg: 4.99 }], dflt: { bar: 'cb' } }
    expect(work(buildPlannedEntry(S, cfg, routine))[0].rig).toEqual({ bar: 'cb' })
    const again = stateWith(cfg, [{ w: 0, r: 5, done: true, bands: ['y'] }])
    again.S.bandGear = S.bandGear
    expect(work(buildPlannedEntry(again.S, cfg, again.routine))[0].rig).toBeUndefined()
    // A slot's bar, platform or rope that it does not name is the default (each picker starts from
    // bandGear.dflt), whatever else its rig holds; an emptied rig ({}) names none.
    const ridged = { ...cfg, rig: { sp: 2 } }
    const third = stateWith(ridged, [])
    third.S.workouts = []
    third.S.bandGear = S.bandGear
    expect(work(buildPlannedEntry(third.S, ridged, third.routine))[0].rig).toEqual({ bar: 'cb', sp: 2 })
    const emptied = { ...cfg, rig: {} }
    const fourth = stateWith(emptied, [])
    fourth.S.workouts = []
    fourth.S.bandGear = S.bandGear
    expect(work(buildPlannedEntry(fourth.S, emptied, fourth.routine))[0].rig).toEqual({ bar: 'cb' })
  })
  // Codex (band setups PR 5 + 6): a default bar cleared to None on the slot came back on every
  // session, since an emptied slot rig read as never set.
  it('a slot\'s None keeps the default away, and only that one', () => {
    const cfg = { id: BAND_EX, mode: 'reps', sets: 2, reps: 8, weight: 0, bands: ['r'], rig: { bar: false } }
    const { S, routine } = stateWith(cfg, [])
    S.workouts = []
    S.bandGear = { bars: [{ id: 'cb', name: 'CyberBar', kg: 4.99 }], ropes: [{ id: 'bk', name: 'Black' }], dflt: { bar: 'cb', rope: 'bk' } }
    const rows = work(buildPlannedEntry(S, cfg, routine))
    expect(rows.map(s => [s.bands, s.rig])).toEqual([[['r'], { rope: 'bk' }], [['r'], { rope: 'bk' }]])
    const none = { ...cfg, rig: { bar: false, rope: false } }
    const again = stateWith(none, [])
    again.S.workouts = []
    again.S.bandGear = S.bandGear
    expect(work(buildPlannedEntry(again.S, none, again.routine)).map(s => [s.bands, 'rig' in s])).toEqual([[['r'], false], [['r'], false]])
  })
  it('a gear-only slot seeds its gear with no bands', () => {
    const cfg = { id: BAND_EX, mode: 'reps', sets: 1, reps: 8, weight: 0, rig: { bar: 'cb', dbl: true } }
    const { S, routine } = stateWith(cfg, [])
    S.workouts = []
    const row = work(buildPlannedEntry(S, cfg, routine))[0]
    expect([row.bands, row.rig]).toEqual([undefined, { bar: 'cb' }])
  })
})
