import { describe, expect, it } from 'vitest'
import { hasSetup, hasGear, setupKey, setupLabel, recordedForce, setupLoad } from './band-fingerprint.ts'
import { cleanGear } from './band-gear.ts'

// Band setups PR 5: the key for "the same setup". Ids, not names; counts in the key; the entry's
// assistance; added weight at stored precision; one version prefix.
const ROW = '1003' // band squat row: bands resist
const BAND_PULLUP = '0970' // band assisted pull-up: bands help by name
const E = { id: ROW, target: { mode: 'reps' } }
const B = [{ id: 'r', name: 'Red', kg: 10 }, { id: 'y', name: 'Yellow', kg: 5 }, { id: 'm', name: 'Mystery' }]

describe('setupKey', () => {
  it('sorts bands by id, counts default to one, legacy sets read singled with no gear', () => {
    expect(setupKey({ w: 0, r: 8, bands: ['y', 'r'] }, E)).toBe('1|b:rx1,yx1|S|-|-|-')
    expect(setupKey({ w: 0, r: 8, bands: ['r', 'y'] }, E)).toBe(setupKey({ w: 0, r: 8, bands: ['y', 'r'] }, E))
    expect(setupKey({ bands: ['y'], rig: { n: { y: 2 }, dbl: true } }, E)).toBe('1|b:yx2|D|-|-|-')
  })
  it('gear, spacers and wedges as stored; empty gear is a dash; out-of-range counts drop', () => {
    const s = { bands: ['r'], rig: { bar: 'cyberbar', plat: 'cyberplate_main', rope: '', sp: 3, wd: 0 } }
    expect(setupKey(s, E)).toBe('1|b:rx1|S|cyberbar|cyberplate_main|-|sp3')
    expect(setupKey({ bands: ['r'], rig: { sp: 21, wd: 2.5 } }, E)).toBe('1|b:rx1|S|-|-|-')
    expect(setupKey({ rig: { bar: 'cyberbar' } }, E)).toBe('1|b:|S|cyberbar|-|-')
  })
  it('escapes gear ids so a separator in one cannot forge another key', () => {
    // Band ids are already [\w.-] (bands.js setBandsOf drops any other); gear ids are stored as given.
    expect(setupKey({ bands: ['r'], rig: { bar: 'a|b', plat: 'c,d', rope: 'x%7Cy' } }, E)).toBe('1|b:rx1|S|a%7Cb|c%2Cd|x%257Cy')
    expect(setupKey({ bands: ['a|b', 'r'] }, E)).toBe('1|b:rx1|S|-|-|-')
    // A gear id that is itself a dash is not the dash for no gear.
    expect(setupKey({ bands: ['r'], rig: { bar: '-' } }, E)).toBe('1|b:rx1|S|%2D|-|-')
    expect(setupKey({ bands: ['r'], rig: { bar: '%2D' } }, E)).toBe('1|b:rx1|S|%252D|-|-')
  })
  it('A follows the entry, an explicit false included', () => {
    expect(setupKey({ bands: ['r'] }, { id: BAND_PULLUP })).toBe('1|b:rx1|S|-|-|-|A')
    expect(setupKey({ bands: ['r'] }, { id: BAND_PULLUP, target: { assisted: false } })).toBe('1|b:rx1|S|-|-|-')
    expect(setupKey({ bands: ['r'] }, { id: ROW, assisted: true })).toBe('1|b:rx1|S|-|-|-|A')
  })
  it('w as stored, only when above 0; weight: false leaves it out', () => {
    expect(setupKey({ w: 20, bands: ['r'] }, E)).toBe('1|b:rx1|S|-|-|-|w20')
    expect(setupKey({ w: 4.535924, bands: ['r'] }, E)).toBe('1|b:rx1|S|-|-|-|w4.5359')
    expect(setupKey({ w: 20, bands: ['r'] }, E, { weight: false })).toBe('1|b:rx1|S|-|-|-')
  })
  it('a per-side row has a key per side, from each side\'s own weight', () => {
    const s = { w: 20, r: 16, bands: ['r'], sides: { L: { w: 10, r: 8, done: true }, R: { w: 20, r: 8, done: true } } }
    expect(setupKey(s, E, { side: 'L' })).toBe('1|b:rx1|S|-|-|-|w10')
    expect(setupKey(s, E, { side: 'R' })).toBe('1|b:rx1|S|-|-|-|w20')
  })
  it('no bands and no gear: no setup, whatever dbl or n is left behind', () => {
    expect(hasSetup({ w: 60, r: 5 })).toBe(false)
    expect(hasSetup({ w: 0, r: 5, rig: { dbl: true, n: { y: 2 } } })).toBe(false)
    expect(setupKey({ w: 60, r: 5 }, E)).toBe(null)
  })
})

