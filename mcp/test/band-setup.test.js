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
    expect(sets[0].setup).toEqual({ bands: [{ name: 'Red', count: 2 }, { name: 'Yellow', count: 1 }], doubled: true })
    // A band since deleted reads "band", as the app says it; a count for a band not on the set is ignored.
    expect(sets[1].setup).toEqual({ bands: [{ name: 'band', count: 1 }], doubled: false })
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
      { bands: [{ name: 'Green', count: 1 }], doubled: false },
      { bands: [{ name: 'Green', count: 1 }], doubled: false },
    ])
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
    expect(r.exercises[0].sets[0].setup).toEqual({ bands: [{ name: 'Red', count: 2 }, { name: 'Yellow', count: 1 }], doubled: true })
    expect('setup' in r.exercises[0].sets[2]).toBe(false)
    // The profile's bands are as they were.
    expect(api.puts[0].state.bands).toEqual(BANDS)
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
