// The training history as a spreadsheet (#647): Settings > Data > "Export as CSV".
//
// One row per set, the shape every other app's importer reads (Strong, Hevy and the like), so a
// file from here opens in Excel or Sheets and moves to another app without a converter. Numbers
// are written with a dot and no grouping whatever the language, dates as ISO, exercise names in
// English: a spreadsheet in a German or Brazilian locale still reads the columns right, and so
// does our own importer (lib/import-csv.js), which takes this file back without losing anything
// it can store. The `exercise_id` column is what makes that lossless: the name is for people,
// the id is what the re-import files the sets under.
//
// Body weight and measurements are a second file. They are one row per day, not per set, and a
// mixed file would leave every workout row with twenty empty measurement columns.

import { readingsOf } from './weigh-ins.js'
import { tempoOf } from './tempo.js'
import { repHoldOf } from './rep-hold.ts'
import { EXIDX } from './exercises.ts'
import { capWords } from './format.ts'
import { MEASUREMENT_FIELDS, builtinCsvColumn, customCsvColumn, customDisplayValue } from './measurements.js'
import { hasCompletedWork, isWarmupRow, isFailureSet, isSideSet, dropsOf, partialsOf, sidePartialsOf } from './workout-model.ts'
import { bandsCell, bandsOf, rangedBandsOf, effectiveAssist, KG_PER_LB } from './bands.js'
import { bandGearOf, setSetupRange } from './band-gear.ts'
import { setBandCounts, isDoubled, rigGearOf } from './band-setup.ts'
import { recordedForce } from './band-fingerprint.ts'
import { workoutDay } from './history.ts'
import { setNoteOf } from './set-notes.js'
import { setTagCell } from './set-tags.js'
import { hasLevel } from './incline.js'

export const WORKOUT_COLUMNS = [
  'date', 'start_time', 'end_time', 'workout', 'workout_note', 'exercise', 'exercise_id', 'body_part',
  'superset_id', 'set', 'set_type', 'side', 'weight', 'unit', 'reps', 'rpe', 'rir', 'distance_km',
  'seconds', 'incline', 'resistance_level', 'partials', 'note', 'set_note', 'tempo', 'bands', 'set_color', 'rep_hold_sec',
  // Appended, so no column an older importer reads moves (band setups PR 2), then the setup's
  // derived range (band setups PR 1), then band setups PR 5's assistance and recorded force, then
  // band setups PR 6's gear: bar, platform and rope by name, spacers and wedges.
  'band_counts', 'doubled', 'range_low', 'range_high',
  'band_assist', 'recorded_low', 'recorded_high', 'recorded_source',
  'bar', 'platform', 'rope', 'spacers', 'wedges',
]

/** One CSV field, RFC 4180: quoted when it holds a comma, a quote or a line break. */
export function csvField(v) {
  if (v == null) return ''
  let s = String(v)
  // A name starting with = + - @ is a formula to a spreadsheet, and a shared plan's name came from
  // someone else. The apostrophe is how spreadsheets spell "this is text"; the importer drops it.
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s)) s = "'" + s
  return /[",\r\n]/.test(s) || /^\s|\s$/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
}

const line = cells => cells.map(csvField).join(',')
// The BOM is for Excel, which reads a UTF-8 file without one as the system code page and turns
// every "ü" into two characters. The importer strips it again.
const csvText = (header, rows) => '﻿' + [line(header), ...rows.map(line)].join('\r\n') + '\r\n'

