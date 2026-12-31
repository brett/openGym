// A set's band setup beyond which bands (lib/bands.js): how many of each band, and whether the
// bands are doubled (HarambeFit's model, band setups design PR 2). Both live in the set's `rig`,
// an optional object beside `bands`:
//
//   rig.n    { [bandId]: 2..4 }, only for a band used more than once; missing means one of each
//   rig.dbl  true when doubled; missing means singled
//   rig.bar, rig.plat, rig.rope   a gear id (lib/band-gear.ts, S.bandGear; band setups PR 6)
//   rig.sp, rig.wd                spacers and wedges, 1 to 20; missing means 0
//
// `bands` keeps its exact meaning (distinct ids, at most four), so an older app reads the right
// bands at one of each. A count for an id not in `bands` is ignored: an older app that unpicks a
// band leaves its count behind harmlessly. Writers spread the rig they read and change only their
// own keys, deleting a key rather than writing false or 1, so keys a later version adds (gear,
// spacers) survive this one's edits. Limits: four distinct bands (unchanged), four of one band,
// eight in all.
import { t } from './i18n-core.ts'
import { setBandsOf, MAX_SET_BANDS } from './bands.js'
import { isWarmupRow } from './workout-model.ts'
import type { SetRow } from '../types/model.ts'

export const MAX_BAND_COUNT = 4
export const MAX_SETUP_BANDS = 8

export interface SetRig {
  n?: Record<string, number>
  dbl?: true
  [key: string]: unknown
}
export interface BandCount { id: string; count: number }
export interface Band { id: string; name: string; color?: string; [key: string]: unknown }

const isMap = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** The set's rig as stored, or null without one. */
export const rigOf = (set: unknown): SetRig | null => (isMap(set) && isMap(set.rig) ? set.rig as SetRig : null)

/** Whether the set's bands are doubled. A `dbl` left on a set without bands means nothing. */
export const isDoubled = (set: unknown): boolean => rigOf(set)?.dbl === true && setBandsOf(set).length > 0

/**
 * Each band of the set with how many of it, in the order picked. A count out of 2..4 reads as one;
 * past eight bands in all, later bands are cut back (never below one), so a file written by hand
 * cannot make a setup the editor could not.
 */
export function setBandCounts(set: unknown): BandCount[] {
  const ids: string[] = setBandsOf(set)
  const n = rigOf(set)?.n
  const counts = isMap(n) ? n : {}
  let left = MAX_SETUP_BANDS
  return ids.map((id, i) => {
    const raw = Object.hasOwn(counts, id) ? Number(counts[id]) : 1
    const want = Number.isInteger(raw) && raw >= 2 && raw <= MAX_BAND_COUNT ? raw : 1
    const count = Math.max(1, Math.min(want, left - (ids.length - i - 1)))
    left -= count
    return { id, count }
  })
}

/** How many bands the set has in all, counts included. */
export const setBandTotal = (set: unknown): number => setBandCounts(set).reduce((a, b) => a + b.count, 0)

/** The count of one band on the set, 0 when it is not picked. */
export const bandCountOf = (set: unknown, id: string): number => setBandCounts(set).find(b => b.id === id)?.count || 0

/** The set with exactly these bands and counts, the rest of its rig kept. Never mutates. */
export function withBandCounts<T extends SetRow>(set: T, counts: BandCount[]): T {
  const out: SetRow = { ...(isMap(set) ? set : {}) }
  const ids: string[] = []
  const n: Record<string, number> = {}
  let total = 0
  for (const { id, count } of counts) {
    if (total >= MAX_SETUP_BANDS) break
    if (ids.includes(id) || ids.length >= MAX_SET_BANDS || typeof id !== 'string') continue
    const c = Math.max(1, Math.min(MAX_BAND_COUNT, Math.floor(Number(count) || 1), MAX_SETUP_BANDS - total))
    ids.push(id)
    total += c
    if (c > 1) n[id] = c
  }
  const clean = setBandsOf({ bands: ids })
  if (clean.length) out.bands = clean
  else delete out.bands
  const rig: SetRig = { ...(rigOf(set) || {}) }
  for (const id of Object.keys(n)) if (!clean.includes(id)) delete n[id]
  if (Object.keys(n).length) rig.n = n
  else delete rig.n
  // Doubling is of the bands: the last one unpicked takes it with it.
  if (!clean.length) delete rig.dbl
  return withRig(out, rig) as T
}

