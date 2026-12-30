import { describe, expect, it } from 'vitest'
import { workoutsCSV, WORKOUT_COLUMNS } from './export-csv.js'
import { parseWorkoutCSV, parseCSV, mergeImport } from './import-csv.js'
import { setupKey } from './band-fingerprint.ts'

// Reddit band colours: the CSV says "Red + Yellow" and our importer gives the set its bands back.
const BANDS = [{ id: 'y', name: 'Yellow', color: '#f2c94c' }, { id: 'r', name: 'Red', color: '#eb5757' }]
const S = { unit: 'kg', bands: BANDS, workouts: [{ id: 'w', d: '2026-11-01', start: 0, end: 0, name: 'Pull', entries: [
  { id: '0005', target: { mode: 'reps' }, sets: [{ w: 0, r: 15, bands: ['r', 'y'], done: true }, { w: 0, r: 12, done: true }] },
] }] }

describe('bands in the CSV', () => {
  it('writes the names in a column of their own, blank for a set without', () => {
    const rows = parseCSV(workoutsCSV(S).replace(/^﻿/, ''))
    const col = rows[0].indexOf('bands')
    expect(col).toBe(WORKOUT_COLUMNS.indexOf('bands'))
    expect(rows.slice(1).map(r => r[col])).toEqual(['Red + Yellow', ''])
  })

  it('reads them back onto the set, matched to the bands this profile has', () => {
    const back = parseWorkoutCSV(workoutsCSV(S), { unit: 'kg', bands: BANDS })
    expect(back.workouts[0].entries[0].sets.map(s => s.bands)).toEqual([['r', 'y'], undefined])
    expect(back.bands).toBeUndefined()
  })

  it('a band the profile lacks comes in as a new one', () => {
    const back = parseWorkoutCSV(workoutsCSV(S), { unit: 'kg', bands: [] })
    expect(back.bands.map(b => b.name)).toEqual(['Red', 'Yellow'])
    const into = { unit: 'kg', workouts: [], customEx: [], exWeights: {}, bands: [] }
    mergeImport(into, back)
    expect(into.bands.map(b => b.name)).toEqual(['Red', 'Yellow'])
    expect(into.workouts[0].entries[0].sets[0].bands).toEqual(into.bands.map(b => b.id))
  })

  it('keeps bands on rebuilt per-side rep sets across a round trip', () => {
    const sided = {
      unit: 'kg',
      bands: BANDS,
      workouts: [{
        id: 'w2', d: '2026-11-02', start: 0, end: 0, name: 'Arms',
        entries: [{
          id: '0294',
          target: { mode: 'reps', side: true },
          sets: [{
            done: true, w: 10, r: 20, bands: ['r', 'y'],
            sides: { L: { w: 10, r: 10, done: true }, R: { w: 10, r: 10, done: true } },
          }],
        }],
      }],
    }
    const back = parseWorkoutCSV(workoutsCSV(sided), { unit: 'kg', bands: BANDS })
    expect(back.workouts[0].entries[0].sets).toHaveLength(1)
    expect(back.workouts[0].entries[0].sets[0].bands).toEqual(['r', 'y'])
    expect(back.workouts[0].entries[0].sets[0].sides.L).toMatchObject({ w: 10, r: 10, done: true })
    expect(back.workouts[0].entries[0].sets[0].sides.R).toMatchObject({ w: 10, r: 10, done: true })
  })

  // Band setups PR 2: counts and doubling in two columns of their own, after rep_hold_sec.
  describe('counts and doubling', () => {
    const G = [...BANDS, { id: 'g', name: 'Green', color: '#27ae60' }]
    const setup = { unit: 'kg', bands: G, workouts: [{ id: 'w3', d: '2026-11-03', start: 0, end: 0, name: 'Legs', entries: [
      { id: '0005', target: { mode: 'reps' }, sets: [
        { w: 0, r: 10, bands: ['r', 'y'], rig: { n: { r: 2 }, dbl: true }, done: true },
        { w: 0, r: 9, bands: ['g'], rig: { dbl: true }, done: true },
        { w: 0, r: 8, bands: ['y'], done: true },
      ] },
    ] }] }
    const table = () => parseCSV(workoutsCSV(setup).replace(/^\uFEFF/, ''))

    it('writes the distinct names, the counts in their order and doubled', () => {
      const rows = table()
      const col = name => rows[0].indexOf(name)
      expect(rows[0].slice(-14, -11)).toEqual(['rep_hold_sec', 'band_counts', 'doubled'])
      expect(rows.slice(1).map(r => [r[col('bands')], r[col('band_counts')], r[col('doubled')]])).toEqual([
        ['Red + Yellow', '2 + 1', 'yes'],
        ['Green', '', 'yes'],
        ['Yellow', '', ''],
      ])
    })

    it('reads them back, a round trip keeping every setup', () => {
      const back = parseWorkoutCSV(workoutsCSV(setup), { unit: 'kg', bands: G })
      expect(back.workouts[0].entries[0].sets.map(s => [s.bands, s.rig])).toEqual([
        [['r', 'y'], { n: { r: 2 }, dbl: true }],
        [['g'], { dbl: true }],
        [['y'], undefined],
      ])
    })

    it('an importer that does not know the new columns reads the right bands at one of each', () => {
      // An older openGym maps columns by name and ignores any it does not know.
      const csv = workoutsCSV(setup).replace(',band_counts,doubled,', ',unknown_a,unknown_b,')
      const back = parseWorkoutCSV(csv, { unit: 'kg', bands: G })
      expect(back.workouts[0].entries[0].sets.map(s => [s.bands, s.rig])).toEqual([
        [['r', 'y'], undefined], [['g'], undefined], [['y'], undefined],
      ])
    })

    it('an older file without the columns reads as before', () => {
      const back = parseWorkoutCSV(workoutsCSV(S), { unit: 'kg', bands: BANDS })
      expect(back.workouts[0].entries[0].sets.every(s => s.rig === undefined)).toBe(true)
    })

    it('leaves counts out when they do not line up with the names', () => {
      const rows = table()
      const col = rows[0].indexOf('band_counts')
      const edit = cells => rows.map((r, i) => (i === 1 ? r.map((c, j) => (j === col ? cells : c)) : r))
      const csvOf = t => t.map(r => r.join(',')).join('\n')
      for (const bad of ['2', '2 + 1 + 3', 'x + 1', '0 + 1']) {
        const back = parseWorkoutCSV(csvOf(edit(bad)), { unit: 'kg', bands: G })
        expect(back.workouts[0].entries[0].sets[0].rig).toEqual({ dbl: true })
      }
      // A count past the limits is cut to what the editor allows.
      const big = parseWorkoutCSV(csvOf(edit('9 + 1')), { unit: 'kg', bands: G })
      expect(big.workouts[0].entries[0].sets[0].rig).toEqual({ n: { r: 4 }, dbl: true })
    })

    it('writes no doubled for a set without bands (review)', () => {
      const lone = JSON.parse(JSON.stringify(setup))
      lone.workouts[0].entries[0].sets = [{ w: 0, r: 10, rig: { dbl: true }, done: true }]
      const rows = parseCSV(workoutsCSV(lone).replace(/^\uFEFF/, ''))
      expect(rows[1][rows[0].indexOf('doubled')]).toBe('')
    })

    it('keeps the setup on a rebuilt per-side set', () => {
      const sided = { unit: 'kg', bands: G, workouts: [{ id: 'w4', d: '2026-11-04', start: 0, end: 0, name: 'Arms', entries: [{
        id: '0294', target: { mode: 'reps', side: true },
        sets: [{ done: true, w: 0, r: 20, bands: ['r'], rig: { n: { r: 3 }, dbl: true }, sides: { L: { w: 0, r: 10, done: true }, R: { w: 0, r: 10, done: true } } }],
      }] }] }
      const back = parseWorkoutCSV(workoutsCSV(sided), { unit: 'kg', bands: G })
      expect(back.workouts[0].entries[0].sets).toHaveLength(1)
      expect(back.workouts[0].entries[0].sets[0].rig).toEqual({ n: { r: 3 }, dbl: true })
    })
  })
})

