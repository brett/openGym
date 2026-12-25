import { describe, expect, it } from 'vitest'
import { workoutsCSV, WORKOUT_COLUMNS } from './export-csv.js'
import { parseWorkoutCSV, parseCSV, mergeImport } from './import-csv.js'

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
      expect(rows[0].slice(-3)).toEqual(['rep_hold_sec', 'band_counts', 'doubled'])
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
      const csv = workoutsCSV(setup).replace(',band_counts,doubled', ',unknown_a,unknown_b')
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
