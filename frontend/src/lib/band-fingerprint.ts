// The setup fingerprint (band setups PR 5): the key for "the same setup" of a set, per exercise.
// `1|b:<id>x<count>,...|<D or S>|<bar or ->|<plat or ->|<rope or ->[|sp<n>][|wd<n>][|A][|w<weight>]`.
// Ids, not names, so a rename keeps the setup; the leading `1|` versions the shape, and readers
// compute keys from sets, so no stored key is ever rewritten. Also the recorded force (`force`) a
// set may carry from elsewhere (HarambeFit), which counts as a load only while its `fp` is the
// set's key without `w`.
import { setBandCounts, isDoubled, rigOf, setupText } from './band-setup.ts'
import { effectiveAssist, setBandLoad, knownBands, KG_PER_LB } from './bands.js'
import type { Band } from './band-setup.ts'

export const FP_VERSION = '1'
const GEAR = ['bar', 'plat', 'rope'] as const
type Rig = Record<string, unknown>
const rig = (set: unknown): Rig => (rigOf(set) || {}) as Rig
const gear = (r: Rig, k: string): string => (typeof r[k] === 'string' ? (r[k] as string).trim() : '')
const small = (v: unknown): number => { const n = Number(v); return Number.isInteger(n) && n >= 1 && n <= 20 ? n : 0 }
// A gear id in the key, escaped so `|` or `,` cannot forge another key, and a gear id that is
// itself "-" cannot read as no gear (encodeURIComponent keeps hyphens).
const gearPart = (id: string): string => (id ? (id === '-' ? '%2D' : encodeURIComponent(id)) : '-')
const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

/**
 * Whether a set has gear: a bar, platform or rope, or spacers or wedges (1 to 20). Bands, their
 * counts and doubling are not gear. The CSV export reads it to leave out a force recorded with
 * gear while the file has no gear columns; PR 6 adds them and drops that guard.
 */
export function hasGear(set: unknown): boolean {
  const r = rig(set)
  return GEAR.some(k => gear(r, k)) || small(r.sp) > 0 || small(r.wd) > 0
}

/** Whether a set has a setup at all: bands, or gear. A `rig` with only `dbl` or `n` is none. */
export function hasSetup(set: unknown): boolean {
  return setBandCounts(set).length > 0 || hasGear(set)
}

/**
 * The set's setup key on `entry` (its assistance decides `A`), or null without a setup. `side`
 * reads that side's own weight; `weight: false` leaves `w` out (a recorded force's `fp`).
 */
export function setupKey(set: unknown, entry: unknown, { side = null, weight = true }: { side?: 'L' | 'R' | null; weight?: boolean } = {}): string | null {
  if (!hasSetup(set)) return null
  const r = rig(set)
  const bands = [...setBandCounts(set)].sort(byId).map(c => `${encodeURIComponent(c.id)}x${c.count}`).join(',')
  const parts = [FP_VERSION, 'b:' + bands, isDoubled(set) ? 'D' : 'S', ...GEAR.map(k => gearPart(gear(r, k)))]
  if (small(r.sp)) parts.push('sp' + small(r.sp))
  if (small(r.wd)) parts.push('wd' + small(r.wd))
  if (effectiveAssist(entry)) parts.push('A')
  if (weight) {
    const src = (side ? (set as { sides?: Record<string, { w?: unknown }> }).sides?.[side] : set) as { w?: unknown } | undefined
    const w = Number(src?.w) || 0
    if (w > 0) parts.push('w' + String(Math.round(w * 10000) / 10000))
  }
  return parts.join('|')
}

/** The setup in words, as the chip says it; gear by id until gear has names (PR 6). */
export function setupLabel(set: unknown, list: Band[] = knownBands()): string {
  const r = rig(set)
  const words = [setupText(set, list), ...GEAR.map(k => gear(r, k))].filter(Boolean)
  return words.join(' · ')
}

/** A set's recorded force, kg, and whether it belongs to the set's setup as it is now. */
export function recordedForce(set: unknown, entry: unknown): { lo: number; hi: number; src: string | null; gen?: unknown; current: boolean } | null {
  const f = (set as { force?: unknown } | null)?.force
  if (!f || typeof f !== 'object' || Array.isArray(f)) return null
  const o = f as Record<string, unknown>
  const lo = Number(o.lo), hi = Number(o.hi)
  if (!(lo > 0) || !(hi >= lo) || !Number.isFinite(hi)) return null
  const src = o.src === 'harambefit' || o.src === 'geometry' ? o.src : null
  const current = typeof o.fp === 'string' && o.fp === setupKey(set, entry, { weight: false })
  return { lo, hi, src, ...(o.gen != null ? { gen: o.gen } : {}), current }
}

/** The set's band load in `unit`: its derived range's midpoint, else a current recorded force's. */
export function setupLoad(set: unknown, entry: unknown, unit = 'kg', list: Band[] = knownBands()): number | null {
  const band = setBandLoad(set, unit, list)
  if (band != null) return band
  const f = recordedForce(set, entry)
  if (!f?.current) return null
  const kg = Math.round((f.lo + f.hi) / 2 * 1000) / 1000
  return unit === 'lb' ? Math.round(kg / KG_PER_LB * 100) / 100 : kg
}
