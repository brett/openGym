// Band setups PR 2 through MCP: get_workout and preview_session say a band set's setup (bands by
// name with counts, doubled), and log_workout takes bands by name, repeated for a count, and
// doubled, never creating a band.
import { describe, test, expect, beforeEach, afterEach, afterAll, beforeAll, vi } from 'vitest'
import http from 'node:http'
import { _seedStateForTests } from '../src/state.js'
import { TOOLS, lastView } from '../src/tools.js'
import { logWorkout, _resetWriteWindow } from '../src/write-tools.js'
import { ignoredFields } from '../src/ignored-fields.js'

const byName = Object.fromEntries(TOOLS.map(t => [t.name, t.handler]))
const BANDS = [
  { id: 'r', name: 'Red', color: '#eb5757', kg: 10 },
  { id: 'y', name: 'Yellow', color: '#f2c94c', kg: 5 },
  { id: 'g', name: 'Green', color: '#27ae60' },
]
const BAND_ROW = '1003'
const TODAY = '2026-12-21'

beforeAll(() => { vi.useFakeTimers({ now: new Date(TODAY + 'T12:00:00'), toFake: ['Date'] }) })
afterAll(() => { vi.useRealTimers() })

describe('get_workout and preview_session say the setup', () => {
  const base = () => ({
    unit: 'kg', bands: BANDS, routines: [], exWeights: {}, customEx: [], dayPlan: {}, week: {},
    workouts: [{ id: 'w1', d: '2026-12-20', start: 1, end: 2, name: 'Bands', entries: [{ id: BAND_ROW, target: { mode: 'reps' }, sets: [
      { w: 0, r: 10, done: true, bands: ['r', 'y'], rig: { n: { r: 2, g: 3 }, dbl: true } },
      { w: 0, r: 9, done: true, bands: ['gone'] },
      { w: 0, r: 8, done: true },
    ] }] }],
  })

  test('a band set carries setup with names and counts, a plain set none', () => {
    _seedStateForTests(base())
    const w = byName.get_workout({ workout_id: 'w1' })
    const sets = w.entries[0].sets
    // Red 10 × 2 + Yellow 5, doubled: 50 kg (band setups PR 1's range, from kg alone here).
    expect(sets[0].setup).toEqual({ bands: [{ name: 'Red', count: 2 }, { name: 'Yellow', count: 1 }], doubled: true, bar: null, platform: null, rope: null, spacers: 0, wedges: 0, range: { low: 50, high: 50, unit: 'kg' } })
    // A band since deleted reads "band", as the app says it; a count for a band not on the set is
    // ignored. Its range is unknown.
    expect(sets[1].setup).toEqual({ bands: [{ name: 'band', count: 1 }], doubled: false, bar: null, platform: null, rope: null, spacers: 0, wedges: 0, range: null })
    expect('setup' in sets[2]).toBe(false)
  })

  test('gear by name, the bar in the range, a gear-only set has a setup (band setups PR 6)', () => {
    const S = base()
    S.bandGear = { bars: [{ id: 'cb', name: 'CyberBar', kg: 5 }], platforms: [], ropes: [{ id: 'bk', name: 'Black' }] }
    S.workouts[0].entries[0].sets = [
      { w: 0, r: 10, done: true, bands: ['r'], rig: { bar: 'cb', rope: 'bk', wd: 2 } },
      { w: 0, r: 10, done: true, rig: { bar: 'cb' } },
      { w: 0, r: 10, done: true, bands: ['r'], rig: { bar: 'gone' } },
    ]
    _seedStateForTests(S)
    const sets = byName.get_workout({ workout_id: 'w1' }).entries[0].sets
    expect(sets[0].setup).toMatchObject({ bar: 'CyberBar', platform: null, rope: 'Black', spacers: 0, wedges: 2, range: { low: 15, high: 15, unit: 'kg' } })
    expect(sets[1].setup).toMatchObject({ bands: [], doubled: false, bar: 'CyberBar', range: { low: 5, high: 5, unit: 'kg' } })
    expect(sets[2].setup).toMatchObject({ bar: 'bar', range: null })
  })

  test('preview_session gives the opening rows the plan\'s bands as a setup', () => {
    const S = base()
    const wd = new Date(TODAY + 'T12:00:00').getDay()
    S.routines = [{ id: 'rb', name: 'Bands', prog: 'off', ex: [{ id: BAND_ROW, sets: 2, reps: 10, bands: ['g'] }] }]
    S.week = { [wd]: 'rb' }
    S.workouts = []
    _seedStateForTests(S)
    const r = byName.preview_session({})
    expect(r.exercises[0].opening_sets.map(s => s.setup)).toEqual([
      { bands: [{ name: 'Green', count: 1 }], doubled: false, bar: null, platform: null, rope: null, spacers: 0, wedges: 0, range: null },
      { bands: [{ name: 'Green', count: 1 }], doubled: false, bar: null, platform: null, rope: null, spacers: 0, wedges: 0, range: null },
    ])
  })
  test('preview_session seeds last session\'s whole setup, each band once (band setups PR 4)', () => {
    const S = base()
    const wd = new Date(TODAY + 'T12:00:00').getDay()
    S.routines = [{ id: 'rb', name: 'Bands', ex: [{ id: BAND_ROW, sets: 2, reps: 10, bands: ['g'] }] }]
    S.week = { [wd]: 'rb' }
    // Short of the reps (7 and 6 of 10), so the bands do not climb.
    S.workouts = [{ id: 'w1', d: '2026-12-20', start: 1, end: 2, name: 'Bands', routineIds: ['rb'], entries: [{ id: BAND_ROW, rid: 'rb', target: { mode: 'reps', sets: 2, reps: 10 }, sets: [
      { w: 0, r: 7, done: true, bands: ['y'], rig: { n: { y: 2 }, dbl: true } },
      { w: 0, r: 6, done: true, bands: ['r'] },
    ] }] }]
    _seedStateForTests(S)
    const r = byName.preview_session({})
    expect(r.exercises[0].opening_sets.map(s => s.setup)).toEqual([
      { bands: [{ name: 'Yellow', count: 1 }], doubled: true, bar: null, platform: null, rope: null, spacers: 0, wedges: 0, range: { low: 10, high: 10, unit: 'kg' } },
      { bands: [{ name: 'Red', count: 1 }], doubled: false, bar: null, platform: null, rope: null, spacers: 0, wedges: 0, range: { low: 10, high: 10, unit: 'kg' } },
    ])
  })
})

