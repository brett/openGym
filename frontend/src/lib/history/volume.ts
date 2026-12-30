// Volume and set counts: a session's tonnage (warm-ups, per-side rows, drops, dumbbells and body
// weight counted as the settings say), its day and duration, and how many sets are done.
import { isoOf } from '../format.ts'
import { modeForSet, isWarmupRow, completedVolumeOf, isSideSet } from '../workout-model.ts'
import { volumeFactor } from '../dumbbells.ts'
import { bodyLoadOf, bodyweightFor, countsBodyweight } from '../bw-load.js'
import { rangedBandsOf, effectiveAssist } from '../bands.js'
import { setupLoad } from '../band-fingerprint.ts'
import { bandGearOf, EMPTY_GEAR } from '../band-gear.ts'
import type { Band } from '../band-setup.ts'
import type { BandGear } from '../band-gear.ts'
import type { Entry, ISODate, State, Workout } from '../../types/model.ts'
import type { MaybeRow } from '../../types/training.ts'

type WorkoutLike = Partial<Workout> | null | undefined

// The lifter's bands, the unit the sets are in and the profile's gear (its bars' weights, band
// setups PR 6), for counting what a band setup adds (see workoutVolume).
export type BandCount = { list: unknown[]; unit?: string; gear?: BandGear }

export function workoutVolume(w: WorkoutLike, { warmups = false, bodyweight = 0, bands = null, partials = false }: { warmups?: boolean; bodyweight?: number; bands?: BandCount | null; partials?: boolean } = {}): number {
  let v = 0
  // Count each completed limb at its own load, including drops. A rest-pause side's r already
  // includes its bursts. Unchecked limbs and warm-ups contribute no volume.
  // Warm-ups are excluded here as everywhere else. The config sheet promises it in so many
  // words ("left out of volume, records and progression") and every other consumer already
  // does it; this line was the one that did not, which only stopped being harmless when a
  // routine started planning warm-ups by default. The number is written into the saved
  // workout, so an inflated one would stay wrong forever.
  // A per-side row's mirror is `w = max(L, R), r = L + R` (workout-model syncSideAggregate) —
  // right for a headline, wrong for a product: 14×10 left and 12.5×6 right is 215, not 14×16.
  // Each side is its own weight × reps, with its own drops and bursts.
  // A dumbbell entry logged per bell counts both bells (volumeFactor, lib/dumbbells.js); every
  // other entry, and every one saved before the setting existed, counts its weight once.
  // `bodyweight` (#794, lib/bw-load.js) is the session's body weight when the profile counts it:
  // a pull-up rep then moves that times the exercise's share plus the belt, an assisted one the
  // share less the machine's help (never below 0). Reps sets only; a hold has no tonnage.
  // `bands` (.cognative on Discord) counts a reps set's resistance bands when every one of them has
  // a range or a resistance set (lib/bands.js setBandLoad: the midpoint of the set's range, counts
  // and doubling included), else at a recorded force that belongs to the set's setup (band setups
  // PR 5, band-fingerprint.ts setupLoad): their load rides on every rep, once, never per
  // bell. When they help (bands.js effectiveAssist: the entry's own `assisted` or its plan's, true
  // or false, else a machine or a band assisted pull-up) the logged weight and the bands come off
  // the body weight when it is counted, and without it the bands count for nothing (help is not
  // lifted); a machine logged as not assisted adds them instead. A band with
  // no resistance leaves the set as it always was. The saved `vol` never passes it, like body weight.
  // The set's bar rides with its bands (band setups PR 6, band-gear.ts setSetupLoad), a bar alone
  // too, and on an assisted exercise it helps with them, as the whole setup does; a bar since
  // deleted leaves the set as it always was.
  ;(Array.isArray(w?.entries) ? w.entries : []).forEach(e => {
    const f = volumeFactor(e)
    const body = bodyweight > 0 ? bodyLoadOf(e?.id) : null
    const own = body ? bodyweight * (body.share as number) : 0
    // The entry's own switch wins over the catalogue's (band setups PR 5, effectiveAssist).
    const assist = effectiveAssist(e)
    const helped = !!bands && assist
    ;(Array.isArray(e?.sets) ? e.sets : []).forEach(s => {
      if (!warmups && isWarmupRow(s)) return
      const reps = modeForSet(s, e.target) === 'reps'
      const band = bands && reps ? Number(setupLoad(s, e, bands.unit, bands.list as Band[], bands.gear || EMPTY_GEAR)) || 0 : 0
      if (body && reps) {
        v += assist
          ? completedVolumeOf(withLoad(s, x => Math.max(0, own - x - band)), { partials })
          : completedVolumeOf(s, { partials }) * f + completedVolumeOf(withLoad(s, () => own + band), { partials })
      } else {
        v += completedVolumeOf(s, { partials }) * f
        if (band > 0 && !helped) v += completedVolumeOf(withLoad(s, () => band), { partials })
      }
    })
  })
  return v
}
// The same set with every load in it (the row, each side, each drop) mapped through `fn`.
const loadOf = (row: MaybeRow, fn: (w: number) => number): MaybeRow => {
  if (!row || typeof row !== 'object') return row
  const out = { ...row, w: fn(Number(row.w) || 0) }
  if (Array.isArray(row.drops)) out.drops = row.drops.map(d => ({ ...d, w: fn(Number(d?.w) || 0) }))
  return out
}
const withLoad = (s: MaybeRow, fn: (w: number) => number): MaybeRow => (isSideSet(s)
  ? { ...s, sides: { L: loadOf(s.sides.L, fn), R: loadOf(s.sides.R, fn) } }
  : loadOf(s, fn))
