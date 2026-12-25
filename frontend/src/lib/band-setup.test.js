import { describe, expect, it } from 'vitest'
import {
  setBandCounts, setBandTotal, bandCountOf, isDoubled, withBandCounts, canAddBand, addSetBand, removeSetBand,
  withDoubled, withSetupOf, remainingSetIndexes, applySetupToRemaining, bandKitOf, bandKits, setupText, countsFromNames,
  MAX_BAND_COUNT, MAX_SETUP_BANDS,
} from './band-setup.ts'
import { toggleSetBand, setBandsOf } from './bands.js'

const LIST = [
  { id: 'y', name: 'Yellow', color: '#f2c94c' },
  { id: 'r', name: 'Red', color: '#eb5757' },
  { id: 'g', name: 'Green', color: '#27ae60' },
  { id: 'b', name: 'Blue', color: '#2f80ed' },
  { id: 'k', name: 'Black', color: '#333333' },
]

describe('counts on a set', () => {
  it('reads one of each without a rig, as every older set is', () => {
    expect(setBandCounts({ bands: ['r', 'y'] })).toEqual([{ id: 'r', count: 1 }, { id: 'y', count: 1 }])
    expect(isDoubled({ bands: ['r'] })).toBe(false)
    expect(setBandCounts({ w: 0 })).toEqual([])
  })

  it('ignores a count for a band the set does not have, and counts out of range', () => {
    const s = { bands: ['r', 'y'], rig: { n: { g: 3, r: 2, y: 9 } } }
    expect(setBandCounts(s)).toEqual([{ id: 'r', count: 2 }, { id: 'y', count: 1 }])
    expect(bandCountOf(s, 'g')).toBe(0)
    expect(setBandCounts({ bands: ['r'], rig: { n: { r: 1.5 } } })).toEqual([{ id: 'r', count: 1 }])
    expect(setBandCounts({ bands: ['r'], rig: { n: 'junk' } })).toEqual([{ id: 'r', count: 1 }])
  })

  it('never reads more than eight in all, each band keeping at least one', () => {
    const s = { bands: ['r', 'y', 'g', 'b'], rig: { n: { r: 4, y: 4, g: 4 } } }
    expect(setBandTotal(s)).toBe(MAX_SETUP_BANDS)
    expect(setBandCounts(s).map(c => c.count)).toEqual([4, 2, 1, 1])
  })

  it('adds one per tap up to four of a band, four bands and eight in all', () => {
    let s = { w: 0, r: 10, done: false }
    for (let i = 0; i < 6; i++) s = addSetBand(s, 'r')
    expect(bandCountOf(s, 'r')).toBe(MAX_BAND_COUNT)
    expect(s.rig).toEqual({ n: { r: 4 } })
    expect(canAddBand(s, 'r')).toBe(false)
    s = addSetBand(addSetBand(addSetBand(s, 'y'), 'y'), 'y')
    s = addSetBand(s, 'g')
    expect(setBandTotal(s)).toBe(8)
    expect(canAddBand(s, 'b')).toBe(false)
    expect(addSetBand(s, 'b')).toBe(s)
    // Four different bands at one each leave room for more of them, not a fifth band.
    const four = { bands: ['r', 'y', 'g', 'b'] }
    expect(canAddBand(four, 'k')).toBe(false)
    expect(canAddBand(four, 'r')).toBe(true)
  })

  it('takes one away, the last one unpicks the band, and empty fields go', () => {
    let s = { w: 0, r: 10, bands: ['r', 'y'], rig: { n: { r: 2 } } }
    s = removeSetBand(s, 'r')
    expect(s).toEqual({ w: 0, r: 10, bands: ['r', 'y'] })
    s = removeSetBand(removeSetBand(s, 'r'), 'y')
    expect(s).toEqual({ w: 0, r: 10 })
    expect(removeSetBand(s, 'g')).toBe(s)
  })

  it('doubles and singles, deleting the key rather than writing false', () => {
    const s = withDoubled({ r: 8, bands: ['r'] }, true)
    expect(s.rig).toEqual({ dbl: true })
    expect(isDoubled(s)).toBe(true)
    expect(withDoubled(s, false)).toEqual({ r: 8, bands: ['r'] })
  })

  it('keeps rig keys it does not know through every edit (a later version\'s gear)', () => {
    const s = { bands: ['r'], rig: { bar: 'cyberbar', sp: 2, n: { r: 2 } } }
    expect(addSetBand(s, 'y').rig).toEqual({ bar: 'cyberbar', sp: 2, n: { r: 2 } })
    expect(removeSetBand(s, 'r').rig).toEqual({ bar: 'cyberbar', sp: 2 })
    expect(withDoubled(s, true).rig).toEqual({ bar: 'cyberbar', sp: 2, n: { r: 2 }, dbl: true })
    expect(withBandCounts(s, [{ id: 'g', count: 3 }]).rig).toEqual({ bar: 'cyberbar', sp: 2, n: { g: 3 } })
  })

  it('never mutates the set it was given', () => {
    const s = { bands: ['r'], rig: { n: { r: 2 } } }
    const frozen = JSON.stringify(s)
    addSetBand(s, 'r'); removeSetBand(s, 'r'); withDoubled(s, true); withBandCounts(s, [])
    expect(JSON.stringify(s)).toBe(frozen)
  })

  it('an older app\'s unpick (toggleSetBand) takes the band\'s count with it', () => {
    const s = toggleSetBand({ bands: ['r', 'y'], rig: { n: { r: 3 }, dbl: true } }, 'r')
    expect(s).toEqual({ bands: ['y'], rig: { dbl: true } })
    expect(toggleSetBand({ bands: ['r'], rig: { n: { r: 3 } } }, 'r')).toEqual({})
  })
})