// Band setups PR 1: ranges from S.bandSpecs in the setup, in the profile's unit, and a read tool
// that lists the bands with their ranges and kits. MCP never writes bandSpecs.
describe('ranges', () => {
  const H = [
    { id: 'w', name: 'White', color: '#ffffff', kg: 13.61 },
    { id: 'k', name: 'Black', color: '#333333', kg: 68.04 },
    { id: 'r', name: 'Red', color: '#eb5757', kg: 14 },
    { id: 'n', name: 'Plain', color: '#8d8d8d' },
  ]
  const HS = { w: { lo: 9.072, hi: 18.144, mid: 13.608, kit: 'harambe', loop: 38 }, k: { lo: 45.359, hi: 90.718, mid: 68.039, kit: 'harambe' }, r: { lo: 4, hi: 8, mid: 6, kit: 'x3' } }
  const doc = unit => ({
    unit, bands: H, bandSpecs: HS, routines: [], exWeights: {}, customEx: [], dayPlan: {}, week: {},
    workouts: [{ id: 'w1', d: '2026-12-20', start: 1, end: 2, name: 'Bands', entries: [{ id: BAND_ROW, target: { mode: 'reps' }, sets: [
      { w: 0, r: 10, done: true, bands: ['w', 'k'], rig: { dbl: true } },
      { w: 0, r: 9, done: true, bands: ['w', 'n'] },
    ] }] }],
  })

  test('get_workout gives the setup\'s range in the profile\'s unit, null when a band has none', () => {
    _seedStateForTests(doc('lb'))
    const sets = byName.get_workout({ workout_id: 'w1' }).entries[0].sets
    expect(sets[0].setup.range).toEqual({ low: 240, high: 480, unit: 'lb' })
    expect(sets[1].setup.range).toBe(null)
    _seedStateForTests(doc('kg'))
    expect(byName.get_workout({ workout_id: 'w1' }).entries[0].sets[0].setup.range).toEqual({ low: 108.86, high: 217.72, unit: 'kg' })
  })

  test('get_band_gear lists the bands with ranges and kits; a stale spec reads the band\'s kg', () => {
    _seedStateForTests(doc('lb'))
    const r = byName.get_band_gear({})
    expect(r.unit).toBe('lb')
    expect(r.bands).toEqual([
      { id: 'w', name: 'White', kit: 'harambe', range: { low: 20, high: 40, unit: 'lb' } },
      { id: 'k', name: 'Black', kit: 'harambe', range: { low: 100, high: 200, unit: 'lb' } },
      // Its spec's mid (6) is not its kg (14): an older app changed it, so the kg holds.
      { id: 'r', name: 'Red', kit: 'x3', range: { low: 30.86, high: 30.86, unit: 'lb' }, range_changed_elsewhere: true },
      { id: 'n', name: 'Plain', kit: null, range: null },
    ])
    expect(r.bars).toEqual([])
    expect(r.platforms).toEqual([])
    expect(r.ropes).toEqual([])
    expect(r.defaults).toEqual({ bar: null, platform: null, rope: null })
  })

  test('get_band_gear lists bars, platforms, ropes and defaults (band setups PR 6)', () => {
    const S = doc('lb')
    S.bandGear = {
      bars: [{ id: 'cb', name: 'CyberBar', kg: 4.99, len: 35.25, attach: 'slings' }, { id: 'x3', name: 'X3 Bar', kg: 1.814, len: 21.5, attach: 'hooks', drop: 2.5 }],
      platforms: [{ id: 'cp', name: 'CyberPlate (Main)', span: 22, thick: 0.9 }], ropes: [{ id: 'bk', name: 'Black', len: 5 }],
      dflt: { bar: 'cb', rope: 'bk' },
    }
    _seedStateForTests(S)
    const r = byName.get_band_gear({})
    expect(r.bars).toEqual([
      { id: 'cb', name: 'CyberBar', weight: 11, length_in: 35.25, attach: 'slings' },
      { id: 'x3', name: 'X3 Bar', weight: 4, length_in: 21.5, attach: 'hooks', hook_drop_in: 2.5 },
    ])
    expect(r.platforms).toEqual([{ id: 'cp', name: 'CyberPlate (Main)', span_in: 22, thickness_in: 0.9 }])
    expect(r.ropes).toEqual([{ id: 'bk', name: 'Black', length_in: 5 }])
    expect(r.defaults).toEqual({ bar: 'CyberBar', platform: null, rope: 'Black' })
    expect(TOOLS.find(t => t.name === 'get_band_gear').description).not.toContain('empty for now')
  })

  test('get_band_gear is offered to a token that may see workouts or plans', async () => {
    const { toolAllowed } = await import('../src/server.js')
    expect(toolAllowed('get_band_gear', { workouts: 'view', plans: 'off' })).toBe(true)
    expect(toolAllowed('get_band_gear', { workouts: 'off', plans: 'view' })).toBe(true)
    expect(toolAllowed('get_band_gear', { workouts: 'off', plans: 'off', bodyweight: 'view' })).toBe(false)
  })

  test('get_band_gear says the list is in the user\'s order, and the server instructions name it (review)', async () => {
    const { INSTRUCTIONS } = await import('../src/server.js')
    const desc = TOOLS.find(t => t.name === 'get_band_gear').description
    expect(desc).toContain('in the user\'s order (meant lightest first)')
    expect(desc).not.toContain('as the app orders them')
    expect(INSTRUCTIONS).toContain('get_band_gear')
  })
})

