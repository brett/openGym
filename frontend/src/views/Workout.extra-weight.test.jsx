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
  const S = clone(DEF)
  Object.assign(S, { unit: 'kg', workoutView: view }, patch)
  S.active = { id: 'a', d: '2026-12-24', start: Date.now(), routineId: null, name: 'Bands', bw: null, cur: 0, workoutView: view, entries: [
    { id, target: { mode: 'reps', sets: sets.length, reps: 10 }, sets },
  ] }
  useStore.setState({ S, user: null })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => root.render(<MemoryRouter><Workout /></MemoryRouter>))
}
const head = () => container.querySelector('.sethead .w-sp')?.textContent ?? null
const plus = () => [...container.querySelectorAll('button')].find(b => b.textContent.includes('+ Extra weight'))
const zeros = () => [{ w: 0, r: 10, done: false }, { w: 0, r: 10, done: false }]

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
