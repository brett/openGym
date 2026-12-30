// The finish summary's arrow and the live set arrow read a band set the same way (band setups
// PR 6): the setup's load (bands, doubling, bar, a recorded force) on top of the added weight,
// more band is less on a band that helps, and no arrow across a change of assistance. Each pair
// below is one set last time and one set today, run through both, which must agree.
import { describe, expect, test } from 'vitest'
import { finishCompare } from './finish-compare.js'
import { setTrendsFor } from './set-trend.js'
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