function withRig(set: SetRow, rig: SetRig): SetRow {
  if (Object.keys(rig).length) set.rig = rig
  else delete set.rig
  return set
}

/**
 * Whether a tap on band `id` does something: a picked band always (the tap takes it off), an
 * unpicked one while there are fewer than four bands and eight in all. The sheet never makes a
 * count past one; an older setup's count only lowers the room left for another band.
 */
export const canAddBand = (set: unknown, id: string): boolean => bandRefusal(set, id) === null

/**
 * The limit that refuses a tap on band `id` (canAddBand), so the sheet can name it: 'bands' at
 * MAX_SET_BANDS bands, 'total' at MAX_SETUP_BANDS in all counting counts, null when the tap does
 * something. Four bands is named first when both apply. MAX_BAND_COUNT never refuses a tap: the
 * sheet makes no count past one.
 */
export function bandRefusal(set: unknown, id: string): 'bands' | 'total' | null {
  const counts = setBandCounts(set)
  if (counts.some(b => b.id === id)) return null
  if (counts.length >= MAX_SET_BANDS) return 'bands'
  return counts.reduce((a, b) => a + b.count, 0) >= MAX_SETUP_BANDS ? 'total' : null
}

/** The set with band `id` picked, one of it; the set as it was when it is picked already or does not fit. */
export function addSetBand<T extends SetRow>(set: T, id: string): T {
  const counts = setBandCounts(set)
  if (counts.some(b => b.id === id) || !canAddBand(set, id)) return set
  return withBandCounts(set, [...counts, { id, count: 1 }])
}

/** The set without band `id`, whatever its count; the set as it was when it is not picked. */
export function removeSetBand<T extends SetRow>(set: T, id: string): T {
  const counts = setBandCounts(set)
  if (!counts.some(b => b.id === id)) return set
  return withBandCounts(set, counts.filter(b => b.id !== id))
}

/** A tap on band `id`'s tile: a picked band comes off, an unpicked one goes on when it fits. */
export function tapSetBand<T extends SetRow>(set: T, id: string): T {
  return setBandCounts(set).some(b => b.id === id) ? removeSetBand(set, id) : addSetBand(set, id)
}

/** The set singled or doubled; singled takes the key away. A set without bands cannot be doubled. */
export function withDoubled<T extends SetRow>(set: T, on: boolean): T {
  if (on && !setBandsOf(set).length) return set
  const out: SetRow = { ...(isMap(set) ? set : {}) }
  const rig: SetRig = { ...(rigOf(set) || {}) }
  if (on) rig.dbl = true
  else delete rig.dbl
  return withRig(out, rig) as T
}

/**
 * `set` with the setup of `from`: its bands and its rig (keys a later version added included,
 * since they belong to that setup), except the band counts: a band is in a set once, so the copy
 * never carries an old `rig.n` above one. `from` is not changed. Nothing else of `set` changes.
 */
export function withSetupOf<T extends SetRow>(set: T, from: unknown): T {
  const out: SetRow = { ...(isMap(set) ? set : {}) }
  const ids = setBandsOf(from)
  if (ids.length) out.bands = ids
  else delete out.bands
  const rig = rigOf(from)
  const copy: SetRig = rig ? structuredClone(rig) : {}
  delete copy.n
  if (Object.keys(copy).length) out.rig = copy
  else delete out.rig
  return out as T
}