// Dot decimal, no grouping, no float noise ("62.5", never "62,5" or "62.50000001").
const n = v => (Number.isFinite(+v) && v !== '' && v != null ? String(Math.round(+v * 1e6) / 1e6) : '')
const p2 = x => String(x).padStart(2, '0')
const stamp = ms => {
  if (!Number.isFinite(ms) || !ms) return ''
  const d = new Date(ms)
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`
}

/**
 * A cardio set's distance, as short as it can be: speed × minutes is 4.708333 km for 25 minutes at
 * 11.3, which nobody wants in a spreadsheet. Two decimals (ten metres) mostly do; a short set
 * gets more, as many as our importer needs to read the same speed back (it rounds to 0.01 km/h).
 */
function distanceKm(s) {
  // Logged by distance (#887): that distance, as typed.
  if (Number(s.km) > 0) return n(Math.round(Number(s.km) * 10000) / 10000)
  const min = Number(s.min) || 0, speed = Number(s.speed) || 0
  const km = speed * min / 60
  if (!(km > 0)) return '0'
  const back = x => Math.round(x / (min / 60) * 100)
  for (let d = 2; d < 6; d++) {
    const r = Math.round(km * 10 ** d) / 10 ** d
    if (back(r) === Math.round(speed * 100)) return String(r)
  }
  return n(km)
}

/** Workouts whose day falls inside [from, to] (ISO days, either may be null for open), oldest first. */
const workoutsIn = (S, from, to) => (S.workouts || [])
  .filter(w => { const d = workoutDay(w); return d && (!from || d >= from) && (!to || d <= to) })
  .sort((a, b) => (workoutDay(a) === workoutDay(b) ? (a.start || 0) - (b.start || 0) : workoutDay(a) < workoutDay(b) ? -1 : 1))

/** The exercise behind an entry and its name: the user's own as typed, a catalogue one in English. */
function exerciseFor(S, id) {
  const mine = (S.customEx || []).find(c => c && c.id === id)
  if (mine) return { ex: mine, name: mine.n || id }
  const ex = EXIDX[id] || null
  return { ex, name: ex ? capWords(ex.n) : id }
}

/**
 * Rows of the workout file. `from`/`to` limit it to a stretch of days. Only completed sets are
 * written, the way the history and the text export count them: an unticked set never happened.
 */
export function workoutRows(S, { from = null, to = null } = {}) {
  const unit = S.unit === 'lb' ? 'lb' : 'kg'
  const ranged = rangedBandsOf(S)
  const gear = bandGearOf(S)
  // A range in the row's unit: kg as stored (0.001), lb to a hundredth.
  const inUnit = kg => (unit === 'lb' ? Math.round(kg / KG_PER_LB * 100) / 100 : Math.round(kg * 1000) / 1000)
  const rows = []
  for (const w of workoutsIn(S, from, to)) {
    const day = workoutDay(w)
    // Superset tags are random ids; in a spreadsheet 1, 2, 3 per workout reads better and says the same.
    const groups = new Map()
    const head = [day, stamp(w.start), w.end > w.start ? stamp(w.end) : '', w.name || '', w.note || '']
    for (const e of w.entries || []) {
      const { ex, name } = exerciseFor(S, e.id)
      if (e.sg && !groups.has(e.sg)) groups.set(e.sg, groups.size + 1)
      const exCells = [name, e.id, ex?.bp || '', e.sg ? groups.get(e.sg) : '']
      let no = 0, noteLeft = e.note || ''
      // The entry's note rides on its first row only: the importer keeps one note per entry.
      // A set's own note (lib/set-notes.js) on that set's row, its first one for a per-side set.
      // The tempo the set was done at (#572): its own, else the exercise's; blank without one.
      // The bands a set was done with (lib/bands.js), by name: "Red + Yellow"; blank without any.
      // The set's colour tag (lib/set-tags.js) on every row of that set, drops and sides too.
      // Hold each rep (lib/rep-hold.ts): the seconds every rep of a rep set was held; blank without.
      // The band setup's counts, "2 + 1" in the order of the bands cell (blank when each band is
      // once), and doubled, "yes" or blank (lib/band-setup.ts): the bands cell keeps its distinct
      // names, so an older importer still reads the right bands at one of each.
      // The setup's range, low and high (lib/band-gear.ts setSetupRange: the bands' range plus the
      // bar's weight, band setups PR 6), in the row's unit, blank when a band's range is unknown or
      // the set's bar was deleted. Derived, so the importer never reads it back.
      // Whether the bands help (lib/bands.js effectiveAssist), "yes" or blank on every row of the
      // entry, drops and cardio rows too.
      // The set's recorded force (lib/band-fingerprint.ts recordedForce), low, high and source, in
      // the row's unit, apart from the derived range, and only while it belongs to the set's setup
      // as it is now. A per-side set's force is the set's, written on each side's row.
      // The set's gear (lib/band-setup.ts rigGearOf, band setups PR 6): bar, platform and rope by
      // name, blank for none or an entry since deleted, spacers and wedges as counts, blank for 0,
      // on every row of the set as the other setup columns.
      let tagNow = ''
      const assist = effectiveAssist(e) ? 'yes' : ''
      const push = (cells, setNote = '', tempo = '', bands = '', hold = '', setup = null, rec = null, gearRow = null) => { rows.push([...head, ...exCells, ...cells, noteLeft, setNote, tempo, bands, tagNow, hold, ...(setup || ['', '', '', '']), assist, ...(rec || ['', '', '']), ...(gearRow || ['', '', '', '', ''])]); noteLeft = '' }
      const setupCells = x => {
        const counts = setBandCounts(x)
        const range = setSetupRange(x, ranged, gear)
        return [counts.some(c => c.count > 1) ? counts.map(c => c.count).join(' + ') : '', isDoubled(x) ? 'yes' : '', range ? n(inUnit(range[0])) : '', range ? n(inUnit(range[1])) : '']
      }
      const gearName = (kind, id) => (id && gear[kind].find(g => g.id === id)?.name) || ''
      const gearCells = x => {
        const g = rigGearOf(x)
        return [gearName('bars', g.bar), gearName('platforms', g.plat), gearName('ropes', g.rope), g.sp || '', g.wd || '']
      }
      // A gear entry the set names that was since deleted is written blank, so its force would bind
      // to a setup without it on import: such a set leaves its force out (the JSON backup keeps it).
      const deletedGear = x => {
        const g = rigGearOf(x)
        return [['bars', g.bar], ['platforms', g.plat], ['ropes', g.rope]].some(([kind, id]) => id && !gear[kind].some(y => y.id === id))
      }
      const recordedCells = x => {
        const f = recordedForce(x, e)
        return f?.current && !deletedGear(x) ? [n(inUnit(f.lo)), n(inUnit(f.hi)), f.src || ''] : null
      }
      const cardio = s => !(s.r > 0) && (s.min > 0 || s.speed > 0)
      for (const s of e.sets || []) {
        if (!hasCompletedWork(s)) continue
        no++
        const type = isWarmupRow(s) ? 'warmup' : isFailureSet(s) ? 'failure' : 'normal'
        let setNote = setNoteOf(s)
        tagNow = setTagCell(s)
        if (cardio(s)) {
          push([no, type, '', '', unit, '', '', '', distanceKm(s), n(Math.round((Number(s.min) || 0) * 60)), s.incline != null ? n(s.incline) : '', hasLevel(s) ? n(s.level) : '', ''], setNote)
          continue
        }
        const effort = x => [x.rpe != null ? n(x.rpe) : '', x.rir != null ? n(x.rir) : '']
        const one = (x, side) => {
          if (side && !x.done) return
          // A carry or a sled (Reddit, #1011): its metres as distance_km, a load, no reps and no seconds.
          if (x.m > 0 && !(x.r > 0) && !(x.sec > 0)) {
            push([no, type, side, n(x.w || 0), unit, '', ...effort(x), n(Math.round(x.m) / 1000), '', '', '', ''], setNote)
            setNote = ''
            return
          }
          // A side's partials are counted on that side (sidePartialsOf); a straight set's on the set.
          const lp = isSideSet(s) ? sidePartialsOf(s, side) : partialsOf(x)
          push([no, type, side, n(x.w || 0), unit, x.sec > 0 && !(x.r > 0) ? '' : n(x.r || 0), ...effort(x), '', x.sec > 0 && !(x.r > 0) ? n(x.sec) : '', '', '', lp > 0 ? n(lp) : ''], setNote, x.sec > 0 && !(x.r > 0) ? '' : tempoOf(e.target, s) || '', bandsCell(x.bands ? x : s, bandsOf(S)), x.sec > 0 && !(x.r > 0) || isWarmupRow(s) ? '' : repHoldOf(e.target, s) || '', setupCells(x.bands ? x : s), recordedCells(s), gearCells(x.bands ? x : s))
          setNote = ''
          // A drop-set's drops follow as rows of their own under the same set number.
          for (const d of dropsOf(x)) push([no, 'drop', side, n(d.w || 0), unit, n(d.r || 0), '', '', '', '', '', '', ''])
        }
        if (isSideSet(s)) { one(s.sides.L, 'L'); one(s.sides.R, 'R') }
        else one(s, s.side === 'L' || s.side === 'R' ? s.side : '')
      }
    }
  }
  return rows
}

export const workoutsCSV = (S, range) => csvText(WORKOUT_COLUMNS, workoutRows(S, range))

/**
 * Body weight and measurements, one row per day, or per weigh-in on a day with several (#859):
 * the date cell then carries the time too ("2026-10-28 07:12", which every importer of ours and
 * any spreadsheet reads as a date), and the day's measurements sit on its first row. Weight in
 * the profile's unit (the header says which, so the importer needs no unit column), measurements
 * in centimetres the way they are stored, body fat in percent. Custom measurement fields get a
 * column each, under their own name with their unit in brackets and their values in it (#718;
 * lib/measurements.js customCsvColumn).
 */
export function bodyCSV(S, { from = null, to = null } = {}) {
  const unit = S.unit === 'lb' ? 'lb' : 'kg'
  const inside = d => d && (!from || d >= from) && (!to || d <= to)
  const days = new Map()
  const at = d => { if (!days.has(d)) days.set(d, { rs: [], m: null }); return days.get(d) }
  for (const b of S.bodyweight || []) {
    if (!inside(b?.d) || !(b.w > 0)) continue
    // A day from before keeps its one row with the date alone, as it always had.
    at(b.d).rs = Array.isArray(b.ins) ? readingsOf(b) : [{ w: b.w, at: null }]
  }
  for (const m of S.measurements || []) if (inside(m?.d)) at(m.d).m = m
  const fields = MEASUREMENT_FIELDS.filter(f => [...days.values()].some(v => v.m && v.m[f.key] != null))
  // The field's own name and unit where it still exists, else what the reading carries.
  const defs = new Map((S.customMeasurements || []).filter(c => c?.id).map(c => [c.id, c]))
  const custom = new Map()
  for (const v of days.values()) for (const o of v.m?.other || []) {
    if (!o?.id || o.value == null || custom.has(o.id)) continue
    const def = defs.get(o.id)
    custom.set(o.id, { name: def?.name || o.name || 'Other', unit: def?.unit || o.unit })
  }
  const header = ['date', 'weight_' + unit, ...fields.map(builtinCsvColumn),
    ...[...custom.values()].map(c => customCsvColumn(c.name, c.unit))]
  const rows = []
  for (const d of [...days.keys()].sort()) {
    const { rs, m } = days.get(d)
    const meas = [...fields.map(f => (m && m[f.key] != null ? n(m[f.key]) : '')),
      ...[...custom].map(([id, c]) => { const o = (m?.other || []).find(x => x?.id === id); return o?.value != null ? n(customDisplayValue(o.value, c.unit)) : '' })]
    if (!rs.length) { rows.push([d, '', ...meas]); continue }
    rs.forEach((r, i) => rows.push([r.at ? `${d} ${r.at}` : d, n(r.w), ...(i ? meas.map(() => '') : meas)]))
  }
  return csvText(header, rows)
}

/** What each file would hold, for the line under its button: workouts and sets, weigh-ins and measurements. */
export function csvCounts(S, range) {
  const from = range?.from, to = range?.to
  const inside = d => d && (!from || d >= from) && (!to || d <= to)
  return {
    workouts: workoutsIn(S, from, to).length,
    sets: workoutRows(S, range).length,
    weighIns: (S.bodyweight || []).filter(b => inside(b?.d) && b.w > 0).reduce((sum, b) => sum + Math.max(1, readingsOf(b).length), 0),
    measurements: (S.measurements || []).filter(m => inside(m?.d)).length,
  }
}