describe('log_workout takes bands and doubled', () => {
  const TOKEN = 'tok.secret-value'
  let api
  function stubApi(doc) {
    const s = { doc: structuredClone(doc), rev: 3, puts: [] }
    const server = http.createServer(async (req, res) => {
      const send = (code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)) }
      if (req.headers.authorization !== 'Bearer ' + TOKEN) return send(401, { error: 'not signed in' })
      if (req.url === '/api/me') return send(200, { user: { id: 'test-uid' } })
      if (req.url === '/api/data' && req.method === 'GET') return send(200, { state: s.doc, rev: s.rev })
      if (req.url === '/api/data' && req.method === 'PUT') {
        let raw = ''
        for await (const c of req) raw += c
        const body = JSON.parse(raw)
        s.puts.push(body)
        s.doc = body.state
        s.rev++
        return send(200, { ok: true, rev: s.rev })
      }
      send(404, { error: 'not found' })
    })
    return new Promise(resolve => server.listen(0, '127.0.0.1', () => {
      s.server = server
      s.env = { OPENGYM_URL: `http://127.0.0.1:${server.address().port}`, OPENGYM_TOKEN: TOKEN }
      resolve(s)
    }))
  }
  const DOC = () => ({ unit: 'kg', bands: BANDS, bandGear: { bars: [{ id: 'cb', name: 'CyberBar', kg: 4.99 }], platforms: [], ropes: [], dflt: { bar: 'cb' } }, workouts: [], routines: [], customEx: [], exWeights: {}, _ts: 1 })
  const call = params => logWorkout.handler(params, { env: api.env })
  beforeEach(async () => { _resetWriteWindow(); _seedStateForTests(null); api = await stubApi(DOC()) })
  afterEach(() => api?.server.close())

  test('a name repeated is a count; doubled goes in the rig; the reply says the setup', async () => {
    const r = await call({ exercises: [{ exercise: BAND_ROW, sets: [
      { reps: 10, bands: ['Red', 'red', 'Yellow'], doubled: true },
      { reps: 8, bands: ['g'] },
      { reps: 6 },
    ] }] })
    expect(r.logged).toBe(true)
    const saved = api.puts[0].state.workouts[0].entries[0].sets
    expect(saved[0]).toEqual(expect.objectContaining({ r: 10, bands: ['r', 'y'], rig: { n: { r: 2 }, dbl: true } }))
    expect(saved[1]).toEqual(expect.objectContaining({ r: 8, bands: ['g'] }))
    expect('rig' in saved[1]).toBe(false)
    expect('bands' in saved[2]).toBe(false)
    expect(r.exercises[0].sets[0].setup).toEqual({ bands: [{ name: 'Red', count: 2 }, { name: 'Yellow', count: 1 }], doubled: true, bar: null, platform: null, rope: null, spacers: 0, wedges: 0, range: { low: 50, high: 50, unit: 'kg' } })
    expect('setup' in r.exercises[0].sets[2]).toBe(false)
    // The profile's bands are as they were, and no band spec was written.
    expect(api.puts[0].state.bands).toEqual(BANDS)
    expect('bandSpecs' in api.puts[0].state).toBe(false)
  })

  test('the schema names both fields, so neither comes back as ignored', () => {
    const params = { exercises: [{ exercise: BAND_ROW, sets: [{ reps: 10, bands: ['Red'], doubled: true }] }] }
    expect(ignoredFields(logWorkout.schema, params)).toEqual([])
  })

  test('an unknown band is a problem with the profile\'s bands as candidates, and nothing is saved', async () => {
    const r = await call({ exercises: [{ exercise: BAND_ROW, sets: [{ reps: 10, bands: ['Red', 'Purple'] }] }] })
    expect(r.logged).toBe(false)
    expect(r.problems).toEqual([expect.objectContaining({ field: 'exercises[0].sets[0].bands[1]', input: 'Purple', problem: 'not one of the profile\'s bands' })])
    expect(r.problems[0].candidates.map(c => c.name)).toEqual(['Red', 'Yellow', 'Green'])
    expect(api.puts).toHaveLength(0)
  })

  test('gear by name goes in the rig; no defaults are guessed (band setups PR 6)', async () => {
    const r = await call({ exercises: [{ exercise: BAND_ROW, sets: [
      { reps: 10, bands: ['Red'], bar: 'cyberbar', spacers: 2 },
      { reps: 8, bands: ['Red'] },
    ] }] })
    expect(r.logged).toBe(true)
    const saved = api.puts[0].state.workouts[0].entries[0].sets
    expect(saved[0].rig).toEqual({ bar: 'cb', sp: 2 })
    expect('rig' in saved[1]).toBe(false)
    expect(r.exercises[0].sets[0].setup).toMatchObject({ bar: 'CyberBar', spacers: 2 })
    expect(api.puts[0].state.bandGear).toEqual(DOC().bandGear)
  })

  test('a gear-only set is logged, by id too', async () => {
    const r = await call({ exercises: [{ exercise: BAND_ROW, sets: [{ reps: 10, bar: 'cb', wedges: 1 }] }] })
    expect(r.logged).toBe(true)
    const saved = api.puts[0].state.workouts[0].entries[0].sets[0]
    expect(saved.rig).toEqual({ bar: 'cb', wd: 1 })
    expect('bands' in saved).toBe(false)
    expect(r.exercises[0].sets[0].setup).toMatchObject({ bands: [], bar: 'CyberBar', wedges: 1, range: { low: 4.99, high: 4.99, unit: 'kg' } })
  })

  test('unknown gear and gear the profile has none of are problems; nothing is saved', async () => {
    let r = await call({ exercises: [{ exercise: BAND_ROW, sets: [{ reps: 10, bands: ['Red'], bar: 'Broom' }] }] })
    expect(r.problems).toEqual([expect.objectContaining({ field: 'exercises[0].sets[0].bar', input: 'Broom', problem: 'not one of the profile\'s bars' })])
    expect(r.problems[0].candidates).toEqual([{ id: 'cb', name: 'CyberBar' }])
    r = await call({ exercises: [{ exercise: BAND_ROW, sets: [{ reps: 10, rope: 'Black' }] }] })
    expect(r.problems[0].problem).toMatch(/no ropes yet/)
    r = await call({ exercises: [{ exercise: BAND_ROW, sets: [{ seconds: 30, bar: 'cb' }] }] })
    expect(r.problems[0].problem).toMatch(/rep sets only/)
    r = await call({ exercises: [{ exercise: BAND_ROW, sets: [{ reps: 10, bands: ['Red'], spacers: 21 }] }] })
    expect(r.problems[0]).toEqual(expect.objectContaining({ field: 'exercises[0].sets[0].spacers', problem: 'a whole number 0–20' }))
    expect(api.puts).toHaveLength(0)
  })

  test('gear on an exercise with bands switched off is refused', async () => {
    api.doc.bandEx = { [BAND_ROW]: false }
    const r = await call({ exercises: [{ exercise: BAND_ROW, sets: [{ reps: 10, bar: 'cb' }] }] })
    expect(r.problems[0].problem).toMatch(/switched off/)
    expect(api.puts).toHaveLength(0)
  })

  test('the schema names the gear fields', () => {
    const params = { exercises: [{ exercise: BAND_ROW, sets: [{ reps: 10, bands: ['Red'], bar: 'cb', platform: 'p', rope: 'r', spacers: 1, wedges: 1 }] }] }
    expect(ignoredFields(logWorkout.schema, params)).toEqual([])
  })

  test('limits, doubled without bands and bands on a hold are refused', async () => {
    for (const [set, problem] of [
      [{ reps: 10, bands: ['r', 'r', 'r', 'r', 'r'] }, /at most 4 of one band/],
      [{ reps: 10, bands: ['r', 'r', 'r', 'r', 'y', 'y', 'y', 'y'] }, null],   // eight in all fits
      [{ reps: 10, bands: ['r', 'r', 'r', 'r', 'y', 'y', 'y', 'y', 'g'] }, /at most 8 bands in all/],
      [{ reps: 10, doubled: true }, /doubled needs the bands/],
      [{ seconds: 30, bands: ['r'] }, /rep sets only/],
    ]) {
      const r = await call({ dry_run: true, exercises: [{ exercise: BAND_ROW, sets: [set] }] })
      if (problem) expect(r.problems?.[0]?.problem).toMatch(problem)
      else expect(r.dry_run).toBe(true)
    }
    expect(api.puts).toHaveLength(0)
  })
})

