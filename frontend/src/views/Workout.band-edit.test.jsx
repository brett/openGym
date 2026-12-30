// @vitest-environment happy-dom
// Band setups PR 5 while a past workout is edited (Brett, 2026-12-30): the chip and the sheet work
// on done sets, copy-down reaches the done sets below that had the same setup, last time and
// records read the history before that workout, and Save keeps the setup's unknown keys.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Workout from './Workout.jsx'
import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { editCompletedSession, saveWorkoutEdit } from '../lib/session-edit.js'
import { savedEntryMarks, savedWorkoutMarks } from '../lib/set-records.js'
import { setKnownBands } from '../lib/bands.js'
import { bindUI } from '../components/ui.jsx'

vi.mock('../lib/sound.js', () => ({ prepareAudio: vi.fn(), beep: vi.fn(), vibrate: vi.fn(), alertBuzz: vi.fn(), unlock: vi.fn(), restOver: vi.fn() }))
vi.mock('../lib/api.js', () => ({ api: vi.fn(() => Promise.resolve({})) }))
globalThis.IS_REACT_ACT_ENVIRONMENT = true
bindUI(useUI) // SelectRow opens its options as a sheet of the ui store (App.jsx binds it at boot).
const clone = v => JSON.parse(JSON.stringify(v))
const ROW = '1003'
const BANDS = [{ id: 'r', name: 'Red', color: '#eb5757', kg: 10 }, { id: 'y', name: 'Yellow', color: '#f2c94c', kg: 5 }]
const at = d => new Date(d + 'T17:00:00').getTime()
const wk = (id, d, sets) => ({ id, d, start: at(d), end: at(d) + 3600000, routineIds: [], name: 'Bands', vol: 0, prs: [], entries: [{ id: ROW, target: { mode: 'reps', sets: sets.length, reps: 10 }, sets }] })
const band = (r, bands, extra = {}) => ({ w: 0, r, done: true, bands, ...extra })
const bar = () => ({ rig: { bar: 'cyberbar' } })

// The app's sheet host, as components/BandSetup.test.jsx renders it.
function Sheet({ id }) {
  const sheet = useUI(s => s.sheets.find(x => x.id === id))
  return sheet ? sheet.render(() => useUI.getState().closeSheet(id)) : null
}
let roots = []
const mount = el => {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  act(() => root.render(el))
  roots.push([root, host])
  return host
}
// Opens set `i`'s sheet the way a lifter does: a tap on its chip in the workout list.
function openSheet(host, i) {
  act(() => host.querySelectorAll('.setupchip-row button')[i].click())
  return mount(<Sheet id={useUI.getState().sheets.at(-1).id} />)
}
const tile = (host, name) => [...host.querySelectorAll('.setup-tile')].find(t => t.querySelector('.setup-tile-name').textContent === name)
const tap = (host, name) => act(() => tile(host, name).querySelector('.setup-tile-main').click())

beforeEach(() => { useUI.setState({ sheets: [], toastMsg: '', timer: null, work: null }); setKnownBands(BANDS) })
afterEach(() => { for (const [root, host] of roots) { act(() => root.unmount()); host.remove() } roots = []; setKnownBands([]) })

// Three saved workouts; the middle one (b) is opened in the editor. b's sets carry a bar, a's and
// c's do not, so no set of b has an exact setup match in a. The bar is in the profile's gear at
// 0 kg (band setups PR 6: a bar the profile no longer has makes a set's load unknown).
function state() {
  const S = clone(DEF)
  Object.assign(S, { unit: 'kg', workoutView: 'list', bands: BANDS, bandGear: { bars: [{ id: 'cyberbar', name: 'CyberBar', kg: 0 }] } })
  S.workouts = [
    wk('a', '2026-10-01', [band(9, ['r']), band(8, ['r'])]),
    wk('b', '2026-10-05', [band(10, ['r'], bar()), band(10, ['r'], bar()), band(9, ['y'], bar()), band(9, ['r'], bar())]),
    wk('c', '2026-10-09', [band(14, ['r']), band(13, ['r'])]),
  ]
  editCompletedSession(S, 'b')
  return S
}
function render(S) {
  useStore.setState({ S, user: null })
  return mount(<MemoryRouter><Workout /></MemoryRouter>)
}

