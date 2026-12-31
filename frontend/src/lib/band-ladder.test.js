// Band setups PR 3: the mid-force ladder. HarambeFit's catalogue, singled and doubled, against
// sequences worked out by hand in pounds (exact arithmetic, ties to the simplest combination).
import { describe, expect, it } from 'vitest'
import { buildLadder, ladderStateOf, withLadderEntry, nextSetupUp, LADDER_SAME_KG } from './band-ladder.ts'
import { withBandRanges, nextBandsUp, KG_PER_LB } from './bands.js'

const kg = lb => Math.round(lb * KG_PER_LB * 1000) / 1000
// HarambeFit's bands (lb), stored as a preset would: kg to 0.001.
const CAT = [['orange', 5, 10], ['yellow', 10, 20], ['white', 20, 40], ['ltgreen', 40, 80], ['hvgreen', 80, 160], ['black', 100, 200], ['blue', 160, 320]]
const BANDS = CAT.map(([id, lo, hi]) => ({ id, name: id, color: '#8d8d8d', kg: Math.round((kg(lo) + kg(hi)) / 2 * 100) / 100 }))
const SPECS = Object.fromEntries(CAT.map(([id, lo, hi]) => [id, { lo: kg(lo), hi: kg(hi), mid: Math.round((kg(lo) + kg(hi)) / 2 * 1000) / 1000, kit: 'harambe' }]))
const S = { bands: BANDS, bandSpecs: SPECS }
// A step keeps the profile's band order (lightest first); the sorted ids only break ties.
function inListOrder(ids) { return ids.slice().sort((a, b) => CAT.findIndex(c => c[0] === a) - CAT.findIndex(c => c[0] === b)) }

// Worked out in pounds: every subset's midpoint, equal ones keeping the fewest bands, then the
// smallest sorted id list. Doubled is the same order at twice the midpoint.
const SINGLED = `7.5:orange 15:yellow 22.5:orange+yellow 30:white 37.5:orange+white 45:white+yellow 52.5:orange+white+yellow
60:ltgreen 67.5:ltgreen+orange 75:ltgreen+yellow 82.5:ltgreen+orange+yellow 90:ltgreen+white 97.5:ltgreen+orange+white
105:ltgreen+white+yellow 112.5:ltgreen+orange+white+yellow 120:hvgreen 127.5:hvgreen+orange 135:hvgreen+yellow
142.5:hvgreen+orange+yellow 150:black 157.5:black+orange 165:black+yellow 172.5:black+orange+yellow 180:black+white
187.5:black+orange+white 195:black+white+yellow 202.5:black+orange+white+yellow 210:black+ltgreen 217.5:black+ltgreen+orange
225:black+ltgreen+yellow 232.5:black+ltgreen+orange+yellow 240:blue 247.5:blue+orange 255:blue+yellow 262.5:blue+orange+yellow
270:black+hvgreen 277.5:black+hvgreen+orange 285:black+hvgreen+yellow 292.5:black+hvgreen+orange+yellow 300:blue+ltgreen
307.5:blue+ltgreen+orange 315:blue+ltgreen+yellow 322.5:blue+ltgreen+orange+yellow 330:black+hvgreen+ltgreen
337.5:black+hvgreen+ltgreen+orange 345:black+hvgreen+ltgreen+yellow 360:blue+hvgreen 367.5:blue+hvgreen+orange
375:blue+hvgreen+yellow 382.5:blue+hvgreen+orange+yellow 390:black+blue 397.5:black+blue+orange 405:black+blue+yellow
412.5:black+blue+orange+yellow 420:black+blue+white 427.5:black+blue+orange+white 435:black+blue+white+yellow
450:black+blue+ltgreen 457.5:black+blue+ltgreen+orange 465:black+blue+ltgreen+yellow 480:black+blue+ltgreen+white
510:black+blue+hvgreen 517.5:black+blue+hvgreen+orange 525:black+blue+hvgreen+yellow 540:black+blue+hvgreen+white
570:black+blue+hvgreen+ltgreen`.split(/\s+/).map(x => { const [m, ids] = x.split(':'); return [Number(m), inListOrder(ids.split('+'))] })

