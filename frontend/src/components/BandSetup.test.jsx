// @vitest-environment happy-dom
// Band setups PR 2 (mockup A2): one setup chip per set, and the sheet it opens, where bands are
// picked, singled or doubled, and copied to the remaining sets.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { SetupChip, setupSheet } from './BandSetup.jsx'
import Workout from '../views/Workout.jsx'
import { BandChips } from './Bands.jsx'
import { bindUI } from './ui.jsx'
import { _setLangState } from '../lib/i18n-core.ts'
import ru from '../locales/ru.js'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

vi.mock('../lib/sound.js', () => ({ prepareAudio: vi.fn(), beep: vi.fn(), vibrate: vi.fn(), alertBuzz: vi.fn(), unlock: vi.fn(), restOver: vi.fn() }))
vi.mock('../lib/api.js', () => ({ api: vi.fn(() => Promise.resolve({})) }))
globalThis.IS_REACT_ACT_ENVIRONMENT = true
bindUI(useUI) // SelectRow opens its options as a sheet of the ui store (App.jsx binds it at boot).

const clone = v => JSON.parse(JSON.stringify(v))
const BAND_ROW = '1003'
const BANDS = [
  { id: 'r', name: 'Red', color: '#eb5757' },
  { id: 'y', name: 'Yellow', color: '#f2c94c' },
  { id: 'hg', name: 'Hv Green', color: '#27ae60' },
  { id: 'x', name: 'X3 Orange', color: '#f2994a' },
  { id: 'k', name: 'Black', color: '#333333' },
]
const SPECS = { r: { kit: 'harambe' }, y: { kit: 'harambe' }, hg: { kit: 'harambe', lo: 36, hi: 73, mid: 54.5 }, x: { kit: 'x3' } }

let roots = []
const mount = el => {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  act(() => root.render(el))
  roots.push([root, host])
  return host
}
beforeEach(() => { useUI.setState({ sheets: [], toastMsg: '', timer: null, work: null }) })
afterEach(() => { for (const [root, host] of roots) { act(() => root.unmount()); host.remove() } roots = [] })

function activeWith(sets, patch = {}) {
  const S = clone(DEF)
  Object.assign(S, { unit: 'kg', bands: BANDS, bandSpecs: SPECS }, patch)
  S.active = { id: 'a', d: '2026-12-25', start: Date.now(), routineId: null, name: 'Bands', bw: null, cur: 0, workoutView: 'list', entries: [{ id: BAND_ROW, target: { mode: 'reps', sets: sets.length, reps: 10 }, sets }] }
  useStore.setState({ S, user: null })
}
const liveSets = () => useStore.getState().S.active.entries[0].sets
// Renders the sheet on top, as the app's sheet host would.
function openSheet(setIdx = 0) {
  setupSheet({ entryIdx: 0, setIdx, title: `Set ${setIdx + 1} · Bands` })
  const sheet = useUI.getState().sheets.at(-1)
  return mount(<Sheet id={sheet.id} />)
}
function Sheet({ id }) {
  const sheet = useUI(s => s.sheets.find(x => x.id === id))
  return sheet ? sheet.render(() => useUI.getState().closeSheet(id)) : null
}
const tile = (host, name) => [...host.querySelectorAll('.setup-tile')].find(t => t.querySelector('.setup-tile-name').textContent === name)
const tap = (host, name) => act(() => tile(host, name).querySelector('.setup-tile-main').click())
const button = (host, text) => [...host.querySelectorAll('button')].find(b => b.textContent === text)

describe('the setup chip', () => {
  it('without bands reads + Bands and opens the editor', () => {
    activeWith([{ w: 0, r: 10 }])
    const opened = []
    const host = mount(<SetupChip set={{ w: 0 }} label="Bands for set 1" onOpen={() => opened.push(1)} />)
    const b = host.querySelector('button')
    expect(b.textContent).toBe('+ Bands')
    expect(b.getAttribute('aria-label')).toBe('Bands for set 1: + Bands')
    act(() => b.click())
    expect(opened).toEqual([1])
  })

  it('shows DBL, a pill per band in its colour with 2× for a count, and short names', () => {
    activeWith([{ w: 0, r: 10 }])
    const host = mount(<SetupChip set={{ bands: ['r', 'y'], rig: { n: { y: 2 }, dbl: true } }} label="Bands for set 1" onOpen={() => {}} />)
    const chip = host.querySelector('.chip.setupchip')
    expect(chip.querySelector('.setup-dbl').textContent).toBe('DBL')
    const pills = [...chip.querySelectorAll('.setup-pill')]
    expect(pills.map(p => p.style.getPropertyValue('--band'))).toEqual(['#eb5757', '#f2c94c'])
    expect([...chip.querySelectorAll('.setup-n')].map(n => n.textContent)).toEqual(['2×'])
    expect(chip.querySelector('.setup-names').textContent).toBe('Red + Yellow')
    expect(chip.getAttribute('aria-label')).toBe('Bands for set 1: Red + 2× Yellow · doubled')
  })

  it('says how many bands when the names would not fit (review)', () => {
    activeWith([{ w: 0, r: 10 }])
    const host = mount(<SetupChip set={{ bands: ['hg', 'x', 'k'] }} onOpen={() => {}} />)
    expect(host.querySelectorAll('.setup-pill')).toHaveLength(3)
    expect(host.querySelector('.setup-names').textContent).toBe('3 bands')
    expect(host.querySelector('.setup-dbl')).toBe(null)
  })
})

