// A set's bands count toward the set-trend arrows and the volume (.cognative on Discord) when every
// band on it has a resistance; a band without one leaves the set exactly as it always was. Bands
// on an assisted exercise help. Records are not touched by this (lib/bands.js bandRank as before).
import { describe, expect, test } from 'vitest'
import { setBandLoad, bandLoadUnknown, bandsHelp, effectiveAssist } from './bands.js'
import { setTrendsFor, trendGlyph, trendLabel } from './set-trend.js'
import { workoutVolume, sessionVolume, lifetimeVolume, bandCountOf, lastEntryFor } from './history.ts'
import { cleanGear } from './band-gear.ts'

const BANDS = [
  { id: 'b-yellow', name: 'Yellow', color: '#f2c94c', kg: 5 },
  { id: 'b-red', name: 'Red', color: '#eb5757', kg: 10 },
  { id: 'b-blue', name: 'Blue', color: '#2f80ed', kg: 20 },
  { id: 'b-mystery', name: 'Mystery', color: '#333333' },
]
const ROW = 'custom-band-row' // not in the catalogue: a plain resisted band exercise
const BAND_PULLUP = '0970' // band assisted pull-up: band equipment, not a machine
const ASSISTED_PULLUP = '0017' // assistance machine
const PULLUP = '0652'
const BENCH = '0025'

const set = (w, r, bands, extra = {}) => ({ w, r, done: true, ...(bands ? { bands } : {}), ...extra })
const trends = (id, cur, prev, opts = {}) =>
  setTrendsFor({ id, target: { mode: 'reps' }, sets: cur }, { sets: prev, target: { mode: 'reps' } }, { bands: BANDS, ...opts })

describe('setBandLoad', () => {
  test('sums the bands when every one has a resistance, in the unit asked', () => {
    expect(setBandLoad(set(0, 10, ['b-red', 'b-yellow']), 'kg', BANDS)).toBe(15)
    expect(setBandLoad(set(0, 10, ['b-red']), 'lb', BANDS)).toBe(22.05)
  })
  test('null for a plain set or when any band has no resistance', () => {
    expect(setBandLoad(set(60, 5), 'kg', BANDS)).toBe(null)
    expect(setBandLoad(set(0, 10, ['b-red', 'b-mystery']), 'kg', BANDS)).toBe(null)
    expect(bandLoadUnknown(set(0, 10, ['b-red', 'b-mystery']), BANDS)).toBe(true)
    expect(bandLoadUnknown(set(0, 10, ['b-red']), BANDS)).toBe(false)
    expect(bandLoadUnknown(set(60, 5), BANDS)).toBe(false)
  })
  test('bands help on an assisted machine and on an exercise named assisted', () => {
    expect(bandsHelp(ASSISTED_PULLUP)).toBe(true)
    expect(bandsHelp({ id: BAND_PULLUP, target: {} })).toBe(true)
    expect(bandsHelp(PULLUP)).toBe(false)
    expect(bandsHelp({ id: ROW, target: {} })).toBe(false)
  })
})