const ranged = withBandRanges(BANDS, SPECS)
const asLb = e => Math.round(e.mid / KG_PER_LB * 10) / 10

describe('HarambeFit\'s catalogue', () => {
  it('singled: every midpoint once, in order, the simplest kept', () => {
    const { entries, subsets } = buildLadder(ranged, false)
    expect(subsets).toBe(7 + 21 + 35 + 35)
    expect(entries.map(e => [asLb(e), e.ids])).toEqual(SINGLED)
  })
  it('doubled: the same combinations at twice the midpoint', () => {
    const { entries } = buildLadder(ranged, true)
    expect(entries.map(e => [asLb(e), e.ids])).toEqual(SINGLED.map(([m, ids]) => [m * 2, ids]))
  })
  it('Black and Hv Green + White, a gram apart in kg, are one step: Black, the simpler', () => {
    const { entries } = buildLadder(ranged, false)
    const at150 = entries.filter(e => Math.abs(asLb(e) - 150) < 1)
    expect(at150.map(e => e.ids)).toEqual([['black']])
    expect(LADDER_SAME_KG).toBe(0.01)
  })
})

describe('stepping', () => {
  it('heavier is the first midpoint above the set\'s own, lighter the last below, at its doubling', () => {
    const st = ladderStateOf(S, { bands: ['hvgreen', 'white'] })
    // Hv Green + White is 150 lb, the same as Black: the steps go past it, not to it.
    expect(st.heavier.ids).toEqual(['orange', 'black'])
    expect(st.lighter.ids).toEqual(['orange', 'yellow', 'hvgreen'])
    const dbl = ladderStateOf(S, { bands: ['white'], rig: { dbl: true } })
    expect(asLb(dbl.heavier)).toBe(75)
    expect(asLb(dbl.lighter)).toBe(45)
  })
  it('counts count: two Whites are 60 lb, so heavier is 67.5', () => {
    expect(asLb(ladderStateOf(S, { bands: ['white'], rig: { n: { white: 2 } } }).heavier)).toBe(67.5)
  })
  it('lighter from the bottom is none, and an empty setup has no lighter but the lightest as heavier', () => {
    expect(ladderStateOf(S, { bands: ['orange'] }).lighter).toBeNull()
    const empty = ladderStateOf(S, {})
    expect(empty.lighter).toBeNull()
    expect(empty.heavier.ids).toEqual(['orange'])
    expect(ladderStateOf(S, { bands: ['black', 'blue', 'hvgreen', 'ltgreen'] }).heavier).toBeNull()
  })
  it('a band of the set without a range disables it', () => {
    const S2 = { bands: [...BANDS, { id: 'plain', name: 'Plain', color: '#8d8d8d' }], bandSpecs: SPECS }
    expect(ladderStateOf(S2, { bands: ['white', 'plain'] })).toMatchObject({ off: 'unranged', lighter: null, heavier: null })
    // Unranged bands are simply left off the ladder of a set that does not use them.
    expect(ladderStateOf(S2, { bands: ['white'] }).heavier.ids).toEqual(['orange', 'white'])
  })
  it('a band with only kg is on the ladder at [kg, kg]', () => {
    const plain = { bands: [{ id: 'a', name: 'A', color: '#8d8d8d', kg: 10 }, { id: 'b', name: 'B', color: '#8d8d8d', kg: 15 }] }
    expect(ladderStateOf(plain, { bands: ['b'] }).heavier.ids).toEqual(['a', 'b'])
    expect(ladderStateOf(plain, { bands: ['b'] }).lighter.ids).toEqual(['a'])
  })
  it('equal midpoints keep the fewest bands, then the smallest sorted ids; the bands stay in list order', () => {
    const eq = { bands: [{ id: 'c', name: 'C', color: '#8d8d8d', kg: 10 }, { id: 'a', name: 'A', color: '#8d8d8d', kg: 5 }, { id: 'b', name: 'B', color: '#8d8d8d', kg: 5 }, { id: 'd', name: 'D', color: '#8d8d8d', kg: 10 }] }
    const { entries } = buildLadder(withBandRanges(eq.bands, null), false)
    expect(entries.map(e => [e.mid, e.ids])).toEqual([
      [5, ['a']], [10, ['c']], [15, ['c', 'a']], [20, ['c', 'd']], [25, ['c', 'a', 'd']], [30, ['c', 'a', 'b', 'd']],
    ])
  })
  it('kits never mix: the ladder is the set\'s kit only', () => {
    const mixed = { bands: [...BANDS, { id: 'x3w', name: 'X3 White', color: '#ffffff', kg: 30 }], bandSpecs: { ...SPECS, x3w: { kit: 'x3' } } }
    const st = ladderStateOf(mixed, { bands: ['white'] })
    expect(st.kit).toBe('harambe')
    expect(st.heavier.ids).toEqual(['orange', 'white'])
    const x3 = ladderStateOf(mixed, { bands: ['x3w'] })
    expect(x3.kit).toBe('x3')
    expect(x3.heavier).toBeNull()
    expect(x3.lighter).toBeNull()
    // An empty setup follows the kit asked for (the sheet's tab).
    expect(ladderStateOf(mixed, {}, 'x3').heavier.ids).toEqual(['x3w'])
  })
  it('12 bands give 793 subsets', () => {
    const twelve = Array.from({ length: 12 }, (_, i) => ({ id: 'b' + String(i).padStart(2, '0'), name: 'B' + i, color: '#8d8d8d', kg: 1 + i * 1.37 }))
    const { entries, subsets } = buildLadder(withBandRanges(twelve, null), false)
    expect(subsets).toBe(12 + 66 + 220 + 495)
    expect(entries[0]).toEqual({ ids: ['b00'], mid: 1, complexity: 11 })
    expect(entries.at(-1)).toEqual({ ids: ['b08', 'b09', 'b10', 'b11'], mid: 56.06, complexity: 44 })
  })
  it('24 bands, the most a profile holds, give 12,950 subsets', () => {
    const many = Array.from({ length: 24 }, (_, i) => ({ id: 'b' + String(i).padStart(2, '0'), name: 'B' + i, color: '#8d8d8d', kg: 1 + i * 1.37 }))
    const { subsets } = buildLadder(withBandRanges(many, null), false)
    expect(subsets).toBe(24 + 276 + 2024 + 10626)
  })
  it('an empty setup without a tab climbs in the kit of the lightest band that has a range', () => {
    const two = { bands: [
      { id: 'plain', name: 'Plain', color: '#8d8d8d' },
      { id: 'big', name: 'Big', color: '#8d8d8d', kg: 20 },
      { id: 'small', name: 'Small', color: '#8d8d8d', kg: 5 },
    ], bandSpecs: { plain: { kit: 'a' }, big: { kit: 'b' }, small: { kit: 'c' } } }
    const st = ladderStateOf(two, {})
    expect(st.kit).toBe('c')
    expect(st.heavier.ids).toEqual(['small'])
  })
  it('kits match whatever their case and spacing', () => {
    const k = { bands: [{ id: 'a', name: 'A', color: '#8d8d8d', kg: 5 }, { id: 'b', name: 'B', color: '#8d8d8d', kg: 10 }],
      bandSpecs: { a: { kit: 'Harambe 38in' }, b: { kit: ' harambe  38IN' } } }
    expect(ladderStateOf(k, { bands: ['a'] }).heavier.ids).toEqual(['b'])
    expect(ladderStateOf(k, {}, 'HARAMBE 38in').heavier.ids).toEqual(['a'])
  })
  // Review N1: a deleted band that is first used to give the set the kit '', in which no band is.
  it('a deleted band first in the set does not change the kit: the ladder is the first existing band\'s', () => {
    const k = { bands: [{ id: 'a', name: 'A', color: '#8d8d8d', kg: 5 }, { id: 'b', name: 'B', color: '#8d8d8d', kg: 10 }],
      bandSpecs: { a: { kit: 'X3', lo: 4, hi: 6, mid: 5 }, b: { kit: 'X3', lo: 9, hi: 11, mid: 10 } } }
    for (const bands of [['gone', 'a'], ['a', 'gone']]) {
      expect(ladderStateOf(k, { bands })).toMatchObject({ off: 'deleted', missing: 'gone', valued: true, kit: 'X3' })
    }
  })
  it('says which band is missing a range, a deleted band, and a kit with no values at all', () => {
    const S2 = { bands: [...BANDS, { id: 'plain', name: 'Plain', color: '#8d8d8d' }], bandSpecs: SPECS }
    expect(ladderStateOf(S2, { bands: ['white', 'plain'] })).toMatchObject({ off: 'unranged', missing: 'plain', valued: true })
    expect(ladderStateOf(S2, { bands: ['white', 'gone'] })).toMatchObject({ off: 'deleted', missing: 'gone', valued: true })
    const none = { bands: [{ id: 'p', name: 'P', color: '#8d8d8d' }, { id: 'q', name: 'Q', color: '#8d8d8d' }] }
    expect(ladderStateOf(none, { bands: ['p'] })).toMatchObject({ off: 'unranged', valued: false })
    expect(ladderStateOf(none, {})).toMatchObject({ off: null, valued: false, heavier: null })
    expect(ladderStateOf(S2, { bands: ['white'] })).toMatchObject({ off: null, missing: null, valued: true })
  })
  it('a step puts the entry\'s bands on the set, one of each, doubling and other rig keys kept', () => {
    const set = { r: 8, bands: ['white'], rig: { n: { white: 2 }, dbl: true, bar: 'cyberbar' } }
    expect(withLadderEntry(set, { ids: ['black', 'orange'], mid: 1, complexity: 22 })).toEqual({ r: 8, bands: ['black', 'orange'], rig: { dbl: true, bar: 'cyberbar' } })
  })
})