describe('the setup editor', () => {
  it('is titled for the set, with kit tabs, opening on the kit of the set\'s bands', () => {
    activeWith([{ w: 0, r: 10, bands: ['x'] }])
    const host = openSheet()
    expect(host.querySelector('h3').textContent).toBe('Set 1 · Bands')
    expect([...host.querySelectorAll('.setup-kits button')].map(b => b.textContent)).toEqual(['harambe', 'x3', 'All'])
    expect([...host.querySelectorAll('.setup-tile-name')].map(n => n.textContent)).toEqual(['X3 Orange'])
    act(() => button(host, 'All').click())
    expect(host.querySelectorAll('.setup-tile')).toHaveLength(5)
    act(() => button(host, 'harambe').click())
    expect([...host.querySelectorAll('.setup-tile-name')].map(n => n.textContent)).toEqual(['Red', 'Yellow', 'Hv Green'])
    // The readout (PR 1): the band has no range, so its name.
    expect(host.querySelector('[data-slot="range"] .setup-range-read').textContent).toBe('X3 Orange')
  })

  it('a kit typed in another case is the same tab (review P3-6)', () => {
    activeWith([{ w: 0, r: 10, bands: ['y'] }], { bandSpecs: { r: { kit: 'Harambe' }, y: { kit: 'harambe ' }, x: { kit: 'x3' } } })
    const host = openSheet()
    expect([...host.querySelectorAll('.setup-kits button')].map(b => b.textContent)).toEqual(['Harambe', 'x3', 'All'])
    expect(host.querySelector('.setup-kits button.on').textContent).toBe('Harambe')
    expect([...host.querySelectorAll('.setup-tile-name')].map(n => n.textContent)).toEqual(['Red', 'Yellow'])
  })

  it('has no tabs when no band has a kit, and opens on All for a set without bands', () => {
    activeWith([{ w: 0, r: 10 }], { bandSpecs: undefined })
    let host = openSheet()
    expect(host.querySelector('.setup-kits')).toBe(null)
    expect(host.querySelectorAll('.setup-tile')).toHaveLength(5)
    activeWith([{ w: 0, r: 10 }])
    host = openSheet()
    expect(host.querySelector('.setup-kits button.on').textContent).toBe('All')
  })

  it('a tap picks a band at one with a tick, a second tap takes it off, and there is no minus', () => {
    activeWith([{ w: 0, r: 10 }])
    const host = openSheet()
    tap(host, 'Red')
    expect(liveSets()[0]).toEqual({ w: 0, r: 10, bands: ['r'] })
    expect(tile(host, 'Red').querySelector('.setup-tick svg')).toBeTruthy()
    expect(tile(host, 'Red').querySelector('.setup-tick').textContent).toBe('')
    expect(tile(host, 'Red').querySelector('.setup-tile-main').getAttribute('aria-pressed')).toBe('true')
    expect(tile(host, 'Red').querySelector('.setup-tile-main').getAttribute('aria-label')).toBe('Red')
    expect(host.querySelector('.setup-minus')).toBe(null)
    tap(host, 'Red')
    expect(liveSets()[0]).toEqual({ w: 0, r: 10 })
    expect(tile(host, 'Red').querySelector('.setup-tick')).toBe(null)
    expect(tile(host, 'Red').querySelector('.setup-tile-main').getAttribute('aria-pressed')).toBe('false')
  })

  it('a stored count of three shows picked, without a count, and one tap removes the band', () => {
    activeWith([{ w: 0, r: 10, bands: ['r', 'y'], rig: { n: { r: 3 } } }])
    const host = openSheet()
    expect(tile(host, 'Red').className).toContain('on')
    expect(tile(host, 'Red').querySelector('.setup-tick svg')).toBeTruthy()
    expect(tile(host, 'Red').querySelector('.setup-tick').textContent).toBe('')
    expect(host.querySelector('.setup-minus')).toBe(null)
    tap(host, 'Red')
    expect(liveSets()[0]).toEqual({ w: 0, r: 10, bands: ['y'] })
  })

  it('a long press does nothing of its own: the tap that follows toggles once', () => {
    vi.useFakeTimers()
    try {
      activeWith([{ w: 0, r: 10, bands: ['r'], rig: { n: { r: 3 } } }])
      const host = openSheet()
      const main = tile(host, 'Red').querySelector('.setup-tile-main')
      act(() => { main.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })) })
      act(() => { vi.advanceTimersByTime(600) })
      expect(liveSets()[0].rig).toEqual({ n: { r: 3 } })
      act(() => { main.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); main.click() })
      expect(liveSets()[0]).toEqual({ w: 0, r: 10 })
    } finally { vi.useRealTimers() }
  })

  it('stops at four bands and says why, while a picked band can still come off', () => {
    activeWith([{ w: 0, r: 10, bands: ['r', 'y', 'hg', 'x'] }])
    const host = openSheet()
    act(() => button(host, 'All').click())
    tap(host, 'Black')
    expect(liveSets()[0].bands).toEqual(['r', 'y', 'hg', 'x'])
    expect(host.querySelector('.setup-hint').textContent).toBe('At most 4 bands.')
    expect(tile(host, 'Black').className).toContain('full')
    expect(tile(host, 'Red').className).not.toContain('full')
    tap(host, 'Red')
    expect(liveSets()[0].bands).toEqual(['y', 'hg', 'x'])
  })

  it('says eight in all when an older setup\'s counts fill it before four bands', () => {
    activeWith([{ w: 0, r: 10, bands: ['r', 'y'], rig: { n: { r: 4, y: 4 } } }])
    const host = openSheet()
    act(() => button(host, 'All').click())
    tap(host, 'Black')
    expect(liveSets()[0].bands).toEqual(['r', 'y'])
    expect(host.querySelector('.setup-hint').textContent).toBe('At most 8 bands in all.')
    expect(tile(host, 'Black').className).toContain('full')
  })

  it('says how to pick and unpick', () => {
    activeWith([{ w: 0, r: 10 }])
    const host = openSheet()
    expect(host.querySelector('.setup-hint').textContent).toBe('Tap a band to pick it. Tap it again to take it off.')
  })

  it('switches singled and doubled, keeping the bands', () => {
    activeWith([{ w: 0, r: 10, bands: ['r'] }])
    const host = openSheet()
    act(() => button(host, 'Doubled').click())
    expect(liveSets()[0]).toEqual({ w: 0, r: 10, bands: ['r'], rig: { dbl: true } })
    act(() => button(host, 'Singled').click())
    expect(liveSets()[0]).toEqual({ w: 0, r: 10, bands: ['r'] })
  })

  it('applies the setup to the remaining sets that are not done, and closes', () => {
    activeWith([
      { w: 0, r: 10, done: true, bands: ['k'] },
      { w: 0, r: 10, bands: ['r'], rig: { n: { r: 2 }, dbl: true } },
      { w: 0, r: 10, done: true, bands: ['k'] },
      { w: 0, r: 8 },
    ])
    const host = openSheet(1)
    act(() => button(host, 'Apply to the remaining sets').click())
    const sets = liveSets()
    expect(sets[3]).toEqual({ w: 0, r: 8, bands: ['r'], rig: { dbl: true } })
    expect(sets[1].rig).toEqual({ n: { r: 2 }, dbl: true })
    expect(sets[2].bands).toEqual(['k'])
    expect(sets[0].bands).toEqual(['k'])
    expect(useUI.getState().sheets).toHaveLength(0)
  })

  it('cannot apply from the last set', () => {
    activeWith([{ w: 0, r: 10, bands: ['r'] }])
    const host = openSheet()
    expect(button(host, 'Apply to the remaining sets').disabled).toBe(true)
  })
})