describe('copying a setup to the remaining sets', () => {
  const sets = () => [
    { w: 0, r: 5, phase: 'warmup', done: false },
    { w: 0, r: 10, done: false, bands: ['r', 'y'], rig: { n: { r: 2 }, dbl: true } },
    { w: 0, r: 10, done: true, bands: ['g'] },
    { w: 0, r: 10, done: false, bands: ['g'], note: 'grip' },
    { w: 0, r: 10, done: false, sides: { L: { w: 0, r: 5, done: true }, R: { w: 0, r: 5, done: false } } },
    { w: 0, r: 10, done: false, rig: { dbl: true } },
  ]

  it('changes later work sets not done yet, nothing else of them', () => {
    expect(remainingSetIndexes(sets(), 1)).toEqual([3, 5])
    const out = applySetupToRemaining(sets(), 1)
    expect(out[3]).toEqual({ w: 0, r: 10, done: false, bands: ['r', 'y'], rig: { n: { r: 2 }, dbl: true }, note: 'grip' })
    expect(out[5].bands).toEqual(['r', 'y'])
    expect(out[2]).toEqual(sets()[2])
    expect(out[4]).toEqual(sets()[4])
    expect(out[0]).toEqual(sets()[0])
    // Its own copy of the rig: editing one set later never edits another.
    expect(out[3].rig).not.toBe(out[1].rig)
  })

  it('a setup with no bands clears the followers', () => {
    const s = sets()
    s[1] = { w: 0, r: 10, done: false }
    const out = applySetupToRemaining(s, 1)
    expect(out[3]).toEqual({ w: 0, r: 10, done: false, note: 'grip' })
    expect(out[5]).toEqual({ w: 0, r: 10, done: false })
    expect(withSetupOf({ r: 1, bands: ['k'] }, { bands: ['r'] })).toEqual({ r: 1, bands: ['r'] })
  })
})

describe('kits', () => {
  it('reads a kit from bandSpecs, an entry with only a kit included', () => {
    const S = { bandSpecs: { r: { kit: 'harambe' }, y: { kit: ' x3 ' }, g: { lo: 10, hi: 20, mid: 15 }, b: 'junk' } }
    expect(bandKitOf(S, 'r')).toBe('harambe')
    expect(bandKitOf(S, 'y')).toBe('x3')
    expect(bandKitOf(S, 'g')).toBe('')
    expect(bandKitOf(S, 'b')).toBe('')
    expect(bandKitOf({}, 'r')).toBe('')
    expect(bandKitOf(S, 'constructor')).toBe('')
    expect(bandKits(S, LIST)).toEqual(['x3', 'harambe'])
    expect(bandKits({}, LIST)).toEqual([])
  })
})

describe('a setup in words and from names', () => {
  it('says counts and doubling', () => {
    expect(setupText({ bands: ['r', 'y'], rig: { n: { y: 2 }, dbl: true } }, LIST)).toBe('Red + 2× Yellow · doubled')
    expect(setupText({ bands: ['r', 'gone'] }, LIST)).toBe('Red + band')
    expect(setupText({}, LIST)).toBe('')
  })

  it('reads repeated names as a count, ids too, case aside', () => {
    expect(countsFromNames(['red', 'Red', 'y'], LIST)).toEqual({ counts: [{ id: 'r', count: 2 }, { id: 'y', count: 1 }], unknown: [] })
    expect(countsFromNames(['Red', 'Purple'], LIST).unknown).toEqual([1])
    expect(countsFromNames(['r', 'r', 'r', 'r', 'r'], LIST).problem).toMatch(/at most 4 of one band/)
    expect(countsFromNames(['r', 'y', 'g', 'b', 'k'], LIST).problem).toMatch(/at most 4 different/)
    expect(countsFromNames(['r', 'r', 'r', 'r', 'y', 'y', 'y', 'y', 'g'], LIST).problem).toMatch(/at most 8 bands in all/)
  })

  it('writes the counts it read', () => {
    const s = withBandCounts({ r: 8 }, countsFromNames(['Red', 'Red', 'Yellow'], LIST).counts)
    expect(s).toEqual({ r: 8, bands: ['r', 'y'], rig: { n: { r: 2 } } })
    expect(setBandsOf(s)).toEqual(['r', 'y'])
  })
})