// Gear on a set (band setups PR 6): which bar, platform and rope, and how many spacers and wedges.
// The profile's lists are lib/band-gear.ts; these read and write the set only. An id is any
// non-empty string, as the setup fingerprint reads it (lib/band-fingerprint.ts setupKey).
export const GEAR_RIG_KEYS = ['bar', 'plat', 'rope', 'sp', 'wd'] as const
export const SP_WD_MAX = 20
const gearId = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined)
const gearCount = (v: unknown): number => { const n = Number(v); return v != null && v !== '' && Number.isInteger(n) && n >= 1 && n <= SP_WD_MAX ? n : 0 }

export interface RigGear { bar?: string; plat?: string; rope?: string; sp: number; wd: number }

/** The set's gear as stored; what is not a gear id or a count of 1 to 20 reads as absent (0). */
export function rigGearOf(set: unknown): RigGear {
  const rig = rigOf(set) || {}
  const out: RigGear = { sp: gearCount(rig.sp), wd: gearCount(rig.wd) }
  for (const k of ['bar', 'plat', 'rope'] as const) { const id = gearId(rig[k]); if (id) out[k] = id }
  return out
}

/**
 * Whether the set names any gear: a bar, platform or rope, or spacers or wedges (1 to 20). Bands,
 * their counts and doubling are not gear. (Band setups PR 5's, moved here in PR 6.)
 */
export function hasGear(set: unknown): boolean {
  const g = rigGearOf(set)
  return !!(g.bar || g.plat || g.rope || g.sp || g.wd)
}

/**
 * Whether a set has a setup at all: bands, or gear (a bar on its own). A rig with only `dbl` or a
 * stale `n` is none. The setup fingerprint's (band setups PR 5), here so copy-down can use it;
 * lib/band-fingerprint.ts re-exports it.
 */
export const hasSetup = (set: unknown): boolean => setBandCounts(set).length > 0 || hasGear(set)

/**
 * The set with these gear keys changed; null, '', 0 or an invalid value takes a key away. The rest
 * of the rig (counts, doubling, keys a later version adds) is kept. Never mutates.
 */
export function withRigGear<T extends SetRow>(set: T, patch: Partial<Record<'bar' | 'plat' | 'rope', string | null>> & { sp?: number | null; wd?: number | null }): T {
  const out: SetRow = { ...(isMap(set) ? set : {}) }
  const rig: SetRig = { ...(rigOf(set) || {}) }
  for (const k of ['bar', 'plat', 'rope'] as const) {
    if (!(k in patch)) continue
    const id = gearId(patch[k])
    if (id) rig[k] = id
    else delete rig[k]
  }
  for (const k of ['sp', 'wd'] as const) {
    if (!(k in patch)) continue
    const n = gearCount(patch[k])
    if (n) rig[k] = n
    else delete rig[k]
  }
  return withRig(out, rig) as T
}

/**
 * A plan slot's starting rig (band setups PR 6): doubling, only with bands, and the gear keys. No
 * counts (a planned band is one) and no other keys. Null when nothing is left.
 *
 * Unlike a set's, a slot's bar, platform and rope have three states: a gear id; `false`, None
 * picked (no bar, whatever the profile's default); and missing, the profile's default
 * (lib/band-gear.ts slotSetup). `false` never reaches a set: a session starts from slotSetup, and
 * every set reader (rigGearOf, the setup key) takes anything but an id as none. An older app
 * keeps the slot's `rig` whole (it is a slot key it does not know), so `false` survives it.
 */
export function cleanSlotRig(rig: unknown, hasBands: boolean): SetRig | null {
  if (!isMap(rig)) return null
  const g = rigGearOf({ rig })
  const out: SetRig = {}
  if (hasBands && rig.dbl === true) out.dbl = true
  for (const k of ['bar', 'plat', 'rope'] as const) {
    if (g[k]) out[k] = g[k]
    else if (rig[k] === false) out[k] = false
  }
  if (g.sp) out.sp = g.sp
  if (g.wd) out.wd = g.wd
  return Object.keys(out).length ? out : null
}