describe('on the workout list', () => {
  it('each set shows one setup chip instead of a chip per band, and it opens that set\'s editor', () => {
    activeWith([{ w: 0, r: 10, bands: ['r'], rig: { dbl: true } }, { w: 0, r: 10 }])
    const host = mount(<MemoryRouter><Workout /></MemoryRouter>)
    expect(host.querySelectorAll('.chip.band')).toHaveLength(0)
    const chips = [...host.querySelectorAll('.setupchip-row button')]
    expect(chips.map(c => c.getAttribute('aria-label'))).toEqual(['Bands for set 1: Red · doubled', 'Bands for set 2: + Bands'])
    act(() => chips[1].click())
    const sheet = useUI.getState().sheets.at(-1)
    const s = mount(<Sheet id={sheet.id} />)
    expect(s.querySelector('h3').textContent).toBe('Set 2 · Bands')
    // The extra-weight fold of a band exercise is untouched.
    expect([...host.querySelectorAll('button')].some(b => b.textContent.includes('+ Extra weight'))).toBe(true)
  })
})

// Review round: Brett's X3 White and X3 Black, real colours.
describe('a picked black or white band stays visible (review)', () => {
  const X3 = [{ id: 'w', name: 'X3 White', color: '#ffffff' }, { id: 'k', name: 'X3 Black', color: '#000000' }, { id: 'o', name: 'X3 Orange', color: '#f2994a' }]
  const ring = el => [el.style.getPropertyValue('--band-ring-d'), el.style.getPropertyValue('--band-ring-l')]

  it('the chip shows short names, and each pill a ring that shows on its theme', () => {
    activeWith([{ w: 0, r: 10 }], { bands: X3, bandSpecs: undefined })
    const host = mount(<SetupChip set={{ bands: ['w', 'k'] }} label="Bands for set 1" onOpen={() => {}} />)
    expect(host.querySelector('.setup-names').textContent).toBe('White + Black')
    const pills = [...host.querySelectorAll('.setup-pill')]
    expect(pills.map(p => p.style.getPropertyValue('--band'))).toEqual(['#ffffff', '#000000'])
    expect(pills.every(p => p.classList.contains('band-ring'))).toBe(true)
    expect(ring(pills[0])).toEqual(['#ffffff', 'var(--label-2)'])
    expect(ring(pills[1])).toEqual(['var(--label-2)', '#000000'])
    // The full names still go to a screen reader.
    expect(host.querySelector('.chip.setupchip').getAttribute('aria-label')).toBe('Bands for set 1: X3 White + X3 Black')
  })

  it('says how many bands when even the short names do not fit', () => {
    activeWith([{ w: 0, r: 10 }], { bands: X3, bandSpecs: undefined })
    const host = mount(<SetupChip set={{ bands: ['w', 'k', 'o'], rig: { n: { k: 2 } } }} onOpen={() => {}} />)
    expect(host.querySelector('.setup-names').textContent).toBe('4 bands')
  })

  it('the sheet\'s swatches and the band chips carry the same rings', () => {
    activeWith([{ w: 0, r: 10, bands: ['k'] }], { bands: X3, bandSpecs: undefined })
    const sheet = openSheet()
    const sw = tile(sheet, 'X3 Black').querySelector('.setup-swatch')
    expect(sw.classList.contains('band-ring')).toBe(true)
    expect(ring(sw)).toEqual(['var(--label-2)', '#000000'])
    const chips = mount(<BandChips value={['k']} onToggle={() => {}} />)
    const black = [...chips.querySelectorAll('.chip.band')].find(b => b.textContent === 'X3 Black')
    expect(black.classList.contains('on-band')).toBe(true)
    expect(ring(black)).toEqual(['var(--label-2)', '#000000'])
  })

  it('every band outline in the CSS is drawn with the ring, not the raw colour', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8')
    for (const sel of ['.chip.band.on-band', '.setup-pill', '.setup-swatch', '.setup-tile.on .setup-swatch']) {
      const rule = css.match(new RegExp(sel.replace(/[.]/g, '\\.') + '\\{([^}]*)\\}'))?.[1] || ''
      expect(rule, sel).toMatch(/box-shadow:[^;]*var\(--band-ring\)/)
    }
  })
})

