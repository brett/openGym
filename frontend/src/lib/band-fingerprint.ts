// The setup fingerprint (band setups PR 5): the key for "the same setup" of a set, per exercise.
// `1|b:<id>x<count>,...|<D or S>|<bar or ->|<plat or ->|<rope or ->[|sp<n>][|wd<n>][|A][|w<weight>]`.
// Ids, not names, so a rename keeps the setup; the leading `1|` versions the shape, and readers
// compute keys from sets, so no stored key is ever rewritten. Also the recorded force (`force`) a
// set may carry from elsewhere (HarambeFit), which counts as a load only while its `fp` is the
// set's key without `w`.
import { setBandCounts, isDoubled, rigOf, rigGearOf, setupText, hasSetup } from './band-setup.ts'
import { effectiveAssist, knownBands, KG_PER_LB } from './bands.js'
import { setSetupLoad, knownGear } from './band-gear.ts'
import type { BandGear, GearKind } from './band-gear.ts'
import type { Band } from './band-setup.ts'
import { t } from './i18n-core.ts'
import { fmtNum } from './format.ts'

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

// hasSetup and hasGear moved to lib/band-setup.ts in band setups PR 6, so copy-down can use them
// without an import cycle; every importer of this module keeps them from here.
export { hasSetup, hasGear } from './band-setup.ts'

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

/**
 * The setup in words, as the chip says it, then its bar, platform and rope by name (band setups
 * PR 6), an entry since deleted by its id, then its spacers and wedges as the sheet's steppers say
 * them ("Spacers 2"), so two setups the key tells apart never share a label. The marks code passes
 * the gear of the stored state it reads (bandGearOf(H)); `knownGear()` is for screens only.
 */
export function setupLabel(set: unknown, list: Band[] = knownBands(), gear: BandGear = knownGear()): string {
  const g = rigGearOf(set)
  const name = (kind: GearKind, id?: string) => (id ? gear[kind].find(e => e.id === id)?.name || id : '')
  const count = (word: string, n: number) => (n ? `${t(word)} ${fmtNum(n)}` : '')
  return [setupText(set, list), name('bars', g.bar), name('platforms', g.plat), name('ropes', g.rope), count('Spacers', g.sp), count('Wedges', g.wd)].filter(Boolean).join(' · ')
}

/**
 * A set's recorded force, kg: `current` while it belongs to the set's setup as it is now,
 * `earlier` when its `fp` names another setup (the setup was edited since). A force without `fp`
 * (an import that could not bind it) is neither: shown only, never a load.
 */
export function recordedForce(set: unknown, entry: unknown): { lo: number; hi: number; src: string | null; gen?: unknown; current: boolean; earlier: boolean } | null {
  const f = (set as { force?: unknown } | null)?.force
  if (!f || typeof f !== 'object' || Array.isArray(f)) return null
  const o = f as Record<string, unknown>
  const lo = Number(o.lo), hi = Number(o.hi)
  if (!(lo > 0) || !(hi >= lo) || !Number.isFinite(hi)) return null
  const src = o.src === 'harambefit' || o.src === 'geometry' ? o.src : null
  const bound = typeof o.fp === 'string'
  const current = bound && o.fp === setupKey(set, entry, { weight: false })
  return { lo, hi, src, ...(o.gen != null ? { gen: o.gen } : {}), current, earlier: bound && !current }
}

/**
 * The set's load in `unit`: its derived range's midpoint, the bar included (band setups PR 6,
 * band-gear.ts setSetupLoad), else a current recorded force's midpoint (HarambeFit's force already
 * includes the bar). A deleted bar makes the derived part unknown; a bar of 0 kg (its weight not
 * known) on its own has no derived load either. The marks code passes the gear of the stored state
 * it reads; `knownGear()` is for screens only.
 */
export function setupLoad(set: unknown, entry: unknown, unit = 'kg', list: Band[] = knownBands(), gear: BandGear = knownGear()): number | null {
  const derived = setSetupLoad(set, unit, list, gear)
  if (derived != null && derived > 0) return derived
  const f = recordedForce(set, entry)
  if (!f?.current) return null
  const kg = Math.round((f.lo + f.hi) / 2 * 1000) / 1000
  return unit === 'lb' ? Math.round(kg / KG_PER_LB * 100) / 100 : kg
}
