import { describe, expect, it } from 'vitest'
import {
  setBandCounts, setBandTotal, bandCountOf, isDoubled, withBandCounts, canAddBand, bandRefusal, addSetBand, removeSetBand, tapSetBand,
  withDoubled, withSetupOf, remainingSetIndexes, applySetupToRemaining, bandKitOf, bandKits, sameKit, setupText, countsFromNames, shortBandNames,
  sameSetup, setupFollowers, withCopyDown, copyDownOn, setNumberOf, editingDone,
  MAX_BAND_COUNT, MAX_SETUP_BANDS,
} from './band-setup.ts'
import { toggleSetBand, setBandsOf, bandRing, bandRingStyle, contrastRatio } from './bands.js'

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

  it('picks a band at one, never more, up to four bands and eight in all', () => {
    let s = { w: 0, r: 10, done: false }
    s = addSetBand(s, 'r')
    expect(s).toEqual({ w: 0, r: 10, done: false, bands: ['r'] })
    expect(addSetBand(s, 'r')).toBe(s)
    expect(bandCountOf(s, 'r')).toBe(1)
    s = addSetBand(addSetBand(addSetBand(s, 'y'), 'g'), 'b')
    expect(s.bands).toEqual(['r', 'y', 'g', 'b'])
    expect(s.rig).toBeUndefined()
    expect(canAddBand(s, 'k')).toBe(false)
    expect(addSetBand(s, 'k')).toBe(s)
  })

  it('a picked band is never full, an unpicked one is refused only by the size limits', () => {
    const four = { bands: ['r', 'y', 'g', 'b'] }
    expect(canAddBand(four, 'k')).toBe(false)
    expect(canAddBand(four, 'r')).toBe(true)
    expect(canAddBand({ bands: ['r'] }, 'y')).toBe(true)
    // Old data: three bands holding eight in all leave no room for a fourth band.
    const heavy = { bands: ['r', 'y', 'g'], rig: { n: { r: 4, y: 3 } } }
    expect(setBandTotal(heavy)).toBe(MAX_SETUP_BANDS)
    expect(canAddBand(heavy, 'b')).toBe(false)
    expect(canAddBand(heavy, 'r')).toBe(true)
  })

  it('names the limit that refuses a band: four bands first, then eight in all', () => {
    expect(bandRefusal({ bands: ['r'] }, 'y')).toBe(null)
    expect(bandRefusal({ bands: ['r', 'y', 'g', 'b'] }, 'k')).toBe('bands')
    expect(bandRefusal({ bands: ['r', 'y', 'g', 'b'] }, 'r')).toBe(null)
    expect(bandRefusal({ bands: ['r', 'y', 'g'], rig: { n: { r: 4, y: 3 } } }, 'b')).toBe('total')
    // Four bands holding eight: the four-band limit is the one named.
    expect(bandRefusal({ bands: ['r', 'y', 'g', 'b'], rig: { n: { r: 2, y: 2, g: 2, b: 2 } } }, 'k')).toBe('bands')
  })

  it('a tap on a picked band removes it whatever its count, and empty fields go', () => {
    let s = { w: 0, r: 10, bands: ['r', 'y'], rig: { n: { r: 3 } } }
    s = removeSetBand(s, 'r')
    expect(s).toEqual({ w: 0, r: 10, bands: ['y'] })
    s = removeSetBand(s, 'y')
    expect(s).toEqual({ w: 0, r: 10 })
    expect(removeSetBand(s, 'g')).toBe(s)
    expect(tapSetBand({ bands: ['r'], rig: { n: { r: 3 } } }, 'r')).toEqual({})
    expect(tapSetBand({}, 'r')).toEqual({ bands: ['r'] })
    expect(tapSetBand({ bands: ['r', 'y', 'g', 'b'] }, 'k')).toEqual({ bands: ['r', 'y', 'g', 'b'] })
  })

  it('a stored count above one still reads, ranges and totals with the count until the band is tapped off', () => {
    const s = { bands: ['r', 'y'], rig: { n: { r: 3 } } }
    expect(setBandCounts(s)).toEqual([{ id: 'r', count: 3 }, { id: 'y', count: 1 }])
    expect(setBandTotal(s)).toBe(4)
    expect(tapSetBand(s, 'y')).toEqual({ bands: ['r'], rig: { n: { r: 3 } } })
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
    expect(out[3]).toEqual({ w: 0, r: 10, done: false, bands: ['r', 'y'], rig: { dbl: true }, note: 'grip' })
    expect(out[5].bands).toEqual(['r', 'y'])
    expect(out[2]).toEqual(sets()[2])
    expect(out[4]).toEqual(sets()[4])
    expect(out[0]).toEqual(sets()[0])
    // Its own copy of the rig: editing one set later never edits another.
    expect(out[3].rig).not.toBe(out[1].rig)
  })

  it('copies each band once, never an old count, and leaves the source as it was', () => {
    const src = { bands: ['r', 'y'], rig: { n: { r: 3 }, dbl: true, future: { x: 1 } } }
    const before = structuredClone(src)
    const out = withSetupOf({ r: 1 }, src)
    expect(out).toEqual({ r: 1, bands: ['r', 'y'], rig: { dbl: true, future: { x: 1 } } })
    expect(out.rig.future).not.toBe(src.rig.future)
    expect(src).toEqual(before)
    expect(setBandCounts(out)).toEqual([{ id: 'r', count: 1 }, { id: 'y', count: 1 }])
    expect(withSetupOf({}, { bands: ['r'], rig: { n: { r: 3 } } })).toEqual({ bands: ['r'] })
  })

  it('a set without bands copies to nothing, so the sets below keep theirs (review)', () => {
    const s = sets()
    s[1] = { w: 0, r: 10, done: false, rig: { dbl: true } }
    expect(remainingSetIndexes(s, 1)).toEqual([])
    expect(applySetupToRemaining(s, 1)).toEqual(s)
    expect(withSetupOf({ r: 1, bands: ['k'] }, { bands: ['r'] })).toEqual({ r: 1, bands: ['r'] })
  })

  it('a warm-up\'s setup is never copied onto the work sets (review)', () => {
    const s = sets()
    s[0] = { ...s[0], bands: ['k'] }
    expect(remainingSetIndexes(s, 0)).toEqual([])
    expect(applySetupToRemaining(s, 0)).toEqual(s)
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
  it('one kit whatever its case and spacing, spelled as its first band has it (review P3-6)', () => {
    const S = { bandSpecs: { y: { kit: 'Harambe 38in' }, r: { kit: 'harambe  38IN ' }, g: { kit: 'X3' } } }
    expect(bandKits(S, LIST)).toEqual(['Harambe 38in', 'X3'])
    expect(sameKit('Harambe 38in', ' harambe 38IN')).toBe(true)
    expect(sameKit('X3', 'X3 Elite')).toBe(false)
    expect(sameKit('', '  ')).toBe(true)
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

describe('doubling needs bands (review)', () => {
  it('is not doubled without bands, cannot be doubled, and the last band unpicked takes dbl along', () => {
    expect(isDoubled({ rig: { dbl: true } })).toBe(false)
    expect(withDoubled({ r: 5 }, true)).toEqual({ r: 5 })
    expect(removeSetBand({ r: 5, bands: ['r'], rig: { dbl: true, bar: 'x' } }, 'r')).toEqual({ r: 5, rig: { bar: 'x' } })
    expect(removeSetBand({ r: 5, bands: ['r'], rig: { dbl: true } }, 'r')).toEqual({ r: 5 })
    expect(toggleSetBand({ r: 5, bands: ['r'], rig: { dbl: true } }, 'r')).toEqual({ r: 5 })
    expect(toggleSetBand({ bands: ['r', 'y'], rig: { dbl: true } }, 'r')).toEqual({ bands: ['y'], rig: { dbl: true } })
  })
})

describe('short band names for the chip (review)', () => {
  const X3 = [{ id: 'w', name: 'X3 White' }, { id: 'k', name: 'X3 Black' }, { id: 'h', name: 'Hv Green 38"' }, { id: 'o', name: 'Orange 41 in' }, { id: 's', name: 'Solo' }]
  it('drops a prefix every band of the set shares, and a trailing loop size', () => {
    expect(shortBandNames(['w', 'k'], X3)).toEqual(['White', 'Black'])
    expect(shortBandNames(['h', 'o'], X3)).toEqual(['Hv Green', 'Orange'])
    expect(shortBandNames(['w', 's'], X3)).toEqual(['X3 White', 'Solo'])
  })
  it('drops the kit\'s name in front, even for one band', () => {
    expect(shortBandNames(['w'], X3, { bandSpecs: { w: { kit: 'x3' } } })).toEqual(['White'])
    expect(shortBandNames(['w', 's'], X3, { bandSpecs: { w: { kit: 'X3' } } })).toEqual(['White', 'Solo'])
  })
  it('never leaves a name empty', () => {
    expect(shortBandNames(['a'], [{ id: 'a', name: '41 in' }])).toEqual(['41 in'])
    expect(shortBandNames(['a'], [{ id: 'a', name: 'x3' }], { bandSpecs: { a: { kit: 'x3' } } })).toEqual(['x3'])
  })
})

describe('a band\'s ring stays visible (review: X3 Black on the dark theme)', () => {
  it('falls back to the secondary label where the colour is the card\'s own', () => {
    expect(contrastRatio('#000000', '#1c1c1e')).toBeLessThan(1.5)
    expect(bandRing('#000000')).toEqual({ d: 'var(--label-2)', l: '#000000' })
    expect(bandRing('#ffffff')).toEqual({ d: '#ffffff', l: 'var(--label-2)' })
    expect(bandRing('#333333').d).toBe('var(--label-2)')
    expect(bandRing('#eb5757')).toEqual({ d: '#eb5757', l: '#eb5757' })
    expect(bandRingStyle('#000000')).toEqual({ '--band': '#000000', '--band-ring-d': 'var(--label-2)', '--band-ring-l': '#000000' })
  })
})

// Band setups PR 4: copy-down. A change in the band sheet goes to the later open work rows whose
// setup was the same as the edited row's old one; rows that differed keep theirs.
describe('copy-down (band setups PR 4)', () => {
  const R = { w: 0, r: 10, bands: ['r'] }
  it('the same setup: bands as a set, doubling and other rig keys; counts and weight aside', () => {
    expect(sameSetup({ bands: ['r', 'y'] }, { bands: ['y', 'r'] })).toBe(true)
    expect(sameSetup({ bands: ['y'], rig: { n: { y: 2 } } }, { bands: ['y'] })).toBe(true)
    expect(sameSetup({ w: 20, bands: ['y'] }, { w: 0, bands: ['y'] })).toBe(true)
    expect(sameSetup({ bands: ['y'], rig: { dbl: true } }, { bands: ['y'] })).toBe(false)
    expect(sameSetup({ bands: ['y'], rig: { bar: 'cyberbar', plat: 'cp' } }, { bands: ['y'], rig: { plat: 'cp', bar: 'cyberbar' } })).toBe(true)
    expect(sameSetup({ bands: ['y'], rig: { bar: 'cyberbar' } }, { bands: ['y'] })).toBe(false)
    expect(sameSetup({ bands: ['y'] }, { bands: ['y', 'r'] })).toBe(false)
    // No bands either side is one setup; a dbl left on a set without bands means nothing.
    expect(sameSetup({ w: 0, r: 8 }, { rig: { dbl: true } })).toBe(true)
  })
  it('followers change; a row that differed keeps its own, and a matching row after it still follows', () => {
    const sets = [R, { ...R }, { w: 0, r: 10, bands: ['y'] }, { ...R, r: 8 }]
    const out = withCopyDown(sets, 0, { ...R, bands: ['g'] })
    expect(out.map(s => s.bands)).toEqual([['g'], ['g'], ['y'], ['g']])
    expect(out[3]).toEqual({ w: 0, r: 8, bands: ['g'] })
  })
  it('a done row and a row with one side done do not follow', () => {
    const side = { w: 0, r: 10, bands: ['r'], sides: { L: { w: 0, r: 5, done: true }, R: { w: 0, r: 5, done: false } } }
    const sets = [R, { ...R, done: true }, side, { ...R }]
    expect(setupFollowers(sets, 0)).toEqual([3])
    expect(withCopyDown(sets, 0, { ...R, bands: ['g'] }).map(s => s.bands)).toEqual([['g'], ['r'], ['r'], ['g']])
  })
  it('a warm-up source and a source left without bands copy nothing', () => {
    const warm = { w: 0, r: 10, bands: ['r'], phase: 'warmup', warmup: true }
    expect(setupFollowers([warm, R], 0)).toEqual([])
    expect(withCopyDown([warm, R], 0, { ...warm, bands: ['g'] })[1]).toBe(R)
    expect(withCopyDown([R, { ...R }], 0, { w: 0, r: 10 })).toEqual([{ w: 0, r: 10 }, R])
  })
  it('followers get each band once, the doubling and the other rig keys of the new setup', () => {
    const out = withCopyDown([R, { ...R }], 0, { ...R, bands: ['g'], rig: { n: { g: 3 }, dbl: true, bar: 'x3_bar' } })
    expect(out[1]).toEqual({ w: 0, r: 10, bands: ['g'], rig: { dbl: true, bar: 'x3_bar' } })
    // The source is the edit as made: its own count stays until its band is tapped off.
    expect(out[0].rig.n).toEqual({ g: 3 })
  })
  it('a source with a stored count keeps its followers, written one each, on the next edit', () => {
    const src = { w: 0, r: 10, bands: ['y'], rig: { n: { y: 2 } } }
    const sets = [src, { w: 0, r: 10, bands: ['y'] }, { w: 0, r: 10, bands: ['y'] }]
    const out = withCopyDown(sets, 0, withDoubled(src, true))
    expect(out.slice(1).map(s => s.rig)).toEqual([{ dbl: true }, { dbl: true }])
  })
  it('never mutates the rows it was given', () => {
    const sets = [R, { ...R }]
    const before = JSON.stringify(sets)
    withCopyDown(sets, 0, { ...R, bands: ['g'] })
    expect(JSON.stringify(sets)).toBe(before)
  })
  it('is on unless the profile switched it off, and numbers rows as the list shows them', () => {
    expect(copyDownOn({})).toBe(true)
    expect(copyDownOn(null)).toBe(true)
    expect(copyDownOn({ setupCopyDown: true })).toBe(true)
    expect(copyDownOn({ setupCopyDown: false })).toBe(false)
    const warm = { w: 0, r: 10, phase: 'warmup', warmup: true }
    expect(setNumberOf([warm, R, R, R], 3)).toBe(3)
    expect(setNumberOf([warm, R], 0)).toBe(1)
  })
})

describe('copy-down and Apply while a past workout is edited (band setups PR 5)', () => {
  const R = { w: 0, r: 10, bands: ['r'], done: true }
  const warm = { w: 0, r: 10, bands: ['r'], phase: 'warmup', warmup: true, done: true }
  it('reach done rows with the same old setup when editing, and only open rows live', () => {
    const sets = [R, { ...R }, { ...R, bands: ['y'] }, { ...R, r: 8 }]
    expect(withCopyDown(sets, 0, { ...R, bands: ['g'] }, { done: true }).map(s => s.bands)).toEqual([['g'], ['g'], ['y'], ['g']])
    expect(withCopyDown(sets, 0, { ...R, bands: ['g'] }).map(s => s.bands)).toEqual([['g'], ['r'], ['y'], ['r']])
    expect(setupFollowers(sets, 0, sets[0], { done: true })).toEqual([1, 3])
    expect(setupFollowers(sets, 0)).toEqual([])
  })
  it('a row with only a side done follows when editing, never live', () => {
    const side = { w: 0, r: 10, bands: ['r'], sides: { L: { done: true } } }
    expect(setupFollowers([R, side], 0, R, { done: true })).toEqual([1])
    expect(setupFollowers([R, side], 0, R)).toEqual([])
    expect(remainingSetIndexes([R, side], 0)).toEqual([])
  })
  it('Apply reaches every later work row when editing', () => {
    const sets = [R, { ...R, bands: ['y'] }, warm, { ...R }]
    expect(remainingSetIndexes(sets, 0, { done: true })).toEqual([1, 3])
    expect(remainingSetIndexes(sets, 0)).toEqual([])
    expect(applySetupToRemaining(sets, 0, { done: true }).map(s => s.bands)).toEqual([['r'], ['r'], ['r'], ['r']])
    expect(applySetupToRemaining(sets, 0).map(s => s.bands)).toEqual([['r'], ['y'], ['r'], ['r']])
  })
  it('a warm-up source and a source left without bands still copy nothing; warm-ups never follow', () => {
    expect(setupFollowers([warm, R], 0, warm, { done: true })).toEqual([])
    expect(withCopyDown([R, { ...R }], 0, { w: 0, r: 10, done: true }, { done: true })[1]).toEqual(R)
    expect(remainingSetIndexes([warm, R], 0, { done: true })).toEqual([])
    expect(remainingSetIndexes([{ w: 0, r: 10, done: true }, R], 0, { done: true })).toEqual([])
    expect(setupFollowers([R, warm, R], 0, R, { done: true })).toEqual([2])
  })
  it('with { done: true } (editing a past workout) a gear-only source reaches done rows, and removing the last band still copies nothing', () => {
    const D = { w: 0, r: 10, bands: ['r'], done: true }
    const sets = [{ ...D }, { ...D }, { ...D, bands: ['y'] }]
    expect(withCopyDown(sets, 0, { ...D, rig: { bar: 'cb' } }, { done: true }).map(s => s.rig?.bar)).toEqual(['cb', 'cb', undefined])
    const bar = { w: 0, r: 10, rig: { bar: 'cb' }, done: true }
    expect(remainingSetIndexes([bar, { w: 0, r: 10, done: true }], 0, { done: true })).toEqual([1])
    const both = [{ ...D, rig: { bar: 'cb' } }, { ...D, rig: { bar: 'cb' } }]
    expect(withCopyDown(both, 0, { w: 0, r: 10, rig: { bar: 'cb' }, done: true }, { done: true })[1]).toEqual(both[1])
  })
  it('editingDone reads the editor flag, not a backfill', () => {
    expect(editingDone({ active: { editingWorkoutId: 'w1' } })).toBe(true)
    expect(editingDone({ active: {} })).toBe(false)
    expect(editingDone({ active: { backfill: true } })).toBe(false)
    expect(editingDone({ active: null })).toBe(false)
    expect(editingDone(null)).toBe(false)
  })
})

// Band setups PR 6: a setup can be gear without bands (a bar on its own).
describe('gear-only setups copy and apply', () => {
  const rows = () => [
    { w: 0, r: 10, rig: { bar: 'cb' } },
    { w: 0, r: 10 },
    { w: 0, r: 10, done: true },
    { w: 0, r: 10 },
  ]
  it('Apply reaches the remaining open sets from a gear-only source', () => {
    expect(remainingSetIndexes(rows(), 0)).toEqual([1, 3])
    expect(applySetupToRemaining(rows(), 0).map(s => s.rig)).toEqual([{ bar: 'cb' }, { bar: 'cb' }, undefined, { bar: 'cb' }])
  })
  it('copy-down goes from a gear-only source to the rows that had its old setup', () => {
    const sets = [{ w: 0, r: 10 }, { w: 0, r: 10 }, { w: 0, r: 10, bands: ['r'] }]
    const out = withCopyDown(sets, 0, { w: 0, r: 10, rig: { bar: 'cb' } })
    expect(out.map(s => s.rig?.bar)).toEqual(['cb', 'cb', undefined])
  })
  it('taking the last band off copies nothing, gear or not', () => {
    const sets = [{ w: 0, r: 10, bands: ['r'], rig: { bar: 'cb' } }, { w: 0, r: 10, bands: ['r'], rig: { bar: 'cb' } }]
    expect(withCopyDown(sets, 0, { w: 0, r: 10, rig: { bar: 'cb' } })[1]).toEqual(sets[1])
  })
})
