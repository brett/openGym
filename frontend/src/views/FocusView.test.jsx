// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Workout from './Workout.jsx'
import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { editCompletedSession } from '../lib/session-edit.js'

vi.mock('../lib/sound.js', () => ({ prepareAudio: vi.fn(), beep: vi.fn(), vibrate: vi.fn(), unlock: vi.fn() }))
vi.mock('../lib/api.js', () => ({ api: vi.fn(() => Promise.resolve({})) }))

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const clone = value => JSON.parse(JSON.stringify(value))
const SQUAT = '0043'

let root, container, sheetRoot, sheetContainer

function mount(entry, over = {}) {
  const S = clone(DEF)
  S.unit = 'lb'
  Object.assign(S, over)
  S.active = {
    id: 'focus-test', d: '2026-09-28', start: Date.now(), routineId: null,
    name: 'Focus', bw: null, cur: 0, workoutView: 'focus', entries: [entry],
  }
  useStore.setState({ S, user: null })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => root.render(<MemoryRouter><Workout /></MemoryRouter>))
}

// The rarely used rows sit folded under More (MenuSheet's `more`, v1.4.4): open it like a user would.
const unfold = c => { const m = c.querySelector('.menu-more'); if (m) act(() => m.click()); return c }
function openMenu() {
  act(() => container.querySelector('button[aria-label="More"]').click())
  const sheet = useUI.getState().sheets.at(-1)
  sheetContainer = document.createElement('div')
  document.body.appendChild(sheetContainer)
  sheetRoot = createRoot(sheetContainer)
  act(() => sheetRoot.render(sheet.render(() => useUI.getState().closeSheet(sheet.id))))
  return unfold(sheetContainer)
}

beforeEach(() => {
  useUI.setState({ sheets: [], toastMsg: '', timer: null, work: null })
})

afterEach(() => {
  if (sheetRoot) act(() => sheetRoot.unmount())
  if (sheetContainer) sheetContainer.remove()
  if (root) act(() => root.unmount())
  if (container) container.remove()
  sheetRoot = sheetContainer = root = container = null
  useUI.getState().stopRest()
})