describe('apply and doubling guards (review)', () => {
  it('a warm-up has no Apply to the remaining sets', () => {
    activeWith([{ w: 0, r: 5, phase: 'warmup', bands: ['r'] }, { w: 0, r: 10, bands: ['k'] }])
    const host = openSheet(0)
    expect(button(host, 'Apply to the remaining sets')).toBeUndefined()
    expect(button(host, 'Done')).toBeTruthy()
  })

  it('a set with a bar and no bands applies it to the open sets below, clearing their bands (band setups PR 6)', () => {
    activeWith([{ w: 0, r: 10, rig: { bar: 'cb' } }, { w: 0, r: 10, bands: ['k'] }, { w: 0, r: 10, done: true, bands: ['k'] }],
      { bandGear: { bars: [{ id: 'cb', name: 'CyberBar', kg: 5 }] } })
    const host = openSheet(0)
    expect(button(host, 'Apply to the remaining sets').disabled).toBe(false)
    act(() => button(host, 'Apply to the remaining sets').click())
    expect(liveSets()).toEqual([
      { w: 0, r: 10, rig: { bar: 'cb' } }, { w: 0, r: 10, rig: { bar: 'cb' } }, { w: 0, r: 10, done: true, bands: ['k'] },
    ])
  })

  it('a set without bands cannot apply, nor be doubled', () => {
    activeWith([{ w: 0, r: 10 }, { w: 0, r: 10, bands: ['k'], rig: { dbl: true } }])
    const host = openSheet(0)
    expect(button(host, 'Apply to the remaining sets').disabled).toBe(true)
    expect(host.querySelector('.setup-dbl-field').disabled).toBe(true)
    tap(host, 'Red')
    expect(host.querySelector('.setup-dbl-field').disabled).toBe(false)
    act(() => button(host, 'Doubled').click())
    expect(liveSets()[0].rig).toEqual({ dbl: true })
    tap(host, 'Red')
    expect(liveSets()[0]).toEqual({ w: 0, r: 10 })
    expect(liveSets()[1]).toEqual({ w: 0, r: 10, bands: ['k'], rig: { dbl: true } })
  })
})

