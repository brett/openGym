import { describe, expect, it } from 'vitest'
import { buildSets, setLabel, seedBands } from './history.ts'
import { setKnownBands } from './bands.js'

// Reddit: "15 reps with red", and the next session starts where the bands left off.
const BANDS = [
  { id: 'y', name: 'Yellow', color: '#f2c94c', kg: 5 },
  { id: 'r', name: 'Red', color: '#eb5757', kg: 10 },
  { id: 'g', name: 'Green', color: '#27ae60', kg: 15 },
]
const BAND_EX = '0005' // band alternate biceps curl
const LIFT = '0025'
const cfg = (extra = {}) => ({ id: BAND_EX, sets: 2, reps: 12, weight: 0, mode: 'reps', ...extra })
const after = sets => ({ bands: BANDS, workouts: [{ id: 'w1', d: '2026-11-01', entries: [{ id: BAND_EX, sets }] }] })

describe('the set line', () => {
  it('reads "15 × Red + Yellow", "20×15 + Red" with a weight too', () => {
    setKnownBands(BANDS)
    expect(setLabel(BAND_EX, { w: 0, r: 15, bands: ['r', 'y'], done: true }, cfg())).toBe('15 × Red + Yellow')
    expect(setLabel(LIFT, { w: 20, r: 15, bands: ['r'], done: true }, { id: LIFT, mode: 'reps' })).toBe('20×15 + Red')
    expect(setLabel(LIFT, { w: 20, r: 15, done: true }, { id: LIFT, mode: 'reps' })).toBe('20×15')
  })
})

describe('the bands a new session starts with', () => {
  it("is the plan's the first time, last time's set by set after", () => {
    expect(buildSets({ bands: BANDS, workouts: [] }, cfg({ bands: ['r'] })).map(s => s.bands)).toEqual([['r'], ['r']])
    const S = after([{ w: 0, r: 10, bands: ['g'], done: true }, { w: 0, r: 9, bands: ['r'], done: true }])
    expect(buildSets(S, cfg({ bands: ['y'] })).map(s => s.bands)).toEqual([['g'], ['r']])
  })

  it('steps up a band once every set reached the top of the reps, and starts the reps again', () => {
    const S = after([{ w: 0, r: 12, bands: ['y'], done: true }, { w: 0, r: 13, bands: ['y'], done: true }])
    const rows = buildSets(S, cfg({ repsMin: 8, repsMax: 12 }))
    expect(rows.map(s => s.bands)).toEqual([['r'], ['r']])
    expect(rows.map(s => s.r)).toEqual([8, 8])
  })

  it('stays on the same bands when a set fell short, progression is off, or the lift has weight', () => {
    const S = after([{ w: 0, r: 12, bands: ['y'], done: true }, { w: 0, r: 10, bands: ['y'], done: true }])
    expect(buildSets(S, cfg()).map(s => s.bands)).toEqual([['y'], ['y']])
    const all = after([{ w: 0, r: 12, bands: ['y'], done: true }, { w: 0, r: 12, bands: ['y'], done: true }])
    expect(buildSets(all, cfg({ prog: 'off' })).map(s => s.bands)).toEqual([['y'], ['y']])
    expect(buildSets(all, cfg({ weight: 5 })).map(s => s.bands)).toEqual([['y'], ['y']])
  })

  it('leaves an exercise without bands exactly as it was', () => {
    const rows = [{ w: 50, r: 8, done: false }]
    expect(seedBands({ bands: BANDS, workouts: [] }, { id: LIFT, sets: 1, reps: 8, mode: 'reps' }, rows)).toBe(rows)
  })
})