describe('Focus workout view', () => {
  // TestFlight 11-08: the band chips were on the set list only. Since band setups PR 2 it is the
  // list's setup chip, which opens the setup editor for the set on screen.
  it('picks the bands of the set on screen, as the list does', () => {
    mount({ id: SQUAT, target: { sets: 1, reps: 10 }, sets: [{ w: 0, r: 10, done: false }] }, {
      bands: [{ id: 'b-red', name: 'Red', color: '#eb5757', level: 'Heavy' }], bandEx: { [SQUAT]: true },
    })
    const chip = container.querySelector('.focus-bands button')
    expect(chip.textContent).toBe('+ Bands')
    act(() => chip.click())
    const sheet = useUI.getState().sheets.at(-1)
    sheetContainer = document.createElement('div')
    document.body.appendChild(sheetContainer)
    sheetRoot = createRoot(sheetContainer)
    act(() => sheetRoot.render(sheet.render(() => useUI.getState().closeSheet(sheet.id))))
    expect(sheetContainer.querySelector('h3').textContent).toBe('Set 1 · Bands')
    const tile = [...sheetContainer.querySelectorAll('.setup-tile-main')].find(b => b.textContent.includes('Red'))
    act(() => tile.click())
    expect(useStore.getState().S.active.entries[0].sets[0].bands).toEqual(['b-red'])
    expect(container.querySelector('.focus-bands .chip.setupchip').getAttribute('aria-label')).toBe('Bands for set 1: Red')
  })

  // Band setups PR 4: the same sheet, so a band picked in Focus copies down too.
  it('copies a band picked in Focus to the later sets that had the same setup', () => {
    mount({ id: SQUAT, target: { sets: 2, reps: 10 }, sets: [{ w: 0, r: 10, done: false }, { w: 0, r: 10, done: false }] }, {
      bands: [{ id: 'b-red', name: 'Red', color: '#eb5757' }], bandEx: { [SQUAT]: true },
    })
    act(() => container.querySelector('.focus-bands button').click())
    const sheet = useUI.getState().sheets.at(-1)
    sheetContainer = document.createElement('div')
    document.body.appendChild(sheetContainer)
    sheetRoot = createRoot(sheetContainer)
    act(() => sheetRoot.render(sheet.render(() => useUI.getState().closeSheet(sheet.id))))
    expect(sheetContainer.querySelector('.setup-follow').textContent).toBe('Also set 2')
    act(() => [...sheetContainer.querySelectorAll('.setup-tile-main')].find(b => b.textContent.includes('Red')).click())
    expect(useStore.getState().S.active.entries[0].sets.map(s => s.bands)).toEqual([['b-red'], ['b-red']])
  })

  // FocusView.css spaces the steppers and greys a finished set's numbers through .focus-set,
  // which the set's wrapper had lost: the label sat closer to the stepper above it than to its own.
  it('gives the set its focus-set class, with complete once it is done', () => {
    mount({ id: SQUAT, target: { sets: 2, reps: 5 }, sets: [{ w: 95, r: 5, done: true }, { w: 95, r: 5, done: false }] })
    const set = container.querySelector('[data-testid="focus-set"]')
    expect(set.classList.contains('focus-set')).toBe(true)
  })

  it('omits a plan that repeats the prescription and keeps plate guidance in the badge row', () => {
    mount({
      id: SQUAT,
      target: { sets: 1, reps: 5, weight: 95 },
      planned: { sets: 1, reps: 5, weight: 95 },
      plan: { kind: 'up' },
      sets: [{ w: 95, r: 5, done: false }],
    })

    const summary = container.querySelector('.focus-prescription')
    expect(summary.textContent).not.toContain('Plan:')
    const plate = summary.querySelector('.focus-badge.plate')
    expect(plate).toBeTruthy()
    expect(plate.textContent).toContain('25 per side')
    expect(container.querySelector('.plateline')).toBeNull()
  })

  it('shows only a changed plan as a badge because the prescription already shows today', () => {
    mount({
      id: SQUAT,
      target: { sets: 4, reps: 8, weight: 95 },
      planned: { sets: 3, reps: 5, weight: 95 },
      plan: { kind: 'up' },
      sets: Array.from({ length: 4 }, () => ({ w: 95, r: 8, done: false })),
    })

    const summary = container.querySelector('.focus-prescription')
    const plan = summary.querySelector('.focus-badge.plan')
    expect(plan).toBeTruthy()
    expect(plan.textContent).toBe('Plan: 3 × 5')
    expect(summary.textContent).toContain('8 Reps')
    expect(summary.textContent).not.toContain('today')
  })

  // Issue #1104: after a weight increase double progression aims at the floor of its range, so
  // target.reps equals target.repsMin. The badge used to print "8–8" instead of the plan's range.
  it('shows the plan\'s whole rep range when today aims at the floor of it', () => {
    mount({
      id: SQUAT,
      target: { sets: 3, reps: 8, repsMin: 8, weight: 95 },
      planned: { sets: 3, reps: 12, repsMin: 8, weight: 95 },
      plan: { kind: 'up' },
      sets: Array.from({ length: 3 }, () => ({ w: 95, r: 8, done: false })),
    })

    const summary = container.querySelector('.focus-prescription')
    expect(summary.textContent).toContain('8–12 Reps')
    expect(summary.textContent).not.toContain('8–8')
  })

  it('keeps a rep range readable when there is no plan to read it from', () => {
    mount({
      id: SQUAT,
      target: { sets: 3, reps: 12, repsMin: 8, weight: 95 },
      sets: Array.from({ length: 3 }, () => ({ w: 95, r: 12, done: false })),
    })

    expect(container.querySelector('.focus-prescription').textContent).toContain('8–12 Reps')
  })

  it('offers the per-exercise progression switch and marks the current exercise', () => {
    mount({ id: SQUAT, target: { sets: 1, reps: 5, weight: 95 }, sets: [{ w: 95, r: 5, done: false }] })

    const item = [...openMenu().querySelectorAll('.menu-item')]
      .find(el => el.querySelector('.tt')?.textContent === 'Don’t count for progression')
    expect(item).toBeTruthy()
    act(() => item.click())

    expect(useStore.getState().S.active.entries[0].noProg).toBe(true)
    const status = container.querySelector('.focus-prescription .focus-badge.warning')
    expect(status).toBeTruthy()
    expect(status.textContent).toContain('Not counted for progression')
    expect(container.querySelector('.noprog')).toBeNull()
  })

  // Discord: "In Focus mode, how do I add an extra set?" The ⋯ menu has it now, with the warm-up,
  // like the Cards layout's buttons; the new set is the one on screen when the others are done.
  it('adds a set and a warm-up set from the exercise menu', () => {
    mount({ id: SQUAT, target: { sets: 2, reps: 5, weight: 95 }, sets: [{ w: 95, r: 5, done: true }, { w: 95, r: 5, done: true }] })
    const pick = label => {
      const item = [...openMenu().querySelectorAll('.menu-item')].find(el => el.querySelector('.tt')?.textContent === label)
      expect(item, label).toBeTruthy()
      act(() => item.click())
      act(() => sheetRoot.unmount()); sheetContainer.remove(); sheetRoot = sheetContainer = null
    }
    pick('Add set')
    const sets = () => useStore.getState().S.active.entries[0].sets
    expect(sets()).toHaveLength(3)
    expect(sets()[2]).toMatchObject({ w: 95, r: 5, done: false })
    expect(container.querySelectorAll('.focus-dots button')).toHaveLength(3)
    expect(container.querySelector('.focus-dots button.active').getAttribute('aria-label')).toBe('Set 3')
    pick('Add warm-up set')
    expect(sets()).toHaveLength(4)
    expect(sets().filter(row => row.phase === 'warmup' || row.warmup)).toHaveLength(1)
  })

  it('title-cases the exercise menu\'s heading like the Cards layout does', () => {
    mount({ id: SQUAT, target: { sets: 1, reps: 5, weight: 95 }, sets: [{ w: 95, r: 5, done: false }] })
    expect(openMenu().querySelector('h3').className).toBe('capitalize')
  })

  it('uses the exercise rest-pause duration for a new burst', () => {
    mount({
      id: SQUAT,
      target: { sets: 1, reps: 5, weight: 95, intensifier: { type: 'restpause', restSec: 7 } },
      sets: [{ w: 95, r: 5, done: false }],
    })

    act(() => container.querySelector('button[aria-label="Set menu"]').click())
    const sheet = useUI.getState().sheets.at(-1)
    sheetContainer = document.createElement('div')
    document.body.appendChild(sheetContainer)
    sheetRoot = createRoot(sheetContainer)
    act(() => sheetRoot.render(sheet.render(() => useUI.getState().closeSheet(sheet.id))))
    const item = [...sheetContainer.querySelectorAll('.menu-item')]
      .find(el => el.querySelector('.tt')?.textContent === 'Add burst')
    act(() => item.click())

    expect(useStore.getState().S.active.entries[0].sets[0].clusters[0].restSec).toBe(7)
  })

  it('renders an empty state with Add set when an exercise has zero sets', () => {
    mount({ id: SQUAT, target: { sets: 1, reps: 5, weight: 95 }, sets: [] })
    expect(container.querySelector('[data-testid="focus-view"]')).toBeTruthy()
    expect(container.querySelector('[data-testid="focus-set"]')).toBeNull()
    expect(container.querySelector('.focus-progress')).toBeNull()
    expect(container.querySelector('.focus-pager')).toBeNull()
    expect(container.textContent).toContain('0 sets')

    const add = [...container.querySelectorAll('button')].find(b => b.textContent.trim() === 'Add set')
    expect(add).toBeTruthy()
    act(() => add.click())

    expect(useStore.getState().S.active.entries[0].sets).toHaveLength(1)
    expect(container.querySelector('[data-testid="focus-set"]')).toBeTruthy()
    expect(container.querySelector('.focus-progress').textContent).toBe('1/1')
  })

  it('survives deleting the sole L/R timed set pair in saved-workout edit mode', () => {
    const S = clone(DEF)
    S.workoutView = 'focus'
    S.workouts = [{
      id: 'saved', d: '2026-09-22', start: 1000, end: 2000, routineIds: [], name: 'Core', prs: [],
      entries: [{
        id: '1002',
        target: { sets: 1, sec: 30, mode: 'time', side: true },
        sets: [{ sec: 30, w: 0, done: true, side: 'L' }, { sec: 30, w: 0, done: true, side: 'R' }],
      }],
    }]
    editCompletedSession(S, 'saved')
    useStore.setState({ S, user: null })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    act(() => root.render(<MemoryRouter><Workout /></MemoryRouter>))

    act(() => container.querySelector('button[aria-label="Set menu"]').click())
    const sheet = useUI.getState().sheets.at(-1)
    sheetContainer = document.createElement('div')
    document.body.appendChild(sheetContainer)
    sheetRoot = createRoot(sheetContainer)
    act(() => sheetRoot.render(sheet.render(() => useUI.getState().closeSheet(sheet.id))))

    const del = [...sheetContainer.querySelectorAll('.menu-item')].find(el => el.querySelector('.tt')?.textContent === 'Delete set')
    expect(del).toBeTruthy()
    act(() => del.click())

    expect(useStore.getState().S.active.entries[0].sets).toHaveLength(0)
    expect(container.querySelector('[data-testid="focus-set"]')).toBeNull()
    expect(container.textContent).toContain('0 sets')
    expect([...container.querySelectorAll('button')].some(b => b.textContent.trim() === 'Add set')).toBe(true)
  })

  // Band setups PR 5: "Last time" reads the history before the session (sessionHistory), so a
  // past workout open in the editor never shows itself or a later one as last time.
  it('editing a past workout, "Last time" is never that workout or a later one', () => {
    const S = clone(DEF)
    S.workoutView = 'focus'
    const saved = (id, d, start, w) => ({
      id, d, start, end: start + 1000, routineIds: [], name: 'Legs', prs: [],
      entries: [{ id: SQUAT, target: { sets: 1, reps: 5 }, sets: [{ w, r: 5, done: true }] }],
    })
    S.workouts = [saved('old', '2026-09-01', Date.parse('2026-09-01T10:00:00'), 100), saved('new', '2026-09-20', Date.parse('2026-09-20T10:00:00'), 120)]
    editCompletedSession(S, 'old')
    useStore.setState({ S, user: null })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    act(() => root.render(<MemoryRouter><Workout /></MemoryRouter>))
    expect(container.querySelector('[data-testid="focus-set"]')).toBeTruthy()
    expect(container.textContent).not.toContain('20 Sep')
    expect(container.querySelector('.focus-last')).toBeNull()
  })

  // Band setups PR 5: under a band set's chip, the reps last done at the same setup and set number.
  it('shows last time at this setup under the band chip', () => {
    const S = clone(DEF)
    S.workouts = [{
      id: 'w1', d: '2026-09-01', start: Date.parse('2026-09-01T10:00:00'), end: 1, routineIds: [], name: 'Legs', prs: [],
      entries: [{ id: SQUAT, target: { sets: 1, reps: 10 }, sets: [{ w: 0, r: 8, lp: 2, done: true, bands: ['b-red'] }] }],
    }]
    mount({ id: SQUAT, target: { sets: 1, reps: 10 }, sets: [{ w: 0, r: 10, done: false, bands: ['b-red'] }] }, {
      workouts: S.workouts, bands: [{ id: 'b-red', name: 'Red', color: '#eb5757' }], bandEx: { [SQUAT]: true },
    })
    expect(container.querySelector('.setup-last').textContent).toBe('Last time: 8 +2')
  })
})

