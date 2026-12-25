// @vitest-environment happy-dom
// A band exercise's bodyweight load field is a vest or a held weight on top of the bands, so it
// folds behind one "+ Extra weight" until a set has some. A dip or a pull-up keeps "Added (kg)".
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Workout from './Workout.jsx'
import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'

vi.mock('../lib/sound.js', () => ({ prepareAudio: vi.fn(), beep: vi.fn(), vibrate: vi.fn(), alertBuzz: vi.fn(), unlock: vi.fn(), restOver: vi.fn() }))
vi.mock('../lib/api.js', () => ({ api: vi.fn(() => Promise.resolve({})) }))
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const clone = value => JSON.parse(JSON.stringify(value))
const BAND_ROW = '1003'   // band squat row: band equipment, so bands and the bodyweight layout
const DIP = '0251'        // chest dip: body weight, no bands
const PULLUP = '0652'

let root, container
beforeEach(() => { useUI.setState({ sheets: [], toastMsg: '', timer: null, work: null }) })
afterEach(() => { if (root) act(() => root.unmount()); container?.remove(); root = container = null })

function mount(id, sets, view = 'list', patch = {}) {
  mountEntries([{ id, target: { mode: 'reps', sets: sets.length, reps: 10 }, sets }], view, patch)
}
function mountEntries(entries, view = 'list', patch = {}) {
  const S = clone(DEF)
  Object.assign(S, { unit: 'kg', workoutView: view }, patch)
  S.active = { id: 'a', d: '2026-12-24', start: Date.now(), routineId: null, name: 'Bands', bw: null, cur: 0, workoutView: view, entries }
  useStore.setState({ S, user: null })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => root.render(<MemoryRouter><Workout /></MemoryRouter>))
}
const head = () => container.querySelector('.sethead .w-sp')?.textContent ?? null
const plus = () => [...container.querySelectorAll('button')].find(b => b.textContent.includes('+ Extra weight'))
const zeros = () => [{ w: 0, r: 10, done: false }, { w: 0, r: 10, done: false }]
const pluses = () => [...container.querySelectorAll('button')].filter(b => b.textContent.includes('+ Extra weight'))
const heads = () => [...container.querySelectorAll('.sethead')].map(h => h.querySelector('.w-sp')?.textContent ?? null)
// The same band exercise twice, told apart by occurrenceId. Production entries carry none today, so
// two copies of one exercise share a reveal state (as curKey does); this tests the keying itself.
const bandEntry = (occurrenceId, extra = {}) => ({ id: BAND_ROW, occurrenceId, target: { mode: 'reps', sets: 2, reps: 10 }, sets: zeros(), ...extra })
const setActive = fn => act(() => useStore.setState(st => { const S = clone(st.S); fn(S.active); return { S } }))
const dropRow = w => ({ w: 0, r: 10, done: false, type: 'dropset', drops: [{ w, r: 6 }] })

describe('extra weight on a band exercise, list view', () => {
  it('hides the load column at 0 kg and offers one + Extra weight', () => {
    mount(BAND_ROW, zeros())
    expect(head()).toBe(null)
    expect(container.querySelectorAll('.setrow .stp.w')).toHaveLength(0)
    expect(container.querySelectorAll('.setrow .stp.r')).toHaveLength(2)
    expect([...container.querySelectorAll('button')].filter(b => b.textContent.includes('+ Extra weight'))).toHaveLength(1)
  })

  it('tapping + shows the column as Extra, focused, and it stays at 0', () => {
    mount(BAND_ROW, zeros())
    act(() => plus().click())
    expect(head()).toBe('Extra (kg)')
    const fields = container.querySelectorAll('.setrow .stp.w')
    expect(fields).toHaveLength(2)
    expect(document.activeElement).toBe(fields[0].querySelector('input'))
    expect(plus()).toBeUndefined()
  })

  it('shows the column labelled Extra once a set has weight, and keeps it when it goes back to 0', () => {
    mount(BAND_ROW, [{ w: 0, r: 10, done: false }, { w: 5, r: 10, done: false }])
    expect(head()).toBe('Extra (kg)')
    expect(plus()).toBeUndefined()
    act(() => useStore.setState(st => { const S = clone(st.S); S.active.entries[0].sets[1].w = 0; return { S } }))
    expect(head()).toBe('Extra (kg)')
  })

  it('counts an exercise with bands switched on in its settings as a band exercise', () => {
    mount(PULLUP, zeros(), 'list', { bandEx: { [PULLUP]: true } })
    expect(head()).toBe(null)
    expect(plus()).toBeTruthy()
  })

  it('leaves a dip with Added (kg) on every row, as before', () => {
    mount(DIP, zeros())
    expect(head()).toBe('Added (kg)')
    expect(container.querySelectorAll('.setrow .stp.w')).toHaveLength(2)
    expect(plus()).toBeUndefined()
  })
})

