// Records on the set itself (gm-live, 1.4.5): the trophy a set earns the moment it is ticked, the
// same mark on that set in History and on the day's workout, the "how close am I" line before a
// set, and the rep-record table of an exercise's history.
//
// Four kinds, kept apart because they are different claims:
//   weight  the heaviest load ever (on an assistance machine, the least help). The same decision
//           the finish summary and the saved `prs` make (lib/finish-workout.js isWeightPr).
//   reps    the most reps at this weight or heavier (on an assistance machine, at this much help
//           or less). Only once there is something at that weight to beat: a weight never lifted
//           before is a weight record, not a rep record.
//   e1rm    the best estimated 1RM, with the profile's formula (lib/onerm.js).
//   volume  the biggest single set, weight × reps.
// A set is held against the history before its session plus the sets before it in that session,
// so set 3 can beat set 2 and both keep the trophy they earned. An exercise logged for the first
// time sets no records: everything would be one, which says nothing.
//
// Warm-ups never count. A per-side row counts each side as its own set. Only rep work with a
// load or with reps has records here; holds and cardio have their own lines elsewhere.
//
// A set with a setup (bands or gear, lib/band-fingerprint.ts) is held against its own setup
// instead (band setups PR 5): reps at the same setup key, a quiet fifth mark `setup` for the first
// set at a key the exercise has not had (never a trophy: entryRecords drops it), weight across
// setups with known loads and the same assistance, volume on resisted exercises, never e1rm.
import { isWarmupRow, isSideSet } from './workout-model.ts'
import { metricRowsForEntry, workoutAt, bestWeightFor, bestWeightForEntry } from './history.ts'
import { isAssisted, beatsWeight, betterWeight } from './exercises.ts'
import { estimate1RM, oneRmRepsOf, best1RM, weightedEstimate, FORMULAS, DEFAULT_FORMULA, REP_CAP } from './onerm.ts'
import { entryAs, entryDbLoad } from './dumbbells.ts'
import { setupKey, setupLabel, setupLoad } from './band-fingerprint.ts'
import { effectiveAssist, knownBands } from './bands.js'
import { cleanGear, bandGearOf, EMPTY_GEAR } from './band-gear.ts'
import { t, tn } from './i18n-core.ts'

export const RECORD_KINDS = ['weight', 'reps', 'e1rm', 'volume']
/** The kinds the marks code can say: the four records and the quiet `setup` (never a trophy). */
export const MARK_KINDS = ['weight', 'reps', 'e1rm', 'volume', 'setup']

const EPS = 1e-9
const num = v => Number(v) || 0

/** Whether the trophies are on (Settings → Workout → Record trophies). On unless switched off. */
export const liveRecordsOn = S => S?.liveRecords !== false
/** Whether a record also sounds (when the app's sounds are on). On unless switched off. */
export const recordSoundOn = S => S?.recordSound !== false
/** Whether the line before a set says how close it is to a record. On unless switched off. */
export const recordHintsOn = S => S?.recordHints !== false

// The reps a set stands for in the reps record: a rest-pause set's activation set, not its bursts,
// and a cluster set's biggest mini-set (onerm.ts oneRmRepsOf). 10 × 12+6+3 is twelve reps at 10 kg,
// not 21 in one go (QA 1.4.7); its volume still counts all 21.
const recordReps = (set, r) => Math.round(oneRmRepsOf(set, r))

// Every done work side of one entry: { row, side, s } with side null for a whole row. `row` is the
// STORED row, so a setup key is always the one the set was logged with (last time indexes the same
// one); `s` is the side read in the meaning `as` (lib/dumbbells.ts entryAs), so loads compare across
// an exercise logged "each" one day and "total" another.
function doneSides(entry, as = 'as') {
  const seen = as && as !== 'as' ? entryAs(entry, as) : entry
  const at = new Map((entry?.sets || []).map((r, i) => [r, i]))
  const out = []
  for (const row of metricRowsForEntry(entry, 'reps')) {
    const read = seen === entry ? row : seen.sets[at.get(row)]
    for (const side of isSideSet(row) ? ['L', 'R'] : [null]) {
      const s = side ? read?.sides?.[side] : read
      if (s?.done !== true || !(num(s.r) > 0)) continue
      out.push({ row, side, s })
    }
  }
  return out
}
// A done side as { w, r, rr, rir }: `r` every rep (volume), `rr` the reps the reps record reads
// (recordReps).
const pointOf = s => { const r = Math.round(num(s.r)); return { w: num(s.w), r, rr: recordReps(s, r), rir: s.rir ?? null } }
// A fingerprinted side as the setup records read it: its key (from the stored row), the entry's
// assistance, the setup's load in the baseline's unit (bands and bar, band setups PR 6; null when
// unknown) and its reps. `gear` is the baseline's, from the stored state (never knownGear()).
function bandPoint({ row, side, s }, entry, unit, list, gear) {
  const p = pointOf(s)
  return { key: setupKey(row, entry, { side }), assist: effectiveAssist(entry), w: p.w, band: setupLoad(row, entry, unit, list, gear), r: p.r, rr: p.rr }
}
// Every done work side without a setup (the plain rep-record table stays plain).
const doneSets = (entry, as = 'as') =>
  doneSides(entry, as).filter(x => !setupKey(x.row, entry, { side: x.side })).map(x => pointOf(x.s))