/**
 * A slot's rig with these gear keys changed, as the slot editor and the MCP set them: an id is
 * that entry, null or '' is None (`false`, so the profile's default does not come back); spacers
 * and wedges as withRigGear. The rest of the rig is kept. Never mutates.
 */
export function withSlotGear(rig: unknown, patch: Partial<Record<'bar' | 'plat' | 'rope', string | null>> & { sp?: number | null; wd?: number | null }): SetRig {
  const out: SetRig = { ...(isMap(rig) ? rig : {}) }
  for (const k of ['bar', 'plat', 'rope'] as const) {
    if (!(k in patch)) continue
    out[k] = gearId(patch[k]) || false
  }
  for (const k of ['sp', 'wd'] as const) {
    if (!(k in patch)) continue
    const n = gearCount(patch[k])
    if (n) out[k] = n
    else delete out[k]
  }
  return out
}

/** Whether a row is still to do: neither it nor either of its sides has been ticked. */
const open = (s: SetRow | null | undefined): boolean => !!s && !s.done && !s.sides?.L?.done && !s.sides?.R?.done

/** How far a copy reaches: `done` while a past workout is edited, where every row is done. */
type Reach = { done?: boolean }
// A row a copy can reach: a work row still open, or any work row while a past workout is edited
// (Brett, 2026-12-30: "yes, copy down when editing past workouts").
const reachable = (s: SetRow | null | undefined, { done = false }: Reach = {}): boolean => !!s && !isWarmupRow(s) && (done || open(s))

/**
 * Whether the band sheet edits a saved workout (active.editingWorkoutId), where copy-down and
 * Apply reach done rows too. A backfilled session is a live one here: it keeps open rows only.
 */
export const editingDone = (S: { active?: { editingWorkoutId?: unknown } | null } | null | undefined): boolean => !!S?.active?.editingWorkoutId

/**
 * The rows after row `i` that "Apply to the remaining sets" changes: later work sets not done
 * yet, or every later work set with `{ done: true }` (a past workout edited). Warm-ups keep their own bands, and a warm-up's setup or a set without bands or gear is copied to
 * nothing (none), so the button never overwrites the work sets or clears their bands with an
 * empty setup. A gear-only setup (a bar on its own, band setups PR 6) is copied, bands cleared.
 */
export function remainingSetIndexes(sets: SetRow[] | null | undefined, i: number, opts: Reach = {}): number[] {
  const list = Array.isArray(sets) ? sets : []
  const out: number[] = []
  if (!list[i] || isWarmupRow(list[i]) || !hasSetup(list[i])) return out
  for (let j = i + 1; j < list.length; j++) if (reachable(list[j], opts)) out.push(j)
  return out
}

/** `sets` with row `i`'s setup copied to every remaining set (remainingSetIndexes). Never mutates. */
export function applySetupToRemaining(sets: SetRow[], i: number, opts: Reach = {}): SetRow[] {
  const from = sets[i]
  const to = new Set(remainingSetIndexes(sets, i, opts))
  return sets.map((s, j) => (to.has(j) ? withSetupOf(s, from) : s))
}

// Copy-down (band setups design PR 4, HarambeFit's "autofill lower sets"): a change made in the band
// sheet goes to the later work rows still open (any later work row while a past workout is edited,
// band setups PR 5) whose setup was the same as the edited row's old
// one. No edited flags: rows that differed keep theirs, so last session's per-set differences
// survive, and a row after a differing one still follows when it matches.

/** A value as one string whatever the order of its keys (an undefined key counts as absent). */
const stable = (v: unknown): string => {
  if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']'
  if (isMap(v)) return '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}'
  return v === undefined ? 'null' : JSON.stringify(v)
}

/** A setup's rig keys other than the counts and the doubling (gear, from PR 6), as one string. */
function otherRig(set: unknown): string {
  const { n: _n, dbl: _d, ...rest } = rigOf(set) || ({} as SetRig)
  return stable(rest)
}