describe('band setups PR 5 through MCP', () => {
  const S0 = () => ({
    unit: 'kg', bands: BANDS, routines: [], exWeights: {}, customEx: [], dayPlan: {}, week: {},
    workouts: [
      { id: 'w0', d: '2026-12-18', start: 1, end: 2, name: 'Bands', entries: [{ id: BAND_ROW, target: { mode: 'reps' }, sets: [{ w: 0, r: 10, done: true, bands: ['r'] }] }] },
      { id: 'w1', d: '2026-12-20', start: 3, end: 4, name: 'Bands', entries: [{ id: BAND_ROW, target: { mode: 'reps' }, sets: [
        { w: 0, r: 12, done: true, bands: ['r'] },
        { w: 0, r: 8, done: true, bands: ['g'], force: { lo: 20, hi: 40, src: 'harambefit', fp: '1|b:gx1|S|-|-|-' } },
        { w: 0, r: 8, done: true, bands: ['y'], force: { lo: 20, hi: 40, src: 'harambefit', fp: '1|b:gx1|S|-|-|-' } },
      ] }] },
    ],
  })

  test('setup.recorded only with a force, and says when it was for an earlier setup', () => {
    _seedStateForTests(S0())
    const sets = byName.get_workout({ workout_id: 'w1' }).entries[0].sets
    expect('recorded' in sets[0].setup).toBe(false)
    expect(sets[1].setup.recorded).toEqual({ low: 20, high: 40, unit: 'kg', source: 'harambefit' })
    expect(sets[2].setup.recorded).toEqual({ low: 20, high: 40, unit: 'kg', source: 'harambefit', earlier_setup: true })
  })

  // A force without fp (a CSV import that could not bind it) names no setup: shown only, as the
  // app's set details show it, never as one for an earlier setup.
  test('a recorded force without fp is not for an earlier setup', () => {
    const S = S0()
    S.workouts[1].entries[0].sets.push({ w: 0, r: 6, done: true, bands: ['g'], force: { lo: 20, hi: 40, src: 'harambefit' } })
    _seedStateForTests(S)
    expect(byName.get_workout({ workout_id: 'w1' }).entries[0].sets.at(-1).setup.recorded).toEqual({ low: 20, high: 40, unit: 'kg', source: 'harambefit' })
  })

  test('a set left without bands keeps its recorded force in setup', () => {
    const S = S0()
    S.workouts[1].entries[0].sets.push({ w: 0, r: 6, done: true, force: { lo: 20, hi: 40, src: 'harambefit', fp: '1|b:gx1|S|-|-|-' } })
    _seedStateForTests(S)
    const last = byName.get_workout({ workout_id: 'w1' }).entries[0].sets.at(-1)
    expect(last.setup).toEqual({ bands: [], doubled: false, bar: null, platform: null, rope: null, spacers: 0, wedges: 0, range: null, recorded: { low: 20, high: 40, unit: 'kg', source: 'harambefit', earlier_setup: true } })
  })

  test('a gear-only set says its setup; a plain set without force has none', () => {
    const S = S0()
    S.workouts[1].entries[0].sets.push({ w: 0, r: 6, done: true, rig: { bar: 'ez' } }, { w: 0, r: 6, done: true })
    _seedStateForTests(S)
    const sets = byName.get_workout({ workout_id: 'w1' }).entries[0].sets
    expect(sets.at(-2).setup).toEqual({ bands: [], doubled: false, bar: 'bar', platform: null, rope: null, spacers: 0, wedges: 0, range: null })
    expect('setup' in sets.at(-1)).toBe(false)
  })

  test('records per set, with the setup kind and label', () => {
    _seedStateForTests(S0())
    const sets = byName.get_workout({ workout_id: 'w1' }).entries[0].sets
    expect(sets[0].records).toEqual([{ kind: 'reps', setup: 'Red' }, { kind: 'volume' }])
    // Green has no range: its load is the current force's midpoint, 30, so it is also the heaviest
    // and the biggest set (30 × 8 = 240 over 120).
    expect(sets[1].records).toEqual([{ kind: 'weight' }, { kind: 'volume' }, { kind: 'setup', setup: 'Green' }])
    expect(sets[2].records).toEqual([{ kind: 'setup', setup: 'Yellow' }])
    expect(byName.get_workout({ workout_id: 'w0' }).entries[0].sets[0].records).toBeUndefined()
  })

  test('a record\'s setup label names the gear (band setups PR 6)', () => {
    const S = S0()
    S.bandGear = { bars: [{ id: 'cb', name: 'CyberBar', kg: 5 }] }
    S.workouts[1].entries[0].sets.push({ w: 0, r: 5, done: true, bands: ['r'], rig: { bar: 'cb' } })
    _seedStateForTests(S)
    const recs = byName.get_workout({ workout_id: 'w1' }).entries[0].sets.at(-1).records
    expect(recs).toContainEqual({ kind: 'setup', setup: 'Red · CyberBar' })
  })

  test('records are held against the workouts before, never a later one', () => {
    const S = S0()
    // A later workout at Red with more reps does not take w1's mark away.
    S.workouts.push({ id: 'w2', d: '2026-12-21', start: 5, end: 6, name: 'Bands', entries: [{ id: BAND_ROW, target: { mode: 'reps' }, sets: [{ w: 0, r: 20, done: true, bands: ['r'] }] }] })
    _seedStateForTests(S)
    expect(byName.get_workout({ workout_id: 'w1' }).entries[0].sets[0].records).toEqual([{ kind: 'reps', setup: 'Red' }, { kind: 'volume' }])
  })

  test('preview_session gives each band set last time at its setup, or the fallback\'s setup', () => {
    const S = S0()
    const wd = new Date(TODAY + 'T12:00:00').getDay()
    S.routines = [{ id: 'rb', name: 'Bands', prog: 'off', ex: [{ id: BAND_ROW, sets: 2, reps: 10, bands: ['r'] }] }]
    S.week = { [wd]: 'rb' }
    _seedStateForTests(S)
    const work = byName.preview_session({}).exercises[0].opening_sets.filter(s => s.phase === 'work')
    expect(work[0].last).toEqual({ reps: 12, partials: 0 })
    expect(work[0].last_setup).toBeUndefined()
    // Row 2 opens on the routine's Red, which set 2 never had: last session's set 2 (Green, 8 reps)
    // with its own setup.
    expect(work[1].setup.bands).toEqual([{ name: 'Red', count: 1 }])
    expect(work[1].last).toEqual({ reps: 8, partials: 0 })
    expect(work[1].last_setup).toBe('Green')
  })

  test('preview_session falls back to a per-side set with only one side done', () => {
    const S = S0()
    const wd = new Date(TODAY + 'T12:00:00').getDay()
    S.routines = [{ id: 'rb', name: 'Bands', prog: 'off', ex: [{ id: BAND_ROW, sets: 1, reps: 10, bands: ['r'] }] }]
    S.week = { [wd]: 'rb' }
    // The latest session: one per-side set at Yellow, L 12 done, R not, so the row is not done. An
    // older one did L 8 / R 8 there.
    S.workouts = [{ id: 'w2', d: '2026-12-18', start: 0, end: 1, name: 'Bands', entries: [{ id: BAND_ROW, target: { mode: 'reps' }, sets: [
      { w: 0, r: 16, done: true, bands: ['y'], sides: { L: { w: 0, r: 8, done: true }, R: { w: 0, r: 8, done: true } } },
    ] }] }, { id: 'w3', d: '2026-12-20', start: 1, end: 2, name: 'Bands', entries: [{ id: BAND_ROW, target: { mode: 'reps' }, sets: [
      { w: 0, r: 12, done: false, bands: ['y'], sides: { L: { w: 0, r: 12, done: true }, R: { w: 0, r: 0 } } },
    ] }] }]
    _seedStateForTests(S)
    const work = byName.preview_session({}).exercises[0].opening_sets.filter(s => s.phase === 'work')
    expect(work[0].setup.bands).toEqual([{ name: 'Red', count: 1 }])
    expect(work[0].last).toEqual({ left: { reps: 12, partials: 0 }, right: null })
    expect(work[0].last_setup).toBe('Yellow')
  })

  test('a fallback to a per-side row keeps both sides', () => {
    const last = { exact: false, label: 'Red', set: { sides: { L: { r: 8, lp: 2, done: true }, R: { r: 7, lp: 1, done: true } } } }
    expect(lastView(last)).toEqual({ last: { left: { reps: 8, partials: 2 }, right: { reps: 7, partials: 1 } }, last_setup: 'Red' })
  })
})