// Band setups PR 1: the chip and the sheet show the set's range in the profile's unit, whole
// numbers, when every band has one; otherwise the names, as before.
describe('the set\'s range', () => {
  const H = [
    { id: 'w', name: 'White', color: '#ffffff', kg: 13.61 },
    { id: 'k', name: 'Black', color: '#333333', kg: 68.04 },
    { id: 'n', name: 'Plain', color: '#8d8d8d' },
  ]
  const HS = { w: { lo: 9.072, hi: 18.144, mid: 13.608 }, k: { lo: 45.359, hi: 90.718, mid: 68.039 } }

  it('the chip shows the range in place of the names, counts and doubling included', () => {
    activeWith([{ w: 0, r: 10 }], { unit: 'lb', bands: H, bandSpecs: HS })
    const host = mount(<SetupChip set={{ bands: ['w', 'k'], rig: { dbl: true } }} label="Bands for set 1" onOpen={() => {}} />)
    expect(host.querySelector('.setup-range').textContent).toBe('240–480 lb')
    expect(host.querySelector('.setup-names')).toBe(null)
    expect(host.querySelector('.setup-pill')).not.toBe(null)
    expect(host.querySelector('.chip.setupchip').getAttribute('aria-label')).toBe('Bands for set 1: White + Black · doubled · 240–480 lb')
  })

  it('a band with only kg reads one number', () => {
    activeWith([{ w: 0, r: 10 }], { unit: 'kg', bands: [{ id: 'r', name: 'Red', color: '#eb5757', kg: 10 }], bandSpecs: undefined })
    const host = mount(<SetupChip set={{ bands: ['r'], rig: { n: { r: 2 } } }} onOpen={() => {}} />)
    expect(host.querySelector('.setup-range').textContent).toBe('20 kg')
  })

  it('a band without a value leaves the names', () => {
    activeWith([{ w: 0, r: 10 }], { unit: 'lb', bands: H, bandSpecs: HS })
    const host = mount(<SetupChip set={{ bands: ['w', 'n'] }} onOpen={() => {}} />)
    expect(host.querySelector('.setup-range')).toBe(null)
    expect(host.querySelector('.setup-names').textContent).toBe('White + Plain')
  })

  // Hv Green's spec is 36 to 73 kg; a spec counts while the band's kg is its midpoint.
  const RANGED = BANDS.map(b => (b.id === 'hg' ? { ...b, kg: 54.5 } : b))
  it('adds the bar, and a set of gear alone shows its name (band setups PR 6)', () => {
    const gear = { bars: [{ id: 'cb', name: 'CyberBar', kg: 5 }, { id: 'nb', name: 'Bare', kg: 0 }], platforms: [{ id: 'cp', name: 'CyberPlate' }] }
    activeWith([
      { w: 0, r: 10, bands: ['hg'], rig: { bar: 'cb' } },
      { w: 0, r: 10, rig: { bar: 'cb' } },
      { w: 0, r: 10, rig: { plat: 'cp' } },
      { w: 0, r: 10, rig: { bar: 'nb' } },
    ], { bands: RANGED, bandGear: gear })
    const host = mount(<MemoryRouter>{liveSets().map((s, i) => <SetupChip key={i} set={s} label={`Set ${i + 1}`} onOpen={() => {}} />)}</MemoryRouter>)
    const chips = [...host.querySelectorAll('.setupchip')]
    expect(chips).toHaveLength(4)
    expect(chips[0].querySelector('.setup-range').textContent).toBe('41–78 kg')
    expect(chips[1].querySelector('.setup-names').textContent).toBe('CyberBar')
    expect(chips[1].querySelector('.setup-range').textContent).toBe('5 kg')
    expect(chips[1].getAttribute('aria-label')).toBe('Set 2: CyberBar · 5 kg')
    expect(chips[2].querySelector('.setup-names').textContent).toBe('CyberPlate')
    expect(chips[3].querySelector('.setup-names').textContent).toBe('Bare')
    expect(chips[3].querySelector('.setup-range')).toBe(null)
    expect(host.querySelector('.setupchip-add')).toBe(null)
    // A change to the profile's gear shows at once.
    act(() => useStore.setState(st => ({ S: { ...st.S, bandGear: { ...gear, bars: [{ id: 'cb', name: 'CyberBar', kg: 6 }] } } })))
    expect(host.querySelectorAll('.setupchip')[0].querySelector('.setup-range').textContent).toBe('42–79 kg')
  })

  it('a deleted bar reads as "Bar", spacers alone as "Spacers"; never an empty chip', () => {
    activeWith([{ w: 0, r: 10, rig: { bar: 'gone' } }, { w: 0, r: 10, rig: { sp: 2 } }, { w: 0, r: 10, bands: ['hg'], rig: { bar: 'gone' } }], { bands: RANGED, bandGear: { bars: [] } })
    const host = mount(<MemoryRouter>{liveSets().map((s, i) => <SetupChip key={i} set={s} onOpen={() => {}} />)}</MemoryRouter>)
    expect([...host.querySelectorAll('.setup-names')].map(n => n.textContent)).toEqual(['Bar', 'Spacers', 'Hv Green'])
    expect(host.querySelector('.setup-range')).toBe(null)
  })

  it('the sheet\'s readout adds the bar; the ladder\'s steps name the bands\' own range', () => {
    activeWith([{ w: 0, r: 10, bands: ['hg'], rig: { bar: 'cb' } }, { w: 0, r: 10, rig: { bar: 'cb' } }], { bands: RANGED, bandGear: { bars: [{ id: 'cb', name: 'CyberBar', kg: 5 }] } })
    expect(openSheet(0).querySelector('.setup-range-read').textContent).toBe('41–78 kg')
    expect(openSheet(1).querySelector('.setup-range-read').textContent).toBe('5 kg')
    // A bar of unknown weight alone reads its name, never 0 kg.
    act(() => useStore.setState(st => ({ S: { ...st.S, bandGear: { bars: [{ id: 'cb', name: 'CyberBar', kg: 0 }] } } })))
    expect(document.querySelectorAll('.setup-range-read')[1].textContent).toBe('CyberBar')
  })

  it('a profile with no bands still reads a bar-only set\'s load (Codex r1)', () => {
    activeWith([{ w: 0, r: 10, rig: { bar: 'cb' } }], { bands: [], bandGear: { bars: [{ id: 'cb', name: 'CyberBar', kg: 5 }] } })
    expect(openSheet(0).querySelector('.setup-range-read').textContent).toBe('5 kg')
  })

  it('the sheet reads the range and follows each tap', () => {
    activeWith([{ w: 0, r: 10, bands: ['w'] }], { unit: 'lb', bands: H, bandSpecs: HS })
    const host = openSheet(0)
    expect(host.querySelector('.setup-range-read').textContent).toBe('20–40 lb')
    tap(host, 'Black')
    expect(host.querySelector('.setup-range-read').textContent).toBe('120–240 lb')
    tap(host, 'Plain')
    expect(host.querySelector('.setup-range-read').textContent).toBe('White + Black + Plain')
  })
})