// Baselines are read on every render of every exercise card while a session runs, so one scan per
// history array, exercise, dumbbell meaning, formula and unit is kept until the history changes
// (or the band list or the stored gear does: a hit counts only for the same list and the same
// H.bandGear object, band setups PR 6).
const cache = new WeakMap()
const unitOf = H => (H?.unit === 'lb' ? 'lb' : 'kg')

/**
 * What the history `H` holds for `exId`: `{ any, weight, e1rm, volume, points, setups, bandPts }`.
 * `points` is every done work set without a setup as `{ w, r, rr }`, and `volume` the biggest of
 * them; `setups` the best record reps per setup key and `bandPts` every set with a setup as
 * `{ key, assist, w, band, r, rr }` (`band` in `unit`, null when unknown). `weight` and `e1rm`
 * come from the same readers as the finish summary (bestWeightFor, best1RM), so a live trophy and
 * the summary agree. `reps` and `bandAgg` are running aggregates of `points` and `bandPts` (see
 * repsAgg), which the judging reads instead of the lists. `H` is the STORED state: keys come from the stored rows, loads are read as `as`,
 * and a setup's bar is weighed from `H.bandGear` (band setups PR 6), never from knownGear().
 */
export function recordBaseline(H, exId, { as = 'as', formula = DEFAULT_FORMULA, bands = knownBands(), unit = unitOf(H) } = {}) {
  const ws = H?.workouts
  const gearSrc = H?.bandGear
  if (!Array.isArray(ws) || exId == null) return emptyBaseline(exId, unit, bands, bandGearOf(H))
  let byKey = cache.get(ws)
  if (!byKey) { byKey = new Map(); cache.set(ws, byKey) }
  const key = exId + '|' + as + '|' + formula + '|' + unit
  const hit = byKey.get(key)
  // cleanGear makes a new object on every call, so a hit is judged on the stored object.
  if (hit && hit.list === bands && hit.gearSrc === gearSrc) return hit
  const acc = baselineAcc(exId, as, formula, unit, bands, cleanGear(gearSrc), gearSrc)
  for (const w of ws) baselineAdd(acc, w)
  const base = baselineOf(acc)
  byKey.set(key, base)
  return base
}

// recordBaseline one workout at a time, so the incremental badge rebuild (prJudge) holds a running
// baseline built exactly as recordBaseline builds it over the same workouts. `weight` and `e1rm`
// are bestWeightFor's and best1RM's answers per workout, combined the way they combine them
// (betterWeight across entries, the biggest estimate across workouts).
function baselineAcc(exId, as, formula, unit, bands, gear = EMPTY_GEAR, gearSrc = undefined) {
  const assisted = isAssisted(exId)
  return { exId, as, formula, unit, list: bands, gear, gearSrc, assisted, weight: 0, e1rm: 0, volume: 0, points: [], bandPts: [], setups: new Map(), reps: repsAgg(), bandAgg: bandAggs() }
}
function baselineAdd(acc, w) {
  const { exId, as, unit, list: bands, gear } = acc
  let trains = false
  for (const en of w?.entries || []) {
    if (en?.id !== exId) continue
    trains = true
    for (const x of doneSides(en, as)) {
      if (setupKey(x.row, en, { side: x.side })) {
        const pt = bandPoint(x, en, unit, bands, gear)
        acc.bandPts.push(pt)
        acc.setups.set(pt.key, Math.max(acc.setups.get(pt.key) ?? 0, pt.rr))
        bandAggAdd(acc.bandAgg, pt)
      } else {
        const pt = pointOf(x.s)
        acc.points.push(pt)
        repsAggAdd(acc.reps, acc.assisted, pt)
        if (pt.w * pt.r > acc.volume) acc.volume = pt.w * pt.r
      }
    }
  }
  if (!trains) return
  const one = { workouts: [w] }
  const top = bestWeightFor(one, exId, as)
  if (top > 0) acc.weight = acc.weight > 0 ? betterWeight(exId, acc.weight, top) : top
  if (!acc.assisted) {
    const est = best1RM(one, exId, acc.formula, as)?.est || 0
    if (est > acc.e1rm) acc.e1rm = est
  }
}
// The baseline as markEntry reads it. It shares the accumulator's lists, which is safe because
// markEntry never writes them and a running accumulator is only added to after a judgement.
function baselineOf(acc) {
  const { exId, assisted, unit, list, gear, gearSrc, points, setups, bandPts, reps, bandAgg } = acc
  return {
    exId, assisted, unit, list, gear, gearSrc, reps, bandAgg,
    any: points.length > 0 || bandPts.length > 0,
    weight: acc.weight,
    e1rm: assisted ? 0 : acc.e1rm,
    volume: assisted ? 0 : acc.volume,
    points, setups, bandPts,
  }
}