// Band setups PR 3, as changed by PR 4: the climb goes through the mid-force ladder at the set's own
// doubling when every band of its setup has a value; else nextBandsUp's list order on its distinct
// ids, a counted setup included.
describe('the band climb through the ladder', () => {
  const top = sets => after(sets.map(x => ({ w: 0, r: 12, done: true, ...x })))
  it('steps to the next midpoint, three bands where the ladder says so', () => {
    // Green + Red + Yellow is 30 kg; nothing of these bands is above it.
    expect(buildSets(top([{ bands: ['g', 'r'] }, { bands: ['g', 'r'] }]), cfg()).map(s => s.bands)).toEqual([['y', 'r', 'g'], ['y', 'r', 'g']])
  })
  it('keeps a doubled set doubled, on the doubled ladder', () => {
    const rows = buildSets(top([{ bands: ['y'], rig: { dbl: true } }, { bands: ['y'], rig: { dbl: true } }]), cfg())
    expect(rows.map(s => [s.bands, s.rig])).toEqual([[['r'], { dbl: true }], [['r'], { dbl: true }]])
  })
  it('counts on the last setup are counted in its midpoint', () => {
    // Two Yellows are 10 kg, as much as Red: the next is Green, 15.
    const rows = buildSets(top([{ bands: ['y'], rig: { n: { y: 2 } } }, { bands: ['y'], rig: { n: { y: 2 } } }]), cfg())
    expect(rows.map(s => [s.bands, s.rig])).toEqual([[['g'], undefined], [['g'], undefined]])
  })
  it('falls back to list order for bands without values, a counted setup included, on its distinct ids', () => {
    const NOKG = BANDS.map(({ kg: _k, ...b }) => b)
    const plain = sets => ({ bands: NOKG, workouts: [{ id: 'w1', d: '2026-11-01', entries: [{ id: BAND_EX, sets: sets.map(x => ({ w: 0, r: 12, done: true, ...x })) }] }] })
    expect(buildSets(plain([{ bands: ['y'] }, { bands: ['y'] }]), cfg()).map(s => s.bands)).toEqual([['r'], ['r']])
    const counted = plain([{ bands: ['y'], rig: { n: { y: 2 } } }, { bands: ['y'], rig: { n: { y: 2 } } }])
    const rows = buildSets(counted, cfg({ repsMin: 8, repsMax: 12 }))
    // Two Yellows climb like one (decision of 2026-12-25): Red, one of it, and the reps start again.
    expect(rows.map(s => [s.bands, s.rig])).toEqual([[['r'], undefined], [['r'], undefined]])
    expect(rows.map(s => s.r)).toEqual([8, 8])
  })
  it('stays doubled at the top of the doubled ladder, and on a set that fell short', () => {
    const topped = buildSets(top([{ bands: ['y', 'r', 'g'], rig: { dbl: true } }, { bands: ['y', 'r', 'g'], rig: { dbl: true } }]), cfg())
    expect(topped.map(s => [s.bands, s.rig])).toEqual([[['y', 'r', 'g'], { dbl: true }], [['y', 'r', 'g'], { dbl: true }]])
    const short = buildSets(after([{ w: 0, r: 9, bands: ['r'], rig: { dbl: true, n: { r: 2 } }, done: true }, { w: 0, r: 12, bands: ['y'], done: true }]), cfg())
    // No climb: last time's setup, each band once (PR 4), doubling kept.
    expect(short.map(s => [s.bands, s.rig])).toEqual([[['r'], { dbl: true }], [['y'], undefined]])
  })
  it('stays put at the top of the ladder', () => {
    expect(buildSets(top([{ bands: ['g', 'r', 'y'] }, { bands: ['g', 'r', 'y'] }]), cfg()).map(s => s.bands)).toEqual([['g', 'r', 'y'], ['g', 'r', 'y']])
  })
  it('reads the ranges in S.bandSpecs', () => {
    // Yellow rated 2-30 kg (mid 16) is now heavier than Green (15): from Red, Green comes first.
    const S = { ...top([{ bands: ['r'] }, { bands: ['r'] }]), bandSpecs: { y: { lo: 2, hi: 30, mid: 16 } } }
    S.bands = BANDS.map(b => (b.id === 'y' ? { ...b, kg: 16 } : b))
    expect(buildSets(S, cfg()).map(s => s.bands)).toEqual([['g'], ['g']])
    const fromGreen = { ...S, workouts: top([{ bands: ['g'] }, { bands: ['g'] }]).workouts }
    expect(buildSets(fromGreen, cfg()).map(s => s.bands)).toEqual([['y'], ['y']])
  })
})