// A band or gear set has no one-rep max (band setups design; frontend onerm.ts hasNoOneRm):
// estimate_1rm reads the history through bestSetOf, so its best, its trend and the PR table leave
// those sets out, and a lift with nothing else says why it has no estimate.
describe('estimate_1rm leaves band and gear sets out', () => {
  const LIFT = '0025'
  const wo = (id, d, sets) => ({ id, d, start: Date.parse(d + 'T10:00:00'), end: Date.parse(d + 'T11:00:00'), name: 'Push', entries: [{ id: LIFT, target: { mode: 'reps' }, sets }] })
  const state = workouts => ({ unit: 'kg', bands: BANDS, routines: [], exWeights: {}, customEx: [], dayPlan: {}, week: {}, workouts })

  test('a band set with added weight is not the best, the trend has only plain sets', () => {
    _seedStateForTests(state([
      wo('w1', '2026-12-10', [{ w: 80, r: 5, done: true }]),
      wo('w2', '2026-12-12', [{ w: 150, r: 5, done: true, bands: ['r'] }]),
      wo('w3', '2026-12-14', [{ w: 160, r: 5, done: true, rig: { bar: 'cyberbar' } }, { w: 85, r: 5, done: true }]),
    ]))
    const r = byName.estimate_1rm({ exercise_id: LIFT, formula: 'epley' })
    expect(r.best).toMatchObject({ w: 85, r: 5, date: '2026-12-14' })
    expect(r.trend).toEqual([{ date: '2026-12-10', est: 93.3, w: 80, r: 5 }, { date: '2026-12-14', est: 99.2, w: 85, r: 5 }])
    expect(r.no_estimate_reason).toBeNull()
    expect(byName.estimate_1rm({ formula: 'epley' }).pr_table.find(p => p.exId === LIFT)).toMatchObject({ w: 85, r: 5 })
  })

  test('a lift logged only with bands has no estimate, and says so', () => {
    _seedStateForTests(state([wo('w1', '2026-12-10', [{ w: 40, r: 8, done: true, bands: ['r'] }])]))
    const r = byName.estimate_1rm({ exercise_id: LIFT })
    expect(r.best).toBeNull()
    expect(r.trend).toEqual([])
    expect(r.no_estimate_reason).toMatch(/band/i)
    expect(byName.estimate_1rm({}).pr_table.find(p => p.exId === LIFT)).toBeUndefined()
  })

  test('a per-side band row with one side done says the same (Codex round 1)', () => {
    _seedStateForTests(state([wo('w1', '2026-12-10', [{ w: 20, r: 8, done: false, bands: ['r'], sides: { L: { w: 20, r: 8, done: true }, R: { w: 20, r: 0 } } }])]))
    const r = byName.estimate_1rm({ exercise_id: LIFT })
    expect(r.best).toBeNull()
    expect(r.no_estimate_reason).toMatch(/band/i)
  })
})