const emptyBaseline = (exId, unit = 'kg', list = knownBands(), gear = EMPTY_GEAR) => ({
  exId, assisted: isAssisted(exId), unit, list, gear, any: false, weight: 0, e1rm: 0, volume: 0, points: [], setups: new Map(), bandPts: [], reps: repsAgg(), bandAgg: bandAggs(),
})

// Running aggregates, so a judged set reads the history in time proportional to what it can
// beat, not to the length of the history (whole-branch Codex round 2: the badge rebuild was
// quadratic). Each is exactly what the scan over the full lists it replaces would find:
//  - reps: per class (loaded, body only) the points no other point dominates (as hard a load or
//    harder, as many record reps or more). The most reps at a load or harder is always on it.
//  - bandAgg: per assistance (A helped, R resisted) over the setup points with a known load: how
//    many, the heaviest load (band + added weight), the biggest set (load × reps), and the points
//    no other dominates for an assisted record (as much added weight or more on as little band or
//    less), which is where an earlier set at least as hard is found if there is one.
// They grow only in baselineAdd; a set folded in during one session goes on the baseline's `local`
// overlay (fold, foldBand), so a judged set never copies the history.
const repsAgg = () => ({ loaded: [], body: [] })
const bandAggs = () => ({ A: bandAgg(), R: bandAgg() })
const bandAgg = () => ({ n: 0, load: -Infinity, vol: 0, front: [] })
// Whether point a is at least as hard as point b and as good: a dominates b.
const repsDominates = (assisted, a, b) => (assisted ? a.w <= b.w : a.w >= b.w) && a.rr >= b.rr
const assistDominates = (a, b) => a.w >= b.w && a.band <= b.band
function frontAdd(front, pt, dominates) {
  if (front.some(q => dominates(q, pt))) return
  for (let i = front.length - 1; i >= 0; i--) if (dominates(pt, front[i])) front.splice(i, 1)
  front.push(pt)
}
function repsAggAdd(agg, assisted, p) {
  frontAdd(p.w > 0 ? agg.loaded : agg.body, { w: p.w, rr: p.rr ?? p.r }, (a, b) => repsDominates(assisted, a, b))
}
function bandAggAdd(aggs, pt) {
  if (pt.band == null) return
  const agg = aggs[pt.assist ? 'A' : 'R']
  const load = pt.band + pt.w
  agg.n++
  if (load > agg.load) agg.load = load
  if (load * pt.r > agg.vol) agg.vol = load * pt.r
  frontAdd(agg.front, { w: pt.w, band: pt.band }, assistDominates)
}
// A baseline built without the aggregates (none is, today) reads its lists the old way.
function repsAggOf(base) {
  if (base.reps) return base.reps
  const agg = repsAgg()
  for (const p of base.points || []) repsAggAdd(agg, base.assisted, p)
  return agg
}
function bandAggOf(base) {
  if (base.bandAgg) return base.bandAgg
  const aggs = bandAggs()
  for (const p of base.bandPts || []) bandAggAdd(aggs, p)
  return aggs
}
// The sets folded in since the shared baseline (one session's worth), as fold and foldBand add them.
const NO_LOCAL = { points: [], pts: [], setups: new Map() }
const localOf = base => base?.local || NO_LOCAL

// At this load or a harder one: heavier, or on an assistance machine less help.
const atOrHarder = (assisted, pw, w) => (assisted ? pw <= w + EPS : pw >= w - EPS)

/** The most reps the baseline holds at `w` or a harder load, or null when nothing was done there. */
export function repsRecordAt(base, w) {
  if (!base) return null
  let best = null
  const x = num(w)
  for (const p of repsAggOf(base)[x > 0 ? 'loaded' : 'body']) {
    if (!atOrHarder(base.assisted, p.w, x)) continue
    if (best == null || p.rr > best) best = p.rr
  }
  for (const p of localOf(base).points) {
    if (!atOrHarder(base.assisted, p.w, num(w))) continue
    // A loaded set never stands for a bodyweight one and back: 0 kg means "body only".
    if ((p.w > 0) !== (num(w) > 0)) continue
    const r = p.rr ?? p.r
    if (best == null || r > best) best = r
  }
  return best
}

