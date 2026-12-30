// Band setups PR 6: a set's gear (rig.bar, rig.plat, rig.rope, rig.sp, rig.wd) and the profile's
// bars, platforms and ropes (S.bandGear).
import { describe, expect, it } from 'vitest'
import { rigGearOf, withRigGear, hasGear, hasSetup, cleanSlotRig, withSlotGear } from './band-setup.ts'
import { hasSetup as fpHasSetup, hasGear as fpHasGear } from './band-fingerprint.ts'
import {
  cleanGear, newGearId, findGear, withGearDefaults, withGearPreset, gearFromName,
  setSetupRange, setSetupLoad, GEAR_LIST_MAX, EMPTY_GEAR, slotSetup,
} from './band-gear.ts'
import { CYBERPLATE_X3 } from './band-gear-presets.ts'
import { setBandRange, setBandLoad } from './bands.js'

const RANGED = [
  { id: 'w', name: 'White', color: '#fff', kg: 13.608, range: [9.072, 18.144] },
  { id: 'k', name: 'Black', color: '#333', kg: 68.039, range: [45.359, 90.718] },
  { id: 'n', name: 'Plain', color: '#888' },
]
const GEAR = cleanGear({
  bars: [{ id: 'cyberbar', name: 'CyberBar', kg: 4.99, len: 35.25, attach: 'slings' }, { id: 'g-1', name: 'Broom', kg: 0 }],
  platforms: [{ id: 'cyberplate_main', name: 'CyberPlate (Main)', span: 22, thick: 0.9 }],
  ropes: [{ id: 'black', name: 'Black', len: 5 }],
  dflt: { bar: 'cyberbar', plat: 'cyberplate_main', rope: 'black' },
})

describe('a set\'s gear', () => {
  it('reads ids as non-empty strings and spacers and wedges from 1 to 20', () => {
    expect(rigGearOf({ rig: { bar: 'cyberbar', plat: '  ', rope: 7, sp: 3, wd: 21 } })).toEqual({ bar: 'cyberbar', sp: 3, wd: 0 })
    expect(rigGearOf({})).toEqual({ sp: 0, wd: 0 })
    expect(rigGearOf({ rig: { sp: 2.5, wd: '4' } })).toEqual({ sp: 0, wd: 4 })
  })
  it('withRigGear sets and deletes keys, keeps the rest of the rig, never mutates', () => {
    const set = { r: 8, bands: ['w'], rig: { n: { w: 2 }, dbl: true, future: 1 } }
    const a = withRigGear(set, { bar: 'cyberbar', sp: 2 })
    expect(a.rig).toEqual({ n: { w: 2 }, dbl: true, future: 1, bar: 'cyberbar', sp: 2 })
    expect(set.rig).toEqual({ n: { w: 2 }, dbl: true, future: 1 })
    expect(withRigGear(a, { bar: null, sp: 0, wd: 30 }).rig).toEqual({ n: { w: 2 }, dbl: true, future: 1 })
    expect(withRigGear({ r: 1, rig: { bar: 'x' } }, { bar: '' })).toEqual({ r: 1 })
  })
  it('hasSetup is bands or any gear key, and band-fingerprint.ts gives the same function', () => {
    expect(hasSetup({ bands: ['w'] })).toBe(true)
    expect(hasSetup({ rig: { bar: 'cyberbar' } })).toBe(true)
    expect(hasSetup({ rig: { wd: 2 } })).toBe(true)
    expect(hasSetup({ rig: { dbl: true, n: { w: 2 } } })).toBe(false)
    expect(hasGear({ bands: ['w'], rig: { dbl: true } })).toBe(false)
    expect(fpHasSetup).toBe(hasSetup)
    expect(fpHasGear).toBe(hasGear)
  })
  it('a slot keeps doubling only with bands, and the gear keys', () => {
    expect(cleanSlotRig({ dbl: true, bar: 'cyberbar', n: { w: 2 }, x: 1, sp: 0 }, true)).toEqual({ dbl: true, bar: 'cyberbar' })
    expect(cleanSlotRig({ dbl: true }, false)).toBe(null)
    expect(cleanSlotRig(null, true)).toBe(null)
  })
  // Codex (band setups PR 5 + 6): a slot's None has to be told apart from "never set", or a default
  // bar cleared in the slot editor or through the MCP came back on the next session.
  it('a slot keeps an explicit None (false) per bar, platform and rope', () => {
    expect(cleanSlotRig({ bar: false, plat: '', rope: null }, true)).toEqual({ bar: false })
    expect(cleanSlotRig({ bar: false, plat: 'p', rope: false, dbl: true }, false)).toEqual({ bar: false, plat: 'p', rope: false })
    expect(cleanSlotRig({}, true)).toBe(null)
  })
  it('the slot editor and MCP write None as false, an id as itself, and keep the rest', () => {
    expect(withSlotGear({ dbl: true, bar: 'cb', x: 1 }, { bar: null })).toEqual({ dbl: true, bar: false, x: 1 })
    expect(withSlotGear({ bar: false }, { bar: 'cb', plat: '', sp: 2 })).toEqual({ bar: 'cb', plat: false, sp: 2 })
    expect(withSlotGear({ sp: 2, wd: 1 }, { sp: 0, wd: null })).toEqual({})
    expect(withSlotGear(undefined, { rope: 'bk' })).toEqual({ rope: 'bk' })
  })
})