describe('hasGear', () => {
  it('reads the gear keys as hasSetup does: bands, doubling and counts are no gear', () => {
    expect(hasGear({ bands: ['r'], rig: { n: { r: 2 }, dbl: true } })).toBe(false)
    expect(hasGear({ rig: { bar: ' ' } })).toBe(false)
    expect(hasGear({ rig: { sp: 0, wd: 21 } })).toBe(false)
    expect(hasGear({ rig: { bar: 'cyberbar' } })).toBe(true)
    expect(hasGear({ rig: { plat: 'p' } })).toBe(true)
    expect(hasGear({ rig: { rope: 'x' } })).toBe(true)
    expect(hasGear({ rig: { sp: 2 } })).toBe(true)
    expect(hasGear({ rig: { wd: 20 } })).toBe(true)
    expect(hasGear(null)).toBe(false)
  })
})

describe('setupLabel', () => {
  it('says the setup as the chip does, gear ids after it until gear has names', () => {
    expect(setupLabel({ bands: ['r', 'y'], rig: { n: { y: 2 } } }, B)).toBe('Red + 2× Yellow')
    expect(setupLabel({ bands: ['y'], rig: { dbl: true, bar: 'cyberbar' } }, B)).toBe('Yellow · doubled · cyberbar')
  })
})

describe('recordedForce and setupLoad', () => {
  const at = set => ({ ...set, force: { lo: 56.7, hi: 104.33, src: 'harambefit', fp: setupKey(set, E, { weight: false }) } })
  it('is current while its fp is the set\'s key without w', () => {
    const s = at({ w: 0, r: 8, bands: ['m'] })
    expect(recordedForce(s, E)).toMatchObject({ lo: 56.7, hi: 104.33, src: 'harambefit', current: true })
    expect(recordedForce({ ...s, w: 10 }, E).current).toBe(true)
    expect(recordedForce({ ...s, bands: ['m', 'r'] }, E).current).toBe(false)
    expect(recordedForce({ ...s, force: { lo: 1, hi: 2, src: 'harambefit' } }, E).current).toBe(false)
    expect(recordedForce({ ...s, force: { lo: 'x' } }, E)).toBe(null)
  })
  // Earlier is a force whose fp names another setup; one without fp names none, so it is neither.
  it('is for an earlier setup only when its fp names another setup', () => {
    const s = at({ w: 0, r: 8, bands: ['m'] })
    expect(recordedForce(s, E).earlier).toBe(false)
    expect(recordedForce({ ...s, bands: ['m', 'r'] }, E).earlier).toBe(true)
    expect(recordedForce({ ...s, force: { lo: 1, hi: 2, src: 'harambefit' } }, E)).toMatchObject({ current: false, earlier: false })
  })
  it('the derived load first, then a current force\'s midpoint, never a stale one', () => {
    expect(setupLoad({ bands: ['r'] }, E, 'kg', B)).toBe(10)
    const s = at({ w: 0, r: 8, bands: ['m'] })
    expect(setupLoad(s, E, 'kg', B)).toBe(80.515)
    expect(setupLoad(s, E, 'lb', B)).toBeCloseTo(177.51, 2)
    expect(setupLoad({ ...s, rig: { dbl: true } }, E, 'kg', B)).toBe(null)
    expect(setupLoad({ w: 0, r: 8, bands: ['m'] }, E, 'kg', B)).toBe(null)
  })
})