// Band setups PR 3: the readout has the mid-force ladder's stepper either side,
// "‹ lighter   171–331 lb   heavier ›".
describe('the ladder stepper', () => {
  const kg = lb => Math.round(lb * 0.45359237 * 1000) / 1000
  const CAT = [['o', 'Orange', 5, 10], ['y', 'Yellow', 10, 20], ['w', 'White', 20, 40], ['k', 'Black', 100, 200]]
  const H = CAT.map(([id, name, lo, hi]) => ({ id, name, color: '#8d8d8d', kg: Math.round((kg(lo) + kg(hi)) / 2 * 100) / 100 }))
  const HS = Object.fromEntries(CAT.map(([id, , lo, hi]) => [id, { lo: kg(lo), hi: kg(hi), mid: Math.round((kg(lo) + kg(hi)) / 2 * 1000) / 1000 }]))
  const step = (host, which) => act(() => host.querySelector(`.setup-step-${which}`).click())
  const read = host => host.querySelector('.setup-range-read').textContent

  it('steps heavier and lighter through the ladder, counts back to one each, doubling kept', () => {
    activeWith([{ w: 0, r: 10, bands: ['w'], rig: { n: { w: 2 }, dbl: true } }], { unit: 'lb', bands: H, bandSpecs: HS })
    const host = openSheet(0)
    expect(read(host)).toBe('80–160 lb')
    step(host, 'heavier')
    // Two Whites doubled are 120 lb at the middle; Orange + White + Yellow doubled is 105, Black 300.
    expect(liveSets()[0]).toMatchObject({ bands: ['k'], rig: { dbl: true } })
    expect(liveSets()[0].rig.n).toBeUndefined()
    expect(read(host)).toBe('200–400 lb')
    step(host, 'lighter')
    // The profile's order, lightest first, not the ids sorted (review P3-1).
    expect(liveSets()[0]).toMatchObject({ bands: ['o', 'y', 'w'], rig: { dbl: true } })
  })

  it('switching singled and doubled keeps the bands and moves to that ladder', () => {
    activeWith([{ w: 0, r: 10, bands: ['w'] }], { unit: 'lb', bands: H, bandSpecs: HS })
    const host = openSheet(0)
    act(() => button(host, 'Doubled').click())
    expect(liveSets()[0]).toMatchObject({ bands: ['w'], rig: { dbl: true } })
    expect(read(host)).toBe('40–80 lb')
    step(host, 'heavier')
    expect(liveSets()[0]).toMatchObject({ bands: ['o', 'w'], rig: { dbl: true } })
  })

  it('has no lighter from the bottom nor heavier from the top', () => {
    activeWith([{ w: 0, r: 10, bands: ['o'] }], { unit: 'lb', bands: H, bandSpecs: HS })
    const host = openSheet(0)
    expect(host.querySelector('.setup-step-lighter').disabled).toBe(true)
    expect(host.querySelector('.setup-step-heavier').disabled).toBe(false)
    expect(host.querySelector('.setup-step-heavier').getAttribute('aria-label')).toBe('Heavier: Yellow, 10–20 lb')
  })

  it('a band without a range turns it off and says so', () => {
    activeWith([{ w: 0, r: 10, bands: ['w', 'n'] }], { unit: 'lb', bands: [...H, { id: 'n', name: 'Plain', color: '#8d8d8d' }], bandSpecs: HS })
    const host = openSheet(0)
    expect(host.querySelector('.setup-step-lighter').disabled).toBe(true)
    expect(host.querySelector('.setup-step-heavier').disabled).toBe(true)
    expect(host.querySelector('.setup-range-why').textContent).toBe('Set a range for Plain')
  })

  it('a band since deleted is said plainly, not as a range to set', () => {
    activeWith([{ w: 0, r: 10, bands: ['w', 'gone'] }], { unit: 'lb', bands: H, bandSpecs: HS })
    const host = openSheet(0)
    expect(host.querySelector('.setup-step-heavier').disabled).toBe(true)
    expect(host.querySelector('.setup-range-why').textContent).toBe('A band of this set was deleted, so its range is unknown')
  })

  // Review N1: the note showed only when the deleted band was not first in the set.
  it('a band since deleted is said whichever place it holds in the set', () => {
    const kitted = Object.fromEntries(Object.entries(HS).map(([id, sp]) => [id, { ...sp, kit: 'X3' }]))
    for (const bands of [['gone', 'w'], ['w', 'gone']]) {
      activeWith([{ w: 0, r: 10, bands }], { unit: 'lb', bands: H, bandSpecs: kitted })
      const host = openSheet(0)
      expect(host.querySelector('.setup-range-why').textContent).toBe('A band of this set was deleted, so its range is unknown')
      expect(host.querySelector('.setup-step-heavier')).not.toBe(null)
    }
  })

  it('a band since deleted is said even when no band has a value', () => {
    const plain = [{ id: 'p', name: 'Plain', color: '#8d8d8d' }]
    activeWith([{ w: 0, r: 10, bands: ['gone', 'p'] }], { unit: 'lb', bands: plain, bandSpecs: undefined })
    const host = openSheet(0)
    expect(host.querySelector('.setup-step')).toBe(null)
    expect(host.querySelector('.setup-range-why').textContent).toBe('A band of this set was deleted, so its range is unknown')
  })

  it('without any values in the kit, there is no stepper and no note', () => {
    const plain = [{ id: 'p', name: 'Plain', color: '#8d8d8d' }, { id: 'q', name: 'Other', color: '#8d8d8d' }]
    activeWith([{ w: 0, r: 10, bands: ['p'] }], { unit: 'lb', bands: plain, bandSpecs: undefined })
    const host = openSheet(0)
    expect(host.querySelector('.setup-step')).toBe(null)
    expect(host.querySelector('.setup-range-why')).toBe(null)
    expect(host.querySelector('.setup-range-read').textContent).toBe('Plain')
  })

  it('from an empty setup, heavier picks the lightest band', () => {
    activeWith([{ w: 0, r: 10 }], { unit: 'lb', bands: H, bandSpecs: HS })
    const host = openSheet(0)
    expect(host.querySelector('.setup-step-lighter').disabled).toBe(true)
    step(host, 'heavier')
    expect(liveSets()[0].bands).toEqual(['o'])
  })
})

