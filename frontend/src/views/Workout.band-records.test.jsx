// @vitest-environment happy-dom
// Band setups PR 5: a band set is held against its own setup. The first set at a setup the
// exercise has not had gets a quiet "New setup" line, never a trophy or a sound.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Workout from './Workout.jsx'
import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { beep, vibrate } from '../lib/sound.js'
import { setKnownBands } from '../lib/bands.js'

vi.mock('../lib/sound.js', () => ({ prepareAudio: vi.fn(), beep: vi.fn(), vibrate: vi.fn(), alertBuzz: vi.fn(), unlock: vi.fn(), restOver: vi.fn() }))
vi.mock('../lib/api.js', () => ({ api: vi.fn(() => Promise.resolve({})) }))
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const clone = value => JSON.parse(JSON.stringify(value))
const ROW = '1003'
const BANDS = [{ id: 'r', name: 'Red', color: '#eb5757', kg: 10 }, { id: 'y', name: 'Yellow', color: '#f2c94c', kg: 5 }]

let root, container
beforeEach(() => { useUI.setState({ sheets: [], toastMsg: '', timer: null, work: null }); vi.mocked(beep).mockClear(); vi.mocked(vibrate).mockClear(); setKnownBands(BANDS) })
afterEach(() => { if (root) act(() => root.unmount()); container?.remove(); root = container = null; setKnownBands([]) })

function mount(sets, { entries = null, patch = {}, editing = false } = {}) {
  const S = clone(DEF)
  Object.assign(S, { unit: 'kg', workoutView: 'list', sound: true, bands: BANDS }, patch)
  S.workouts = [{ id: 'old', d: '2026-10-01', start: new Date('2026-10-01T17:00:00').getTime(), name: 'Bands', entries: [
    { id: ROW, target: { mode: 'reps', sets: 2, reps: 10 }, sets: [{ w: 0, r: 10, done: true, bands: ['r'] }, { w: 0, r: 9, done: true, bands: ['r'] }] },
  ] }]
  S.active = { id: 'a', d: '2026-10-09', start: Date.now(), routineId: null, name: 'Bands', bw: null, cur: 0, workoutView: 'list', entries: entries || [
    { id: ROW, target: { mode: 'reps', sets: sets.length, reps: 10 }, sets },
  ] }
  if (editing) S.active.editingWorkoutId = 'edited'
  useStore.setState({ S, user: null })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => root.render(<MemoryRouter><Workout /></MemoryRouter>))
}
const tickRow = n => {
  const tick = container.querySelectorAll('.setrow')[n].querySelector('[role="checkbox"], input[type="checkbox"], button.ck, .ck')
  act(() => { tick.click() })
}

describe('record marks for band sets', () => {
  it('a new setup gets a quiet line, no trophy and no sound', () => {
    mount([{ w: 0, r: 8, done: false, bands: ['y'] }])
    tickRow(0)
    const line = container.querySelector('.setrec-new')
    expect(line.textContent).toBe('New setup · 8 reps')
    expect(container.querySelector('.setrec')).toBe(null)
    expect(vibrate).not.toHaveBeenCalledWith([40, 60, 40, 60, 120])
    expect(vi.mocked(beep).mock.calls.some(c => c[1] === 1760)).toBe(false)
  })
  it('more reps at a setup it had is a trophy that says so', () => {
    mount([{ w: 0, r: 11, done: false, bands: ['r'] }])
    tickRow(0)
    expect(container.querySelector('.setrec').textContent).toContain('Most reps at this setup')
    expect(vibrate).toHaveBeenCalledWith([40, 60, 40, 60, 120])
  })
  it('no "how close to a record" hint under an open band set', () => {
    mount([{ w: 0, r: 8, done: false, bands: ['r'] }])
    expect(container.querySelector('.setrec-hint:not(.setrec-new)')).toBe(null)
  })
  it('a second entry of the exercise is held against the first, live and in the cheer', () => {
    mount(null, { entries: [
      { id: ROW, target: { mode: 'reps', sets: 1, reps: 10 }, sets: [{ w: 0, r: 12, done: true, bands: ['r'] }] },
      { id: ROW, target: { mode: 'reps', sets: 1, reps: 10 }, sets: [{ w: 0, r: 11, done: false, bands: ['r'] }] },
    ] })
    // The first entry's 12 beat the history's 10: its trophy shows.
    expect(container.querySelectorAll('.setrec')).toHaveLength(1)
    tickRow(1)
    // 11 does not beat the 12 an entry earlier in this workout: no second trophy, no buzz.
    expect(container.querySelectorAll('.setrec')).toHaveLength(1)
    expect(vibrate).not.toHaveBeenCalledWith([40, 60, 40, 60, 120])
  })
  it('nothing shows while a saved workout is edited: its marks are History\'s', () => {
    mount([{ w: 0, r: 8, done: false, bands: ['y'] }])
    tickRow(0)
    expect(container.querySelector('.setrec-new')).not.toBe(null)
    act(() => root.unmount()); container.remove(); root = null
    mount(null, { entries: [{ id: ROW, target: { mode: 'reps', sets: 1, reps: 10 }, sets: [{ w: 0, r: 8, done: true, bands: ['y'] }] }], editing: true })
    expect(container.querySelector('.setrec-new, .setrec, .setrec-hint')).toBe(null)
  })
  it('a per-side band row says the most reps of its done sides', () => {
    mount(null, { entries: [{ id: ROW, target: { mode: 'reps', sets: 1, reps: 10, side: true }, sets: [
      { w: 0, r: 9, done: false, bands: ['y'], sides: { L: { w: 0, r: 7, done: true }, R: { w: 0, r: 9, done: false } } },
    ] }] })
    const right = [...container.querySelectorAll('[role="checkbox"], input[type="checkbox"]')].find(el => /Right/.test(el.getAttribute('aria-label') || ''))
    act(() => { right.click() })
    expect(container.querySelector('.setrec-new')?.textContent).toBe('New setup · 9 reps')
  })
})

describe('last time per setup on the list', () => {
  it('under each band set: its own setup and set number, else last session\'s set with its setup', () => {
    mount([{ w: 0, r: 0, done: false, bands: ['r'] }, { w: 0, r: 0, done: false, bands: ['y'] }])
    expect([...container.querySelectorAll('.setup-last')].map(x => x.textContent)).toEqual(['Last time: 10', 'Last time: 9 · Red'])
  })
})