/**
 * The kinds of record one set `{ w, r, rir }` sets against `base`, in RECORD_KINDS order.
 * `formula` is the profile's (onerm.js formulaOf).
 */
export function recordKindsOf(set, base, formula = DEFAULT_FORMULA) {
  if (!base?.any || !set) return []
  const w = num(set.w), r = Math.round(num(set.r))
  if (!(r > 0)) return []
  const kinds = []
  // The load test of lib/finish-workout.js isWeightPr, against the running best: a first load
  // (nothing loaded before) is not a record here, as it is not one anywhere on this set.
  if (w > 0 && base.weight > 0 && beatsWeight(base.exId, w, base.weight)) kinds.push('weight')
  const rec = repsRecordAt(base, w)
  if (rec != null && recordReps(set, r) > rec) kinds.push('reps')
  if (!base.assisted && w > 0) {
    const est = estimate1RM(w, oneRmRepsOf(set, r), formula, set.rir ?? null)
    if (est != null && base.e1rm > 0 && est > base.e1rm + EPS) kinds.push('e1rm')
    if (base.volume > 0 && w * r > base.volume + EPS) kinds.push('volume')
  }
  return kinds
}

// The stored badges' tests on a set without a setup (lib/finish-workout.ts sessionPrs), against the
// running best: the load test of isWeightPr and the estimate test of is1RMRecord, where a best of 0
// (nothing loaded, nothing estimated before) is beaten. A set without reps (a weighted hold) is
// tested for its load only. Applied judged or not; recordKindsOf stays the live trophy's rule.
function storedKindsOf(set, base, formula = DEFAULT_FORMULA) {
  const w = num(set.w), r = Math.round(num(set.r))
  const kinds = []
  if (w > 0 && beatsWeight(base.exId, w, base.weight)) kinds.push('weight')
  if (r > 0 && !base.assisted && w > 0) {
    const est = estimate1RM(w, oneRmRepsOf(set, r), formula, set.rir ?? null)
    if (est != null && est > base.e1rm + EPS) kinds.push('e1rm')
  }
  return kinds
}

// The baseline with one more load folded into its weight only (a stored badge's weighted hold).
function foldLoad(base, w) {
  const better = w > 0 && (base.weight <= 0 || (base.assisted ? w < base.weight : w > base.weight))
  return better ? { ...base, weight: w } : base
}

// The baseline with one more done set folded in, for the sets after it in the same session.
function fold(base, set, formula) {
  const w = num(set.w), r = Math.round(num(set.r))
  if (!(r > 0)) return base
  const est = !base.assisted && w > 0 ? estimate1RM(w, oneRmRepsOf(set, r), formula, set.rir ?? null) : null
  const better = w > 0 && (base.weight <= 0 || (base.assisted ? w < base.weight : w > base.weight))
  return {
    ...base,
    weight: better ? w : base.weight,
    e1rm: est != null && est > base.e1rm ? est : base.e1rm,
    volume: !base.assisted && w * r > base.volume ? w * r : base.volume,
    local: { ...localOf(base), points: [...localOf(base).points, { w, r, rr: recordReps(set, r) }] },
  }
}

// The marks of one fingerprinted side against `base`: reps at its own key, or setup when the
// exercise has history but nothing at this key; weight and volume across setups with known loads
// and the same assistance; never e1rm.
function setupKindsOf(pt, base) {
  const kinds = new Set()
  const local = localOf(base)
  const had = base.setups.has(pt.key) || local.setups.has(pt.key)
  const best = Math.max(base.setups.get(pt.key) ?? -Infinity, local.setups.get(pt.key) ?? -Infinity)
  if (had) { if (pt.rr > best) kinds.add('reps') } else kinds.add('setup')
  if (pt.band != null) {
    // The earlier sets with a known load and the same assistance: the history's running
    // aggregate, and the sets folded in since.
    const agg = bandAggOf(base)[pt.assist ? 'A' : 'R']
    const more = local.pts.filter(p => p.assist === pt.assist && p.band != null)
    const peers = agg.n + more.length
    if (peers && pt.assist) {
      // Bands help: a record when no earlier set was as hard (as much weight or more, on as
      // little band or less).
      const asHard = p => p.w >= pt.w - EPS && p.band <= pt.band + EPS
      if (!agg.front.some(asHard) && !more.some(asHard)) kinds.add('weight')
    } else if (peers) {
      const load = pt.band + pt.w
      if (load > Math.max(agg.load, ...more.map(p => p.band + p.w)) + EPS) kinds.add('weight')
      if (load * pt.r > Math.max(agg.vol, ...more.map(p => (p.band + p.w) * p.r)) + EPS) kinds.add('volume')
    }
  }
  return MARK_KINDS.filter(k => kinds.has(k))
}