// Band setups PR 1: the set's derived range in two columns after the PR 2 ones, in the row's unit,
// blank when unknown; the importer leaves them, since a range is derived from the setup.
describe('the range columns', () => {
  const H = [
    { id: 'w', name: 'White', color: '#ffffff', kg: 13.61 },
    { id: 'k', name: 'Black', color: '#333333', kg: 68.04 },
    { id: 'r', name: 'Red', color: '#eb5757', kg: 10 },
    { id: 'n', name: 'Plain', color: '#8d8d8d' },
  ]
  const HS = { w: { lo: 9.072, hi: 18.144, mid: 13.608, kit: 'harambe' }, k: { lo: 45.359, hi: 90.718, mid: 68.039 } }
  const doc = unit => ({ unit, bands: H, bandSpecs: HS, workouts: [{ id: 'w5', d: '2026-11-05', start: 0, end: 0, name: 'Pull', entries: [
    { id: '0005', target: { mode: 'reps' }, sets: [
      { w: 0, r: 10, bands: ['w', 'k'], rig: { dbl: true }, done: true },
      { w: 0, r: 9, bands: ['r'], rig: { n: { r: 2 } }, done: true },
      { w: 0, r: 8, bands: ['w', 'n'], done: true },
      { w: 20, r: 8, done: true },
    ] },
  ] }] })
  const table = unit => parseCSV(workoutsCSV(doc(unit)).replace(/^\uFEFF/, ''))

  it('are after band_counts and doubled, before the assist, recorded and gear columns', () => {
    expect(WORKOUT_COLUMNS.slice(-13)).toEqual(['band_counts', 'doubled', 'range_low', 'range_high', 'band_assist', 'recorded_low', 'recorded_high', 'recorded_source', 'bar', 'platform', 'rope', 'spacers', 'wedges'])
  })

  it('write the range in the row\'s unit, counts and doubling included, blank when unknown', () => {
    for (const [unit, want] of [
      ['kg', [['108.862', '217.724'], ['20', '20'], ['', ''], ['', '']]],
      ['lb', [['240', '480'], ['44.09', '44.09'], ['', ''], ['', '']]],
    ]) {
      const rows = table(unit)
      const col = name => rows[0].indexOf(name)
      expect(rows.slice(1).map(r => [r[col('range_low')], r[col('range_high')]])).toEqual(want)
    }
  })

  it('include the bar\'s weight (band setups PR 6)', () => {
    const S = doc('kg')
    S.bandGear = { bars: [{ id: 'cb', name: 'CyberBar', kg: 4.99 }] }
    S.workouts[0].entries[0].sets[0].rig = { dbl: true, bar: 'cb' }
    S.workouts[0].entries[0].sets[3] = { w: 0, r: 8, rig: { bar: 'cb' }, done: true }
    const rows = parseCSV(workoutsCSV(S).replace(/^\uFEFF/, ''))
    const col = name => rows[0].indexOf(name)
    expect([rows[1][col('range_low')], rows[1][col('range_high')]]).toEqual(['113.852', '222.714'])
    expect([rows[4][col('range_low')], rows[4][col('range_high')]]).toEqual(['4.99', '4.99'])
  })

  it('are ignored on import: the setup comes back and the range is derived again', () => {
    const csv = workoutsCSV(doc('kg')).replace('108.862,217.724', '1,2')
    const back = parseWorkoutCSV(csv, { unit: 'kg', bands: H })
    expect(back.workouts[0].entries[0].sets[0]).toMatchObject({ bands: ['w', 'k'], rig: { dbl: true } })
    expect(Object.keys(back.workouts[0].entries[0].sets[0]).some(k => /range/.test(k))).toBe(false)
  })
})