// Band setups PR 4: copy-down. Every change made in the sheet goes to the later sets still to do
// that had the same setup; rows that differed keep theirs.
describe('copy-down (band setups PR 4)', () => {
  const R = b => ({ w: 0, r: 10, bands: b })
  const follow = host => host.querySelector('.setup-follow')?.textContent ?? null
  it('a tap goes to the later open sets that had the same setup; a done set and a set that differed keep theirs', () => {
    activeWith([R(['r']), { ...R(['r']), done: true }, R(['r']), R(['y']), R(['r'])])
    const host = openSheet(0)
    expect(follow(host)).toBe('Also sets 3 and 5')
    tap(host, 'Yellow')
    expect(liveSets().map(s => s.bands)).toEqual([['r', 'y'], ['r'], ['r', 'y'], ['y'], ['r', 'y']])
    expect(follow(host)).toBe('Also sets 3 and 5')
  })
  it('the doubled switch copies down too', () => {
    activeWith([R(['r']), R(['r'])])
    const host = openSheet(0)
    expect(follow(host)).toBe('Also set 2')
    act(() => button(host, 'Doubled').click())
    expect(liveSets()).toEqual([{ w: 0, r: 10, bands: ['r'], rig: { dbl: true } }, { w: 0, r: 10, bands: ['r'], rig: { dbl: true } }])
  })
  it('from a set without bands, the first band goes to the sets below that had none', () => {
    activeWith([{ w: 0, r: 10 }, { w: 0, r: 8 }])
    const host = openSheet(0)
    expect(follow(host)).toBe('Also set 2')
    tap(host, 'Red')
    expect(liveSets()).toEqual([{ w: 0, r: 10, bands: ['r'] }, { w: 0, r: 8, bands: ['r'] }])
  })
  it('a warm-up\'s change copies nothing and shows no line', () => {
    activeWith([{ w: 0, r: 10, phase: 'warmup', warmup: true, bands: ['r'] }, R(['r'])])
    const host = openSheet(0)
    expect(follow(host)).toBe(null)
    tap(host, 'Yellow')
    expect(liveSets()[1]).toEqual({ w: 0, r: 10, bands: ['r'] })
  })
  it('taking off the last band copies nothing', () => {
    activeWith([R(['r']), R(['r'])])
    const host = openSheet(0)
    tap(host, 'Red')
    expect(liveSets()).toEqual([{ w: 0, r: 10 }, { w: 0, r: 10, bands: ['r'] }])
  })
  it('with the setting off nothing follows and there is no line', () => {
    activeWith([R(['r']), R(['r'])], { setupCopyDown: false })
    const host = openSheet(0)
    expect(follow(host)).toBe(null)
    tap(host, 'Yellow')
    expect(liveSets().map(s => s.bands)).toEqual([['r', 'y'], ['r']])
  })
  // Band setups PR 5 (Brett, 2026-12-30: "yes, copy down when editing past workouts"): while a
  // saved workout is edited every row is done, so copy-down and Apply reach done rows there.
  const editing = () => useStore.setState(st => ({ S: { ...st.S, active: { ...st.S.active, editingWorkoutId: 'w1' } } }))
  const doneR = () => ({ ...R(['r']), done: true })
  it('while a past workout is edited, a tap reaches the done sets below that had the same setup', () => {
    activeWith([doneR(), doneR(), doneR()])
    editing()
    const host = openSheet(0)
    expect(follow(host)).toBe('Also sets 2 and 3')
    tap(host, 'Yellow')
    expect(liveSets().map(s => s.bands)).toEqual([['r', 'y'], ['r', 'y'], ['r', 'y']])
  })
  it('in a live session done sets never follow', () => {
    activeWith([doneR(), doneR(), doneR()])
    const host = openSheet(0)
    expect(follow(host)).toBe(null)
    tap(host, 'Yellow')
    expect(liveSets().map(s => s.bands)).toEqual([['r', 'y'], ['r'], ['r']])
  })
  it('while a past workout is edited, Apply reaches every later done work set', () => {
    activeWith([doneR(), { ...R(['y']), done: true }, { ...doneR(), phase: 'warmup', warmup: true }, doneR()])
    editing()
    const host = openSheet(0)
    act(() => button(host, 'Apply to the remaining sets').click())
    expect(liveSets().map(s => s.bands)).toEqual([['r'], ['r'], ['r'], ['r']])
  })
  it('in a live session Apply is off when every later set is done', () => {
    activeWith([doneR(), doneR()])
    expect(button(openSheet(0), 'Apply to the remaining sets').disabled).toBe(true)
  })
  // The line's form follows one set versus several, not the count: in Russian 21 is "one" ("1, 21, 31").
  describe('the line\'s plural form (Russian)', () => {
    afterEach(() => _setLangState('en', {}, null, null))
    it('21 following sets read as several, one as one', () => {
      _setLangState('ru', ru, null, null)
      activeWith(Array.from({ length: 22 }, () => R(['r'])))
      expect(follow(openSheet(0))).toMatch(/^Также подходы /)
      activeWith([R(['r']), R(['r'])])
      expect(follow(openSheet(0))).toBe('Также подход 2')
    })
  })
})

// Band setups PR 6: a set's bar, platform and rope, and spacers and wedges under More.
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
const plus = (host, label) => host.querySelector(`[aria-label="Increase ${label}"]`)

