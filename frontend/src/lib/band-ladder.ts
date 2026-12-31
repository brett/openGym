// The mid-force ladder (band setups design PR 3, HarambeFit's "next heavier band"): every
// combination of the lifter's bands, one to four bands, one of each, ranked by the midpoint of its
// range, for the setup sheet's lighter/heavier stepper and for progression. It replaces
// lib/bands.js nextBandsUp wherever every band of the setup has a value.
//
//   1. The bands that have a range (lib/bands.js bandRangeOf; [kg, kg] counts) in the set's kit
//      (bandSpecs[id].kit; no kit is one kit). A band of the set without one disables the stepper.
//   2. Every subset of one to four of them, one of each: 793 for a kit of 12 bands, at most 12,950
//      for one of openGym's 24.
//   3. Singled and doubled apart: a subset's midpoint is (Σ lo + Σ hi) / 2, times two when doubled,
//      rounded to 0.001 kg. No bar: it is the same on every step.
//   4. Equal midpoints keep the simplest subset, the least 10 × total count + distinct bands, then
//      the smallest sorted id list. The sorted ids only break that tie: an entry's bands stay in
//      the profile's order, lightest first, as the set, the chip and the CSV then show them.
//   5. Next heavier is the first entry above the set's own midpoint (counts and doubling
//      included); next lighter the last one below it, none from an empty setup.
//
// "Equal" is within LADDER_SAME_KG, not to the gram: each band's low and high are kept to 0.001 kg
// (a preset's pounds converted at 0.45359237), so HarambeFit's Black (100–200 lb) and Hv Green +
// White (80–160 + 20–40 lb), the same 150 lb, come out a gram apart (68.0385 and 68.039 kg) and
// both would show, one gram from each other. Ten grams is far below any real band's step and above
// the rounding of four bands doubled (at most 4 g each side).
import { setBandsOf, bandsOf, rangedBandsOf, bandRangeOf, setBandRange } from './bands.js'
import { isDoubled, bandKitOf, sameKit, withBandCounts } from './band-setup.ts'
import type { SetRow } from '../types/model.ts'

export const LADDER_MAX_BANDS = 4
export const LADDER_SAME_KG = 0.01

export interface LadderEntry {
  /** The subset's band ids, in the profile's band order. */
  ids: string[]
  /** Its midpoint in kg, rounded to 0.001, doubling included. */
  mid: number
  /** 10 × total count + distinct bands. */
  complexity: number
}
export interface Ladder { entries: LadderEntry[]; subsets: number }
interface RangedBand { id: string; name: string; range?: [number, number] | null; kg?: number; [key: string]: unknown }
interface Profile { bands?: unknown; bandSpecs?: unknown }

const round3 = (v: number): number => Math.round(v * 1000) / 1000
const cmpIds = (a: string[], b: string[]): number => {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (a[i]! !== b[i]!) return a[i]! < b[i]! ? -1 : 1
  }
  return a.length - b.length
}
// The spec's tie-break is the sorted id list; the entry keeps its ids in list order.
const sortedIds = new WeakMap<LadderEntry, string[]>()
const keyOf = (e: LadderEntry): string[] => {
  let k = sortedIds.get(e)
  if (!k) { k = e.ids.slice().sort(); sortedIds.set(e, k) }
  return k
}
const better = (a: LadderEntry, b: LadderEntry): boolean => a.complexity < b.complexity || (a.complexity === b.complexity && cmpIds(keyOf(a), keyOf(b)) < 0)

/**
 * The ladder of `bands` (each with a range, from lib/bands.js withBandRanges), singled or doubled:
 * one entry per distinct midpoint, lightest first, and how many subsets it was built from.
 */
export function buildLadder(bands: RangedBand[], doubled: boolean): Ladder {
  const usable = bands
    .map(b => ({ id: b.id, r: bandRangeOf(b) as [number, number] | null }))
    .filter((b): b is { id: string; r: [number, number] } => !!b.r)
  const k = doubled ? 2 : 1
  const all: LadderEntry[] = []
  const pick: number[] = []
  const walk = (from: number) => {
    if (pick.length) {
      let sum = 0
      for (const i of pick) sum += usable[i]!.r[0] + usable[i]!.r[1]
      all.push({ ids: pick.map(i => usable[i]!.id), mid: round3(sum / 2 * k), complexity: 11 * pick.length })
    }
    if (pick.length === LADDER_MAX_BANDS) return
    for (let i = from; i < usable.length; i++) { pick.push(i); walk(i + 1); pick.pop() }
  }
  walk(0)
  all.sort((a, b) => a.mid - b.mid || a.complexity - b.complexity || cmpIds(keyOf(a), keyOf(b)))
  // One entry per midpoint: a run within LADDER_SAME_KG of its first keeps its simplest.
  const entries: LadderEntry[] = []
  let anchor = -Infinity
  for (const e of all) {
    const last = entries[entries.length - 1]
    if (last && e.mid - anchor <= LADDER_SAME_KG) {
      if (better(e, last)) entries[entries.length - 1] = e
      continue
    }
    anchor = e.mid
    entries.push(e)
  }
  return { entries, subsets: all.length }
}