describe('band_assist and the recorded force (band setups PR 5)', () => {
  const M = [{ id: 'm', name: 'Mystery', color: '#333333' }, { id: 'r', name: 'Red', color: '#eb5757', kg: 10 }]
  const fp = '1|b:mx1|S|-|-|-'
  const doc = (force, extra = {}) => ({ unit: 'kg', bands: M, workouts: [{ id: 'w6', d: '2026-11-06', start: 0, end: 0, name: 'Pull', entries: [
    { id: '1003', target: { mode: 'reps' }, ...extra, sets: [{ w: 0, r: 8, bands: ['m'], done: true, ...(force ? { force } : {}) }, { w: 0, r: 7, done: true }] },
  ] }] })
  const table = S => parseCSV(workoutsCSV(S).replace(/^\uFEFF/, ''))
  const col = (rows, name) => rows.slice(1).map(r => r[rows[0].indexOf(name)])

  it('writes a current recorded force apart from the range, blank when stale', () => {
    const rows = table(doc({ lo: 56.7, hi: 104.33, src: 'harambefit', fp }))
    expect(col(rows, 'recorded_low')).toEqual(['56.7', ''])
    expect(col(rows, 'recorded_high')).toEqual(['104.33', ''])
    expect(col(rows, 'recorded_source')).toEqual(['harambefit', ''])
    expect(col(rows, 'range_low')).toEqual(['', ''])
    expect(col(table(doc({ lo: 56.7, hi: 104.33, src: 'harambefit', fp: '1|b:rx1|S|-|-|-' })), 'recorded_low')).toEqual(['', ''])
  })
  it('a force recorded with gear goes out with its gear and binds on the way back', () => {
    const geared = { w: 0, r: 8, bands: ['m'], rig: { bar: 'cb' } }
    const S = { ...doc(null), bandGear: { bars: [{ id: 'cb', name: 'CyberBar', kg: 4.99 }] } }
    const entry = S.workouts[0].entries[0]
    S.workouts[0].entries[0].sets[0] = { ...geared, done: true, force: { lo: 56.7, hi: 104.33, src: 'harambefit', fp: setupKey(geared, entry, { weight: false }) } }
    const rows = table(S)
    expect(col(rows, 'recorded_low')).toEqual(['56.7', ''])
    expect(col(rows, 'bar')).toEqual(['CyberBar', ''])
    const back = parseWorkoutCSV(workoutsCSV(S), { unit: 'kg', bands: M, bandGear: { bars: [{ id: 'g-other', name: 'CyberBar', kg: 5 }] } })
    const set = back.workouts[0].entries[0].sets[0]
    expect(set.rig).toEqual({ bar: 'g-other' })
    expect(set.force.fp).toBe(setupKey(set, back.workouts[0].entries[0], { weight: false }))
    expect(set.force.fp).toContain('g-other')
    expect(back.recordedUnbound).toBe(0)
  })
  it('leaves out a force on a set whose bar was deleted: its name would be blank', () => {
    const geared = { w: 0, r: 8, bands: ['m'], rig: { bar: 'gone' } }
    const S = doc(null)
    S.workouts[0].entries[0].sets[0] = { ...geared, done: true, force: { lo: 56.7, hi: 104.33, src: 'harambefit', fp: setupKey(geared, S.workouts[0].entries[0], { weight: false }) } }
    const rows = table(S)
    expect(col(rows, 'recorded_low')).toEqual(['', ''])
    expect(col(rows, 'bar')).toEqual(['', ''])
  })
  describe('a force with gear binds only when the gear came in whole', () => {
    const geared = { w: 0, r: 8, bands: ['m'], rig: { bar: 'cb', sp: 2 } }
    const S = () => {
      const s = { ...doc(null), bandGear: { bars: [{ id: 'cb', name: 'CyberBar', kg: 4.99 }] } }
      s.workouts[0].entries[0].sets[0] = { ...geared, done: true, force: { lo: 56.7, hi: 104.33, src: 'harambefit', fp: setupKey(geared, s.workouts[0].entries[0], { weight: false }) } }
      return s
    }
    it('binds with the importing profile\'s bar id', () => {
      const back = parseWorkoutCSV(workoutsCSV(S()), { unit: 'kg', bands: M, bandGear: { bars: [{ id: 'mine', name: 'cyberbar', kg: 5 }] } })
      const set = back.workouts[0].entries[0].sets[0]
      expect(set.rig).toEqual({ bar: 'mine', sp: 2 })
      expect(set.force.fp).toBe(setupKey(set, back.workouts[0].entries[0], { weight: false }))
      expect(set.force.fp).toContain('mine')
      expect(back.recordedUnbound).toBe(0)
    })
    it('a profile with 24 bars and not this one keeps the force without fp', () => {
      const bars = Array.from({ length: 24 }, (_, i) => ({ id: 'b' + i, name: 'Bar ' + i, kg: 1 }))
      const back = parseWorkoutCSV(workoutsCSV(S()), { unit: 'kg', bands: M, bandGear: { bars } })
      const set = back.workouts[0].entries[0].sets[0]
      expect(set.rig).toEqual({ sp: 2 })
      expect(set.force).toEqual({ lo: 56.7, hi: 104.33, src: 'harambefit' })
      expect(back.recordedUnbound).toBe(1)
      expect(back.gearAdded).toBeUndefined()
    })
    it('a spacers count out of range is dropped and the force does not bind', () => {
      const lines = workoutsCSV(S()).split('\r\n')
      const at = WORKOUT_COLUMNS.indexOf('spacers')
      const cells = lines[1].split(',')
      expect(cells[at]).toBe('2')
      cells[at] = '25'
      lines[1] = cells.join(',')
      const back = parseWorkoutCSV(lines.join('\r\n'), { unit: 'kg', bands: M, bandGear: { bars: [{ id: 'cb', name: 'CyberBar', kg: 4.99 }] } })
      const set = back.workouts[0].entries[0].sets[0]
      expect(set.rig).toEqual({ bar: 'cb' })
      expect(set.force).toEqual({ lo: 56.7, hi: 104.33, src: 'harambefit' })
      expect(back.recordedUnbound).toBe(1)
    })
    it('a per-side set whose second line brings the only setup gives it to the set, unbound', () => {
      const sided = { ...doc(null), bandGear: { bars: [{ id: 'cb', name: 'CyberBar', kg: 4.99 }] } }
      const one = { rig: { bar: 'cb' } }
      sided.workouts[0].entries[0].sets[0] = { done: true, w: 0, r: 16, ...one, force: { lo: 56.7, hi: 104.33, src: 'harambefit', fp: setupKey(one, sided.workouts[0].entries[0], { weight: false }) },
        sides: { L: { w: 0, r: 8, done: true }, R: { w: 0, r: 8, done: true } } }
      const lines = workoutsCSV(sided).split('\r\n')
      const at = WORKOUT_COLUMNS.indexOf('bar')
      const cells = lines[1].split(',')
      expect(cells[at]).toBe('CyberBar')
      expect(lines[2].split(',')[at]).toBe('CyberBar')
      cells[at] = ''
      lines[1] = cells.join(',')
      const back = parseWorkoutCSV(lines.join('\r\n'), { unit: 'kg', bands: M, bandGear: { bars: [{ id: 'cb', name: 'CyberBar', kg: 4.99 }] } })
      const set = back.workouts[0].entries[0].sets[0]
      expect(set.rig).toEqual({ bar: 'cb' })
      expect(set.force).toEqual({ lo: 56.7, hi: 104.33, src: 'harambefit' })
      expect(back.recordedUnbound).toBe(1)
    })
  })
  it('in pounds on an lb profile', () => {
    const rows = table({ ...doc({ lo: 56.7, hi: 104.33, src: 'harambefit', fp }), unit: 'lb' })
    expect(col(rows, 'recorded_low')[0]).toBe('125')
  })
  it('a round trip keeps a matching force bound to the imported set', () => {
    const back = parseWorkoutCSV(workoutsCSV(doc({ lo: 56.7, hi: 104.33, src: 'harambefit', fp })), { unit: 'kg', bands: M })
    expect(back.workouts[0].entries[0].sets[0].force).toEqual({ lo: 56.7, hi: 104.33, src: 'harambefit', fp })
    expect(back.recordedUnbound).toBe(0)
  })
  it('binds to the importing profile\'s own band ids', () => {
    const other = [{ id: 'zz', name: 'Mystery', color: '#333333' }]
    const back = parseWorkoutCSV(workoutsCSV(doc({ lo: 56.7, hi: 104.33, src: 'harambefit', fp })), { unit: 'kg', bands: other })
    expect(back.workouts[0].entries[0].sets[0].force.fp).toBe('1|b:zzx1|S|-|-|-')
  })
  it('a lossy band match keeps the force without fp and says so', () => {
    const csv = workoutsCSV(doc({ lo: 56.7, hi: 104.33, src: 'harambefit', fp })).replace(',Mystery,', ',Mystery + Mystery,')
    const back = parseWorkoutCSV(csv, { unit: 'kg', bands: M })
    expect(back.workouts[0].entries[0].sets[0].force).toEqual({ lo: 56.7, hi: 104.33, src: 'harambefit' })
    expect(back.recordedUnbound).toBe(1)
  })
  it('a count the import has to clamp leaves the force unbound: it is checked on the set as imported', () => {
    // Four of Mystery exported (band_counts 4), then the file says 5: withBandCounts keeps 4
    // (MAX_BAND_COUNT), so the force was not recorded with the setup the set now has.
    const four = doc({ lo: 56.7, hi: 104.33, src: 'harambefit', fp: '1|b:mx4|S|-|-|-' })
    four.workouts[0].entries[0].sets[0].rig = { n: { m: 4 } }
    const lines = workoutsCSV(four).split('\n')
    const at = WORKOUT_COLUMNS.indexOf('band_counts')
    const cells = lines[1].split(',')
    expect(cells[at]).toBe('4')
    cells[at] = '5'
    lines[1] = cells.join(',')
    const back = parseWorkoutCSV(lines.join('\n'), { unit: 'kg', bands: M })
    expect(back.workouts[0].entries[0].sets[0].force).toEqual({ lo: 56.7, hi: 104.33, src: 'harambefit' })
    expect(back.recordedUnbound).toBe(1)
  })
  it('a per-side set\'s force is on both side rows and binds once to the set', () => {
    const sided = doc(null)
    sided.workouts[0].entries[0].sets[0] = { done: true, w: 0, r: 16, bands: ['m'], force: { lo: 56.7, hi: 104.33, src: 'harambefit', fp },
      sides: { L: { w: 0, r: 8, done: true }, R: { w: 0, r: 8, done: true } } }
    expect(col(table(sided), 'recorded_low')).toEqual(['56.7', '56.7', ''])
    const back = parseWorkoutCSV(workoutsCSV(sided), { unit: 'kg', bands: M })
    expect(back.workouts[0].entries[0].sets[0].force).toEqual({ lo: 56.7, hi: 104.33, src: 'harambefit', fp })
    expect(back.recordedUnbound).toBe(0)
    // The first side's row names no bands and the second brings them: the force was judged
    // against no setup, so it stays unbound.
    const lines = workoutsCSV(sided).split('\r\n')
    const at = WORKOUT_COLUMNS.indexOf('bands')
    const cells = lines[1].split(',')
    expect(cells[at]).toBe('Mystery')
    cells[at] = ''
    lines[1] = cells.join(',')
    const odd = parseWorkoutCSV(lines.join('\r\n'), { unit: 'kg', bands: M })
    expect(odd.workouts[0].entries[0].sets[0].bands).toEqual(['m'])
    expect(odd.workouts[0].entries[0].sets[0].force).toEqual({ lo: 56.7, hi: 104.33, src: 'harambefit' })
    expect(odd.recordedUnbound).toBe(1)
  })
  it('a force read from an lb file is stored in kg', () => {
    const back = parseWorkoutCSV(workoutsCSV({ ...doc({ lo: 56.7, hi: 104.33, src: 'harambefit', fp }), unit: 'lb' }), { unit: 'lb', bands: M })
    expect(back.workouts[0].entries[0].sets[0].force).toEqual({ lo: 56.699, hi: 104.331, src: 'harambefit', fp })
  })
  it('every row keeps the header\'s width: drop, cardio, timed and per-side rows', () => {
    const S = { unit: 'kg', bands: M, workouts: [{ id: 'w7', d: '2026-11-07', start: 0, end: 0, name: 'Mix', entries: [
      { id: '1003', target: { mode: 'reps' }, assisted: true, sets: [{ w: 20, r: 8, bands: ['m'], done: true, type: 'dropset', drops: [{ w: 10, r: 6 }] }] },
      { id: '0294', target: { mode: 'reps', side: true }, sets: [{ done: true, w: 10, r: 20, sides: { L: { w: 10, r: 10, done: true }, R: { w: 10, r: 10, done: true } } }] },
      { id: '2138', target: { mode: 'cardio' }, sets: [{ min: 20, speed: 10, done: true }] },
      { id: '0464', target: { mode: 'time' }, sets: [{ sec: 60, w: 0, done: true }] },
    ] }] }
    const rows = table(S)
    expect(rows.slice(1).length).toBe(6)
    for (const r of rows) expect(r.length).toBe(WORKOUT_COLUMNS.length)
    expect(col(rows, 'band_assist').slice(0, 2)).toEqual(['yes', 'yes'])
  })
  it('a blank band_assist on an exercise whose bands help by default stores assisted: false', () => {
    const S = { unit: 'kg', bands: M, workouts: [{ id: 'w8', d: '2026-11-08', start: 0, end: 0, name: 'Pull', entries: [
      { id: '0970', target: { mode: 'reps' }, assisted: false, sets: [{ w: 0, r: 8, bands: ['m'], done: true }] },
      { id: '0970', sg: null, target: { mode: 'reps' }, sets: [{ w: 0, r: 5, bands: ['m'], done: true }] },
    ] }] }
    expect(col(table(S), 'band_assist')).toEqual(['', 'yes'])
    const back = parseWorkoutCSV(workoutsCSV(S), { unit: 'kg', bands: M })
    expect(back.workouts[0].entries.map(e => e.assisted)).toEqual([false, undefined])
  })
  it('band_assist restores an entry-level switch and leaves a default alone', () => {
    const rows = table(doc(null, { assisted: true }))
    expect(col(rows, 'band_assist')).toEqual(['yes', 'yes'])
    const back = parseWorkoutCSV(workoutsCSV(doc(null, { assisted: true })), { unit: 'kg', bands: M })
    expect(back.workouts[0].entries[0].assisted).toBe(true)
    const plain = parseWorkoutCSV(workoutsCSV(doc(null)), { unit: 'kg', bands: M })
    expect('assisted' in plain.workouts[0].entries[0]).toBe(false)
  })
})