/**
 * Whether two sets have the same setup for copy-down: the same bands as a set (order aside), the
 * same doubling and the same other rig keys. Counts and added weight do not count, so a source
 * holding an old 2× keeps the followers that were written one each.
 */
export function sameSetup(a: unknown, b: unknown): boolean {
  const x: string[] = [...setBandsOf(a)].sort()
  const y: string[] = [...setBandsOf(b)].sort()
  if (x.length !== y.length || x.some((id, k) => id !== y[k])) return false
  return isDoubled(a) === isDoubled(b) && otherRig(a) === otherRig(b)
}

/** Whether copy-down is on: S.setupCopyDown, a plain setting; a profile that never chose reads as on. */
export const copyDownOn = (S: { setupCopyDown?: unknown } | null | undefined): boolean => S?.setupCopyDown !== false

/**
 * The rows that follow row `i` when its setup changes from `old` (its setup now, by default): the
 * later work rows still open (done ones too with `{ done: true }`, a past workout edited) whose
 * setup is the same as `old`. None from a warm-up.
 */
export function setupFollowers(sets: SetRow[] | null | undefined, i: number, old: unknown = sets?.[i], opts: Reach = {}): number[] {
  const list = Array.isArray(sets) ? sets : []
  const out: number[] = []
  if (!list[i] || isWarmupRow(list[i])) return out
  for (let j = i + 1; j < list.length; j++) if (reachable(list[j], opts) && sameSetup(list[j], old)) out.push(j)
  return out
}

/**
 * `sets` with row `i` replaced by `next`, and `next`'s setup copied (withSetupOf: each band once)
 * to the rows that had row `i`'s old setup (setupFollowers). A row left with no bands and no gear
 * copies nothing, as Apply to the remaining sets refuses an empty source, and neither does an
 * edit that took row `i`'s last band off (it would clear the bands below), gear or not. A
 * gear-only setup (band setups PR 6) copies. `opts` as setupFollowers.
 * Never mutates.
 */
export function withCopyDown(sets: SetRow[], i: number, next: SetRow, opts: Reach = {}): SetRow[] {
  const out = sets.slice()
  out[i] = next
  // Nothing to copy from an empty setup, nor from an edit that took the last band off (it would
  // clear the bands below); gear without bands (a bar on its own, band setups PR 6) copies.
  if (!hasSetup(next) || (setBandsOf(sets[i]).length && !setBandsOf(next).length)) return out
  const to = new Set(setupFollowers(out, i, sets[i], opts))
  return out.map((s, j) => (to.has(j) ? withSetupOf(s, next) : s))
}

/** The number row `j` shows in the list: warm-ups and work sets each counted from 1. */
export const setNumberOf = (sets: SetRow[], j: number): number =>
  sets.slice(0, j + 1).filter(x => isWarmupRow(x) === isWarmupRow(sets[j])).length

/** The kit a band belongs to (bandSpecs[id].kit, band setups PR 1), '' for none. */
export function bandKitOf(S: { bandSpecs?: unknown } | null | undefined, id: string): string {
  const specs = isMap(S?.bandSpecs) ? S!.bandSpecs as Record<string, unknown> : null
  const spec = specs && Object.hasOwn(specs, id) ? specs[id] : null
  return isMap(spec) && typeof spec.kit === 'string' ? spec.kit.trim().slice(0, 24) : ''
}

/**
 * Whether two kit names are one kit. A kit is typed by hand, so case and spacing do not count:
 * "harambe 38in" typed on one band and "Harambe 38in" on another would otherwise split the
 * ladder and the sheet's tabs in two with no warning (review P3-6).
 */
export const kitKey = (kit: unknown): string => String(kit ?? '').trim().replace(/\s+/g, ' ').toLowerCase()
export const sameKit = (a: unknown, b: unknown): boolean => kitKey(a) === kitKey(b)