// A band side folded in: its setup's best reps and its load, and (Decision 3) its added weight on
// the plain weight baseline, as bestWeightFor counts band sets' history. Not its estimate: a band
// set has no one-rep max (onerm.ts hasNoOneRm), and best1RM leaves it out of the history the same
// way. Its reps and volume stay out of the plain points.
function foldBand(base, pt, s, formula) {
  const local = localOf(base)
  const setups = new Map(local.setups)
  setups.set(pt.key, Math.max(setups.get(pt.key) ?? 0, pt.rr))
  const plain = fold(base, s, formula)
  return { ...base, weight: plain.weight, local: { ...local, setups, pts: [...local.pts, pt] } }
}

/**
 * The marks of every row of `entry` against `base`, and the baseline with the entry folded in:
 * `{ marks, running }`. Marks only when `judged` (the history before the session holds the
 * exercise); every done side is folded either way, so the next entry or session is held against
 * this one. `as` is the meaning the baseline reads loads in: keys always come from the stored rows.
 * `stored` adds the stored badges' rule (finish-workout.ts sessionPrs) on rows without a setup: a
 * first load or estimate counts, judged or not, and so does the load of a done weighted hold
 * (storedKindsOf). Rows with a setup are judged the same either way.
 */
export function markEntry(entry, base, formula = DEFAULT_FORMULA, judged = !!base?.any, { as = 'as', stored = false } = {}) {
  const rows = entry?.sets || []
  const marks = rows.map(() => [])
  if (!base) return { marks, running: base }
  const seen = as && as !== 'as' ? entryAs(entry, as) : entry
  const unit = base.unit || 'kg'
  const list = base.list || knownBands()
  const gear = base.gear || EMPTY_GEAR
  let running = base
  let folded = false
  // A setup on a done side: then a legacy topW is not read.
  let setupRow = false
  let first = -1
  rows.forEach((row, i) => {
    if (!row || isWarmupRow(row)) return
    const read = seen === entry ? row : seen.sets[i]
    const kinds = new Set()
    for (const side of isSideSet(row) ? ['L', 'R'] : [null]) {
      const s = side ? read?.sides?.[side] : read
      if (s?.done !== true) continue
      if (first < 0) first = i
      if (setupKey(row, entry, { side })) setupRow = true
      // Records are rep work; a hold or a cardio row carries no reps and drops out here. A stored
      // badge still counts the load of a weighted one without a setup, as sessionPrs always did.
      if (!(num(s.r) > 0) || (row.sec != null && row.r == null)) {
        if (stored && num(s.w) > 0 && !setupKey(row, entry, { side })) {
          for (const k of storedKindsOf({ w: s.w }, running, formula)) kinds.add(k)
          running = foldLoad(running, num(s.w))
        }
        continue
      }
      if (setupKey(row, entry, { side })) {
        const pt = bandPoint({ row, side, s }, entry, unit, list, gear)
        if (judged) for (const k of setupKindsOf(pt, running)) kinds.add(k)
        running = foldBand(running, pt, s, formula)
      } else {
        if (judged) for (const k of recordKindsOf(s, running, formula)) kinds.add(k)
        if (stored) for (const k of storedKindsOf(s, running, formula)) kinds.add(k)
        running = fold(running, s, formula)
      }
      folded = true
    }
    marks[i] = MARK_KINDS.filter(k => kinds.has(k))
  })
  // A legacy record whose done rows carry no usable load stands for its `topW` (bestWeightForEntry's
  // fallback, with its own rules for what is usable, which bestWeightFor reads in history): when
  // the entry's best load is its topW and not its rows', a stored badge tests that load, marked on
  // its first done work row, and it raises the bar for the entries after it. Only with a done work
  // row, or with no rows at all (an old import's `{ id, topW }`): a live entry whose sets were all
  // unticked keeps the topW of an earlier tick, which is no load lifted (Codex r4). An entry with
  // no rows gets the mark at row 0, one longer than its sets.
  const legacy = first >= 0 || !rows.length
  if (stored && legacy && !setupRow) {
    const top = bestWeightForEntry(seen)
    const at = Math.max(first, 0)
    if (top > 0 && top !== bestWeightForEntry({ ...seen, topW: null })) {
      if (storedKindsOf({ w: top }, running, formula).includes('weight')) marks[at] = MARK_KINDS.filter(k => k === 'weight' || (marks[at] || []).includes(k))
      running = foldLoad(running, top)
    }
  }
  if (folded && !running.any) running = { ...running, any: true }
  return { marks, running }
}