describe('set-trend arrows with bands', () => {
  test('a heavier band for fewer reps is up, not down', () => {
    // Blue 20 × 8 (e1RM about 25) against red 10 × 12 (about 14)
    const out = trends(ROW, [set(0, 8, ['b-blue'])], [set(0, 12, ['b-red'])])
    expect(out[0]).toMatchObject({ dir: 1, by: 'e1rm' })
  })
  test('a heavier band for the same reps says how much more', () => {
    const [tr] = trends(ROW, [set(0, 10, ['b-blue'])], [set(0, 10, ['b-red'])])
    expect(tr).toMatchObject({ dir: 1, by: 'w', delta: 10 })
    expect(trendLabel(tr, 'kg')).toBe('10 kg more than last time')
  })
  test('added weight and bands count together', () => {
    // 5 + red 10 = 15 against 10 + yellow 5 = 15: the same
    expect(trends(ROW, [set(5, 10, ['b-red'])], [set(10, 10, ['b-yellow'])])[0]).toMatchObject({ dir: 0 })
  })
  test('one band without a resistance leaves both sets as they always were', () => {
    // Only the added weight (0 against 0) counts, so fewer reps is down, as before.
    expect(trends(ROW, [set(0, 8, ['b-blue', 'b-mystery'])], [set(0, 12, ['b-red'])])[0]).toMatchObject({ dir: -1, by: 'r' })
    expect(trends(ROW, [set(0, 8, ['b-blue'])], [set(0, 12, ['b-mystery'])])[0]).toMatchObject({ dir: -1, by: 'r' })
  })
  test('in lb the band load is converted to the unit the sets are in', () => {
    const [tr] = trends(ROW, [set(0, 10, ['b-blue'])], [set(0, 10, ['b-red'])], { unit: 'lb' })
    expect(tr.delta).toBeCloseTo(22.05, 1)
  })
  test('on a band assisted pull-up a heavier band is more help, so it is down', () => {
    const [tr] = trends(BAND_PULLUP, [set(0, 8, ['b-blue'])], [set(0, 8, ['b-red'])])
    expect(tr).toMatchObject({ dir: -1, by: 'w', delta: 10 })
    expect(trendLabel(tr, 'kg')).toBe('10 kg more help than last time')
    expect(trends(BAND_PULLUP, [set(0, 8, ['b-yellow'])], [set(0, 8, ['b-red'])])[0]).toMatchObject({ dir: 1 })
  })
  test('on an assistance machine the bands add to the help', () => {
    // 20 machine + yellow 5 = 25 help against 30 machine: less help, up
    expect(trends(ASSISTED_PULLUP, [set(20, 8, ['b-yellow'])], [set(30, 8)])[0]).toMatchObject({ dir: 1, delta: -5 })
  })
  test('sets without bands are unchanged', () => {
    expect(trends(BENCH, [set(80, 6)], [set(75, 8)])[0]).toMatchObject({ dir: 1, by: 'e1rm' })
    expect(trends(BENCH, [set(75, 6)], [set(75, 8)])[0]).toMatchObject({ dir: -1, by: 'r' })
    expect(trends(ASSISTED_PULLUP, [set(30, 8)], [set(25, 8)])[0]).toMatchObject({ dir: -1, by: 'w' })
  })
})

describe('volume with bands', () => {
  const session = (entries, extra = {}) => ({ id: 'w1', d: '2026-12-01', start: Date.parse('2026-12-01T10:00:00'), end: Date.parse('2026-12-01T11:00:00'), entries, vol: 0, ...extra })
  const profile = (workouts, extra = {}) => ({ unit: 'kg', bands: BANDS, workouts, bodyweight: [], routines: [], exWeights: {}, ...extra })

  test('a set counts its bands once every one has a resistance, and not otherwise', () => {
    const w = session([{ id: ROW, target: { mode: 'reps' }, sets: [set(0, 10, ['b-red', 'b-yellow']), set(5, 10, ['b-blue']), set(0, 10, ['b-red', 'b-mystery'])] }])
    // 15 × 10 + (5 + 20) × 10 + 0
    expect(sessionVolume(w, profile([w]))).toBe(400)
    expect(workoutVolume(w, { bands: { list: BANDS, unit: 'kg' } })).toBe(400)
  })
  test('the saved volume and a profile with no bands count as before', () => {
    const w = session([{ id: ROW, target: { mode: 'reps' }, sets: [set(5, 10, ['b-blue'])] }])
    expect(workoutVolume(w)).toBe(50)
    expect(sessionVolume(w, profile([w], { bands: [] }))).toBe(50)
    expect(bandCountOf({ bands: [] })).toMatchObject({ list: [], unit: 'kg' })
  })
  test('with no profile bands, a current recorded force still counts at its midpoint (band setups PR 5)', () => {
    const force = { lo: 10, hi: 30, src: 'harambefit', fp: '1|b:b-mysteryx1|S|-|-|-' }
    const w = session([{ id: ROW, target: { mode: 'reps' }, sets: [set(0, 10, ['b-mystery'], { force }), set(5, 10)] }])
    expect(sessionVolume(w, profile([w], { bands: [] }))).toBe(250)
  })
  test('warm-ups and sets not done stay out', () => {
    const w = session([{ id: ROW, target: { mode: 'reps' }, sets: [set(0, 10, ['b-red'], { phase: 'warmup', warmup: true }), { w: 0, r: 10, done: false, bands: ['b-red'] }, set(0, 10, ['b-red'])] }])
    expect(sessionVolume(w, profile([w]))).toBe(100)
  })
  test('lb profiles convert the band to pounds', () => {
    const w = session([{ id: ROW, target: { mode: 'reps' }, sets: [set(0, 10, ['b-red'])] }])
    expect(sessionVolume(w, profile([w], { unit: 'lb' }))).toBeCloseTo(220.5, 1)
  })
  test('lifetime volume adds every session counted the same way', () => {
    const a = session([{ id: ROW, target: { mode: 'reps' }, sets: [set(0, 10, ['b-red'])] }])
    const b = session([{ id: BENCH, target: { mode: 'reps' }, sets: [set(60, 5)] }], { id: 'w2', d: '2026-12-02' })
    expect(lifetimeVolume(profile([a, b]))).toBe(400)
  })
  test('assisted: bands never add, and come off the body weight when it counts', () => {
    const band = session([{ id: BAND_PULLUP, target: { mode: 'reps' }, sets: [set(0, 8, ['b-red'])] }])
    expect(sessionVolume(band, profile([band]))).toBe(0)
    const machine = session([{ id: ASSISTED_PULLUP, target: { mode: 'reps' }, sets: [set(20, 8, ['b-yellow'])] }], { bw: 80 })
    // Without body weight: the machine's number as always (20 × 8), the band adds nothing.
    expect(sessionVolume(machine, profile([machine]))).toBe(160)
    // With body weight: (80 - 20 - 5) × 8
    expect(sessionVolume(machine, profile([machine], { volumeBodyweight: true }))).toBe(440)
  })
  test('a weighted pull-up with a resistance band adds it to the body weight and the belt', () => {
    const w = session([{ id: PULLUP, target: { mode: 'reps' }, sets: [set(10, 5, ['b-red'])] }], { bw: 80 })
    // (10 belt) × 5 + (80 + 10 band) × 5
    expect(sessionVolume(w, profile([w], { volumeBodyweight: true }))).toBe(500)
  })
  test('sessions without bands are unchanged', () => {
    const w = session([{ id: BENCH, target: { mode: 'reps' }, sets: [set(60, 5), set(60, 5, null, { phase: 'warmup', warmup: true })] }])
    expect(sessionVolume(w, profile([w]))).toBe(300)
    expect(workoutVolume(w)).toBe(300)
  })
})

