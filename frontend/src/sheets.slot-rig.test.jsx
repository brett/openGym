// @vitest-environment happy-dom
// Band setups PR 6: a plan slot's doubling and gear in the exercise sheet, under its band chips.
// Saved as the slot's `rig` (lib/band-setup.ts cleanSlotRig); bands off saves none.
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { EXIDX } from './lib/exercises.ts'
import { DEF, useStore } from './store/useStore.js'
import { useUI } from './store/useUI.js'
import { bindUI } from './components/ui.jsx'
import { exConfigSheet } from './sheets.jsx'
import { mergeSlotEdit } from './lib/slot-edit.ts'

bindUI(useUI) // SelectRow opens its options as a sheet of the ui store

const BAND_EX = '0005' // band alternate biceps curl: its equipment is a band
const BANDS = [{ id: 'y', name: 'Yellow', color: '#f2c94c', kg: 5 }, { id: 'r', name: 'Red', color: '#eb5757', kg: 10 }]
const GEAR = { bars: [{ id: 'cb', name: 'CyberBar', kg: 4.99 }], platforms: [], ropes: [], dflt: {} }
const mounted = []
const mount = el => {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push(root)
  act(() => root.render(el))
  return host
}
function Sheet({ id }) {
  const sheet = useUI(s => s.sheets.find(x => x.id === id))
  return sheet ? sheet.render(() => useUI.getState().closeSheet(id)) : null
}
function open(existing, over = {}) {
  useStore.setState({ S: { ...structuredClone(DEF), bands: BANDS, bandGear: GEAR, ...over }, user: null })
  const onSave = vi.fn()
  exConfigSheet(EXIDX[BAND_EX], existing, onSave, null, null)
  const host = mount(<Sheet id={useUI.getState().sheets.at(-1).id} />)
  const save = () => act(() => [...host.querySelectorAll('button')].find(b => b.textContent.trim() === 'Save').click())
  return { host, save, onSave }
}
const button = (host, text) => [...host.querySelectorAll('button')].find(b => b.textContent === text)
const rowTitled = (host, title) => [...host.querySelectorAll('.lrow')].find(r => r.querySelector('.lrow-t')?.textContent === title)
function choose(host, rowTitle, option) {
  act(() => rowTitled(host, rowTitle).click())
  const pick = mount(<Sheet id={useUI.getState().sheets.at(-1).id} />)
  act(() => rowTitled(pick, option).click())
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  useUI.setState({ sheets: [] })
  document.body.innerHTML = ''
})
afterEach(() => { act(() => { mounted.splice(0).forEach(root => root.unmount()) }) })

describe('a plan slot\'s doubling and gear (band setups PR 6)', () => {
  it('saves Doubled and a bar as the slot\'s rig', () => {
    const v = open({ sets: 3, reps: 12, mode: 'reps', weight: 0, bands: ['r'] })
    act(() => button(v.host, 'Doubled').click())
    choose(v.host, 'Bar', 'CyberBar')
    v.save()
    expect(v.onSave.mock.calls[0][0]).toMatchObject({ bands: ['r'], rig: { dbl: true, bar: 'cb' } })
  })

  it('Singled and Doubled are disabled with no planned band, and doubling is not saved', () => {
    const v = open({ sets: 3, reps: 12, mode: 'reps', weight: 0, rig: { dbl: true, bar: 'cb' } })
    expect(v.host.querySelector('.setup-dbl-field').disabled).toBe(true)
    v.save()
    expect(v.onSave.mock.calls[0][0].rig).toEqual({ bar: 'cb' })
  })

  it('bands off saves no rig, and the merge drops the old one', () => {
    const slot = { id: BAND_EX, sets: 3, reps: 12, mode: 'reps', weight: 0, bands: ['r'], rig: { dbl: true, bar: 'cb' } }
    const v = open(slot, { bandEx: { [BAND_EX]: false } })
    expect(v.host.querySelector('.setup-dbl-field')).toBeNull()
    v.save()
    const saved = v.onSave.mock.calls[0][0]
    expect(saved).not.toHaveProperty('rig')
    expect(mergeSlotEdit(slot, saved)).not.toHaveProperty('rig')
  })

  // Codex (band setups PR 5 + 6): None was saved as no rig, which a session reads as "use the
  // defaults", so a default bar cleared here came back. None is saved as false.
  it('None on the only gear saves None (false), and Singled no doubling', () => {
    const v = open({ sets: 3, reps: 12, mode: 'reps', weight: 0, bands: ['r'], rig: { dbl: true, bar: 'cb' } })
    act(() => button(v.host, 'Singled').click())
    choose(v.host, 'Bar', 'None')
    v.save()
    expect(v.onSave.mock.calls[0][0].rig).toEqual({ bar: false })
  })

  it('shows the default gear a slot that names none starts with, and None keeps it away', () => {
    const dflt = { ...GEAR, dflt: { bar: 'cb' } }
    const v = open({ sets: 3, reps: 12, mode: 'reps', weight: 0, bands: ['r'] }, { bandGear: dflt })
    expect(rowTitled(v.host, 'Bar').querySelector('.lrow-v').textContent).toBe('CyberBar')
    choose(v.host, 'Bar', 'None')
    expect(rowTitled(v.host, 'Bar').querySelector('.lrow-v').textContent).toBe('None')
    v.save()
    expect(v.onSave.mock.calls[0][0].rig).toEqual({ bar: false })
  })

  it('a slot\'s own None reads None over a default; spacers alone keep the default bar', () => {
    const dflt = { ...GEAR, dflt: { bar: 'cb' } }
    const v = open({ sets: 3, reps: 12, mode: 'reps', weight: 0, bands: ['r'], rig: { bar: false } }, { bandGear: dflt })
    expect(rowTitled(v.host, 'Bar').querySelector('.lrow-v').textContent).toBe('None')
    const w = open({ sets: 3, reps: 12, mode: 'reps', weight: 0, bands: ['r'], rig: { sp: 2 } }, { bandGear: dflt })
    expect(rowTitled(w.host, 'Bar').querySelector('.lrow-v').textContent).toBe('CyberBar')
    w.save()
    expect(w.onSave.mock.calls[0][0].rig).toEqual({ sp: 2 })
  })
})