/** The marks of every set of `entry` (entryRecords' kinds and the quiet `setup`), by row index. */
export function entryMarks(entry, base, formula = DEFAULT_FORMULA) {
  return markEntry(entry, base, formula).marks
}

/**
 * The record kinds of every set of `entry`, by row index: an array as long as `entry.sets`, each
 * an array of kinds (empty for none). A per-side row lists the kinds either side set. Rows are
 * taken in their order, each held against the history and the done rows above it. Never `setup`.
 */
export function entryRecords(entry, base, formula = DEFAULT_FORMULA) {
  return entryMarks(entry, base, formula).map(kinds => kinds.filter(k => k !== 'setup'))
}

/**
 * The marks of `entries[idx]`, the baseline first folded through the earlier entries of the same
 * exercise in `entries`, in order (an exercise twice in one workout). Judged by the history before
 * the workout (`base.any`), never by the earlier entries folded in here. Every earlier entry is
 * read in this entry's meaning, as the baseline is.
 */
export function entryMarksAt(entries, idx, base, formula = DEFAULT_FORMULA, opts = {}) {
  const list = Array.isArray(entries) ? entries : []
  const entry = list[idx]
  if (!entry) return []
  const judged = !!base?.any
  const o = { ...opts, as: entryDbLoad(entry) }
  let running = base
  for (let k = 0; k < idx; k++) if (list[k]?.id === entry.id) running = markEntry(list[k], running, formula, judged, o).running
  return markEntry(entry, running, formula, judged, o).marks
}

/**
 * The record kinds of every row of every entry of one workout, by entry then row, judged against
 * the history `H` before it and the entries above in the same workout (entryMarksAt), each entry in
 * its own logged dumbbell meaning: the one decision behind the live trophies, the finish summary's
 * `prs` and the badges an edit or a date move rebuilds (band setups PR 5). `stored` adds the stored
 * badges' first-load rule (markEntry). `H` is the STORED state.
 * @param {any} H
 * @param {any[] | null | undefined} entries
 * @param {{ formula?: string, bands?: any[], unit?: string, stored?: boolean }} [opts]
 * @returns {string[][][]}
 */
export function workoutRecordKinds(H, entries, { formula = DEFAULT_FORMULA, bands, unit, stored = false } = {}) {
  return kindsAgainst(entries, (id, as) => recordBaseline(H, id, { as, formula, ...(bands ? { bands } : {}), ...(unit ? { unit } : {}) }), formula, stored)
}

// workoutRecordKinds with the baseline of (exercise, meaning) from `baseOf`; entries whose id is
// not in `only` (when given) are not judged.
function kindsAgainst(entries, baseOf, formula, stored, only = null) {
  const list = Array.isArray(entries) ? entries : []
  return list.map((e, i) => {
    if (!e || e.id == null || (only && !only.has(e.id))) return []
    return entryMarksAt(list, i, baseOf(e.id, entryDbLoad(e)), formula, { stored })
  })
}

/**
 * The exercises a workout's stored badges name, from its stored kinds: those a row of which has
 * `weight` (sessionPrs' `prs`), in entry order.
 * @param {any[] | null | undefined} entries
 * @param {string[][][]} kinds
 * @returns {string[]}
 */
export function weightPrIds(entries, kinds) {
  const prs = []
  ;(entries || []).forEach((e, i) => { if (kinds[i]?.some(k => k.includes('weight')) && !prs.includes(e.id)) prs.push(e.id) })
  return prs
}

/**
 * The stored badges of a run of workouts in date order, one at a time (the badge rebuild,
 * workout-date.ts rebuildPrHistory): `judge(entries)` gives sessionPrs' `prs` for the exercises in
 * `exIds` against every workout `add`ed so far, without re-reading them; `add(w)` files the next
 * workout. One running baseline per exercise and dumbbell meaning, built as recordBaseline builds
 * it (baselineAdd), so the answer is the one sessionPrs gives against the same workouts. Workouts
 * are the STORED rows, and `gear` the stored state's bandGear (band setups PR 6), as recordBaseline
 * reads it from its `H`.
 * @param {Iterable<string>} exIds
 * @param {{ formula?: string, bands?: any[], unit?: string, gear?: unknown }} [opts]
 */
