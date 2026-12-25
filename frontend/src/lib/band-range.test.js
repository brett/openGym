// Band setups PR 1: a band's rated range lives in S.bandSpecs, apart from S.bands (an older app's
// cleanBand strips unknown keys), and a set's range is the bands' ranges times counts and doubling.
// The load every reader uses is the range's midpoint, so a band with only `kg` keeps its numbers.
import { describe, expect, it } from 'vitest'
import {
  withBandRanges, rangedBandsOf, bandRangeOf, bandRangeInfo, setBandRange, setBandLoad, bandLoadUnknown,
  bandRank, bandResistanceKg, withBandRangeSet, withBandKitSet, withoutBandSpec, setKnownBands, knownBands, KG_PER_LB,
} from './bands.js'
import { workoutVolume, bandCountOf } from './history.ts'

const LB = KG_PER_LB
const BANDS = [
  { id: 'w', name: 'White', color: '#ffffff', kg: 13.61 },
  { id: 'k', name: 'Black', color: '#333333', kg: 68.04 },
  { id: 'r', name: 'Red', color: '#eb5757', kg: 10 },
  { id: 'n', name: 'None', color: '#8d8d8d' },
]
// White 20-40 lb, Black 100-200 lb, as HarambeFit rates them; mid written beside the range.
const SPECS = {
  w: { lo: 9.072, hi: 18.144, mid: 13.608, kit: 'harambe', loop: 38 },
  k: { lo: 45.359, hi: 90.718, mid: 68.039, kit: 'harambe' },
}

describe('a band\'s range', () => {
  it('reads [lo, hi] from its spec, [kg, kg] with only kg, unknown with neither', () => {
    const list = withBandRanges(BANDS, SPECS)
    expect(bandRangeOf(list[0])).toEqual([9.072, 18.144])
    expect(bandRangeOf(list[2])).toEqual([10, 10])
    expect(bandRangeOf(list[3])).toBeNull()
    expect(rangedBandsOf({ bands: BANDS, bandSpecs: SPECS })).toEqual(list)
  })

  it('a plain band list (no specs) reads [kg, kg]', () => {
    expect(bandRangeOf(BANDS[2])).toEqual([10, 10])
    expect(bandRangeOf(BANDS[3])).toBeNull()
  })

  it('a spec an older app left behind by changing kg is stale: the band reads its new kg', () => {
    const moved = BANDS.map(b => (b.id === 'w' ? { ...b, kg: 15 } : b))
    const info = bandRangeInfo(moved[0], SPECS.w)
    expect(info).toEqual({ range: [15, 15], stale: true, old: [9.072, 18.144] })
    expect(bandRangeOf(withBandRanges(moved, SPECS)[0])).toEqual([15, 15])
    // Within 0.01 kg is the same value, rounded by an older app.
    expect(bandRangeInfo({ ...BANDS[0], kg: 13.617 }, SPECS.w).stale).toBe(false)
  })

  it('a spec on a band whose kg an older app removed is stale and unknown', () => {
    const info = bandRangeInfo({ id: 'w', name: 'White', color: '#ffffff' }, SPECS.w)
    expect(info).toEqual({ range: null, stale: true, old: [9.072, 18.144] })
  })

  it('a spec holding only a kit leaves the band\'s kg as its range', () => {
    expect(bandRangeInfo(BANDS[2], { kit: 'x3' })).toEqual({ range: [10, 10], stale: false, old: null })
  })
})

describe('a set\'s range', () => {
  const list = withBandRanges(BANDS, SPECS)
  it('sums lo and hi times counts, doubled times two', () => {
    expect(setBandRange({ bands: ['w', 'k'] }, list)).toEqual([54.431, 108.862])
    expect(setBandRange({ bands: ['w', 'k'], rig: { dbl: true } }, list)).toEqual([108.862, 217.724])
    expect(setBandRange({ bands: ['w', 'r'], rig: { n: { w: 2 } } }, list)).toEqual([28.144, 46.288])
  })
  it('is unknown when any band is, and for a set without bands', () => {
    expect(setBandRange({ bands: ['w', 'n'] }, list)).toBeNull()
    expect(setBandRange({ bands: ['gone'] }, list)).toBeNull()
    expect(setBandRange({ w: 20 }, list)).toBeNull()
    expect(bandLoadUnknown({ bands: ['w', 'n'] }, list)).toBe(true)
  })
  it('the load is the midpoint, counts and doubling included', () => {
    // White + Black doubled: 240-480 lb, 360 lb.
    const set = { bands: ['w', 'k'], rig: { dbl: true } }
    expect(setBandLoad(set, 'kg', list)).toBe(163.293)
    expect(setBandLoad(set, 'lb', list)).toBe(Math.round(163.293 / LB * 100) / 100)
  })
  it('bands with only kg and no counts or doubling give exactly today\'s numbers', () => {
    expect(setBandLoad({ bands: ['r'] }, 'kg', BANDS)).toBe(10)
    expect(setBandLoad({ bands: ['r'] }, 'lb', BANDS)).toBe(22.05)
    expect(bandResistanceKg(['r', 'w'], BANDS)).toBe(23.61)
    expect(bandRank(['r', 'w'], BANDS)).toBe(23.61)
  })
  it('bandRank reads the midpoints of the ranges', () => {
    expect(bandRank(['w'], list)).toBe(13.608)
    expect(bandRank(['w', 'n'], list)).toBe(1 + 4)   // unknown: places in the list, as before
  })
})

