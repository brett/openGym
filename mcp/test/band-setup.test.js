// Band setups PR 2 through MCP: get_workout and preview_session say a band set's setup (bands by
// name with counts, doubled), and log_workout takes bands by name, repeated for a count, and
// doubled, never creating a band.
import { describe, test, expect, beforeEach, afterEach, afterAll, beforeAll, vi } from 'vitest'
import http from 'node:http'
import { _seedStateForTests } from '../src/state.js'
import { TOOLS } from '../src/tools.js'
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
    expect(sets[0].setup).toEqual({ bands: [{ name: 'Red', count: 2 }, { name: 'Yellow', count: 1 }], doubled: true, range: { low: 50, high: 50, unit: 'kg' } })
    // A band since deleted reads "band", as the app says it; a count for a band not on the set is
    // ignored. Its range is unknown.
    expect(sets[1].setup).toEqual({ bands: [{ name: 'band', count: 1 }], doubled: false, range: null })
    expect('setup' in sets[2]).toBe(false)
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
      { bands: [{ name: 'Green', count: 1 }], doubled: false, range: null },
      { bands: [{ name: 'Green', count: 1 }], doubled: false, range: null },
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
      { bands: [{ name: 'Yellow', count: 1 }], doubled: true, range: { low: 10, high: 10, unit: 'kg' } },
      { bands: [{ name: 'Red', count: 1 }], doubled: false, range: { low: 10, high: 10, unit: 'kg' } },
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
  const DOC = () => ({ unit: 'kg', bands: BANDS, workouts: [], routines: [], customEx: [], exWeights: {}, _ts: 1 })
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
    expect(r.exercises[0].sets[0].setup).toEqual({ bands: [{ name: 'Red', count: 2 }, { name: 'Yellow', count: 1 }], doubled: true, range: { low: 50, high: 50, unit: 'kg' } })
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
