// Settings → Workout → Partial reps: Off is the app's own rule, full reps only; Fold or Keep open
// (whatever Effort per set says) and every number that says "volume" adds each lengthened partial at
// PARTIAL_REP_WEIGHT of a rep at the set's weight. The saved `vol` never changes, so the
// setting can go back and forth without touching history.
import { describe, expect, it } from 'vitest'
import { workoutVolume, sessionVolume, lifetimeVolume, countsPartials, partialsModeOf, PARTIALS_MODES } from './history.ts'
import { completedVolumeOf, partialVolumeOf, PARTIAL_REP_WEIGHT } from './workout-model.ts'
import { workoutText } from './workout-text.js'
import { workoutCardModel } from './workout-card.js'

const BENCH = '0025'
// 10 x 100 kg = 1000; the second set, 8 x 100 = 800, has 3 partials (no F, no rating), worth
// 3 x 100 x PARTIAL_REP_WEIGHT on top when the profile counts them.
const EXTRA = 3 * 100 * PARTIAL_REP_WEIGHT
const session = (d, extra = {}) => ({
  id: d, d, name: 'Push', start: Date.parse(d + 'T10:00:00'), end: Date.parse(d + 'T11:00:00'),
  entries: [{ id: BENCH, sets: [{ w: 100, r: 10, done: true }, { w: 100, r: 8, done: true, lp: 3 }] }],
  vol: 1800, prs: [], ...extra,
})
const profile = (on, workouts = [session('2026-10-01'), session('2026-10-08')]) =>
  ({ unit: 'kg', effort: 'none', partials: on ? 'fold' : 'off', workouts, bodyweight: [], routines: [], exWeights: {} })

describe('the partials in a set\'s volume', () => {
  it('a partial rep is half a rep, HarambeFit\'s rule', () => {
    expect(PARTIAL_REP_WEIGHT).toBe(0.5)
    expect(partialVolumeOf({ w: 100, r: 8, done: true, lp: 3 })).toBe(150)
  })

  it('PARTIAL_REP_WEIGHT of a rep at the set\'s weight, only when asked', () => {
    const set = { w: 100, r: 8, done: true, failure: true, lp: 3 }
    expect(partialVolumeOf(set)).toBeCloseTo(EXTRA, 10)
    expect(completedVolumeOf(set)).toBe(800)
    expect(completedVolumeOf(set, { partials: true })).toBeCloseTo(800 + EXTRA, 10)
  })

  it('nothing for a set that is not done, a warm-up, or a per-side set without side partials', () => {
    expect(partialVolumeOf({ w: 100, r: 8, failure: true, lp: 3 })).toBe(0)
    expect(partialVolumeOf({ w: 100, r: 8, done: true, phase: 'warmup', lp: 3 })).toBe(0)
    expect(completedVolumeOf({ done: true, sides: { L: { w: 10, r: 5, done: true }, R: { w: 10, r: 5, done: true } } }, { partials: true })).toBe(100)
  })

  it('counts them on any done work set: unrated, rated short of failure, or marked F alike', () => {
    for (const extra of [{}, { rir: 2 }, { rpe: 7 }, { failure: true }, { rir: 0 }]) {
      expect(partialVolumeOf({ w: 50, r: 10, done: true, lp: 5, ...extra })).toBeCloseTo(5 * 50 * PARTIAL_REP_WEIGHT, 10)
    }
  })
})

describe('workoutVolume and the partials switch', () => {
  it('leaves partials out unless asked', () => {
    const w = session('2026-10-01')
    expect(workoutVolume(w)).toBe(1800)
    expect(workoutVolume(w, { partials: true })).toBeCloseTo(1800 + EXTRA, 10)
  })

  it('reads the profile: off unless Partial reps is Fold or Keep open, and the saved vol never changes', () => {
    expect(countsPartials({})).toBe(false)
    expect(countsPartials({ effort: 'rir', partials: 'fold' })).toBe(true)
    expect(countsPartials({ effort: 'rpe', partials: 'open' })).toBe(true)
    expect(sessionVolume(session('2026-10-01'), profile(false))).toBe(1800)
    expect(sessionVolume(session('2026-10-01'), profile(true))).toBeCloseTo(1800 + EXTRA, 10)
    expect(session('2026-10-01').vol).toBe(1800)
  })

  it('needs no effort scale: Effort per set Off leaves the choice as it is', () => {
    expect(partialsModeOf({ effort: 'none', partials: 'open' })).toBe('open')
    expect(partialsModeOf({ effort: 'none', partials: 'fold' })).toBe('fold')
    expect(countsPartials({ effort: 'none', partials: 'fold' })).toBe(true)
    expect(sessionVolume(session('2026-10-01'), { ...profile(true), effort: 'none' })).toBeCloseTo(1800 + EXTRA, 10)
    expect(partialsModeOf({ effort: 'rir', partials: 'open' })).toBe('open')
  })

  it('an absent or unknown choice reads as Off', () => {
    for (const partials of [undefined, null, '', 'on', true, 'OPEN']) {
      expect(partialsModeOf({ effort: 'rir', partials })).toBe('off')
    }
    expect(PARTIALS_MODES).toEqual(['off', 'fold', 'open'])
  })

  it('counts both bells of a dumbbell entry, like the full reps', () => {
    const w = { entries: [{ id: BENCH, dbLoad: 'each', sets: [{ w: 20, r: 10, done: true, lp: 5 }] }] }
    expect(workoutVolume(w, { partials: true })).toBeGreaterThanOrEqual(workoutVolume(w) + 5 * 20 * PARTIAL_REP_WEIGHT)
  })

  it('adds up a lifetime the same way', () => {
    expect(lifetimeVolume(profile(false))).toBe(3600)
    expect(lifetimeVolume(profile(true))).toBeCloseTo(3600 + 2 * EXTRA, 10)
  })
})

describe('every reader follows it', () => {
  it('"Copy as text" and the share card', () => {
    const w = session('2026-10-01')
    const text = (partials) => workoutText(w, { unit: 'kg', nameOf: () => 'Bench', partials })
    expect(text(false)).not.toBe(text(true))
    const volume = partials => workoutCardModel(w, { unit: 'kg', nameOf: () => 'Bench', partials }).stats.find(s => s.label.toLowerCase().includes('vol')).value
    expect(volume(false)).not.toBe(volume(true))
  })
})
