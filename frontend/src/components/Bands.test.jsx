// @vitest-environment happy-dom
// Reddit band colours: the chips under a set pick and unpick bands, and with no bands yet the one
// chip opens the editor, where the usual five can be added in one tap.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { BandChips, bandsSheet } from './Bands.jsx'
import { BAND_COLORS, BAND_PALETTE, cleanBand, inBandPalette } from '../lib/bands.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root, host
const mount = el => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); act(() => root.render(el)) }
afterEach(() => { act(() => root?.unmount()); host?.remove() })

describe('BandChips', () => {
  it('shows each band and reports the tapped one, picked ones pressed', () => {
    useStore.setState(s => ({ S: { ...s.S, bands: [{ id: 'r', name: 'Red', color: '#eb5757' }, { id: 'y', name: 'Yellow', color: '#f2c94c' }] } }))
    const taps = []
    mount(<BandChips value={['y']} onToggle={id => taps.push(id)} />)
    const chips = [...host.querySelectorAll('button.chip.band')]
    expect(chips.map(b => b.textContent)).toEqual(['Red', 'Yellow'])
    expect(chips.map(b => b.getAttribute('aria-pressed'))).toEqual(['false', 'true'])
    act(() => chips[0].click())
    expect(taps).toEqual(['r'])
  })

  it('without bands offers to add them, opening the editor', () => {
    useStore.setState(s => ({ S: { ...s.S, bands: [] } }))
    const opened = []
    const was = useUI.getState().openSheet
    useUI.setState({ openSheet: fn => opened.push(fn) })
    try {
      mount(<BandChips value={[]} onToggle={() => {}} />)
      const add = host.querySelector('button.chip.add')
      expect(add.textContent).toMatch(/Add your bands/)
      act(() => add.click())
      expect(opened).toHaveLength(1)
    } finally { useUI.setState({ openSheet: was }) }
  })
})