// Band setups PR 5: one rule for whether the bands help. An explicit switch on the entry or its
// plan wins in both directions; without one, the exercise decides as bandsHelp did.
describe('effectiveAssist', () => {
  test('an explicit switch on the entry, then on its plan, wins both ways', () => {
    expect(effectiveAssist({ id: PULLUP, assisted: true })).toBe(true)
    expect(effectiveAssist({ id: PULLUP, target: { assisted: true } })).toBe(true)
    expect(effectiveAssist({ id: BAND_PULLUP, target: { assisted: false } })).toBe(false)
    expect(effectiveAssist({ id: ASSISTED_PULLUP, assisted: false, target: { assisted: true } })).toBe(false)
  })
  test('without one, a machine or a name with "assisted", as before', () => {
    expect(effectiveAssist(ASSISTED_PULLUP)).toBe(true)
    expect(effectiveAssist({ id: BAND_PULLUP, target: {} })).toBe(true)
    expect(effectiveAssist(PULLUP)).toBe(false)
    expect(effectiveAssist({ id: ROW, target: {} })).toBe(false)
    expect(effectiveAssist(null)).toBe(false)
  })
  test('bandsHelp is the same rule', () => {
    expect(bandsHelp({ id: BAND_PULLUP, target: { assisted: false } })).toBe(false)
    expect(bandsHelp).toBe(effectiveAssist)
  })
})