export function prJudge(exIds, { formula = DEFAULT_FORMULA, bands = knownBands(), unit = 'kg', gear: gearSrc = undefined } = {}) {
  const gear = cleanGear(gearSrc)
  const ids = new Set(exIds)
  const done = []
  const accs = new Map()
  const accFor = (id, as) => {
    const key = id + '|' + as
    let acc = accs.get(key)
    if (!acc) {
      // A meaning first met here reads every workout filed so far, once.
      acc = baselineAcc(id, as, formula, unit, bands, gear, gearSrc)
      for (const w of done) baselineAdd(acc, w)
      accs.set(key, acc)
    }
    return acc
  }
  return {
    /** @param {any[] | null | undefined} entries @returns {string[]} */
    judge(entries) {
      const list = Array.isArray(entries) ? entries : []
      return weightPrIds(list, kindsAgainst(list, (id, as) => baselineOf(accFor(id, as)), formula, true, ids))
    },
    /** @param {any} w */
    add(w) {
      if (!(w?.entries || []).some(e => ids.has(e?.id))) return
      done.push(w)
      for (const acc of accs.values()) baselineAdd(acc, w)
    },
  }
}

// The baseline of `exId` from the workouts of the STORED `S` before `w`.
const baseBefore = (S, w, exId, { as = 'as', formula = DEFAULT_FORMULA, bands, unit } = {}) => {
  const at = workoutAt(w)
  const before = (S?.workouts || []).filter(x => x && x !== w && (w?.id == null || x.id !== w.id) && workoutAt(x) < at)
  return recordBaseline(beforeView(S, before), exId, { as, formula, ...(bands ? { bands } : {}), ...(unit ? { unit } : {}) })
}
// `S` and `w` are STORED: each entry is judged in its own logged meaning.
const savedAt = (S, w, list, i, { formula = DEFAULT_FORMULA, bands, unit } = {}) =>
  entryMarksAt(list, i, baseBefore(S, w, list[i].id, { as: entryDbLoad(list[i]), formula, bands, unit }), formula)

/**
 * The marks of every entry of a saved workout `w`, by entry index then row index (History): each
 * held against the workouts of `S` before `w` and the earlier entries of its exercise in `w`,
 * never a later one, so an old record keeps its mark after it was beaten.
 */
export function savedWorkoutMarks(S, w, opts = {}) {
  const list = w?.entries || []
  return list.map((e, i) => (e && e.id != null ? savedAt(S, w, list, i, opts) : []))
}

/**
 * The marks of one entry of a saved workout (savedWorkoutMarks' row for it). An entry not in
 * `w.entries` is judged alone, in its own meaning or the `as` given for it.
 */
export function savedEntryMarks(S, w, entry, opts = {}) {
  const list = w?.entries || []
  const idx = list.indexOf(entry)
  if (idx >= 0) return savedAt(S, w, list, idx, opts)
  const as = opts.as ?? entryDbLoad(entry)
  return markEntry(entry, baseBefore(S, w, entry.id, { ...opts, as }), opts.formula ?? DEFAULT_FORMULA, undefined, { as }).marks
}

/** savedEntryMarks without `setup`: the trophies of a saved entry (share, the history sheet). */
export function savedEntryRecords(S, w, entry, opts = {}) {
  return savedEntryMarks(S, w, entry, opts).map(k => k.filter(x => x !== 'setup'))
}

// One state object per "before" list would defeat the cache, so it is keyed on the workout list's
// shape: the same S and the same cut point give the same array.
const beforeCache = new WeakMap()
function beforeView(S, before) {
  let byLen = beforeCache.get(S.workouts)
  if (!byLen) { byLen = new Map(); beforeCache.set(S.workouts, byLen) }
  const key = before.length + ':' + (before.at(-1)?.id ?? '') + ':' + (before[0]?.id ?? '')
  const hit = byLen.get(key)
  if (hit && hit.S === S) return hit.view
  const view = { ...S, workouts: before }
  byLen.set(key, { S, view })
  return view
}

/**
 * The line before a set: how its planned `{ w, r }` stands against the records. Null when there
 * is nothing honest to say (first time, no load and no reps, an assistance machine's 1RM).
 * `{ pct, moreReps, record }`: `pct` the set's estimate as a share of the best estimated 1RM
 * (whole percent, null without one), `moreReps` the reps beyond the planned ones that would make
 * a rep record at this weight (null when there is no rep record there), `record` the kinds the
 * set would set as planned.
 */
export function recordHint(set, base, formula = DEFAULT_FORMULA) {
  if (!base?.any || !set) return null
  const w = num(set.w), r = Math.round(num(set.r))
  if (!(r > 0)) return null
  const record = recordKindsOf(set, base, formula)
  const est = !base.assisted && w > 0 ? estimate1RM(w, oneRmRepsOf(set, r), formula, set.rir ?? null) : null
  const pct = est != null && base.e1rm > 0 ? Math.round(est / base.e1rm * 100) : null
  const rec = repsRecordAt(base, w)
  const rr = recordReps(set, r)
  const moreReps = rec != null && rr <= rec ? rec + 1 - rr : null
  if (pct == null && moreReps == null && !record.length) return null
  return { pct, moreReps, record }
}