export { countsBodyweight }
// Settings → Units → "Count warm-ups in volume" (#719), off by default. The saved `vol` stays
// work sets only whatever it says, so the switch only changes what screens show and can be
// flipped back without rewriting a single workout.
export const countsWarmups = (S: State | null | undefined): boolean => S?.volumeWarmups === true
// Settings → Workout → "Partial reps" (lengthened partials): off / fold / open. Off is the
// default: no partials steppers, and partials left out of the volume screens show. 'fold' shows
// the steppers, counts them and lets a finished exercise fold as usual; 'open' does the same and
// keeps the last exercise open (no fold, no scroll on, no finish sheet) so a late addition is
// easy. Anything else reads as off. It does not depend on Effort per set: partials are a count
// beside the reps, not something an effort rating has to allow.
export type PartialsMode = 'off' | 'fold' | 'open'
export const PARTIALS_MODES: readonly PartialsMode[] = Object.freeze(['off', 'fold', 'open'] as const)
export const partialsModeOf = (S: Partial<State> | null | undefined): PartialsMode =>
  S?.partials === 'fold' || S?.partials === 'open' ? S.partials : 'off'
// Partials add load x partial reps x PARTIAL_REP_WEIGHT, half a rep (workout-model partialVolumeOf) to the volume screens
// show whenever the feature is on. The saved `vol` never includes them, so switching it off again
// loses nothing; the recovery map reads the rows' own partials either way.
export const countsPartials = (S: Partial<State> | null | undefined): boolean => partialsModeOf(S) !== 'off'
// What sessionVolume counts bands with: the profile's bands with their ranges (S.bandSpecs, band
// setups PR 1) in the profile's unit (sets are stored in it). Null without any bands, so a profile
// that never set one up counts exactly as before.
// Whenever there is a state, an empty list included: a set's current recorded force (band setups
// PR 5) counts even after the last profile band is deleted, as records still read it.
export function bandCountOf(S: State | null | undefined): BandCount | null {
  if (!S) return null
  return { list: rangedBandsOf(S), unit: S.unit === 'lb' ? 'lb' : 'kg', gear: bandGearOf(S) }
}
// The volume a screen shows for one session: counted from its sets, so units and the warm-up
// switch always apply. A legacy record without entries only has its cached number.
// With "Count body weight in bodyweight lifts" on (#794) the session's body weight goes in too,
// and a set's bands when every one of them has a resistance.
export function sessionVolume(w: WorkoutLike, S: State | null | undefined): number {
  if (Array.isArray(w?.entries)) {
    const bodyweight = countsBodyweight(S) ? bodyweightFor(w, S) : 0
    return Math.max(0, Number(workoutVolume(w, { warmups: countsWarmups(S), bodyweight, bands: bandCountOf(S), partials: countsPartials(S) })) || 0)
  }
  const v = Number(w?.vol)
  return Number.isFinite(v) ? Math.max(0, v) : 0
}
// Everything ever lifted, the Stats tile (Discord): each session counted the way it shows.
export const lifetimeVolume = (S: State | null | undefined): number => (Array.isArray(S?.workouts) ? S.workouts : []).reduce((n, w) => n + sessionVolume(w, S), 0)
// Finished sessions carry their canonical local calendar day in `d`. Keep it aligned with
// History/calendar readers, and use the local start timestamp only for older records whose date
// is missing or malformed. Invalid records stay out of the activity map.
const timestampOf = (value: unknown): number | null => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string' && value.trim()) {
    const n = Number(value)
    return Number.isFinite(n) ? n : null
  }
  return null
}
export function workoutDay(w: WorkoutLike): ISODate | null {
  const day = String(w?.d || '')
  if (/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    const date = new Date(day + 'T12:00:00')
    if (isoOf(date) === day) return day
  }
  const start = timestampOf(w?.start)
  if (start !== null) {
    const date = new Date(start)
    if (!Number.isNaN(date.getTime())) return isoOf(date)
  }
  return null
}

