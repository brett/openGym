import { describe, expect, it } from 'vitest'
import { setupLastIndex, lastAtSetup, lastAtSetupText } from './setup-last.js'

const ROW = '1003'
const B = [{ id: 'r', name: 'Red', kg: 10 }, { id: 'y', name: 'Yellow', kg: 5 }]
const set = (r, bands, extra = {}) => ({ w: 0, r, done: true, ...(bands ? { bands } : {}), ...extra })
const wo = (id, d, entries, extra = {}) => ({ id, d, start: Date.parse(d + 'T10:00:00'), entries, ...extra })
const en = (sets, extra = {}) => ({ id: ROW, target: { mode: 'reps' }, sets, ...extra })
const H = workouts => ({ unit: 'kg', bands: B, workouts, bodyweight: [], exWeights: {} })
const cur = sets => en(sets.map(s => ({ ...s, done: false })))

describe('last time per setup', () => {
  it('same setup and set number, newest first, warm-ups not counted', () => {
    const h = H([
      wo('a', '2026-10-01', [en([set(10, ['r']), set(9, ['r'])])]),
      wo('b', '2026-10-03', [en([set(5, ['r'], { phase: 'warmup' }), set(12, ['y']), set(11, ['r'])])]),
    ])
    const e = cur([set(0, ['r']), set(0, ['r'])])
    expect(lastAtSetup(h, e, 0)).toEqual({ exact: true, value: { r: 10, lp: 0 } })
    expect(lastAtSetup(h, e, 1)).toEqual({ exact: true, value: { r: 11, lp: 0 } })
  })
  it('skips excluded sessions and reads the later of two entries in one workout', () => {
    const h = H([
      wo('a', '2026-10-01', [en([set(10, ['r'])]), en([set(13, ['r'])])]),
      wo('b', '2026-10-02', [en([set(20, ['r'])])], { excludeFromProgression: true }),
    ])
    expect(lastAtSetup(h, cur([set(0, ['r'])]), 0)).toEqual({ exact: true, value: { r: 13, lp: 0 } })
  })
  it('a set not done at that number does not count; partials come back with the reps', () => {
    const h = H([
      wo('a', '2026-10-01', [en([set(9, ['r'], { lp: 2 })])]),
      wo('b', '2026-10-02', [en([{ ...set(12, ['r']), done: false }])]),
    ])
    const last = lastAtSetup(h, cur([set(0, ['r'])]), 0)
    expect(last).toEqual({ exact: true, value: { r: 9, lp: 2 } })
    expect(lastAtSetupText(last)).toBe('9 +2')
  })
  it('per side: each side by its own weight, each from wherever it was last done', () => {
    const side = (L, R) => ({ w: Math.max(L.w, R.w), r: L.r + R.r, done: true, bands: ['r'], sides: { L: { done: true, ...L }, R: { done: true, ...R } } })
    const h = H([
      wo('a', '2026-10-01', [en([side({ w: 10, r: 8, lp: 2 }, { w: 0, r: 7 })])]),
      wo('b', '2026-10-02', [en([side({ w: 0, r: 6 }, { w: 0, r: 6 })])]),
    ])
    const now = en([{ w: 10, r: 0, bands: ['r'], sides: { L: { w: 10, r: 0 }, R: { w: 0, r: 0 } } }])
    const last = lastAtSetup(h, now, 0)
    expect(last).toEqual({ exact: true, value: { L: { r: 8, lp: 2, exact: true }, R: { r: 6, lp: 0, exact: true } } })
    expect(lastAtSetupText(last)).toBe('L 8 +2 / R 6')
  })
  it('a side with no match falls back on its own, with the fallback setup\'s label', () => {
    const side = (L, R) => ({ w: Math.max(L.w, R.w), r: L.r + R.r, done: true, bands: ['r'], sides: { L: { done: true, ...L }, R: { done: true, ...R } } })
    const h = H([wo('a', '2026-10-01', [en([side({ w: 10, r: 8 }, { w: 20, r: 7 })])])])
    const now = en([{ w: 30, r: 0, bands: ['r'], sides: { L: { w: 10, r: 0 }, R: { w: 30, r: 0 } } }])
    const last = lastAtSetup(h, now, 0)
    expect(last).toEqual({ exact: false, value: { L: { r: 8, lp: 0, exact: true }, R: { r: 7, lp: 0, exact: false } }, label: 'Red' })
    expect(lastAtSetupText(last)).toBe('L 8 / R 7 · Red')
  })
  it('the fallback\'s label names the gear from the history it reads (band setups PR 6)', () => {
    const h = { ...H([wo('a', '2026-10-01', [en([set(9, ['r'], { rig: { bar: 'lt' } })])])]), bandGear: { bars: [{ id: 'lt', name: 'Light', kg: 1 }] } }
    expect(lastAtSetup(h, cur([set(0, ['r'])]), 0)).toMatchObject({ exact: false, label: 'Red · Light' })
  })
  it('falls back to last session\'s set at that number, with its own setup', () => {
    const h = H([wo('a', '2026-10-01', [en([set(9, ['y'], { rig: { n: { y: 2 } } })])])])
    const last = lastAtSetup(h, cur([set(0, ['y'])]), 0)
    expect(last).toMatchObject({ exact: false, label: '2× Yellow' })
    expect(lastAtSetupText(last)).toBe('9 · 2× Yellow')
  })
  it('the fallback numbers last session\'s rows as the list does: a row left undone keeps its place', () => {
    const h = H([wo('a', '2026-10-01', [en([{ ...set(12, ['r']), done: false }, set(9, ['r'])])])])
    const now = cur([set(0, ['y']), set(0, ['y'])])
    expect(lastAtSetup(h, now, 0)).toBe(null)
    expect(lastAtSetupText(lastAtSetup(h, now, 1))).toBe('9 · Red')
  })
  it('a per-side fallback reads only the sides that were done', () => {
    const half = { w: 0, r: 8, done: false, bands: ['y'], sides: { L: { w: 0, r: 8, done: true }, R: { w: 0, r: 6 } } }
    const h = H([wo('a', '2026-10-01', [en([set(10, ['y']), half])])])
    const open = { w: 0, r: 0, bands: ['r'], sides: { L: { w: 0, r: 0 }, R: { w: 0, r: 0 } } }
    const last = lastAtSetup(h, en([open, open]), 1)
    expect(last).toEqual({ exact: false, value: { L: { r: 8, lp: 0, exact: false }, R: null }, label: 'Yellow' })
    expect(lastAtSetupText(last)).toBe('L 8 / R – · Yellow')
  })
  it('the fallback session counts a set with one side done: its reps, not an older session\'s', () => {
    // Latest session: L 12 done, R not; the row is not done. An older one: L 8 / R 8, both done.
    const half = { w: 0, r: 12, done: false, bands: ['y'], sides: { L: { w: 0, r: 12, done: true }, R: { w: 0, r: 0 } } }
    const both = { w: 0, r: 16, done: true, bands: ['y'], sides: { L: { w: 0, r: 8, done: true }, R: { w: 0, r: 8, done: true } } }
    const older = wo('a', '2026-10-01', [en([both])])
    const latest = wo('b', '2026-10-03', [en([half])])
    const open = { w: 0, r: 0, bands: ['r'], sides: { L: { w: 0, r: 0 }, R: { w: 0, r: 0 } } }
    for (const h of [H([older, latest]), H([latest])]) {
      const last = lastAtSetup(h, en([open]), 0)
      expect(last).toEqual({ exact: false, value: { L: { r: 12, lp: 0, exact: false }, R: null }, label: 'Yellow' })
      expect(lastAtSetupText(last)).toBe('L 12 / R – · Yellow')
      // A whole-row set falls back to the same row, its undone side shown as a dash.
      const whole = lastAtSetup(h, cur([set(0, ['r'])]), 0)
      expect(whole).toMatchObject({ exact: false, set: half, label: 'Yellow' })
      expect(lastAtSetupText(whole)).toBe('L 12 / R – · Yellow')
    }
  })
  it('the fallback session still skips one with no side done, and excluded ones', () => {
    const none = { w: 0, r: 0, done: false, bands: ['y'], sides: { L: { w: 0, r: 5 }, R: { w: 0, r: 5 } } }
    const half = r => ({ w: 0, r, done: false, bands: ['y'], sides: { L: { w: 0, r, done: true }, R: { w: 0, r: 0 } } })
    const h = H([
      wo('a', '2026-10-01', [en([half(7)])]),
      wo('b', '2026-10-02', [en([half(20)])], { excludeFromProgression: true }),
      wo('c', '2026-10-03', [en([none])]),
    ])
    expect(lastAtSetupText(lastAtSetup(h, cur([set(0, ['r'])]), 0))).toBe('L 7 / R – · Yellow')
  })
  it('the fallback session is the routine\'s own first, a half-done one included', () => {
    const half = r => ({ w: 0, r, done: false, bands: ['y'], sides: { L: { w: 0, r, done: true }, R: { w: 0, r: 0 } } })
    const h = H([
      wo('a', '2026-10-01', [en([half(9)], { rid: 'A' })]),
      wo('b', '2026-10-02', [en([set(15, ['y'])], { rid: 'B' })]),
    ])
    const now = { ...cur([set(0, ['r'])]), rid: 'A' }
    expect(lastAtSetupText(lastAtSetup(h, now, 0))).toBe('L 9 / R – · Yellow')
    expect(lastAtSetupText(lastAtSetup({ ...h, lastFrom: 'any' }, now, 0))).toBe('15 · Yellow')
  })
  it('a changed setup reads its own line at once', () => {
    const h = H([wo('a', '2026-10-01', [en([set(10, ['r']), set(7, ['y'])])])])
    expect(lastAtSetup(h, cur([set(0, ['y'])]), 0)).toMatchObject({ exact: false })
    expect(lastAtSetup(h, cur([set(0, ['r'])]), 0)).toEqual({ exact: true, value: { r: 10, lp: 0 } })
  })
  it('builds one index per history array', () => {
    const h = H([wo('a', '2026-10-01', [en([set(10, ['r'])])])])
    expect(setupLastIndex(h, ROW)).toBe(setupLastIndex({ ...h }, ROW))
  })
  it('nothing for a set without a setup, or with no history', () => {
    expect(lastAtSetup(H([]), cur([set(0, ['r'])]), 0)).toBe(null)
    expect(lastAtSetup(H([wo('a', '2026-10-01', [en([set(10)])])]), cur([set(0)]), 0)).toBe(null)
  })
})