// The share of the 1RM one rep count is lifted at, by the formula: every formula here is the
// weight times a factor of the reps, so the weight for r reps is the 1RM over that factor.
export function repFactor(r, formula = DEFAULT_FORMULA) {
  const reps = Math.round(num(r))
  if (reps < 1) return null
  if (reps === 1) return 1
  if (formula === 'weighted') return weightedEstimate(1, reps)
  const fn = FORMULAS[formula] || FORMULAS[DEFAULT_FORMULA]
  const f = fn(1, reps)
  return Number.isFinite(f) && f > 0 ? f : null
}

/**
 * The rep-record table of an exercise (history sheet): for 1 to REP_CAP reps, the heaviest weight
 * done for at least that many reps, with its date, and what the best estimated 1RM says is
 * possible for that many. `[{ r, best: { w, r, d } | null, possible: number | null }]`; empty for
 * an exercise with no loaded rep work. On an assistance machine "best" is the least help and
 * nothing is "possible" (it has no 1RM).
 */
export function repRecordTable(S, exId, { as = 'as', formula = DEFAULT_FORMULA, max = REP_CAP } = {}) {
  const assisted = isAssisted(exId)
  const sets = []
  for (const w of S?.workouts || []) {
    for (const en of w?.entries || []) {
      if (en?.id !== exId) continue
      for (const s of doneSets(en, as)) if (s.w > 0) sets.push({ ...s, d: w.d, t: workoutAt(w) })
    }
  }
  if (!sets.length) return []
  const e1rm = assisted ? 0 : (best1RM(S, exId, formula, as)?.est || 0)
  const rows = []
  for (let r = 1; r <= max; r++) {
    let best = null
    for (const s of sets) {
      if (s.rr < r) continue
      const better = !best || (assisted ? s.w < best.w : s.w > best.w) || (s.w === best.w && s.t < best.t)
      if (better) best = s
    }
    const f = e1rm > 0 ? repFactor(r, formula) : null
    const possible = f ? Math.round(e1rm / f * 2) / 2 : null
    rows.push({ r, best: best && { w: best.w, r: best.rr, d: best.d }, possible })
  }
  return rows
}

/**
 * The rep records of an exercise's band setups (band setups PR 5), for the history sheet: per
 * setup key, the most record reps (partials never) and the day they were first done, newest-used
 * setup first: `[{ key, label, r, d }]`, empty without band sets. Each side of a per-side row
 * counts on its own key. `S` is the STORED state (Global Constraints): a key is the one the set was
 * logged with, so its added weight is in the profile's unit, and its gear is named from
 * `S.bandGear`; the order of `S.workouts` does not matter.
 */
export function setupRecordTable(S, exId, { bands = knownBands() } = {}) {
  const gear = bandGearOf(S)
  const rows = new Map()
  for (const w of S?.workouts || []) {
    const at0 = workoutAt(w)
    const t0 = Number.isFinite(at0) ? at0 : -Infinity
    for (const en of w?.entries || []) {
      if (en?.id !== exId) continue
      for (const x of doneSides(en)) {
        const key = setupKey(x.row, en, { side: x.side })
        if (!key) continue
        const rr = pointOf(x.s).rr
        const was = rows.get(key)
        if (!was) { rows.set(key, { key, label: setupLabel(x.row, bands, gear), r: rr, d: w.d, bt: t0, t: t0 }); continue }
        // The best and the earliest day it was reached; a tie keeps the earlier day.
        if (rr > was.r || (rr === was.r && t0 < was.bt)) Object.assign(was, { r: rr, d: w.d, bt: t0 })
        // The label of the newest set at the key.
        if (t0 > was.t) Object.assign(was, { t: t0, label: setupLabel(x.row, bands, gear) })
      }
    }
  }
  return [...rows.values()].sort((a, b) => b.t - a.t).map(({ key, label, r, d }) => ({ key, label, r, d }))
}

/** The words of the line before a set (lib/set-records.js recordHint), or null. */
export function recordHintText(hint) {
  if (!hint) return null
  const parts = []
  if (hint.record.includes('weight')) parts.push(t('Heavier than ever. No pressure.'))
  else if (hint.record.includes('reps')) parts.push(t('These reps would be a record'))
  else if (hint.moreReps != null) parts.push(tn('{0} more rep for a record at this weight', '{0} more reps for a record at this weight', hint.moreReps))
  if (hint.pct != null) parts.push(hint.pct > 100 ? t('Beats your best e1RM') : t('{0}% of your best e1RM', hint.pct))
  return parts.length ? parts.join(' · ') : null
}