describe('volume with an explicit assist switch and body weight counted', () => {
  const wk = entry => ({ entries: [entry] })
  const opts = { bodyweight: 80, bands: { list: BANDS, unit: 'kg' } }
  test('a plain pull-up logged as assisted takes the bands off', () => {
    const plain = workoutVolume(wk({ id: PULLUP, target: { mode: 'reps' }, sets: [set(0, 5, ['b-red'])] }), opts)
    const helped = workoutVolume(wk({ id: PULLUP, assisted: true, target: { mode: 'reps' }, sets: [set(0, 5, ['b-red'])] }), opts)
    // The share of 80 kg less red's 10 kg, five reps, against the share plus 10 kg.
    expect(plain - helped).toBeCloseTo(2 * 10 * 5, 6)
  })
  test('a plain pull-up logged as assisted takes the logged weight off too', () => {
    const plain = workoutVolume(wk({ id: PULLUP, target: { mode: 'reps' }, sets: [set(10, 5, ['b-red'])] }), opts)
    const helped = workoutVolume(wk({ id: PULLUP, assisted: true, target: { mode: 'reps' }, sets: [set(10, 5, ['b-red'])] }), opts)
    // (share + 10 + 10) × 5 against (share - 10 - 10) × 5.
    expect(plain - helped).toBeCloseTo(2 * 20 * 5, 6)
  })
  test('an assistance machine logged as not assisted adds its weight and bands', () => {
    const machine = workoutVolume(wk({ id: ASSISTED_PULLUP, target: { mode: 'reps' }, sets: [set(20, 5, ['b-red'])] }), opts)
    const loaded = workoutVolume(wk({ id: ASSISTED_PULLUP, assisted: false, target: { mode: 'reps' }, sets: [set(20, 5, ['b-red'])] }), opts)
    // As help: (share - 20 - 10) × 5. As load: (share + 20 + 10) × 5. The difference is 2 × 30 × 5.
    expect(loaded - machine).toBeCloseTo(2 * 30 * 5, 6)
  })
  test('without body weight, a plain pull-up logged as assisted counts its bands for nothing', () => {
    const noBw = { bands: { list: BANDS, unit: 'kg' } }
    expect(workoutVolume(wk({ id: PULLUP, target: { mode: 'reps' }, sets: [set(0, 5, ['b-red'])] }), noBw)).toBeCloseTo(50, 6)
    expect(workoutVolume(wk({ id: PULLUP, assisted: true, target: { mode: 'reps' }, sets: [set(0, 5, ['b-red'])] }), noBw)).toBe(0)
  })
})

describe('set trends with an explicit assist switch', () => {
  test('a band pull-up logged as not assisted reads a heavier band as up', () => {
    const cur = [set(0, 8, ['b-blue'])]
    const prev = [set(0, 8, ['b-red'])]
    expect(setTrendsFor({ id: BAND_PULLUP, target: { mode: 'reps' }, sets: cur }, { sets: prev, target: { mode: 'reps' } }, { bands: BANDS })[0]).toMatchObject({ dir: -1 })
    // Both sessions logged as not assisted (last time's own switch rides along on lastEntryFor).
    expect(setTrendsFor({ id: BAND_PULLUP, assisted: false, target: { mode: 'reps' }, sets: cur }, { sets: prev, assisted: false, target: { mode: 'reps' } }, { bands: BANDS })[0]).toMatchObject({ dir: 1 })
  })
  // Assisted and not assisted are two setups that never share a record (spec: "the two never share
  // records or a load rule"), so a set is not held against last time's across a change of assistance.
  test('no arrow across a change of assistance: 20 kg of help, then 10 kg of resistance', () => {
    const then = { sets: [set(0, 8, ['b-blue'])], assisted: true, target: { mode: 'reps' } }
    const now = { id: ROW, assisted: false, target: { mode: 'reps' }, sets: [set(0, 8, ['b-red'])] }
    expect(setTrendsFor(now, then, { bands: BANDS })).toEqual([null])
    // And the other way round, and for a plan's switch, and for sets with no bands.
    expect(setTrendsFor({ ...now, assisted: true, sets: [set(0, 8, ['b-red'])] }, { ...then, assisted: false }, { bands: BANDS })).toEqual([null])
    expect(setTrendsFor({ id: ROW, target: { mode: 'reps', assisted: true }, sets: [set(20, 8)] }, { sets: [set(25, 8)], target: { mode: 'reps' } }, { bands: BANDS })).toEqual([null])
    // The same assistance both times, explicit on one side and the exercise's own on the other, still compares.
    expect(setTrendsFor({ id: BAND_PULLUP, assisted: true, target: { mode: 'reps' }, sets: [set(0, 8, ['b-red'])] }, { sets: [set(0, 8, ['b-blue'])], target: { mode: 'reps' } }, { bands: BANDS })[0]).toMatchObject({ dir: 1 })
  })
})