/** The distinct kits of `bands`, in list order, each spelled as its first band has it; empty when no band has one. */
export function bandKits(S: { bandSpecs?: unknown } | null | undefined, bands: Band[]): string[] {
  const out: string[] = []
  for (const b of bands) {
    const k = bandKitOf(S, b.id)
    if (k && !out.some(o => sameKit(o, k))) out.push(k)
  }
  return out
}

// A trailing loop size, as kits name their bands ("X3 Black 41 in", "Hv Green 38\"").
const SIZE_TAIL = /\s*\d+(?:[.,]\d+)?\s*(?:in(?:ch(?:es)?)?|"|″|”|cm)\.?$/i

/**
 * The bands' names short enough for the setup chip: the kit's name in front ("X3 White" in kit
 * "x3"), and a loop size at the end, taken off. Without kits, a first word every band of the set
 * shares ("X3 White + X3 Black") goes too. A name that would be left empty stays whole.
 */
export function shortBandNames(ids: string[], list: Band[], S?: { bandSpecs?: unknown } | null): string[] {
  const m = new Map(list.map(b => [b.id, b]))
  const full = ids.map(id => m.get(id)?.name || t('band'))
  const keep = (orig: string, next: string) => (next.trim() ? next.trim() : orig)
  let out = full.map((name, k) => {
    const kit = bandKitOf(S, ids[k] || '').toLowerCase()
    return kit && name.toLowerCase().startsWith(kit + ' ') ? keep(name, name.slice(kit.length)) : name
  })
  const word = (x: string): string => x.split(/\s+/)[0] || ''
  const lead = word(out[0] || '').toLowerCase()
  if (out.length > 1 && out.every(x => x.split(/\s+/).length > 1 && word(x).toLowerCase() === lead)) {
    out = out.map(x => keep(x, x.slice(word(x).length)))
  }
  return out.map(x => keep(x, x.replace(SIZE_TAIL, '')))
}

/**
 * A setup in words, for a history line or a summary: "Red + 2× Yellow · doubled". A band since
 * deleted reads "band", as bandText says it.
 */
export function setupText(set: unknown, list: Band[]): string {
  const m = new Map(list.map(b => [b.id, b]))
  const names = setBandCounts(set).map(({ id, count }) => (count > 1 ? `${count}× ` : '') + (m.get(id)?.name || t('band'))).join(' + ')
  if (!isDoubled(set)) return names
  return names ? names + ' · ' + t('doubled') : t('doubled')
}

/**
 * Band names from a description (MCP log_workout, routine slots): each name or id once per band,
 * repeated for a count, ["Red", "Red", "Yellow"] being two reds and a yellow. Returns the counts,
 * or the problem: an unknown name (with its index), or a limit passed.
 */
export function countsFromNames(names: unknown[], list: Band[]): { counts: BandCount[]; unknown: number[]; problem?: string } {
  const counts: BandCount[] = []
  const unknown: number[] = []
  names.forEach((want, k) => {
    const key = String(want ?? '').trim().toLowerCase()
    const hit = list.find(b => b.id.toLowerCase() === key) || list.find(b => b.name.toLowerCase() === key)
    if (!hit) { unknown.push(k); return }
    const have = counts.find(c => c.id === hit.id)
    if (have) have.count++
    else counts.push({ id: hit.id, count: 1 })
  })
  if (unknown.length) return { counts, unknown }
  if (counts.length > MAX_SET_BANDS) return { counts, unknown, problem: `at most ${MAX_SET_BANDS} different bands on one set` }
  if (counts.some(c => c.count > MAX_BAND_COUNT)) return { counts, unknown, problem: `at most ${MAX_BAND_COUNT} of one band on one set` }
  if (counts.reduce((a, c) => a + c.count, 0) > MAX_SETUP_BANDS) return { counts, unknown, problem: `at most ${MAX_SETUP_BANDS} bands in all on one set` }
  return { counts, unknown }
}