describe('the climb progression takes', () => {
  const up = (S2, cur) => nextSetupUp(S2, cur, ids => nextBandsUp(ids, withBandRanges(S2.bands, S2.bandSpecs)))
  it('the ladder at the set\'s own doubling when every band has a value', () => {
    expect(up(S, { bands: ['white'] })).toEqual({ ids: ['orange', 'white'], doubled: false })
    expect(up(S, { bands: ['white'], rig: { dbl: true } })).toEqual({ ids: ['orange', 'white'], doubled: true })
    expect(up(S, { bands: ['black', 'blue', 'hvgreen', 'ltgreen'] })).toBeNull()
  })
  it('nextBandsUp\'s list order for bands without values and no count above one', () => {
    const NOKG = BANDS.slice(0, 3).map(({ kg: _k, ...b }) => b)
    expect(up({ bands: NOKG }, { bands: ['yellow'] })).toEqual({ ids: ['white'], doubled: false })
  })
  it('a counted setup with an unvalued band climbs by nextBandsUp on its distinct ids (band setups PR 4)', () => {
    const S2 = { bands: [...BANDS, { id: 'plain', name: 'Plain', color: '#8d8d8d' }], bandSpecs: SPECS }
    const list = withBandRanges(S2.bands, S2.bandSpecs)
    const one = up(S2, { bands: ['plain'], rig: { n: { plain: 2 } } })
    expect(one).not.toBeNull()
    expect(one).toEqual({ ids: nextBandsUp(['plain'], list), doubled: false })
    expect(up(S2, { bands: ['plain', 'white'], rig: { n: { white: 2 }, dbl: true } })).toEqual({ ids: nextBandsUp(['plain', 'white'], list), doubled: true })
  })
})
