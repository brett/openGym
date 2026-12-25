// @vitest-environment happy-dom
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { EXDB } from './lib/exercises.ts'
import { useStore } from './store/useStore.js'
import { useUI } from './store/useUI.js'
import { exConfigSheet } from './sheets.jsx'

// A band exercise's planned weight is a vest or a held plate on top of the bands: at 0 it folds
// behind "+ Extra weight", as in the workout. A dip keeps its "Added" stepper and belt hint.
const band = EXDB.find(e => e.id === '1003')
const dip = EXDB.find(e => e.id === '0251')
const mounted = []

function render(sheet) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push([root, host])
  act(() => root.render(sheet.render(() => useUI.getState().closeSheet(sheet.id))))
  return host
}
const open = (ex, cfg) => { exConfigSheet(ex, cfg, vi.fn()); return render(useUI.getState().sheets.at(-1)) }
const plus = host => [...host.querySelectorAll('button')].find(b => b.textContent.includes('+ Extra weight'))

describe('exercise settings: extra weight on a band exercise', () => {
  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    useUI.setState({ sheets: [] })
    useStore.setState(s => ({ S: { ...s.S, unit: 'kg', bandEx: {} } }))
    document.body.innerHTML = ''
  })
  afterEach(() => { act(() => { mounted.splice(0).forEach(([root, host]) => { root.unmount(); host.remove() }) }) })

  it('shows + Extra weight at 0, and the Extra stepper with the band hint once tapped', () => {
    const host = open(band, { sets: 3, reps: 12, weight: 0, mode: 'reps' })
    expect(host.textContent).not.toContain('Extra (kg)')
    expect(host.textContent).not.toContain('Added (kg)')
    expect(host.textContent).not.toContain('For dips or pull-ups with a belt')
    act(() => plus(host).click())
    expect(plus(host)).toBeUndefined()
    expect(host.textContent).toContain('Extra (kg)')
    expect(host.textContent).toContain('A vest or a held weight. The bands are picked per set.')
    expect(document.activeElement?.tagName).toBe('INPUT')
  })

  it('shows the Extra stepper straight away when the plan has weight', () => {
    const host = open(band, { sets: 3, reps: 12, weight: 5, mode: 'reps' })
    expect(plus(host)).toBeUndefined()
    expect(host.textContent).toContain('Extra (kg)')
  })

  // The workout and Focus count a plan's bands (usesBands with the entry's target): so does the sheet.
  it('counts a pull-up whose plan has bands as a band exercise, as the workout does', () => {
    const pullup = EXDB.find(e => e.id === '0652')
    const host = open(pullup, { sets: 3, reps: 8, weight: 0, mode: 'reps', bands: ['r'] })
    expect(plus(host)).toBeTruthy()
    expect(host.textContent).not.toContain('Added (kg)')
    act(() => plus(host).click())
    expect(host.textContent).toContain('Extra (kg)')
  })

  it('leaves a dip with Added and the belt hint, as before', () => {
    const host = open(dip, { sets: 3, reps: 10, weight: 0, mode: 'reps' })
    expect(plus(host)).toBeUndefined()
    expect(host.textContent).toContain('Added (kg)')
    expect(host.textContent).toContain('For dips or pull-ups with a belt. Progression then follows the weight.')
  })
})
