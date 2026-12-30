// The bars, platforms and ropes a band set is done with (band setups design PR 6), as the profile
// keeps them in S.bandGear, a plain setting stamped and merged whole like S.bands:
//
//   { bars: [{ id, name, kg, len?, attach?, drop? }], platforms: [{ id, name, span?, thick? }],
//     ropes: [{ id, name, len? }], dflt: { bar?, plat?, rope? } }
//
// kg is the bar's weight (0 when not known); lengths are inches, kept for a later geometry model
// and not used. Entries and the object keep keys this version does not know. A set names its gear
// by id in rig.bar, rig.plat and rig.rope (lib/band-setup.ts rigGearOf). There is no catalogue in
// code: presets copy entries in (lib/band-gear-presets.ts, the fork's).
import { setBandsOf, setBandRange, LB_PER_KG } from './bands.js'
import { rigGearOf, rigOf, cleanSlotRig, hasSetup } from './band-setup.ts'
import type { SetRow } from '../types/model.ts'

export const GEAR_LIST_MAX = 24
export const GEAR_NAME_MAX = 32
export const BAR_KG_MAX = 200
export type GearKind = 'bars' | 'platforms' | 'ropes'
export const GEAR_KINDS: GearKind[] = ['bars', 'platforms', 'ropes']
export const GEAR_RIG_KEY = { bars: 'bar', platforms: 'plat', ropes: 'rope' } as const
export interface GearEntry { id: string; name: string; [key: string]: unknown }
export interface Bar extends GearEntry { kg: number }
export interface BandGear {
  bars: Bar[]; platforms: GearEntry[]; ropes: GearEntry[]
  dflt: { bar?: string; plat?: string; rope?: string }
  [key: string]: unknown
}
export const EMPTY_GEAR: BandGear = Object.freeze({ bars: [], platforms: [], ropes: [], dflt: {} }) as BandGear

const isMap = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const GEAR_ID = /^[\w.-]{1,40}$/
const round3 = (v: number) => Math.round(v * 1000) / 1000

function cleanList(raw: unknown, bar: boolean): GearEntry[] {
  const out: GearEntry[] = []
  for (const e of Array.isArray(raw) ? raw : []) {
    if (out.length >= GEAR_LIST_MAX) break
    if (!isMap(e) || typeof e.id !== 'string' || !GEAR_ID.test(e.id) || out.some(x => x.id === e.id)) continue
    const name = typeof e.name === 'string' ? e.name.trim().slice(0, GEAR_NAME_MAX).trim() : ''
    if (!name) continue
    const entry: GearEntry = { ...e, id: e.id, name }
    if (bar) {
      const kg = Number(e.kg)
      entry.kg = Number.isFinite(kg) && kg >= 0 && kg <= BAR_KG_MAX ? round3(kg) : 0
    }
    out.push(entry)
  }
  return out
}

/** S.bandGear as every reader sees it: valid entries only, at most 24 a list, defaults that exist. */
export function cleanGear(raw: unknown): BandGear {
  const src = isMap(raw) ? raw : {}
  const out = { ...src, bars: cleanList(src.bars, true) as Bar[], platforms: cleanList(src.platforms, false), ropes: cleanList(src.ropes, false), dflt: {} } as BandGear
  const d = isMap(src.dflt) ? src.dflt : {}
  for (const kind of GEAR_KINDS) {
    const k = GEAR_RIG_KEY[kind]
    if (typeof d[k] === 'string' && out[kind].some(e => e.id === d[k])) out.dflt[k] = d[k] as string
  }
  return out
}

export const bandGearOf = (S: { bandGear?: unknown } | null | undefined): BandGear => cleanGear(S?.bandGear)
export const isEmptyGear = (g: BandGear): boolean => !g.bars.length && !g.platforms.length && !g.ropes.length

/** A new entry's id: g- and the time in base 36 (as lib/bands.js newBandId), unused in all three lists. */
export function newGearId(gear: BandGear, now = Date.now()): string {
  const taken = new Set(GEAR_KINDS.flatMap(k => gear[k].map(e => e.id)))
  let t = now
  while (taken.has('g-' + t.toString(36))) t++
  return 'g-' + t.toString(36)
}

const key = (v: unknown) => String(v ?? '').trim().toLowerCase()
/** An entry by its id or its name, case and outer spaces ignored; null when none. */
export function findGear(gear: BandGear, kind: GearKind, want: unknown): GearEntry | null {
  const k = key(want)
  if (!k) return null
  const list = gear[kind] as GearEntry[]
  return list.find(e => e.id.toLowerCase() === k) || list.find(e => e.name.toLowerCase() === k) || null
}

/** The set with the profile's default bar, platform and rope, when it names none of the three. */
export function withGearDefaults<T extends SetRow>(set: T, gear: BandGear): T {
  const g = rigGearOf(set)
  if (g.bar || g.plat || g.rope) return set
  const d = gear.dflt
  if (!d.bar && !d.plat && !d.rope) return set
  const rig = { ...(rigOf(set) || {}), ...(d.bar ? { bar: d.bar } : {}), ...(d.plat ? { plat: d.plat } : {}), ...(d.rope ? { rope: d.rope } : {}) }
  return { ...set, rig }
}