// Band setups PR 4: a session starts each work row with last session's whole setup at its index
// (bands, doubling, any other rig key), each band once.
describe('whole-setup seeding (band setups PR 4)', () => {
  it('takes last time\'s setup at each index, each band once, and leaves the reps alone', () => {
    const S = after([
      { w: 0, r: 9, bands: ['y'], rig: { n: { y: 2 }, dbl: true, bar: 'cyberbar' }, done: true },
      { w: 0, r: 8, bands: ['r'], done: true },
    ])
    expect(buildSets(S, cfg())).toEqual([
      { w: 0, r: 9, done: false, bands: ['y'], rig: { dbl: true, bar: 'cyberbar' } },
      { w: 0, r: 8, done: false, bands: ['r'] },
    ])
  })
  it('does not count warm-ups in the index', () => {
    const S = after([
      { w: 0, r: 15, bands: ['y'], phase: 'warmup', warmup: true, done: true },
      { w: 0, r: 9, bands: ['g'], done: true },
      { w: 0, r: 8, bands: ['r'], done: true },
    ])
    expect(buildSets(S, cfg()).map(s => s.bands)).toEqual([['g'], ['r']])
  })
  it('a row at an index whose set had no bands takes the plan\'s, singled', () => {
    const S = after([{ w: 0, r: 9, bands: ['g'], rig: { dbl: true }, done: true }, { w: 0, r: 8, done: true }])
    expect(buildSets(S, cfg({ bands: ['y'] })).map(s => [s.bands, s.rig])).toEqual([[['g'], { dbl: true }], [['y'], undefined]])
  })
  it('an index past the end of last session takes its last work row', () => {
    const S = after([{ w: 0, r: 9, bands: ['g'], rig: { dbl: true }, done: true }, { w: 0, r: 8, bands: ['r'], done: true }])
    expect(buildSets(S, cfg({ sets: 3 })).map(s => [s.bands, s.rig])).toEqual([[['g'], { dbl: true }], [['r'], undefined], [['r'], undefined]])
  })
  it('a climb keeps last time\'s other rig keys and its doubling', () => {
    const S = after([
      { w: 0, r: 12, bands: ['y'], rig: { dbl: true, bar: 'cyberbar' }, done: true },
      { w: 0, r: 12, bands: ['y'], rig: { dbl: true, bar: 'cyberbar' }, done: true },
    ])
    expect(buildSets(S, cfg()).map(s => [s.bands, s.rig])).toEqual([[['r'], { dbl: true, bar: 'cyberbar' }], [['r'], { dbl: true, bar: 'cyberbar' }]])
  })
})

// #1351: an exercise done per side keeps its bands, one choice for the L/R pair.
describe('per-side exercises with bands', () => {
  it("start with the plan's bands the first time and last time's after", () => {
    setKnownBands(BANDS)
    const side = cfg({ side: true, reps: 24, bands: ['r'] })
    const first = buildSets({ bands: BANDS, workouts: [] }, side)
    expect(first.every(s => s.sides?.L && s.sides?.R)).toBe(true)
    expect(first.map(s => s.bands)).toEqual([['r'], ['r']])
    const S = after(first.map((s, i) => ({ ...s, bands: i ? ['y'] : ['g'], done: true, sides: { L: { ...s.sides.L, done: true }, R: { ...s.sides.R, done: true } } })))
    expect(buildSets(S, side).map(s => s.bands)).toEqual([['g'], ['y']])
  })

  it('never climbs a band on per-side sets, and the set line names the bands', () => {
    const side = cfg({ side: true, reps: 24, repsMin: 16, repsMax: 24 })
    const first = buildSets({ bands: BANDS, workouts: [] }, { ...side, bands: ['y'] })
    const S = after(first.map(s => ({ ...s, done: true, sides: { L: { ...s.sides.L, r: 12, done: true }, R: { ...s.sides.R, r: 12, done: true } } })))
    expect(buildSets(S, side).map(s => s.bands)).toEqual([['y'], ['y']])
    expect(setLabel(BAND_EX, S.workouts[0].entries[0].sets[0], side)).toMatch(/· Yellow$/)
  })
})