describe('editing a past workout\'s band sets', () => {
  it('reads last time from before the workout and shows no live marks', () => {
    const host = render(state())
    const lines = [...host.querySelectorAll('.setup-last')].map(x => x.textContent)
    // b's rows have the bar, a's do not: no exact match, so the fallback to a's set with its setup.
    expect(lines[0]).toBe('Last time: 9 · Red')
    expect(lines.join(' ')).not.toMatch(/1[34]/)
    expect(host.querySelector('.setrec, .setrec-new')).toBe(null)
    expect(host.querySelectorAll('.setupchip-row button')[0].disabled).toBe(false)
  })
  it('copy-down reaches the done sets below that had the same setup, not one that differed', () => {
    const host = render(state())
    const sheet = openSheet(host, 0)
    expect(sheet.querySelector('.setup-follow').textContent).toBe('Also sets 2 and 4')
    tap(sheet, 'Yellow')
    const sets = useStore.getState().S.active.entries[0].sets
    expect(sets.map(s => s.bands)).toEqual([['r', 'y'], ['r', 'y'], ['y'], ['r', 'y']])
    expect(sets.every(s => s.rig?.bar === 'cyberbar' && s.done)).toBe(true)
  })
  it('Save keeps the rig and its unknown keys, force and assisted, and History recomputes the marks', () => {
    const S = state()
    const force = { fp: '1|b:rx1|D|cyberbar|-|-', lo: 9, hi: 11, src: 'm' }
    S.active.entries[0].sets[0].bands = ['r', 'y']
    S.active.entries[0].sets[0].rig = { bar: 'cyberbar', plat: 'cyberplate_main', future: 1 }
    S.active.entries[0].sets[1].force = force
    saveWorkoutEdit(S)
    expect(S.active).toBe(null)
    const b = S.workouts.find(w => w.id === 'b')
    expect(b.entries[0].sets[0]).toMatchObject({ bands: ['r', 'y'], rig: { bar: 'cyberbar', plat: 'cyberplate_main', future: 1 } })
    expect(b.entries[0].sets[1].force).toEqual(force)
    expect(savedEntryMarks(S, b, b.entries[0], { bands: BANDS, unit: 'kg' })[0]).toContain('setup')
    const c = S.workouts.find(w => w.id === 'c')
    // c's Red 14 beats a's 9 at that setup; 10 × 14 = 140 is under b's Red + Yellow 15 × 10 = 150.
    expect(savedEntryMarks(S, c, c.entries[0], { bands: BANDS, unit: 'kg' })[0]).toEqual(['reps'])
  })
  it('a setup-only edit (doubling) is a change Save writes', () => {
    const S = state()
    S.active.entries[0].sets[1].rig = { ...S.active.entries[0].sets[1].rig, dbl: true }
    saveWorkoutEdit(S)
    expect(S.workouts.find(w => w.id === 'b').entries[0].sets[1].rig).toMatchObject({ dbl: true, bar: 'cyberbar' })
  })
  it('an entry\'s assisted switch survives Save', () => {
    const S = state()
    S.active.entries[0].assisted = true
    saveWorkoutEdit(S)
    expect(S.workouts.find(w => w.id === 'b').entries[0].assisted).toBe(true)
  })
})

