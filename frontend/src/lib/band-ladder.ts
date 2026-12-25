// The mid-force ladder (band setups design PR 3, HarambeFit's "next heavier band"): every
// combination of the lifter's bands, one to four bands, one of each, ranked by the midpoint of its
// range, for the setup sheet's lighter/heavier stepper and for progression. It replaces
// lib/bands.js nextBandsUp wherever every band of the setup has a value.
//
//   1. The bands that have a range (lib/bands.js bandRangeOf; [kg, kg] counts) in the set's kit
//      (bandSpecs[id].kit; no kit is one kit). A band of the set without one disables the stepper.
//   2. Every subset of one to four of them, one of each: at most 793 for openGym's 12 bands.
//   3. Singled and doubled apart: a subset's midpoint is (Σ lo + Σ hi) / 2, times two when doubled,
//      rounded to 0.001 kg. No bar: it is the same on every step.
//   4. Equal midpoints keep the simplest subset, the least 10 × total count + distinct bands, then
//      the smallest sorted id list.
//   5. Next heavier is the first entry above the set's own midpoint (counts and doubling
//      included); next lighter the last one below it, none from an empty setup.
//
// "Equal" is within LADDER_SAME_KG, not to the gram: each band's low and high are kept to 0.001 kg
// (a preset's pounds converted at 0.45359237), so HarambeFit's Black (100–200 lb) and Hv Green +
// White (80–160 + 20–40 lb), the same 150 lb, come out a gram apart (68.0385 and 68.039 kg) and
// both would show, one gram from each other. Ten grams is far below any real band's step and above
// the rounding of four bands doubled (at most 4 g each side).
import { setBandsOf, rangedBandsOf, bandRangeOf, setBandRange } from './bands.js'
import { setBandCounts, isDoubled, bandKitOf, withBandCounts } from './band-setup.ts'
import type { SetRow } from '../types/model.ts'

export const LADDER_MAX_BANDS = 4
export const LADDER_SAME_KG = 0.01

export interface LadderEntry {
  /** The subset's band ids, sorted. */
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
const better = (a: LadderEntry, b: LadderEntry): boolean => a.complexity < b.complexity || (a.complexity === b.complexity && cmpIds(a.ids, b.ids) < 0)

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
      all.push({ ids: pick.map(i => usable[i]!.id).sort(), mid: round3(sum / 2 * k), complexity: 11 * pick.length })
    }
    if (pick.length === LADDER_MAX_BANDS) return
    for (let i = from; i < usable.length; i++) { pick.push(i); walk(i + 1); pick.pop() }
  }
  walk(0)
  all.sort((a, b) => a.mid - b.mid || a.complexity - b.complexity || cmpIds(a.ids, b.ids))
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
 * The kit a set's ladder is built from: the kit of its first band, else (an empty setup) `fallback`
 * when given (the sheet's kit tab), else the kit of the list's lightest band. '' is the bands
 * without a kit, which are one kit of their own.
 */
export function ladderKitOf(S: Profile, set: unknown, fallback: string | null = null): string {
  const ids: string[] = setBandsOf(set)
  if (ids.length) return bandKitOf(S, ids[0]!)
  if (fallback != null) return fallback
  const first = (rangedBandsOf(S) as RangedBand[])[0]
  return first ? bandKitOf(S, first.id) : ''
}

export interface LadderState {
  /** Why the stepper is off: a band of the set has no range ('unranged'), else null. */
  off: 'unranged' | null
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
  const none = { lighter: null, heavier: null, kit: k }
  const range = ids.length ? setBandRange(set, ranged) as [number, number] | null : null
  if (ids.length && !range) return { off: 'unranged', mid: 0, ...none }
  const mid = range ? round3((range[0] + range[1]) / 2) : 0
  const { entries } = cachedLadder(ranged.filter(b => bandKitOf(S, b.id) === k), isDoubled(set))
  let lighter: LadderEntry | null = null, heavier: LadderEntry | null = null
  for (const e of entries) {
    if (e.mid < mid - LADDER_SAME_KG) lighter = e
    else if (e.mid > mid + LADDER_SAME_KG) { heavier = e; break }
  }
  return { off: null, mid, lighter: ids.length ? lighter : null, heavier, kit: k }
}

/** `set` with a ladder entry's bands, one of each, its doubling and the rest of its rig kept. */
export function withLadderEntry<T extends SetRow>(set: T, entry: LadderEntry): T {
  return withBandCounts(set, entry.ids.map(id => ({ id, count: 1 })))
}

/**
 * The next heavier setup for progression (lib/history/build-sets.ts), from the setup `cur`:
 *   1. every band of it has a range or kg: the ladder's next heavier entry at its own doubling,
 *      from the kit's bands that have values;
 *   2. else, no count above one: lib/bands.js nextBandsUp, which falls back to list order, so
 *      bands without values still climb (`fallback`);
 *   3. else no climb: nextBandsUp sees distinct ids only and could step down (two 10 kg bands to
 *      one 15 kg), and the setup sheet's stepper says why it is off.
 * Returns the ids and whether doubled, or null for no climb (the top of the ladder included).
 */
export function nextSetupUp(S: Profile, cur: unknown, fallback: (ids: string[]) => string[] | null): { ids: string[]; doubled: boolean } | null {
  const ids: string[] = setBandsOf(cur)
  if (!ids.length) return null
  const st = ladderStateOf(S, cur)
  if (!st.off) return st.heavier ? { ids: st.heavier.ids, doubled: isDoubled(cur) } : null
  if (setBandCounts(cur).some(c => c.count > 1)) return null
  const up = fallback(ids)
  return up ? { ids: up, doubled: isDoubled(cur) } : null
}