describe('the setup a plan slot starts with (slotSetup)', () => {
  const G = cleanGear({ bars: [{ id: 'cb', name: 'CyberBar', kg: 4.99 }, { id: 'x3', name: 'X3 Bar', kg: 2 }], platforms: [{ id: 'cp', name: 'CyberPlate' }], ropes: [{ id: 'bk', name: 'Black' }], dflt: { bar: 'cb', plat: 'cp', rope: 'bk' } })
  it('each bar, platform and rope the slot does not name is the profile\'s default', () => {
    expect(slotSetup({ bands: ['r'] }, G)).toEqual({ bands: ['r'], rig: { bar: 'cb', plat: 'cp', rope: 'bk' } })
    expect(slotSetup({ bands: ['r'], rig: {} }, G)).toEqual({ bands: ['r'], rig: { bar: 'cb', plat: 'cp', rope: 'bk' } })
    expect(slotSetup({ bands: ['r'], rig: { dbl: true, bar: 'x3', sp: 2 } }, G)).toEqual({ bands: ['r'], rig: { dbl: true, bar: 'x3', plat: 'cp', rope: 'bk', sp: 2 } })
  })
  it('None is none: no default comes back, and nothing false reaches the set', () => {
    expect(slotSetup({ bands: ['r'], rig: { bar: false } }, G)).toEqual({ bands: ['r'], rig: { plat: 'cp', rope: 'bk' } })
    expect(slotSetup({ bands: ['r'], rig: { bar: false, plat: false, rope: false } }, G)).toEqual({ bands: ['r'] })
    expect(slotSetup({ bands: ['r'] }, EMPTY_GEAR)).toEqual({ bands: ['r'] })
  })
  it('defaults come with planned bands only, as a set\'s first band brings them', () => {
    expect(slotSetup({}, G)).toBe(null)
    expect(slotSetup({ rig: {} }, G)).toBe(null)
    expect(slotSetup({ rig: { bar: false, dbl: true } }, G)).toBe(null)
    expect(slotSetup({ rig: { bar: 'x3', dbl: true } }, G)).toEqual({ rig: { bar: 'x3' } })
  })
})