describe('the gear columns (band setups PR 6)', () => {
  const GEAR = { bars: [{ id: 'cb', name: 'CyberBar', kg: 4.99 }], platforms: [{ id: 'cp', name: 'CyberPlate (Main)' }], ropes: [{ id: 'bk', name: 'Black' }], dflt: {} }
  const doc = () => ({ unit: 'kg', bands: BANDS, bandGear: GEAR, workouts: [{ id: 'w', d: '2026-11-01', start: 0, end: 0, name: 'Pull', entries: [
    { id: '0005', target: { mode: 'reps' }, sets: [
      { w: 0, r: 15, bands: ['r'], rig: { dbl: true, bar: 'cb', plat: 'cp', rope: 'bk', sp: 2 }, done: true },
      { w: 0, r: 12, rig: { bar: 'cb' }, done: true },
      { w: 0, r: 10, bands: ['y'], rig: { bar: 'gone' }, done: true },
    ] },
  ] }] })

  it('are the last five columns', () => {
    expect(WORKOUT_COLUMNS.slice(-5)).toEqual(['bar', 'platform', 'rope', 'spacers', 'wedges'])
  })
  it('write names and counts, blank for none or a deleted entry', () => {
    const rows = parseCSV(workoutsCSV(doc()).replace(/^\uFEFF/, ''))
    const at = name => rows[0].indexOf(name)
    expect(rows.slice(1).map(r => ['bar', 'platform', 'rope', 'spacers', 'wedges'].map(c => r[at(c)]))).toEqual([
      ['CyberBar', 'CyberPlate (Main)', 'Black', '2', ''],
      ['CyberBar', '', '', '', ''],
      ['', '', '', '', ''],
    ])
  })
  it('read back onto the set, matched by name to the importing profile\'s ids', () => {
    const mine = { bars: [{ id: 'g-mine', name: 'cyberbar', kg: 5 }], platforms: [{ id: 'p2', name: 'CyberPlate (Main)' }], ropes: [{ id: 'r2', name: 'BLACK' }] }
    const back = parseWorkoutCSV(workoutsCSV(doc()), { unit: 'kg', bands: BANDS, bandGear: mine })
    expect(back.workouts[0].entries[0].sets.map(s => s.rig)).toEqual([
      { dbl: true, bar: 'g-mine', plat: 'p2', rope: 'r2', sp: 2 }, { bar: 'g-mine' }, undefined,
    ])
    expect(back.gearAdded).toBeUndefined()
    expect(back.bandGear).toBeUndefined()
  })
  it('a name the profile lacks comes in as a new entry, a bar at 0 kg, and merges by id', () => {
    const back = parseWorkoutCSV(workoutsCSV(doc()), { unit: 'kg', bands: BANDS, bandGear: {} })
    expect(back.gearAdded).toEqual(['CyberBar', 'CyberPlate (Main)', 'Black'])
    expect(back.bandGear.bars).toEqual([expect.objectContaining({ name: 'CyberBar', kg: 0 })])
    const ids = [back.bandGear.bars[0].id, back.bandGear.platforms[0].id, back.bandGear.ropes[0].id]
    expect(new Set(ids).size).toBe(3)
    expect(back.workouts[0].entries[0].sets[1].rig).toEqual({ bar: ids[0] })
    // The same file parsed again makes the same ids.
    const again = parseWorkoutCSV(workoutsCSV(doc()), { unit: 'kg', bands: BANDS, bandGear: {} })
    expect([again.bandGear.bars[0].id, again.bandGear.platforms[0].id, again.bandGear.ropes[0].id]).toEqual(ids)
    const into = { unit: 'kg', workouts: [], customEx: [], exWeights: {}, bands: BANDS, bandGear: { ropes: [{ id: 'keep', name: 'Keep' }] } }
    mergeImport(into, back)
    expect(into.bandGear.ropes.map(r => r.name)).toEqual(['Keep', 'Black'])
    expect(into.bandGear.bars.map(b => b.name)).toEqual(['CyberBar'])
  })
  it('match by name only, never by another entry\'s id', () => {
    const tricky = { bars: [{ id: 'cyberbar', name: 'Other bar', kg: 1 }, { id: 'actual', name: 'CyberBar', kg: 5 }] }
    const back = parseWorkoutCSV(workoutsCSV(doc()), { unit: 'kg', bands: BANDS, bandGear: tricky })
    expect(back.workouts[0].entries[0].sets[1].rig).toEqual({ bar: 'actual' })
  })
  it('a new id never takes one the profile already uses', () => {
    const first = parseWorkoutCSV(workoutsCSV(doc()), { unit: 'kg', bands: BANDS, bandGear: {} })
    const taken = { ropes: [{ id: first.bandGear.bars[0].id, name: 'Other' }] }
    const back = parseWorkoutCSV(workoutsCSV(doc()), { unit: 'kg', bands: BANDS, bandGear: taken })
    expect(back.bandGear.bars[0].id).not.toBe(taken.ropes[0].id)
  })
  it('an older file without the columns imports as before', () => {
    const lines = workoutsCSV(doc()).split('\r\n')
    const cut = row => row.split(',').slice(0, WORKOUT_COLUMNS.length - 5).join(',')
    const old = lines.map(l => (l ? cut(l) : l)).join('\r\n')
    const back = parseWorkoutCSV(old, { unit: 'kg', bands: BANDS, bandGear: GEAR })
    expect(back.workouts[0].entries[0].sets.map(s => s.rig)).toEqual([{ dbl: true }, undefined, undefined])
    expect(back.gearAdded).toBeUndefined()
  })
  it('a foreign CSV\'s bar column is not gear', () => {
    const back = parseWorkoutCSV('Date,Exercise,Reps,Weight,bar\n2026-11-01,Squat,5,100,Olympic\n', { unit: 'kg', bandGear: GEAR })
    expect(back.workouts[0].entries[0].sets[0].rig).toBeUndefined()
    expect(back.gearAdded).toBeUndefined()
  })
})