describe('the bar in the load and the label (band setups PR 6)', () => {
  const BANDS6 = [{ id: 'r', name: 'Red', color: '#eb5757', kg: 10 }]
  const GEAR = cleanGear({ bars: [{ id: 'cb', name: 'CyberBar', kg: 5 }, { id: 'nb', name: 'No weight', kg: 0 }], ropes: [{ id: 'bk', name: 'Black' }] })
  it('the derived load adds the bar; a bar alone is its weight', () => {
    expect(setupLoad({ r: 8, bands: ['r'], rig: { bar: 'cb' } }, E, 'kg', BANDS6, GEAR)).toBe(15)
    expect(setupLoad({ r: 8, rig: { bar: 'cb' } }, E, 'kg', BANDS6, GEAR)).toBe(5)
  })
  it('a deleted bar falls back to a current recorded force, else unknown', () => {
    const s = { r: 8, bands: ['r'], rig: { bar: 'gone' } }
    expect(setupLoad(s, E, 'kg', BANDS6, GEAR)).toBe(null)
    const fp = setupKey(s, E, { weight: false })
    expect(setupLoad({ ...s, force: { lo: 20, hi: 40, fp } }, E, 'kg', BANDS6, GEAR)).toBe(30)
  })
  it('a bar of unknown weight (0 kg) alone has no load of its own: a current recorded force, else unknown', () => {
    const s = { r: 8, rig: { bar: 'nb' } }
    expect(setupLoad(s, E, 'kg', BANDS6, GEAR)).toBe(null)
    expect(setupLoad({ ...s, bands: ['r'] }, E, 'kg', BANDS6, GEAR)).toBe(10)
    const fp = setupKey(s, E, { weight: false })
    expect(setupLoad({ ...s, force: { lo: 20, hi: 40, fp } }, E, 'kg', BANDS6, GEAR)).toBe(30)
  })
  it('without gear every load is what it was', () => {
    expect(setupLoad({ r: 8, bands: ['r'] }, E, 'kg', BANDS6, GEAR)).toBe(10)
    expect(setupLoad({ r: 8, bands: ['r'] }, E, 'kg', BANDS6)).toBe(10)
  })
  it('the label names the gear', () => {
    expect(setupLabel({ bands: ['r'], rig: { bar: 'cb', rope: 'bk' } }, BANDS6, GEAR)).toBe('Red · CyberBar · Black')
    expect(setupLabel({ rig: { bar: 'gone', plat: 'p1' } }, BANDS6, GEAR)).toBe('gone · p1')
  })
  // Codex (band setups PR 5 + 6): spacers and wedges are in the key, so they are in the label too:
  // Yellow with one spacer and Yellow with two are two rows of the record table, and two setups
  // for a last-time line or an MCP record.
  it('the label says spacers and wedges, as the key counts them', () => {
    expect(setupLabel({ bands: ['r'], rig: { sp: 1 } }, BANDS6, GEAR)).toBe('Red · Spacers 1')
    expect(setupLabel({ bands: ['r'], rig: { sp: 2, wd: 3, bar: 'cb' } }, BANDS6, GEAR)).toBe('Red · CyberBar · Spacers 2 · Wedges 3')
    expect(setupLabel({ rig: { wd: 1 } }, BANDS6, GEAR)).toBe('Wedges 1')
    // What the key leaves out (0, or a count past 20) the label leaves out too.
    expect(setupLabel({ bands: ['r'], rig: { sp: 0, wd: 21 } }, BANDS6, GEAR)).toBe('Red')
    const sets = [{ bands: ['r'] }, { bands: ['r'], rig: { sp: 1 } }, { bands: ['r'], rig: { sp: 2 } }, { bands: ['r'], rig: { wd: 1 } }, { bands: ['r'], rig: { sp: 1, wd: 1 } }]
    const keys = new Set(sets.map(s => setupKey(s, E)))
    const labels = new Set(sets.map(s => setupLabel(s, BANDS6, GEAR)))
    expect(keys.size).toBe(sets.length)
    expect(labels.size).toBe(sets.length)
  })
})
