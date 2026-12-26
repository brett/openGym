// Band setups PR 4 through a planned session start (session-start.js buildPlannedEntry, the builder
// the live start, "log a past workout" and MCP preview_session share): each work row opens with
// last session's whole setup, each band once.
import { describe, expect, it } from 'vitest'
import { buildPlannedEntry } from './session-start.js'
import { isWarmupRow } from './workout-model.ts'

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