describe('the profile\'s gear', () => {
  it('cleans lists, names, weights and defaults, keeping reserved and unknown keys', () => {
    const g = cleanGear({
      bars: [{ id: 'a', name: '  Long bar name that goes on and on and on  ', kg: 4.98951607, hookish: 1 }, { id: 'a', name: 'Again' }, { id: 'b', name: '' }, { id: 'c', name: 'Heavy', kg: 900 }],
      platforms: 'nope', ropes: [{ id: 'r', name: 'Black', len: 5 }],
      dflt: { bar: 'a', plat: 'gone', rope: 'r' }, extra: { keep: true },
    })
    expect(g.bars).toEqual([{ id: 'a', name: 'Long bar name that goes on and o', kg: 4.99, hookish: 1 }, { id: 'c', name: 'Heavy', kg: 0 }])
    expect(g.platforms).toEqual([])
    expect(g.dflt).toEqual({ bar: 'a', rope: 'r' })
    expect(g.extra).toEqual({ keep: true })
    expect(cleanGear(g)).toEqual(g)
    expect(cleanGear(undefined)).toEqual(EMPTY_GEAR)
  })
  it('caps each list at 24', () => {
    const bars = Array.from({ length: 30 }, (_, i) => ({ id: 'b' + i, name: 'B' + i, kg: 1 }))
    expect(cleanGear({ bars }).bars).toHaveLength(GEAR_LIST_MAX)
  })
  it('new ids are g- and base-36 time, unique across the three lists', () => {
    const g = cleanGear({ ropes: [{ id: 'g-' + (1000).toString(36), name: 'R' }] })
    expect(newGearId(g, 1000)).toBe('g-' + (1001).toString(36))
    expect(newGearId(EMPTY_GEAR, 1000)).toBe('g-' + (1000).toString(36))
  })
  it('finds an entry by id or name, case and spaces aside', () => {
    expect(findGear(GEAR, 'bars', ' cyberBAR ')?.id).toBe('cyberbar')
    expect(findGear(GEAR, 'bars', 'g-1')?.name).toBe('Broom')
    expect(findGear(GEAR, 'ropes', 'Yellow')).toBe(null)
  })
  it('defaults fill a set that names no bar, platform or rope only', () => {
    expect(withGearDefaults({ bands: ['w'] }, GEAR).rig).toEqual({ bar: 'cyberbar', plat: 'cyberplate_main', rope: 'black' })
    expect(withGearDefaults({ bands: ['w'], rig: { rope: 'black' } }, GEAR).rig).toEqual({ rope: 'black' })
    expect(withGearDefaults({ bands: ['w'] }, EMPTY_GEAR)).toEqual({ bands: ['w'] })
  })
  it('the preset adds what is missing and keeps a corrected weight and set defaults', () => {
    const mine = cleanGear({ bars: [{ id: 'cyberbar', name: 'CyberBar', kg: 5.2 }], dflt: { rope: 'black' }, ropes: [{ id: 'black', name: 'Black' }] })
    const g = withGearPreset(mine, CYBERPLATE_X3)
    expect(g.bars.find(b => b.id === 'cyberbar').kg).toBe(5.2)
    expect(g.bars.map(b => b.id)).toContain('x3_bar')
    expect(g.dflt).toEqual({ bar: 'cyberbar', plat: 'cyberplate_main', rope: 'black' })
  })
  it('a name from a file matches or makes a new entry, a bar at 0 kg', () => {
    expect(gearFromName(GEAR, 'bars', 'cyberbar', 1000)).toEqual({ gear: GEAR, id: 'cyberbar', added: null })
    const b = gearFromName(GEAR, 'bars', 'Ez bar', 1000)
    expect(b.added).toBe('Ez bar')
    expect(b.gear.bars.at(-1)).toEqual({ id: b.id, name: 'Ez bar', kg: 0 })
    const full = cleanGear({ ropes: Array.from({ length: 24 }, (_, i) => ({ id: 'r' + i, name: 'R' + i })) })
    expect(gearFromName(full, 'ropes', 'New', 1000).id).toBe(null)
  })
  it('a name from a file never matches another entry by its id', () => {
    const g = cleanGear({ bars: [{ id: 'cyberbar', name: 'Other bar', kg: 1 }, { id: 'actual', name: 'CyberBar', kg: 5 }] })
    expect(gearFromName(g, 'bars', 'cyberbar', 1000).id).toBe('actual')
    const only = cleanGear({ bars: [{ id: 'cyberbar', name: 'Other bar', kg: 1 }] })
    const made = gearFromName(only, 'bars', 'CyberBar', 1000)
    expect(made.added).toBe('CyberBar')
    expect(made.id).not.toBe('cyberbar')
  })
})