// Band setups PR 6 (Brett, 2026-12-30: "you should also be able to edit the equipment used"): the
// bar, platform and rope pickers and the spacers and wedges work on a past workout's done sets,
// copy down there as a band tap does, and Save keeps them.
const GEAR = {
  bars: [{ id: 'cb', name: 'CyberBar', kg: 5 }, { id: 'x3', name: 'X3 Bar', kg: 1.8 }],
  platforms: [{ id: 'cp', name: 'CyberPlate' }],
  ropes: [{ id: 'bk', name: 'Black' }],
  dflt: { bar: 'cb', plat: 'cp', rope: 'bk' },
}
const rowTitled = (host, title) => [...host.querySelectorAll('.lrow')].find(r => r.querySelector('.lrow-t')?.textContent === title)
function choose(host, rowTitle, option) {
  act(() => rowTitled(host, rowTitle).click())
  const pick = mount(<Sheet id={useUI.getState().sheets.at(-1).id} />)
  act(() => rowTitled(pick, option).click())
}
const button = (host, text) => [...host.querySelectorAll('button')].find(b => b.textContent === text)
// a, b and c as above without a bar; b (Red, Red, Yellow, or the given sets) is opened in the editor.
function gearState(bSets = [band(10, ['r']), band(10, ['r']), band(9, ['y'])]) {
  const S = clone(DEF)
  Object.assign(S, { unit: 'kg', workoutView: 'list', bands: BANDS, bandGear: GEAR })
  S.workouts = [
    wk('a', '2026-10-01', [band(9, ['r']), band(8, ['r'])]),
    wk('b', '2026-10-05', bSets),
    wk('c', '2026-10-09', [band(14, ['r']), band(13, ['r'])]),
  ]
  editCompletedSession(S, 'b')
  return S
}
const editSets = () => useStore.getState().S.active.entries[0].sets
const saved = id => useStore.getState().S.workouts.find(w => w.id === id)

describe('gear on a past workout (band setups PR 6, Brett 2026-12-30)', () => {
  it('picks a bar on a done set, copies it down to the done sets with the same old setup, and Save keeps it', () => {
    const S0 = gearState()
    const before = clone(S0.workouts.filter(w => w.id !== 'b'))
    const host = render(S0)
    choose(openSheet(host, 0), 'Bar', 'CyberBar')
    // Set 2 had set 1's old setup and follows although it is done (PR 5's editor rule); set 3
    // (Yellow) differed and keeps its own.
    expect(editSets().map(s => s.rig?.bar)).toEqual(['cb', 'cb', undefined])
    expect(editSets().every(s => s.done)).toBe(true)
    choose(openSheet(host, 2), 'Rope', 'Black')
    expect(editSets().map(s => s.rig?.rope)).toEqual([undefined, undefined, 'bk'])
    act(() => { useStore.getState().saveHistoryEdit() })
    expect(useStore.getState().S.active).toBe(null)
    expect(saved('b').entries[0].sets).toMatchObject([
      { bands: ['r'], rig: { bar: 'cb' }, done: true },
      { bands: ['r'], rig: { bar: 'cb' }, done: true },
      { bands: ['y'], rig: { rope: 'bk' }, done: true },
    ])
    expect(useStore.getState().S.workouts.filter(w => w.id !== 'b')).toEqual(before)
  })

  it('the bar reaches the saved workout\'s records: set 1 is a new setup against the first workout', () => {
    const host = render(gearState())
    choose(openSheet(host, 0), 'Bar', 'CyberBar')
    act(() => { useStore.getState().saveHistoryEdit() })
    const S = useStore.getState().S
    // Without the bar, b's Red 10 is a reps record over a's Red 9 at the same setup; with the bar
    // it is a setup a never had.
    expect(savedWorkoutMarks(S, saved('b'), { bands: BANDS, unit: 'kg' })[0][0]).toContain('setup')
  })

  it('spacers and wedges on a done set, and a first band on a done set without bands brings the defaults', () => {
    const host = render(gearState([{ w: 0, r: 10, done: true }]))
    const sheet = openSheet(host, 0)
    tap(sheet, 'Red')
    expect(editSets()[0].rig).toEqual({ bar: 'cb', plat: 'cp', rope: 'bk' })
    act(() => button(sheet, 'More').click())
    act(() => sheet.querySelector('[aria-label="Increase Spacers"]').click())
    expect(editSets()[0].rig.sp).toBe(1)
    act(() => { useStore.getState().saveHistoryEdit() })
    expect(saved('b').entries[0].sets[0]).toMatchObject({ bands: ['r'], done: true, rig: { bar: 'cb', plat: 'cp', rope: 'bk', sp: 1 } })
  })

  it('a gear-only edit is a change Save writes', () => {
    const S = gearState()
    S.active.entries[0].sets[1] = { ...S.active.entries[0].sets[1], rig: { wd: 2 } }
    saveWorkoutEdit(S)
    expect(S.workouts.find(w => w.id === 'b').entries[0].sets[1].rig).toEqual({ wd: 2 })
  })
})