describe('extra weight on a band exercise, Focus view', () => {
  const loadField = () => container.querySelector('[data-testid="focus-set"] input[aria-label="load"]')
  it('hides the load stepper at 0 kg until + is tapped, then shows it as Extra', () => {
    mount(BAND_ROW, zeros(), 'focus')
    expect(loadField()).toBe(null)
    expect(container.querySelector('input[aria-label="reps"]')).toBeTruthy()
    act(() => plus().click())
    expect(loadField()).toBeTruthy()
    expect(document.activeElement).toBe(loadField())
    expect(container.querySelector('[data-testid="focus-set"]').textContent).toContain('Extra (kg)')
  })

  it('shows Extra when a set has weight, and Load on a dip as before', () => {
    mount(BAND_ROW, [{ w: 5, r: 10, done: false }], 'focus')
    expect(loadField()).toBeTruthy()
    expect(plus()).toBeUndefined()
    act(() => root.unmount()); container.remove()
    mount(DIP, zeros(), 'focus')
    expect(loadField()).toBeTruthy()
    expect(plus()).toBeUndefined()
    expect(container.querySelector('[data-testid="focus-set"]').textContent).toContain('Load (kg)')
  })
})

describe('extra weight follows the exercise, not the card that shows it', () => {
  // Cards mode reuses one block for whichever exercise it lands on: a + tapped on A is A's.
  it('Cards: shown on A, folded on B, still shown on A on the way back', () => {
    mountEntries([bandEntry('o1'), bandEntry('o2')], 'cards')
    act(() => plus().click())
    expect(head()).toBe('Extra (kg)')
    setActive(A => { A.cur = 1 })
    expect(head()).toBe(null)
    expect(plus()).toBeTruthy()
    setActive(A => { A.cur = 0 })
    expect(head()).toBe('Extra (kg)')
    expect(plus()).toBeUndefined()
  })

  // A superset's members are keyed by place, so removing the first hands its block to the next.
  it('List: removing a superset member whose extra weight was shown leaves the next one folded', () => {
    mountEntries([bandEntry('o1', { sg: 'g' }), bandEntry('o2', { sg: 'g' }), bandEntry('o3', { sg: 'g' })])
    expect(pluses()).toHaveLength(3)
    act(() => pluses()[0].click())
    expect(heads()).toEqual(['Extra (kg)', null, null])
    setActive(A => { A.entries.shift() })
    expect(heads()).toEqual([null, null])
    expect(pluses()).toHaveLength(2)
  })
})

describe('extra weight on a band exercise, drop rows', () => {
  const dropFields = () => container.querySelectorAll('.subrow .stp.mini')
  it('List: a drop has no weight field while the column is folded', () => {
    mount(BAND_ROW, [dropRow(0)])
    expect(head()).toBe(null)
    expect(dropFields()).toHaveLength(1)
    act(() => plus().click())
    expect(dropFields()).toHaveLength(2)
    expect(dropFields()[0].getAttribute('aria-label')).toContain('Extra (kg)')
  })

  it('List: a drop with weight shows the column on its own', () => {
    mount(BAND_ROW, [dropRow(2.5)])
    expect(head()).toBe('Extra (kg)')
    expect(plus()).toBeUndefined()
    expect(dropFields()).toHaveLength(2)
  })

  it('Focus: a drop has no load stepper while folded, and an Extra one once shown', () => {
    const dropLoad = () => container.querySelector('.focus-extra input[aria-label="load"]')
    mount(BAND_ROW, [dropRow(0)], 'focus')
    expect(dropLoad()).toBe(null)
    act(() => plus().click())
    expect(dropLoad()).toBeTruthy()
    expect(container.querySelector('.focus-extra').textContent).toContain('Extra (kg)')
  })

  it('Focus: a left/right drop has no load stepper while folded, and an Extra one once shown', () => {
    const sideDropLoad = () => container.querySelector('.focus-extra input[aria-label="load"]')
    const side = { w: 0, r: 5, done: false, drops: [{ w: 0, r: 3 }] }
    mount(BAND_ROW, [{ w: 0, r: 10, done: false, type: 'dropset', sides: { L: { ...side }, R: { ...side } } }], 'focus')
    expect(container.querySelector('.focus-extra')).toBeTruthy()
    expect(sideDropLoad()).toBe(null)
    act(() => plus().click())
    expect(sideDropLoad()).toBeTruthy()
    expect(container.querySelector('.focus-extra').textContent).toContain('Extra (kg)')
  })

  it('Focus: a drop with weight shows the load on its own', () => {
    mount(BAND_ROW, [dropRow(2.5)], 'focus')
    expect(plus()).toBeUndefined()
    expect(container.querySelector('.focus-extra input[aria-label="load"]')).toBeTruthy()
  })
})