describe('the range with the bar', () => {
  const set = (bands, rig) => ({ w: 0, r: 8, ...(bands ? { bands } : {}), ...(rig ? { rig } : {}) })
  it('bands only is setBandRange; a bar adds its weight at both ends', () => {
    expect(setSetupRange(set(['w', 'k']), RANGED, GEAR)).toEqual(setBandRange(set(['w', 'k']), RANGED))
    expect(setSetupRange(set(['w', 'k'], { dbl: true, bar: 'cyberbar' }), RANGED, GEAR)).toEqual([113.852, 222.714])
  })
  it('a bar without bands is its weight; a 0 kg bar is 0; a platform alone has none', () => {
    expect(setSetupRange(set(null, { bar: 'cyberbar' }), RANGED, GEAR)).toEqual([4.99, 4.99])
    expect(setSetupRange(set(null, { bar: 'g-1' }), RANGED, GEAR)).toEqual([0, 0])
    expect(setSetupRange(set(null, { plat: 'cyberplate_main' }), RANGED, GEAR)).toBe(null)
  })
  it('a deleted bar or an unknown band makes it unknown', () => {
    expect(setSetupRange(set(['w'], { bar: 'gone' }), RANGED, GEAR)).toBe(null)
    expect(setSetupRange(set(['n'], { bar: 'cyberbar' }), RANGED, GEAR)).toBe(null)
  })
  it('the load is the midpoint in the unit asked, as setBandLoad rounds it', () => {
    expect(setSetupLoad(set(['w']), 'lb', RANGED, EMPTY_GEAR)).toBe(setBandLoad(set(['w']), 'lb', RANGED))
    expect(setSetupLoad(set(['w'], { bar: 'cyberbar' }), 'kg', RANGED, GEAR)).toBe(18.598)
    expect(setSetupLoad(set(null, { bar: 'cyberbar' }), 'lb', RANGED, GEAR)).toBe(11)
    expect(setSetupLoad(set(null), 'kg', RANGED, GEAR)).toBe(null)
  })
})

describe('the CyberPlate and X3 preset (fork)', () => {
  it('has HarambeFit\'s ids, its pounds in kg and its default', () => {
    expect(CYBERPLATE_X3.bars.map(b => [b.id, b.kg])).toEqual([
      ['cyberbar', 4.99], ['armbar', 4.99], ['handle', 0.454], ['tbar_v1', 1.588], ['tbar_v2', 2.495],
      ['kbar_v1', 4.627], ['ogbar', 4.99], ['x3_bar', 1.814], ['x3_long_bar', 2.722],
    ])
    expect(CYBERPLATE_X3.platforms.map(p => p.id)).toEqual(['cyberplate_main', 'cyberplate_side', 'door_anchor', 'the_plate_main', 'the_plate_side', 'travel_plate_main', 'travel_plate_side', 'x3_ground_plate'])
    expect(CYBERPLATE_X3.ropes.map(r => [r.id, r.len])).toEqual([['black', 5], ['yellow', 6], ['white', 12.5], ['blue', 29]])
    expect(CYBERPLATE_X3.dflt).toEqual({ bar: 'cyberbar', plat: 'cyberplate_main', rope: 'black' })
    expect(cleanGear(CYBERPLATE_X3)).toEqual(CYBERPLATE_X3)
  })
})