// Night QA 146: every keystroke saved a trimmed name, so "Extra Heavy" came out "ExtraHeavy" and
// an emptied name snapped back to the old one.
describe('the band editor', () => {
  const type = (input, value) => act(() => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  it('keeps the spaces you type, and an emptied name is yours to retype', () => {
    useStore.setState(s => ({ S: { ...s.S, bands: [{ id: 'r', name: 'Red', color: '#eb5757' }] } }))
    let sheet = null
    const was = useUI.getState().openSheet
    useUI.setState({ openSheet: fn => { sheet = fn } })
    try {
      bandsSheet()
      mount(sheet(() => {}))
      act(() => host.querySelector('.bandrow-main').click())
      const [name, level] = host.querySelectorAll('.bandedit input')
      type(name, 'Extra ')
      expect(name.value).toBe('Extra ')
      type(name, 'Extra Heavy')
      type(level, 'Level 3')
      expect(useStore.getState().S.bands[0]).toMatchObject({ name: 'Extra Heavy', level: 'Level 3' })
      type(name, '')
      expect(name.value).toBe('')
      type(name, 'Mini')
      expect(useStore.getState().S.bands[0].name).toBe('Mini')
    } finally { useUI.setState({ openSheet: was }) }
  })
})

// .cognative on Discord: three greens on one rack could not be told apart. The editor offers each
// hue light, middle and dark, and any colour at all through the system picker; band.color stays
// the #rrggbb it always was.
describe('band colours', () => {
  const openEditor = bands => {
    useStore.setState(s => ({ S: { ...s.S, bands } }))
    let sheet = null
    const was = useUI.getState().openSheet
    useUI.setState({ openSheet: fn => { sheet = fn } })
    bandsSheet()
    useUI.setState({ openSheet: was })
    mount(sheet(() => {}))
    act(() => host.querySelector('.bandrow-main').click())
  }
  it('offers light, middle and dark of every hue, the old eight among them', () => {
    expect(BAND_PALETTE).toHaveLength(3)
    expect(new Set(BAND_PALETTE.map(r => r.length)).size).toBe(1)
    const all = BAND_PALETTE.flat()
    expect(new Set(all).size).toBe(all.length)
    for (const c of BAND_COLORS) expect(all).toContain(c)
    for (const c of all) expect(c).toMatch(/^#[0-9a-f]{6}$/)
    // three greens a person can tell apart
    expect(BAND_PALETTE.map(r => r[7])).toEqual(['#a8e6b8', '#27ae60', '#145c32'])
  })
  it('picks a swatch and a colour from the picker, stored as a hex', () => {
    openEditor([{ id: 'g', name: 'Green', color: '#27ae60' }])
    const sw = [...host.querySelectorAll('.bandswatches [role=radio]')]
    expect(sw).toHaveLength(BAND_PALETTE.flat().length)
    // Each swatch is named for a screen reader, not read out as its hex code (QA 1.4.7).
    expect(host.querySelector('.bandswatches [aria-checked=true]').getAttribute('aria-label')).toBe('Green')
    act(() => sw.find(b => b.getAttribute('aria-label') === 'Dark Green').click())
    expect(useStore.getState().S.bands[0].color).toBe('#145c32')
    const input = host.querySelector('input[type=color]')
    expect(input.closest('.bandcustom').classList.contains('on')).toBe(false)
    act(() => {
      input.value = '#7FFF00'
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(useStore.getState().S.bands[0].color).toBe('#7fff00')
    expect(host.querySelector('.bandswatches [aria-checked=true]')).toBeNull()
    expect(host.querySelector('.bandcustom').classList.contains('on')).toBe(true)
  })
  it('keeps any hex a band was saved with, as an older app does', () => {
    expect(cleanBand({ id: 'x', name: 'Lime', color: '#7FFF00' }).color).toBe('#7fff00')
    expect(inBandPalette('#7fff00')).toBe(false)
    expect(inBandPalette('#A82828')).toBe(true)
  })
})

// Band setups PR 1: the single Resistance field became a Range, low and high in the profile's unit
// (one value is both), plus an optional Kit, stored in S.bandSpecs apart from the band.
describe('the band editor\'s range and kit', () => {
  const type = (input, value) => act(() => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  const open = S => {
    useStore.setState(s => ({ S: { ...s.S, bandSpecs: undefined, ...S } }))
    let sheet = null
    const was = useUI.getState().openSheet
    useUI.setState({ openSheet: fn => { sheet = fn } })
    bandsSheet()
    useUI.setState({ openSheet: was })
    mount(sheet(() => {}))
    act(() => host.querySelector('.bandrow-main').click())
  }
  const field = label => host.querySelector(`.bandedit input[aria-label^="${label}"]`)
  const state = () => useStore.getState().S

  it('a low and a high in lb write the spec in kg and the band\'s kg as the midpoint', () => {
    open({ unit: 'lb', bands: [{ id: 'w', name: 'White', color: '#ffffff' }] })
    type(field('Low'), '20')
    expect(state().bandSpecs.w).toEqual({ lo: 9.072, hi: 9.072, mid: 9.072 })
    type(field('High'), '40')
    expect(state().bandSpecs.w).toEqual({ lo: 9.072, hi: 18.144, mid: 13.608 })
    expect(state().bands[0].kg).toBe(13.61)
    expect(host.querySelector('.bandrow-main').textContent).toContain('20–40 lb')
  })

  it('one value is low and high, and typing the low again moves both', () => {
    open({ unit: 'kg', bands: [{ id: 'r', name: 'Red', color: '#eb5757' }] })
    type(field('Low'), '1')
    type(field('Low'), '12')
    expect(state().bandSpecs.r).toEqual({ lo: 12, hi: 12, mid: 12 })
    expect(field('High').value).toBe('')
    expect(field('High').getAttribute('placeholder')).toBe('12')
  })

  it('an older band\'s kg shows as its low, and clearing it keeps the spec\'s other keys', () => {
    open({ unit: 'kg', bands: [{ id: 'r', name: 'Red', color: '#eb5757', kg: 10 }], bandSpecs: { r: { kit: 'x3', curve: [[0, 0]] } } })
    expect(field('Low').value).toBe('10')
    type(field('Low'), '')
    expect(state().bandSpecs.r).toEqual({ kit: 'x3', curve: [[0, 0]] })
    expect('kg' in state().bands[0]).toBe(false)
  })

  it('a kit is written in the spec beside the range', () => {
    open({ unit: 'kg', bands: [{ id: 'r', name: 'Red', color: '#eb5757', kg: 10 }], bandSpecs: { r: { lo: 9, hi: 11, mid: 10, loop: 41 } } })
    type(field('Kit'), 'X3 ')
    expect(state().bandSpecs.r).toEqual({ lo: 9, hi: 11, mid: 10, loop: 41, kit: 'X3' })
    type(field('Kit'), '')
    expect(state().bandSpecs.r).toEqual({ lo: 9, hi: 11, mid: 10, loop: 41 })
  })

  it('a range an older app left behind shows with a note to check it', () => {
    open({ unit: 'kg', bands: [{ id: 'r', name: 'Red', color: '#eb5757', kg: 14 }], bandSpecs: { r: { lo: 9, hi: 11, mid: 10 } } })
    expect(field('Low').value).toBe('9')
    expect(field('High').value).toBe('11')
    expect(host.querySelector('.bandedit').textContent).toContain('Changed on another device: check the range')
    expect(host.querySelector('.bandrow-main').textContent).toContain('14 kg')
    type(field('High'), '12')
    expect(state().bandSpecs.r).toEqual({ lo: 9, hi: 12, mid: 10.5 })
    expect(host.querySelector('.bandedit').textContent).not.toContain('Changed on another device')
  })

  it('removing a band takes its spec with it', () => {
    open({ unit: 'kg', bands: [{ id: 'r', name: 'Red', color: '#eb5757', kg: 10 }, { id: 'y', name: 'Yellow', color: '#f2c94c' }], bandSpecs: { r: { lo: 9, hi: 11, mid: 10 }, y: { kit: 'a' } } })
    act(() => [...host.querySelectorAll('.bandedit button')].find(b => /Remove/.test(b.textContent)).click())
    expect(state().bands.map(b => b.id)).toEqual(['y'])
    expect(state().bandSpecs).toEqual({ y: { kit: 'a' } })
  })
})