/**
 * The setup a plan slot starts each set with (band setups PR 6), as a set: its bands, its doubling,
 * and per bar, platform and rope the slot's own (an id), none (`false`, None picked), or, when it
 * names neither, the profile's default, which comes with planned bands only, as a set's first band
 * brings it (the spec: each picker starts "from `bandGear.dflt`"). Spacers and wedges as the slot
 * has them. Null when that is no setup. Seeding, the slot editor and the MCP's get_routine read
 * this one rule.
 */
export function slotSetup(slot: { bands?: unknown; rig?: unknown } | null | undefined, gear: BandGear): SetRow | null {
  const bands: string[] = setBandsOf({ bands: slot?.bands })
  const own = cleanSlotRig(slot?.rig, bands.length > 0) || {}
  const rig: Record<string, unknown> = {}
  if (own.dbl === true) rig.dbl = true
  for (const k of ['bar', 'plat', 'rope'] as const) {
    const id = typeof own[k] === 'string' ? own[k] : own[k] === false ? undefined : bands.length ? gear.dflt[k] : undefined
    if (id) rig[k] = id
  }
  if (own.sp) rig.sp = own.sp
  if (own.wd) rig.wd = own.wd
  const out = { ...(bands.length ? { bands } : {}), ...(Object.keys(rig).length ? { rig } : {}) } as SetRow
  return hasSetup(out) ? out : null
}

/** `gear` with a preset's entries it lacks (by id) and its unset defaults. Never overwrites. */
export function withGearPreset(gear: BandGear, preset: BandGear): BandGear {
  const out = cleanGear(gear)
  for (const kind of GEAR_KINDS) {
    for (const e of preset[kind] as GearEntry[]) {
      if (out[kind].length >= GEAR_LIST_MAX) break
      if (!out[kind].some(x => x.id === e.id)) (out[kind] as GearEntry[]).push(structuredClone(e))
    }
  }
  out.dflt = { ...preset.dflt, ...out.dflt }
  return cleanGear(out)
}

/**
 * A name read from a file (CSV import): its entry, else a new one (a bar at 0 kg), else null when
 * the list is full. Matched by name only (case and outer spaces ignored), never by id: a file
 * writes names, and another entry's id that happens to spell the name is not that gear.
 */
export function gearFromName(gear: BandGear, kind: GearKind, name: string, now: number): { gear: BandGear; id: string | null; added: string | null } {
  const k = key(name)
  const hit = k ? (gear[kind] as GearEntry[]).find(e => e.name.toLowerCase() === k) : null
  if (hit) return { gear, id: hit.id, added: null }
  const clean = String(name ?? '').trim().slice(0, GEAR_NAME_MAX).trim()
  if (!clean || gear[kind].length >= GEAR_LIST_MAX) return { gear, id: null, added: null }
  const id = newGearId(gear, now)
  const entry = kind === 'bars' ? { id, name: clean, kg: 0 } : { id, name: clean }
  return { gear: { ...gear, [kind]: [...gear[kind], entry] }, id, added: clean }
}

/**
 * The set's range in kg with its bar (spec "Range of a set"): the bands' range (lib/bands.js
 * setBandRange: counts and doubling) plus the bar's weight at both ends; a bar alone is its weight.
 * Null when a band's range is unknown, the bar was deleted, or there is neither band nor bar.
 * The ladder keeps using setBandRange: the bar is the same for every step.
 */
export function setSetupRange(set: unknown, ranged: unknown[], gear: BandGear): [number, number] | null {
  const banded = setBandsOf(set).length > 0
  const bands = banded ? setBandRange(set, ranged) as [number, number] | null : null
  if (banded && !bands) return null
  const id = rigGearOf(set).bar
  if (!id) return bands
  const bar = gear.bars.find(b => b.id === id)
  if (!bar) return null
  return bands ? [round3(bands[0] + bar.kg), round3(bands[1] + bar.kg)] : [bar.kg, bar.kg]
}

/** The range's midpoint in `unit`, rounded as lib/bands.js setBandLoad rounds; null without a range. */
export function setSetupLoad(set: unknown, unit: string, ranged: unknown[], gear: BandGear): number | null {
  const r = setSetupRange(set, ranged, gear)
  if (!r) return null
  const kg = round3((r[0] + r[1]) / 2)
  return unit === 'lb' ? Math.round(kg * LB_PER_KG * 100) / 100 : kg
}

// The profile's gear for readers without the state at hand (set-trend.js's default, PR 5's
// setupLoad), as lib/bands.js keeps the known bands; App.jsx sets it on every render, and it is
// cleaned again only when the stored object changes. Never read by the marks code.
let known: BandGear = EMPTY_GEAR
let knownFrom: unknown
export const setKnownGear = (raw: unknown): void => {
  if (raw === knownFrom) return
  knownFrom = raw
  known = cleanGear(raw)
}
export const knownGear = (): BandGear => known