describe('the known bands carry their ranges', () => {
  it('setKnownBands takes the specs too, for readers with no state', () => {
    setKnownBands(BANDS, SPECS)
    expect(bandRangeOf(knownBands()[0])).toEqual([9.072, 18.144])
    expect(setBandLoad({ bands: ['w'], rig: { dbl: true } })).toBe(27.216)
    setKnownBands([], undefined)
  })
})

describe('volume counts the setup', () => {
  it('a doubled set with counts counts its midpoint on every rep', () => {
    const S = { unit: 'kg', bands: BANDS, bandSpecs: SPECS }
    const w = { entries: [{ id: 'custom-band-row', target: { mode: 'reps' }, sets: [
      { w: 0, r: 10, done: true, bands: ['w', 'k'], rig: { dbl: true } },
      { w: 0, r: 10, done: true, bands: ['r'], rig: { n: { r: 2 } } },
    ] }] }
    expect(workoutVolume(w, { bands: bandCountOf(S) })).toBeCloseTo(1632.93 + 200, 2)
  })
  it('a set with only kg bands counts as it did', () => {
    const S = { unit: 'kg', bands: BANDS }
    const w = { entries: [{ id: 'custom-band-row', target: { mode: 'reps' }, sets: [{ w: 0, r: 10, done: true, bands: ['r'] }] }] }
    expect(workoutVolume(w, { bands: bandCountOf(S) })).toBe(100)
  })
})

describe('writing a range', () => {
  const S = { bands: BANDS, bandSpecs: SPECS }
  it('writes lo, hi and mid in the spec, kg the midpoint on the band, and keeps the spec\'s other keys', () => {
    const out = withBandRangeSet(S, 'w', 10, 20)
    expect(out.bandSpecs.w).toEqual({ lo: 10, hi: 20, mid: 15, kit: 'harambe', loop: 38 })
    expect(out.bands.find(b => b.id === 'w').kg).toBe(15)
    expect(out.bandSpecs.k).toBe(SPECS.k)
  })
  it('keeps mid to 0.001 kg', () => {
    const out = withBandRangeSet(S, 'r', 5 * LB, 10 * LB)
    expect(out.bandSpecs.r).toEqual({ lo: 2.268, hi: 4.536, mid: 3.402 })
    expect(out.bands.find(b => b.id === 'r').kg).toBe(3.4)
  })
  it('one value is low and high', () => {
    expect(withBandRangeSet(S, 'r', 12, null).bandSpecs.r).toEqual({ lo: 12, hi: 12, mid: 12 })
    expect(withBandRangeSet(S, 'r', null, 12).bandSpecs.r).toEqual({ lo: 12, hi: 12, mid: 12 })
  })
  it('a low above the high reads the right way round', () => {
    const out = withBandRangeSet(S, 'r', 20, 10)
    expect(bandRangeOf(withBandRanges(out.bands, out.bandSpecs).find(b => b.id === 'r'))).toEqual([10, 20])
    expect(out.bandSpecs.r.mid).toBe(15)
  })
  it('clearing it takes lo, hi, mid and the band\'s kg, and keeps the other keys', () => {
    const out = withBandRangeSet(S, 'w', null, null)
    expect(out.bandSpecs.w).toEqual({ kit: 'harambe', loop: 38 })
    expect('kg' in out.bands.find(b => b.id === 'w')).toBe(false)
    const bare = withBandRangeSet({ bands: BANDS, bandSpecs: { r: { lo: 9, hi: 11, mid: 10 } } }, 'r', null, null)
    expect(bare.bandSpecs).toEqual({})
  })
  it('a kit is written beside the range, an empty one taken away', () => {
    expect(withBandKitSet(S, 'r', ' x3 ').bandSpecs.r).toEqual({ kit: 'x3' })
    expect(withBandKitSet(S, 'k', '').bandSpecs.k).toEqual({ lo: 45.359, hi: 90.718, mid: 68.039 })
  })
  it('a removed band\'s spec goes with it', () => {
    expect(Object.keys(withoutBandSpec(SPECS, 'w'))).toEqual(['k'])
  })
})