// Band setups PR 5: a recorded force (HarambeFit) is the load when the band's range is unknown,
// only while its fp is the set's setup key without w.
describe('the recorded force as a load', () => {
  test('a band without a range counts at its current recorded force, never at a stale one (band setups PR 5)', () => {
    const s = { w: 0, r: 10, done: true, bands: ['b-mystery'] }
    const e = { id: ROW, target: { mode: 'reps' } }
    const force = { lo: 10, hi: 30, src: 'harambefit', fp: '1|b:b-mysteryx1|S|-|-|-' }
    const v = sets => workoutVolume({ entries: [{ ...e, sets }] }, { bands: { list: BANDS, unit: 'kg' } })
    expect(v([{ ...s, force }])).toBe(200)
    expect(v([{ ...s, force: { ...force, fp: '1|b:b-redx1|S|-|-|-' } }])).toBe(0)
  })
  test('last time carries the entry\'s explicit assisted, so a force bound with |A stays current there', () => {
    const fp = '1|b:b-mysteryx1|S|-|-|-|A'
    const then = set(0, 8, ['b-mystery'], { force: { lo: 5, hi: 15, src: 'harambefit', fp } })
    const now = set(0, 8, ['b-mystery'], { force: { lo: 10, hi: 30, src: 'harambefit', fp } })
    const S = { workouts: [{ id: 'w1', d: '2026-12-01', entries: [{ id: ROW, assisted: true, target: { mode: 'reps' }, sets: [then] }] }] }
    const last = lastEntryFor(S, ROW)
    expect(last.assisted).toBe(true)
    const entry = { id: ROW, assisted: true, target: { mode: 'reps' }, sets: [now] }
    // Both loads known: 20 kg of help today against 10 last time, so more help reads as down.
    expect(setTrendsFor(entry, last, { bands: BANDS })[0]).toMatchObject({ dir: -1, by: 'w', delta: 10 })
    // Without the switch on last time, it was not assisted: another setup, so no arrow at all.
    const { assisted: _drop, ...bare } = last
    expect(setTrendsFor(entry, bare, { bands: BANDS })[0]).toBe(null)
  })
})

// Band setups PR 6: a set's bar counts in its load, beside the bands.
describe('the bar in the load', () => {
  const GEAR = cleanGear({ bars: [{ id: 'bar', name: 'Bar', kg: 5 }] })
  test('volume adds the bar to the bands, and counts a bar on its own', () => {
    const w = { entries: [{ id: ROW, target: { mode: 'reps' }, sets: [set(0, 10, ['b-red'], { rig: { bar: 'bar' } }), set(0, 10, null, { rig: { bar: 'bar' } })] }] }
    expect(workoutVolume(w, { bands: { list: BANDS, unit: 'kg', gear: GEAR } })).toBe(15 * 10 + 5 * 10)
  })
  test('a deleted bar leaves the set as it always was', () => {
    const w = { entries: [{ id: ROW, target: { mode: 'reps' }, sets: [set(0, 10, ['b-red'], { rig: { bar: 'gone' } })] }] }
    expect(workoutVolume(w, { bands: { list: BANDS, unit: 'kg', gear: GEAR } })).toBe(0)
  })
  test('the session volume reads the profile\'s gear', () => {
    const S = { unit: 'kg', bands: BANDS, bandGear: { bars: [{ id: 'bar', name: 'Bar', kg: 5 }] } }
    expect(bandCountOf(S).gear.bars.map(b => b.kg)).toEqual([5])
    const w = { entries: [{ id: ROW, target: { mode: 'reps' }, sets: [set(0, 10, null, { rig: { bar: 'bar' } })] }] }
    expect(sessionVolume(w, S)).toBe(50)
  })
  test('trends compare the bands with the bar', () => {
    const [tr] = trends(ROW, [set(0, 10, ['b-red'], { rig: { bar: 'bar' } })], [set(0, 10, ['b-red'])], { gear: GEAR })
    expect(tr).toMatchObject({ dir: 1, by: 'w', delta: 5 })
  })
  test('a deleted bar today leaves both sets as they always were', () => {
    const [tr] = trends(ROW, [set(0, 10, null, { rig: { bar: 'gone' } })], [set(0, 12, null, { rig: { bar: 'bar' } })], { gear: GEAR })
    expect(tr).toMatchObject({ dir: -1, by: 'r' })
  })
})