// The speed stepper follows the profile's speed unit like the set row does (lib/speed.js): shown,
// stepped and typed in mph, stored in km/h. It used to say km/h whatever the setting.
describe('Focus view cardio speed', () => {
  const BIKE = '2138'   // stationary bike, cardio
  const bike = () => ({ id: BIKE, target: { sets: 1, min: 20, speed: 8 }, sets: [{ min: 20, speed: 8, done: false }] })
  const cell = () => container.querySelector('button[aria-label="Increase speed"]').closest('.stp-w')
  const stored = () => useStore.getState().S.active.entries[0].sets[0].speed
  const type = value => {
    const input = cell().querySelector('input')
    act(() => {
      Object.getOwnPropertyDescriptor(input.constructor.prototype, 'value').set.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }

  it('reads, steps and takes typing in mph for a profile in pounds, and stores km/h', () => {
    mount(bike())
    expect(cell().querySelector('.stp-l').textContent).toBe('Speed (mph)')
    expect(cell().querySelector('input').value).toBe('4.97')   // 8 km/h
    act(() => container.querySelector('button[aria-label="Increase speed"]').click())
    expect(stored()).toBe(8.8)
    type('6')
    expect(stored()).toBe(9.66)
  })

  it('follows a chosen unit over the weight unit, and leaves km/h as it was', () => {
    mount(bike(), { unit: 'kg', speedUnit: 'mph' })
    expect(cell().querySelector('.stp-l').textContent).toBe('Speed (mph)')
    act(() => root.unmount()); container.remove()
    mount(bike(), { speedUnit: 'kmh' })
    expect(cell().querySelector('.stp-l').textContent).toBe('Speed (km/h)')
    expect(cell().querySelector('input').value).toBe('8')
    act(() => container.querySelector('button[aria-label="Increase speed"]').click())
    expect(stored()).toBe(8.5)
  })
})

// Settings → Workout → Partial reps, HarambeFit style: a Partials stepper straight under the Reps
// one on a work set, whatever Effort per set says; adding partials marks nothing, a rating or the
// F switched off leaves them, and the set menu has no partials entry of its own.
describe('Focus workout view: the Partial reps stepper', () => {
  const entry = (set, sets = 1) => ({ id: SQUAT, target: { sets, reps: 5, weight: 95 }, sets: [{ w: 95, r: 5, done: false, ...set }] })
  const stored = () => useStore.getState().S.active.entries[0].sets[0]
  const inc = () => container.querySelector('button[aria-label="Increase partials"]')
  const dec = () => container.querySelector('button[aria-label="Decrease partials"]')
  const value = () => container.querySelector('input[aria-label="partials"]')?.value
  const renderSheet = () => {
    const sheet = useUI.getState().sheets.at(-1)
    sheetContainer = document.createElement('div')
    document.body.appendChild(sheetContainer)
    sheetRoot = createRoot(sheetContainer)
    act(() => sheetRoot.render(sheet.render(() => useUI.getState().closeSheet(sheet.id))))
    return unfold(sheetContainer)
  }

  it('has no stepper while it is Off, the default', () => {
    mount(entry({}), { effort: 'rir' })
    expect(inc()).toBeNull()
  })

  it.each([['fold', 'none'], ['open', 'rir'], ['fold', 'rpe']])('%s with Effort per set %s: sits right under Reps', (mode, effort) => {
    mount(entry({}), { effort, partials: mode })
    const labels = [...container.querySelectorAll('[data-testid="focus-set"] .stp-l')].map(el => el.textContent)
    expect(labels.slice(labels.indexOf('Reps'), labels.indexOf('Reps') + 2)).toEqual(['Reps', 'Partials'])
  })

  it('counts partials on an unrated set without marking it as failure', () => {
    mount(entry({}), { effort: 'none', partials: 'fold' })
    act(() => inc().click()); act(() => inc().click()); act(() => inc().click())
    expect(stored()).toMatchObject({ r: 5, lp: 3, done: false })
    expect(stored().failure).toBeUndefined()
    expect(value()).toBe('3')
    expect(container.querySelector('.focus-failure')).toBeNull()
    act(() => dec().click()); act(() => dec().click()); act(() => dec().click())
    expect('lp' in stored()).toBe(false)
  })

  it('two taps before a re-render are two partials, on a straight set and on each side', () => {
    mount(entry({}), { effort: 'none', partials: 'fold' })
    const b = inc()
    act(() => { b.click(); b.click() })
    expect(stored().lp).toBe(2)
    act(() => root.unmount()); container.remove()
    mount({ id: SQUAT, target: { sets: 1, reps: 10, weight: 95 }, sets: [{ w: 95, r: 10, done: false, sides: { L: { w: 95, r: 5, done: false }, R: { w: 95, r: 5, done: false } } }] }, { effort: 'none', partials: 'fold' })
    const l = container.querySelector('[data-focus-side="L"] button[aria-label="Increase partials"]')
    act(() => { l.click(); l.click(); l.click() })
    expect(stored().sides.L.lp).toBe(3)
    expect(stored().sides.R.lp).toBeUndefined()
  })

  it('a set rated short of failure takes them and keeps its rating', () => {
    mount(entry({ rir: 3 }), { effort: 'rir', partials: 'fold' })
    act(() => inc().click())
    expect(stored()).toMatchObject({ rir: 3, lp: 1 })
    expect(stored().failure).toBeUndefined()
  })

  it('a rating picked afterwards leaves them, and says nothing', () => {
    mount(entry({ lp: 3 }), { effort: 'rir', partials: 'fold' })
    act(() => container.querySelector('button.focus-effort').click())
    const sheet = renderSheet()
    act(() => [...sheet.querySelectorAll('.menu-item')].find(el => el.querySelector('.effpick-n')?.textContent === '2').click())
    expect(stored()).toMatchObject({ rir: 2, lp: 3 })
    expect(useUI.getState().toastMsg).toBe('')
  })

  it('switching F off in the set menu leaves them; the menu has no partials entry', () => {
    mount(entry({ failure: true, lp: 3 }), { effort: 'rir', partials: 'fold' })
    act(() => container.querySelector('button[aria-label="Set menu"]').click())
    const sheet = renderSheet()
    const items = [...sheet.querySelectorAll('.menu-item')]
    expect(items.some(el => /partial/i.test(el.textContent))).toBe(false)
    act(() => items.find(el => el.querySelector('.tt')?.textContent === 'Taken to failure').click())
    expect(stored().failure).toBeUndefined()
    expect(stored().lp).toBe(3)
    expect(useUI.getState().toastMsg).toBe('')
  })

  it('stays open on a done set, so partials counted after racking still go in', () => {
    mount(entry({ done: true }), { effort: 'none', partials: 'open' })
    expect(inc().disabled).toBe(false)
    act(() => inc().click())
    expect(stored()).toMatchObject({ done: true, lp: 1 })
  })

  it('a warm-up has no stepper', () => {
    mount(entry({ phase: 'warmup' }), { effort: 'none', partials: 'fold' })
    expect(inc()).toBeNull()
  })

  it('a set further down the list waits its turn, like its reps', () => {
    mount({ id: SQUAT, target: { sets: 2, reps: 5, weight: 95 }, sets: [{ w: 95, r: 5, done: false }, { w: 95, r: 5, done: false }] }, { effort: 'none', partials: 'fold' })
    act(() => container.querySelector('button[aria-label="Next set"]').click())
    expect(inc().disabled).toBe(true)
  })
})

// Per-side partials in Focus: a Partials stepper under each side's Reps, each counting that side
// alone, unrated and without F.
describe('Focus workout view: per-side partials', () => {
  const sideEntry = (L, R, row = {}) => ({ id: SQUAT, target: { sets: 1, reps: 10, weight: 95 }, sets: [{ w: 95, r: 10, done: false, ...row, sides: { L: { w: 95, r: 5, done: false, ...L }, R: { w: 95, r: 5, done: false, ...R } } }] })
  const stored = () => useStore.getState().S.active.entries[0].sets[0]
  const inc = side => container.querySelector(`[data-focus-side="${side}"] button[aria-label="Increase partials"]`)
  const labels = side => [...container.querySelectorAll(`[data-focus-side="${side}"] .stp-l`)].map(el => el.textContent)

  it('has a stepper right under each side\'s Reps, and stores each count on its side', () => {
    mount(sideEntry({}, {}), { effort: 'none', partials: 'fold' })
    expect(labels('L').slice(0, 3)).toEqual([expect.stringMatching(/^Load/), 'Reps', 'Partials'])
    expect(labels('R').slice(0, 3)).toEqual([expect.stringMatching(/^Load/), 'Reps', 'Partials'])
    act(() => inc('L').click()); act(() => inc('L').click())
    act(() => inc('R').click())
    expect(stored().sides.L.lp).toBe(2)
    expect(stored().sides.R.lp).toBe(1)
    expect('lp' in stored()).toBe(false)
    expect(stored().failure).toBeUndefined()
    expect(stored().sides.L.done).toBe(false)
  })

  it('a done side still takes them', () => {
    mount(sideEntry({ done: true }, {}), { effort: 'none', partials: 'fold' })
    act(() => inc('L').click())
    expect(stored().sides.L).toMatchObject({ done: true, lp: 1 })
  })

  it('has no side stepper while Partial reps is Off, and none on a warm-up', () => {
    mount(sideEntry({}, {}), { effort: 'rir' })
    expect(inc('L')).toBeNull()
    act(() => root.unmount()); container.remove()
    mount(sideEntry({}, {}, { phase: 'warmup' }), { partials: 'fold' })
    expect(inc('L')).toBeNull()
  })

  it('a row rating short of failure (Focus rates the row) leaves both sides\' partials', () => {
    mount(sideEntry({ lp: 3 }, { lp: 2 }), { effort: 'rir', partials: 'fold' })
    act(() => container.querySelector('button.focus-effort').click())
    const sheet = useUI.getState().sheets.at(-1)
    sheetContainer = document.createElement('div')
    document.body.appendChild(sheetContainer)
    sheetRoot = createRoot(sheetContainer)
    act(() => sheetRoot.render(sheet.render(() => useUI.getState().closeSheet(sheet.id))))
    act(() => [...sheetContainer.querySelectorAll('.menu-item')].find(el => el.querySelector('.effpick-n')?.textContent === '2').click())
    expect(stored().rir).toBe(2)
    expect(stored().sides.L.lp).toBe(3)
    expect(stored().sides.R.lp).toBe(2)
    expect(useUI.getState().toastMsg).toBe('')
  })
})