// Built ladders, by the bands, ranges and doubling they came from: a ladder is kept until a range,
// a kit or the band list changes, as HarambeFit keeps its own. A few, for both doublings of a kit
// or two.
const cache = new Map<string, Ladder>()
const CACHE_MAX = 8
function cachedLadder(bands: RangedBand[], doubled: boolean): Ladder {
  const key = (doubled ? 'D' : 'S') + JSON.stringify(bands.map(b => [b.id, bandRangeOf(b)]))
  const hit = cache.get(key)
  if (hit) return hit
  const built = buildLadder(bands, doubled)
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!)
  cache.set(key, built)
  return built
}

/**
 * The kit a set's ladder is built from: the kit of its first band that is still in the list, else (an empty setup) `fallback`
 * when given (the sheet's kit tab), else the kit of the lightest band that has a range (the first
 * of equal ones in list order), so the heavier step has somewhere to go. '' is the bands without a
 * kit, which are one kit of their own.
 */
export function ladderKitOf(S: Profile, set: unknown, fallback: string | null = null): string {
  const ids: string[] = setBandsOf(set)
  // A band deleted from the profile has no kit: the first one that is still there gives it.
  const known = new Set((bandsOf(S) as { id: string }[]).map(b => b.id))
  const first = ids.find(id => known.has(id))
  if (first) return bandKitOf(S, first)
  if (ids.length) return ''
  if (fallback != null) return fallback
  let light: { id: string; mid: number } | null = null
  for (const b of rangedBandsOf(S) as RangedBand[]) {
    const r = bandRangeOf(b) as [number, number] | null
    if (r && (!light || r[0] + r[1] < light.mid)) light = { id: b.id, mid: r[0] + r[1] }
  }
  return light ? bandKitOf(S, light.id) : ''
}

export interface LadderState {
  /**
   * Why the stepper is off: a band of the set has no range ('unranged') or is no longer in the
   * list ('deleted', its range unknown), else null.
   */
  off: 'unranged' | 'deleted' | null
  /** The first band of the set that turned it off, else null. */
  missing: string | null
  /**
   * Whether any band of the kit has a value. Without one (a profile that goes by list order and
   * never set values) the sheet shows no stepper at all rather than a note on every open.
   */
  valued: boolean
  lighter: LadderEntry | null
  heavier: LadderEntry | null
  /** The set's own midpoint in kg, 0 without bands. */
  mid: number
  kit: string
}

/**
 * Where set `set` stands on its ladder: the kit's bands with a range, at the set's own doubling.
 * `kit` overrides the kit (ladderKitOf) for an empty setup.
 */
export function ladderStateOf(S: Profile, set: unknown, kit: string | null = null): LadderState {
  const ranged = rangedBandsOf(S) as RangedBand[]
  const ids: string[] = setBandsOf(set)
  const k = ladderKitOf(S, set, kit)
  const inKit = ranged.filter(b => sameKit(bandKitOf(S, b.id), k))
  const valued = inKit.some(b => bandRangeOf(b))
  const none = { lighter: null, heavier: null, kit: k, valued }
  const range = ids.length ? setBandRange(set, ranged) as [number, number] | null : null
  if (ids.length && !range) {
    const byId = new Map(ranged.map(b => [b.id, b]))
    const missing = ids.find(id => !byId.has(id) || !bandRangeOf(byId.get(id))) ?? null
    return { off: missing && !byId.has(missing) ? 'deleted' : 'unranged', missing, mid: 0, ...none }
  }
  const mid = range ? round3((range[0] + range[1]) / 2) : 0
  const { entries } = cachedLadder(inKit, isDoubled(set))
  let lighter: LadderEntry | null = null, heavier: LadderEntry | null = null
  for (const e of entries) {
    if (e.mid < mid - LADDER_SAME_KG) lighter = e
    else if (e.mid > mid + LADDER_SAME_KG) { heavier = e; break }
  }
  return { off: null, missing: null, valued, mid, lighter: ids.length ? lighter : null, heavier, kit: k }
}

/** `set` with a ladder entry's bands, one of each, its doubling and the rest of its rig kept. */
export function withLadderEntry<T extends SetRow>(set: T, entry: LadderEntry): T {
  return withBandCounts(set, entry.ids.map(id => ({ id, count: 1 })))
}

/**
 * The next heavier setup for progression (lib/history/build-sets.ts), from the setup `cur`:
 *   1. every band of it has a range or kg: the ladder's next heavier entry at its own doubling,
 *      from the kit's bands that have values (its counts count in its midpoint);
 *   2. else lib/bands.js nextBandsUp on its distinct ids, which falls back to list order, so bands
 *      without values still climb (`fallback`). A counted setup climbs this way too (band setups
 *      PR 4, decision of 2026-12-25): the climbed row has each band once, as every setup the app
 *      writes now does.
 * Returns the ids and whether doubled, or null for no climb (the top of the ladder included).
 */
export function nextSetupUp(S: Profile, cur: unknown, fallback: (ids: string[]) => string[] | null): { ids: string[]; doubled: boolean } | null {
  const ids: string[] = setBandsOf(cur)
  if (!ids.length) return null
  const st = ladderStateOf(S, cur)
  if (!st.off) return st.heavier ? { ids: st.heavier.ids, doubled: isDoubled(cur) } : null
  const up = fallback(ids)
  return up ? { ids: up, doubled: isDoubled(cur) } : null
}