// Duration is derived from the completed session timestamps rather than a cached display value.
export function workoutDuration(w: WorkoutLike): number {
  const start = timestampOf(w?.start)
  const end = timestampOf(w?.end)
  return start !== null && end !== null ? Math.max(0, end - start) : 0
}

// A unilateral row counts as two toward the "x / y sets" progress — one per side — since each
// side is logged and ticked on its own (issue #60). Every other row counts as one.
export const setUnits = (s: MaybeRow): number => (isSideSet(s) ? 2 : 1)
// How many of a row's units are done: both sides independently for a per-side row, else 0/1.
export const doneUnits = (s: MaybeRow): number => (isSideSet(s) ? (s.sides.L.done ? 1 : 0) + (s.sides.R.done ? 1 : 0) : (s!.done ? 1 : 0))
// Total completion-units across a session's rows (both sides of every unilateral set counted).
export const setUnitsTotal = (entries: Partial<Entry>[] | null | undefined): number => (entries || []).reduce((n, e) => n + (e.sets || []).reduce((m, s) => m + setUnits(s), 0), 0)

export function setsDone(w: Workout): number {
  let n = 0
  w.entries.forEach(e => e.sets.forEach(s => { n += doneUnits(s) }))
  return n
}
export function setsDoneActive(A: Workout | null | undefined): number {
  let n = 0
  if (A) A.entries.forEach(e => e.sets.forEach(s => { n += doneUnits(s) }))
  return n
}
export const lastBW = (S: State): NonNullable<State['bodyweight']>[number] | null => (S.bodyweight!.length ? S.bodyweight![S.bodyweight!.length - 1]! : null)

/** Completed non-warm-up sets across a workout's entries, counted the way setsDone counts them —
 *  each side of a unilateral row on its own — so "22 sets · 19 work" never reads as three
 *  warm-ups on a workout that had none. */
export function workSetsDone(w: WorkoutLike): number {
  return (w?.entries || []).reduce(
    (n, e) => n + (e.sets || []).reduce((m, s) => m + (isWarmupRow(s) ? 0 : doneUnits(s)), 0), 0,
  )
}
