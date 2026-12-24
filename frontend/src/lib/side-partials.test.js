import { describe, it, expect } from 'vitest'
import { makeSideSet, setSideField, setSidePartials, sidePartialsOf, partialsTotalOf, completedVolumeOf, partialSetsOf, partialLoadOf, addDrop } from './workout-model.ts'
import { setLabel } from './history.ts'
import { workoutRows, WORKOUT_COLUMNS } from './export-csv.js'
import { todayForCoach } from './coach-context.js'

// A unilateral row, both sides done at 10 reps each: not taken to failure and not rated, since
// partials need neither.
const failed = () => {
  let row = makeSideSet({ w: 20, r: 20, done: false })
  row = setSideField(row, 'L', 'done', true)
  row = setSideField(row, 'R', 'done', true)
  return row
}

describe('per-side partials', () => {
  it('counts each side at its own load and partial count', () => {
    let row = failed()
    row = setSideField(row, 'R', 'w', 10)
    row = setSidePartials(row, 'L', 2)
    row = setSidePartials(row, 'R', 5)
    expect(sidePartialsOf(row, 'L')).toBe(2)
    expect(sidePartialsOf(row, 'R')).toBe(5)
    expect(partialsTotalOf(row)).toBe(7)
    // 20 x 10 + 10 x 10 = 300 full reps; partials 20 x 2 x 0.5 + 10 x 5 x 0.5 = 45, half a rep each
    expect(completedVolumeOf(row, { partials: true })).toBeCloseTo(345)
    expect(completedVolumeOf(row)).toBeCloseTo(300)
  })

  it('adds the side partials to the recovery extra sets, capped at one', () => {
    const row = failed()
    const withLp = setSidePartials(setSidePartials(row, 'L', 4), 'R', 4)
    expect(partialSetsOf(withLp)).toBeCloseTo(Math.min(1, (8 * 0.5) / 20))
  })

  it('keeps a side\'s partials whatever that side is rated', () => {
    let row = setSidePartials(failed(), 'L', 3)
    row = setSideField(row, 'L', 'rir', 2)
    expect(sidePartialsOf(row, 'L')).toBe(3)
    expect(partialsTotalOf(row)).toBe(3)
    row = setSideField(row, 'L', 'rpe', 7)
    expect(sidePartialsOf(row, 'L')).toBe(3)
  })

  it('a warm-up side set counts none, whatever it carries', () => {
    const row = { ...failed(), phase: 'warmup', sides: { L: { w: 20, r: 10, done: true, lp: 3 }, R: { w: 20, r: 10, done: true, lp: 1 } } }
    expect(sidePartialsOf(row, 'L')).toBe(0)
    expect(partialsTotalOf(row)).toBe(0)
    expect(setLabel('x', row, { mode: 'reps' })).not.toMatch(/\+[13]/)
  })

  it('counts a straight set\'s partials at the last drop\'s weight', () => {
    const row = addDrop({ w: 40, r: 8, done: true, failure: true, lp: 4 }, { w: 30, r: 6 })
    expect(partialLoadOf(row)).toBe(30)
    expect(completedVolumeOf(row, { partials: true })).toBeCloseTo(40 * 8 + 30 * 6 + 30 * 4 * 0.5)
  })

  it('shows a side\'s partials in the history label beside that side\'s reps, with no F', () => {
    let row = setSidePartials(failed(), 'L', 2)
    row = setSidePartials(row, 'R', 1)
    row = setSideField(row, 'L', 'rir', 2)
    const label = setLabel('x', row, { mode: 'reps' })
    expect(label).toBe('L 20×10 +2 (RIR 2) · R 20×10 +1')
    expect(label).not.toMatch(/F/)
  })

  it('a straight set reads its partials beside its reps, before any F, and a warm-up none', () => {
    expect(setLabel('x', { w: 100, r: 8, done: true, lp: 3 }, { mode: 'reps' })).toBe('100×8 +3')
    expect(setLabel('x', { w: 100, r: 8, done: true, lp: 3, failure: true }, { mode: 'reps' })).toBe('100×8 +3 F')
    expect(setLabel('x', { w: 100, r: 8, done: true, lp: 3, rir: 2 }, { mode: 'reps' })).toBe('100×8 +3 (RIR 2)')
    expect(setLabel('x', { w: 100, r: 8, done: true, failure: true }, { mode: 'reps' })).toBe('100×8 F')
    expect(setLabel('x', { w: 40, r: 8, done: true, lp: 3, phase: 'warmup' }, { mode: 'reps' })).toBe('40×8')
  })

  it('writes each side\'s partials on its own CSV row', () => {
    const row = setSidePartials(failed(), 'L', 2)
    const S = { workouts: [{ d: '2026-10-29', start: 0, entries: [{ id: 'x', sets: [row] }] }] }
    const rows = workoutRows(S)
    const lpCol = WORKOUT_COLUMNS.indexOf('partials')
    const left = rows.find(r => r.includes('L'))
    expect(left[lpCol]).toBe('2')
    expect(rows.find(r => r.includes('R'))[lpCol]).toBe('')
  })

  it('hands the Coach each side\'s partials in the running session', () => {
    const row = setSidePartials(failed(), 'L', 2)
    const out = todayForCoach({ active: { entries: [{ id: 'x', sets: [row] }] } })
    expect(out.entries[0].sets[0].sides.L.lp).toBe(2)
    expect(out.entries[0].sets[0].sides.R.lp).toBeUndefined()
  })

  it('hands the Coach every work set\'s partials, rated or not, and no warm-up\'s', () => {
    const side = { ...failed(), sides: { L: { w: 20, r: 10, done: true, rir: 2, lp: 3 }, R: { w: 20, r: 10, done: true, lp: 2 } } }
    const sets = [
      { w: 20, r: 10, done: true, rir: 2, lp: 4 },
      { w: 10, r: 10, done: true, phase: 'warmup', lp: 4 },
      { w: 20, r: 10, done: true, lp: 4 },
      side,
    ]
    const out = todayForCoach({ active: { entries: [{ id: 'x', sets }] } }).entries[0].sets
    expect(out[0].lp).toBe(4)
    expect(out[0].failure).toBeUndefined()
    expect(out[1].lp).toBeUndefined()
    expect(out[2].lp).toBe(4)
    expect(out[3].sides.L.lp).toBe(3)
    expect(out[3].sides.R.lp).toBe(2)
  })
})
