// @vitest-environment happy-dom
// Band setups PR 6: Settings, Equipment, Bars, platforms and ropes.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { bindUI } from './ui.jsx'
import { gearSheet } from './BandGear.jsx'

vi.mock('../lib/api.js', () => ({ api: vi.fn(() => Promise.resolve({})) }))
globalThis.IS_REACT_ACT_ENVIRONMENT = true
bindUI(useUI)

const clone = v => JSON.parse(JSON.stringify(v))
let roots = []
const mount = el => {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  act(() => root.render(el))
  roots.push([root, host])
  return host
}
function Sheet({ id }) {
  const sheet = useUI(s => s.sheets.find(x => x.id === id))
  return sheet ? sheet.render(() => useUI.getState().closeSheet(id)) : null
}
const open = () => { gearSheet(); return mount(<Sheet id={useUI.getState().sheets.at(-1).id} />) }
const gear = () => useStore.getState().S.bandGear
const button = (host, text) => [...host.querySelectorAll('button')].find(b => b.textContent === text)
// As a person types: the native setter, so React sees the change (as Bands.test.jsx types).
const type = (input, value) => act(() => {
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
})
const rowTitled = (host, title) => [...host.querySelectorAll('.lrow')].find(r => r.querySelector('.lrow-t')?.textContent === title)
function withState(patch = {}) {
  const S = clone(DEF)
  Object.assign(S, { unit: 'lb' }, patch)
  useStore.setState({ S, user: null })
}
beforeEach(() => { useUI.setState({ sheets: [], toastMsg: '', timer: null, work: null }) })
afterEach(() => { for (const [root, host] of roots) { act(() => root.unmount()); host.remove() } roots = [] })

describe('the gear sheet', () => {
  it('adds a bar, a platform and a rope, named by position', () => {
    withState()
    const host = open()
    act(() => button(host, 'Add a bar').click())
    act(() => button(host, 'Add a platform').click())
    act(() => button(host, 'Add a rope').click())
    expect(gear().bars.map(b => [b.name, b.kg])).toEqual([['Bar 1', 0]])
    expect(gear().platforms.map(p => p.name)).toEqual(['Platform 1'])
    expect(gear().ropes.map(r => r.name)).toEqual(['Rope 1'])
    expect(gear().bars[0].id).toMatch(/^g-[0-9a-z]+$/)
  })

  it('a bar\'s weight is typed in the profile\'s unit and saved in kg when the field is left', () => {
    withState({ bandGear: { bars: [{ id: 'cb', name: 'CyberBar', kg: 0 }] } })
    const host = open()
    act(() => rowTitled(host, 'CyberBar').click())
    const field = host.querySelector('input[aria-label="Weight (lb)"]')
    act(() => field.focus())
    type(field, '1')
    type(field, '11')
    expect(gear().bars[0].kg).toBe(0)
    act(() => field.blur())
    expect(gear().bars[0].kg).toBe(4.99)
  })

  it('clearing a bar\'s weight saves 0', () => {
    withState({ bandGear: { bars: [{ id: 'cb', name: 'CyberBar', kg: 4.99 }] } })
    const host = open()
    act(() => rowTitled(host, 'CyberBar').click())
    const field = host.querySelector('input[aria-label="Weight (lb)"]')
    act(() => field.focus())
    type(field, '')
    act(() => field.blur())
    expect(gear().bars[0].kg).toBe(0)
  })

  it('removing an entry clears a default that pointed at it', () => {
    withState({ bandGear: { ropes: [{ id: 'bk', name: 'Black' }], dflt: { rope: 'bk' } } })
    const host = open()
    act(() => rowTitled(host, 'Black').click())
    act(() => button(host, 'Remove Black').click())
    expect(gear()).toBeUndefined()
  })

  it('picks the defaults', () => {
    withState({ bandGear: { bars: [{ id: 'cb', name: 'CyberBar', kg: 4.99 }] } })
    const host = open()
    act(() => rowTitled(host, 'Bar').click())
    const pick = mount(<Sheet id={useUI.getState().sheets.at(-1).id} />)
    act(() => rowTitled(pick, 'CyberBar').click())
    expect(gear().dflt).toEqual({ bar: 'cb' })
  })

  it('the preset adds the CyberPlate and X3 gear once (fork)', () => {
    withState()
    const host = open()
    act(() => button(host, 'Add the CyberPlate and X3 gear').click())
    expect(gear().bars).toHaveLength(9)
    expect(gear().dflt).toEqual({ bar: 'cyberbar', plat: 'cyberplate_main', rope: 'black' })
    expect(button(host, 'Add the CyberPlate and X3 gear')).toBeUndefined()
  })

  it('stops adding at 24', () => {
    withState({ bandGear: { ropes: Array.from({ length: 24 }, (_, i) => ({ id: 'r' + i, name: 'R' + i })) } })
    const host = open()
    expect(button(host, 'Add a rope')).toBeUndefined()
    expect(button(host, 'Add a bar')).toBeTruthy()
  })
  it('a weight typed and not left is saved when the entry closes; an untouched one keeps its stored kg', () => {
    withState({ bandGear: { bars: [{ id: 'kb', name: 'K-Bar V1', kg: 4.627 }, { id: 'cb', name: 'CyberBar', kg: 0 }] } })
    const host = open()
    act(() => rowTitled(host, 'K-Bar V1').click())
    act(() => rowTitled(host, 'K-Bar V1').click())
    expect(gear().bars[0].kg).toBe(4.627)
    act(() => rowTitled(host, 'CyberBar').click())
    const field = host.querySelector('input[aria-label="Weight (lb)"]')
    act(() => field.focus())
    type(field, '999')
    act(() => rowTitled(host, 'CyberBar').click())
    expect(gear().bars[1].kg).toBe(200)
  })

  it('renames an entry, keeping keys it does not know', () => {
    withState({ bandGear: { platforms: [{ id: 'p', name: 'Plate', span: 22, extra: 1 }], future: true } })
    const host = open()
    act(() => rowTitled(host, 'Plate').click())
    type(host.querySelector('input[aria-label="Name"]'), 'CyberPlate')
    expect(gear().platforms).toEqual([{ id: 'p', name: 'CyberPlate', span: 22, extra: 1 }])
    expect(gear().future).toBe(true)
  })

  it('the preset keeps an existing entry and default (fork)', () => {
    withState({ bandGear: { bars: [{ id: 'cyberbar', name: 'My bar', kg: 5 }], ropes: [{ id: 'bk', name: 'Mine' }], dflt: { rope: 'bk' } } })
    const host = open()
    act(() => button(host, 'Add the CyberPlate and X3 gear').click())
    expect(gear().bars[0]).toEqual({ id: 'cyberbar', name: 'My bar', kg: 5 })
    expect(gear().dflt).toEqual({ bar: 'cyberbar', plat: 'cyberplate_main', rope: 'bk' })
  })
})