describe('gear in the band sheet (band setups PR 6)', () => {
  it('picks a bar and a platform, None takes one away, and the range adds the bar', () => {
    activeWith([{ w: 0, r: 10, bands: ['hg'] }], { bands: BANDS.map(b => (b.id === 'hg' ? { ...b, kg: 54.5 } : b)), bandGear: GEAR })
    const host = openSheet(0)
    choose(host, 'Bar', 'X3 Bar')
    choose(host, 'Platform', 'CyberPlate')
    expect(liveSets()[0].rig).toEqual({ bar: 'x3', plat: 'cp' })
    expect(host.querySelector('.setup-range-read').textContent).toBe('38–75 kg')
    choose(host, 'Platform', 'None')
    expect(liveSets()[0].rig).toEqual({ bar: 'x3' })
  })

  it('spacers and wedges are under More, 0 to 20', () => {
    activeWith([{ w: 0, r: 10, bands: ['hg'] }], { bandGear: GEAR })
    const host = openSheet(0)
    expect(host.textContent).not.toContain('Spacers')
    act(() => button(host, 'More').click())
    act(() => plus(host, 'Spacers').click())
    act(() => plus(host, 'Wedges').click())
    act(() => plus(host, 'Wedges').click())
    expect(liveSets()[0].rig).toEqual({ sp: 1, wd: 2 })
    for (let k = 0; k < 25; k++) act(() => plus(host, 'Wedges').click())
    expect(liveSets()[0].rig.wd).toBe(20)
  })

  it('More starts open on a set with spacers or wedges', () => {
    activeWith([{ w: 0, r: 10, bands: ['hg'], rig: { wd: 3 } }], { bandGear: GEAR })
    const host = openSheet(0)
    expect(host.querySelector('[aria-label="Wedges"]')).toBeTruthy()
    expect(button(host, 'More').getAttribute('aria-expanded')).toBe('true')
  })

  it('a first band brings the defaults; a set with gear or bands already does not', () => {
    activeWith([
      { w: 0, r: 10 },
      { w: 0, r: 10, rig: { bar: 'x3' } },
      { w: 0, r: 10, bands: ['r'] },
    ], { bandGear: GEAR, setupCopyDown: false })
    tap(openSheet(0), 'Red')
    expect(liveSets()[0].rig).toEqual({ bar: 'cb', plat: 'cp', rope: 'bk' })
    tap(openSheet(1), 'Red')
    expect(liveSets()[1].rig).toEqual({ bar: 'x3' })
    tap(openSheet(2), 'Yellow')
    expect(liveSets()[2].rig).toBeUndefined()
  })

  it('a first band from a ladder step brings the defaults too', () => {
    const bands = [{ id: 'o', name: 'Orange', color: '#f2994a', kg: 3.5 }, { id: 'y', name: 'Yellow', color: '#f2c94c', kg: 7 }]
    const bandSpecs = { o: { lo: 2, hi: 5, mid: 3.5 }, y: { lo: 5, hi: 9, mid: 7 } }
    activeWith([{ w: 0, r: 10 }], { bands, bandSpecs, bandGear: GEAR, setupCopyDown: false })
    const host = openSheet(0)
    act(() => host.querySelector('.setup-step-heavier').click())
    expect(liveSets()[0].bands?.length).toBeGreaterThan(0)
    expect(liveSets()[0].rig).toMatchObject({ bar: 'cb', plat: 'cp', rope: 'bk' })
  })

  it('taking the last band off keeps the gear', () => {
    activeWith([{ w: 0, r: 10, bands: ['r'], rig: { dbl: true, bar: 'cb' } }], { bandGear: GEAR })
    tap(openSheet(0), 'Red')
    expect(liveSets()[0]).toEqual({ w: 0, r: 10, rig: { bar: 'cb' } })
  })

  it('a bar picked copies down to the later open sets that had the same setup', () => {
    activeWith([
      { w: 0, r: 10, bands: ['r'] },
      { w: 0, r: 10, bands: ['r'] },
      { w: 0, r: 10, bands: ['y'] },
    ], { bandGear: GEAR })
    choose(openSheet(0), 'Bar', 'CyberBar')
    expect(liveSets().map(s => s.rig?.bar)).toEqual(['cb', 'cb', undefined])
  })

  it('a warm-up shows the pickers too, and its gear is its own', () => {
    activeWith([
      { w: 0, r: 10, bands: ['r'], warmup: true },
      { w: 0, r: 10, bands: ['r'] },
    ], { bandGear: GEAR })
    choose(openSheet(0), 'Rope', 'Black')
    expect(liveSets().map(s => s.rig?.rope)).toEqual(['bk', undefined])
  })

  it('without any gear the pickers are not shown, but spacers and wedges are under More', () => {
    activeWith([{ w: 0, r: 10, bands: ['r'] }])
    const host = openSheet(0)
    expect(rowTitled(host, 'Bar')).toBeUndefined()
    act(() => button(host, 'More').click())
    expect(host.querySelector('[aria-label="Spacers"]')).toBeTruthy()
  })

  it('without any gear, a row opens Settings\' gear sheet', () => {
    activeWith([{ w: 0, r: 10, bands: ['r'] }])
    const host = openSheet(0)
    act(() => rowTitled(host, 'Bars, platforms and ropes').click())
    const gear = mount(<Sheet id={useUI.getState().sheets.at(-1).id} />)
    expect([...gear.querySelectorAll('button')].some(b => b.textContent === 'Add a bar')).toBe(true)
  })

  it('a bar deleted from an emptied list can still be cleared with None', () => {
    activeWith([{ w: 0, r: 10, bands: ['r'], rig: { bar: 'gone', rope: 'bk' } }], { bandGear: { ropes: [{ id: 'bk', name: 'Black' }] } })
    const host = openSheet(0)
    expect(rowTitled(host, 'Bar').querySelector('.lrow-v').textContent).toBe('Bar')
    choose(host, 'Bar', 'None')
    expect(liveSets()[0].rig).toEqual({ rope: 'bk' })
  })
})
