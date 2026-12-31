// Resistance bands (Reddit, v1.4.5): "set the actual band colour for a given set, '15 reps with
// red'". The lifter's own bands live in S.bands, lightest first: [{ id, name, color, kg? }], where
// `kg` is the band's resistance when known (always kilograms, like every stored weight's unit is
// the profile's; see bandKg for lb profiles). A set names the bands it was done with by id,
// `bands: ['b-red', 'b-yellow']`, an optional field: a set without it is what it always was, and
// an app from before this ignores it.
//
// Which exercises get the band chips: S.bandEx[exId] when the lifter said (true or false), else
// any exercise whose equipment is a band. A plan slot can name the bands each set starts with
// (`cfg.bands`), and a new session otherwise starts with last time's bands per set.
import { t } from './i18n-core.ts'
import { EXIDX, isAssisted } from './exercises.ts'
// band-setup.ts imports this module too. Both only call each other's functions at run time, never
// while loading, so the cycle is harmless in Vite, vitest and Node.
import { setBandCounts, isDoubled } from './band-setup.ts'

// 24 since 1.4.7-partials.15: one profile holds several kits (an X3 set, a HarambeFit set, fabric
// loops), and 12 left no room for a third. The ladder works per kit, so its size is the kit's.
export const MAX_BANDS = 24
export const MAX_SET_BANDS = 4
export const BAND_NAME_MAX = 24
// A band's level or strength as its maker prints it ("Level 3", "Heavy", "X-Heavy"), optional,
// beside or instead of a colour (TestFlight 11-08: "choose band colour, or level"). A band can be
// called by its level alone: name it "Level 3" and leave the colour grey.
export const BAND_LEVEL_MAX = 16

// The swatches the band editor offers, roughly how band makers colour them light to heavy.
export const BAND_COLORS = ['#f2c94c', '#f2994a', '#eb5757', '#27ae60', '#2f80ed', '#9b51e0', '#333333', '#8d8d8d']

// The editor's full palette (.cognative on Discord: three greens on one rack could not be told
// apart): each hue light, as above, and dark, one column per hue. The middle row holds every
// colour of BAND_COLORS, so a band picked from the old eight still shows as picked. Any other
// colour comes from the editor's colour input. Stored as it always was, a #rrggbb in band.color:
// an older app takes any such hex (cleanBand) and draws it as it is, no data-model change.
export const BAND_PALETTE = [
  // yellow,  orange,    red,       pink,      purple,    blue,      teal,      green,     grey
  ['#fbe9a6', '#f9c89b', '#f5a3a3', '#f8b4d9', '#d4b0f2', '#a7c8f7', '#9fe3dc', '#a8e6b8', '#e0e0e0'],
  ['#f2c94c', '#f2994a', '#eb5757', '#e85aa8', '#9b51e0', '#2f80ed', '#2bb5a8', '#27ae60', '#8d8d8d'],
  ['#b8901a', '#b8621a', '#a82828', '#a3246b', '#6420a3', '#1a4f9c', '#16756c', '#145c32', '#333333'],
]
// The palette's columns by name, and its rows as light, middle and dark: what a swatch is called
// for a screen reader ("Light red"), not its hex code (QA 1.4.7). The darkest grey is the starter
// set's black band.
const hueNames = () => [t('Yellow'), t('Orange'), t('Red'), t('Pink'), t('Purple'), t('Blue'), t('Teal'), t('Green'), t('Grey')]
/** A palette swatch's name in the app's language, or '' for a colour that is not one of them. */
export function bandColourName(color) {
  const c = String(color || '').toLowerCase()
  const row = BAND_PALETTE.findIndex(r => r.includes(c))
  if (row < 0) return ''
  const col = BAND_PALETTE[row].indexOf(c)
  if (col === BAND_PALETTE[row].length - 1 && row === 2) return t('Black')
  const hue = hueNames()[col]
  return row === 0 ? t('Light {0}', hue) : row === 2 ? t('Dark {0}', hue) : hue
}
// A band's colour as a ring or an outline (a picked chip, a swatch, a setup pill) vanishes where it
// matches what it sits on: black on the dark theme's cards, white on the light theme's. Below this
// contrast with the card the ring is drawn in the secondary label colour instead.
export const BAND_RING_MIN_CONTRAST = 1.5
const SURFACE = { d: '#1c1c1e', l: '#ffffff' }
const luminance = hex => {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}
/** WCAG contrast ratio of two #rrggbb colours. */
export function contrastRatio(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m)
  return (x + 0.05) / (y + 0.05)
}
/**
 * The colour to draw a band's ring in, per theme: `{ d, l }` for dark and light, the band's own
 * colour, or `var(--label-2)` where that would not stand out from the card.
 */
export function bandRing(color) {
  const c = okColor(color) ? color.toLowerCase() : BAND_COLORS[0]
  const pick = bg => (contrastRatio(c, bg) < BAND_RING_MIN_CONTRAST ? 'var(--label-2)' : c)
  return { d: pick(SURFACE.d), l: pick(SURFACE.l) }
}
/** The style for an element of class `band-ring` (index.css): its --band and both theme rings. */
export function bandRingStyle(color) {
  const r = bandRing(color)
  return { '--band': color, '--band-ring-d': r.d, '--band-ring-l': r.l }
}

/** Whether `color` is one of the palette's swatches (else it came from the colour input). */
export const inBandPalette = color => BAND_PALETTE.some(row => row.includes(String(color || '').toLowerCase()))

/** The usual set of five, light to heavy, with typical resistances; names in the app's language. */
export function starterBands() {
  return [
    { id: 'b-yellow', name: t('Yellow'), color: '#f2c94c', kg: 5 },
    { id: 'b-red', name: t('Red'), color: '#eb5757', kg: 10 },
    { id: 'b-green', name: t('Green'), color: '#27ae60', kg: 15 },
    { id: 'b-blue', name: t('Blue'), color: '#2f80ed', kg: 20 },
    { id: 'b-black', name: t('Black'), color: '#333333', kg: 30 },
  ]
}

const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v)
const okId = v => typeof v === 'string' && /^[\w.-]{1,40}$/.test(v) && !(v in Object.prototype)
const okColor = v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)

/** One band as stored, or null for something that is not one (a synced or imported list is data). */
export function cleanBand(b) {
  if (!isMap(b) || !okId(b.id)) return null
  const name = typeof b.name === 'string' ? b.name.trim().slice(0, BAND_NAME_MAX) : ''
  if (!name) return null
  const out = { id: b.id, name, color: okColor(b.color) ? b.color.toLowerCase() : BAND_COLORS[0] }
  const kg = Number(b.kg)
  if (Number.isFinite(kg) && kg > 0 && kg <= 500) out.kg = Math.round(kg * 100) / 100
  const level = typeof b.level === 'string' ? b.level.trim().slice(0, BAND_LEVEL_MAX) : ''
  if (level && level.toLocaleLowerCase() !== name.toLocaleLowerCase()) out.level = level
  return out
}

/** What a chip says for a band: "Red · Heavy", or just the name. */
export const bandLabel = b => (b?.level ? `${b.name} · ${b.level}` : b?.name || '')

/** A list of bands, each id once, at most MAX_BANDS. */
export function cleanBands(list) {
  const seen = new Set()
  const out = []
  for (const b of Array.isArray(list) ? list : []) {
    const c = cleanBand(b)
    if (!c || seen.has(c.id)) continue
    seen.add(c.id)
    out.push(c)
    if (out.length >= MAX_BANDS) break
  }
  return out
}

/** The profile's bands, lightest first. */
export const bandsOf = S => cleanBands(S?.bands)

/** A fresh id for a new band that none of `list` has. */
export function newBandId(list, now = Date.now()) {
  const have = new Set((list || []).map(b => b.id))
  let n = now
  while (have.has('b-' + n.toString(36))) n++
  return 'b-' + n.toString(36)
}

/** The bands a set was done with, by id, in the order they were picked. Empty for a plain set. */
export function setBandsOf(set) {
  const v = isMap(set) ? set.bands : null
  if (!Array.isArray(v)) return []
  return [...new Set(v.filter(okId))].slice(0, MAX_SET_BANDS)
}

/** The set with `id` picked or unpicked; no bands left takes the field away. Never mutates. */
export function toggleSetBand(set, id) {
  if (!okId(id)) return set
  const cur = setBandsOf(set)
  const next = cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id].slice(0, MAX_SET_BANDS)
  const out = { ...(isMap(set) ? set : {}) }
  if (next.length) out.bands = next
  else delete out.bands
  // A band is in a set once: an unpicked band's count (lib/band-setup.ts rig.n) goes with it, and a
  // count an older app left behind is dropped when the band is picked again. The rest of the rig stays.
  if (isMap(out.rig) && isMap(out.rig.n) && Object.hasOwn(out.rig.n, id)) {
    const { [id]: _gone, ...n } = out.rig.n
    const rig = { ...out.rig }
    if (Object.keys(n).length) rig.n = n
    else delete rig.n
    if (Object.keys(rig).length) out.rig = rig
    else delete out.rig
  }
  // Doubling is of the bands: the last one unpicked takes it with it.
  if (!next.length && isMap(out.rig) && 'dbl' in out.rig) {
    const { dbl: _gone, ...rig } = out.rig
    if (Object.keys(rig).length) out.rig = rig
    else delete out.rig
  }
  return out
}

/** The set with exactly these bands (a plan's or last time's). */
export function withSetBands(set, ids) {
  const out = { ...(isMap(set) ? set : {}) }
  const list = [...new Set((Array.isArray(ids) ? ids : []).filter(okId))].slice(0, MAX_SET_BANDS)
  if (list.length) out.bands = list
  else delete out.bands
  return out
}

// The bands the app knows of right now, for the readers that get a set but no state (the set
// line in history.js, the text export). App.jsx keeps it up to date (setKnownBands).
// With S.bandSpecs, so the load readers see each band's range (withBandRanges).
let known = []
let knownFrom = null
let knownSpecs = null
export function setKnownBands(list, specs = null) {
  if (list === knownFrom && specs === knownSpecs) return
  knownFrom = list
  knownSpecs = specs
  known = withBandRanges(list, specs)
}
export const knownBands = () => known

const byId = list => new Map((list || []).map(b => [b.id, b]))

/** "Red + Yellow": the set's bands by name, a band since deleted as "band". */
export function bandText(ids, list = known) {
  const m = byId(list)
  return (ids || []).map(id => m.get(id)?.name || t('band')).join(' + ')
}

// Band ranges (band setups PR 1, HarambeFit's model): a band's rated range, low to high, in kg, kept
// in S.bandSpecs = { [bandId]: { lo, hi, mid, kit?, ... } } and not on the band, because every
// older app's cleanBand rebuilds a band from the keys it knows and would drop the range on its next
// save. When the range is set the band's own `kg` is written as its midpoint and recorded in the
// spec as `mid`, so an older app reads the load this one uses. An older app can still change `kg`
// and leave the spec behind: a spec whose `mid` is more than SPEC_STALE_KG from the band's `kg` is
// stale, and the band reads [kg, kg], the newer value (unknown when it took `kg` away). Readers
// ignore a spec's other keys and writers keep them (kit, and loop, width, curve reserved for a
// geometry model), so a later version's fields survive this one's edits.
export const KG_PER_LB = 0.45359237
export const SPEC_STALE_KG = 0.01
export const BAND_KG_MAX = 500
export const BAND_KIT_MAX = 24
const round3 = v => Math.round(v * 1000) / 1000

/** The profile's band specs as stored, {} without any. */
export const bandSpecsOf = S => (isMap(S?.bandSpecs) ? S.bandSpecs : {})
const specFor = (specs, id) => (isMap(specs) && Object.hasOwn(specs, id) && isMap(specs[id]) ? specs[id] : null)
const okKg = v => typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= BAND_KG_MAX

/** A spec's own range, low first, or null when it holds none (a kit only, or junk). */
export function specRange(spec) {
  if (!isMap(spec) || !okKg(spec.lo) || !okKg(spec.hi) || !okKg(spec.mid)) return null
  return spec.lo <= spec.hi ? [spec.lo, spec.hi] : [spec.hi, spec.lo]
}

/**
 * What band `b` reads with `spec`: `range` (kg, or null for unknown), whether the spec is
 * `stale` (an older app changed or removed the band's kg after the range was set), and the spec's
 * `old` range for the editor to show beside "Changed on another device".
 */
export function bandRangeInfo(b, spec) {
  const kg = b && b.kg > 0 ? b.kg : null
  const own = specRange(spec)
  if (own && kg != null && Math.abs(spec.mid - kg) <= SPEC_STALE_KG) return { range: own, stale: false, old: null }
  return { range: kg != null ? [kg, kg] : null, stale: !!own, old: own }
}

/**
 * The bands as the load readers want them: each band as stored with its `range` ([lo, hi] in kg,
 * or null for unknown). An object of its own, never written back: cleanBand would drop `range`.
 */
export function withBandRanges(list, specs) {
  return cleanBands(list).map(b => ({ ...b, range: bandRangeInfo(b, specFor(specs, b.id)).range }))
}

/** The profile's bands with their ranges (withBandRanges). */
export const rangedBandsOf = S => withBandRanges(S?.bands, S?.bandSpecs)

/** A band's range in kg: its `range` when read through withBandRanges, else [kg, kg], else null. */
export function bandRangeOf(b) {
  if (!isMap(b)) return null
  if ('range' in b) return Array.isArray(b.range) ? b.range : null
  return b.kg > 0 ? [b.kg, b.kg] : null
}

/** A band's midpoint in kg, null when its range is unknown. */
const bandMid = b => {
  const r = bandRangeOf(b)
  return r ? (r[0] + r[1]) / 2 : null
}

/**
 * A set's range in kg: each band's low and high times its count (lib/band-setup.ts), all of it
 * times two when doubled. Null without bands, or when any band's range is unknown (nothing is
 * guessed). With only `kg` and no counts or doubling it is [Σ kg, Σ kg], today's load.
 */
export function setBandRange(set, list = known) {
  const counts = setBandCounts(set)
  if (!counts.length) return null
  const m = byId(list)
  let lo = 0, hi = 0
  for (const { id, count } of counts) {
    const r = bandRangeOf(m.get(id))
    if (!r) return null
    lo += r[0] * count
    hi += r[1] * count
  }
  const k = isDoubled(set) ? 2 : 1
  return [round3(lo * k), round3(hi * k)]
}

/**
 * A range in kg shown in `unit`, whole numbers ("171–331 lb", "15 kg"): HarambeFit's rounding.
 * `tenths` keeps one decimal where it is not whole ("7.5 kg"), for the band editor's own row,
 * where a lifter checks what they typed.
 */
export function bandRangeText(range, unit = 'kg', fmt = String, tenths = false) {
  if (!range) return ''
  const p = tenths ? 10 : 1
  const [lo, hi] = range.map(v => Math.round((unit === 'lb' ? v / KG_PER_LB : v) * p) / p)
  return lo === hi ? `${fmt(lo)} ${unit}` : `${fmt(lo)}–${fmt(hi)} ${unit}`
}

/** cleanBands that keeps each band's `range` from withBandRanges. */
function cleanRanged(list) {
  const src = byId(list)
  return cleanBands(list).map(b => {
    const from = src.get(b.id)
    return isMap(from) && 'range' in from ? { ...b, range: from.range } : b
  })
}

/**
 * The bands' midpoints together (distinct ids, one of each), in kg, or null when any of them is
 * unknown. With only `kg` this is the kg summed, as it always was.
 */
export function bandResistanceKg(ids, list = known) {
  if (!ids || !ids.length) return null
  const m = byId(list)
  let sum = 0
  for (const id of ids) {
    const mid = bandMid(m.get(id))
    if (mid == null) return null
    sum += mid
  }
  return round3(sum)
}

export const LB_PER_KG = 2.2046226218

/**
 * The load a set's bands add, in `unit` (the weight unit the set's numbers are in), for the
 * set-trend arrows and the volume (.cognative on Discord: a heavier band for fewer reps read as a
 * red arrow, since only "Added (kg)" counted): the midpoint of the set's range (setBandRange),
 * counts and doubling included. HarambeFit's own volume uses each band's force at full stretch,
 * within 1 % of the midpoint for its catalogue, and for a band with only `kg` the midpoint is `kg`,
 * so every older set keeps its load. Null when the set has no bands, or when any of them has no
 * value: then nothing is guessed and the set counts as it always did. On an assisted exercise the
 * bands help, like the machine's weight, so the readers treat this as help.
 */
export function setBandLoad(set, unit = 'kg', list = known) {
  const r = setBandRange(set, list)
  if (!r) return null
  const kg = round3((r[0] + r[1]) / 2)
  return unit === 'lb' ? Math.round(kg * LB_PER_KG * 100) / 100 : kg
}

/**
 * `S`'s bands and specs with band `id`'s range set to `lo`..`hi` (kg; one of them alone is both),
 * or cleared when both are empty. Returns `{ bands, bandSpecs }` to store: the spec keeps its other
 * keys, takes lo, hi and mid (kg to 0.001), and the band's `kg` becomes the midpoint, so an older
 * app reads the same load. Clearing takes lo, hi, mid and the band's kg; a spec left empty goes.
 */
export function withBandRangeSet(S, id, lo, hi) {
  const val = v => (v == null || v === '' || !(Number(v) > 0) ? null : Math.min(BAND_KG_MAX, round3(Number(v))))
  let a = val(lo), b = val(hi)
  if (a == null) a = b
  if (b == null) b = a
  const specs = { ...bandSpecsOf(S) }
  const { lo: _l, hi: _h, mid: _m, ...rest } = specFor(specs, id) || {}
  let kg
  if (a == null) {
    if (Object.keys(rest).length) specs[id] = rest
    else delete specs[id]
  } else {
    kg = round3((a + b) / 2)
    specs[id] = { lo: a, hi: b, mid: kg, ...rest }
  }
  const bands = cleanBands(S?.bands).map(x => {
    if (x.id !== id) return x
    const { kg: _gone, ...keep } = x
    return kg != null ? { ...keep, kg } : keep
  })
  return { bands: cleanBands(bands), bandSpecs: specs }
}

/** `S`'s specs with band `id`'s kit set (trimmed, at most BAND_KIT_MAX), an empty one taken away. */
export function withBandKitSet(S, id, kit) {
  const specs = { ...bandSpecsOf(S) }
  const { kit: _k, ...rest } = specFor(specs, id) || {}
  const k = String(kit ?? '').trim().slice(0, BAND_KIT_MAX)
  const next = k ? { ...rest, kit: k } : rest
  if (Object.keys(next).length) specs[id] = next
  else delete specs[id]
  return { bandSpecs: specs }
}

/** The specs without band `id`'s, for a band removed from the list. */
export function withoutBandSpec(specs, id) {
  const out = { ...(isMap(specs) ? specs : {}) }
  delete out[id]
  return out
}

/**
 * Whether the bands help on this entry instead of resisting (band setups PR 5): an explicit
 * `assisted` on the entry or its plan (`target.assisted`) wins, true or false; without one a custom
 * exercise's own `assisted`; without that an assistance machine (the bands then add to the
 * machine's help), or an exercise named "assisted", like the catalogue's band assisted pull-up,
 * which is not a machine but where the band clearly takes weight off. `ex` is an entry, a slot or
 * an id. Bands carry no type of their own: a band pulls the same either way, it is the entry that
 * says which way it works. Volume, set trends, records and the setup fingerprint all read this one
 * rule.
 */
export function effectiveAssist(ex) {
  if (!ex) return false
  if (typeof ex === 'object') {
    if (typeof ex.assisted === 'boolean') return ex.assisted
    if (typeof ex.target?.assisted === 'boolean') return ex.target.assisted
  }
  const id = typeof ex === 'string' ? ex : ex.id
  const known = id != null ? EXIDX[id] : null
  if (typeof known?.assisted === 'boolean') return known.assisted
  if (isAssisted(ex)) return true
  return /\bassist(ed)?\b/i.test(String((known || (typeof ex === 'object' ? ex : null))?.n || ''))
}
/** The older name of effectiveAssist. */
export const bandsHelp = effectiveAssist

/** Whether a set names bands but at least one has no value, so its band load is unknown. */
export const bandLoadUnknown = (set, list = known) => setBandsOf(set).length > 0 && setBandRange(set, list) == null

/**
 * How hard a combination of bands is, for comparing sets (records, progression): their midpoints
 * summed (bandResistanceKg) when every band has a range or kg, else their places in the list (lightest first, 1-based),
 * summed, so red + yellow ranks above red alone. A band that is gone counts as the lightest.
 */
export function bandRank(ids, list = known) {
  if (!ids || !ids.length) return 0
  const kg = bandResistanceKg(ids, list)
  if (kg != null) return kg
  const pos = new Map((list || []).map((b, i) => [b.id, i + 1]))
  return ids.reduce((n, id) => n + (pos.get(id) || 1), 0)
}

/**
 * One step up from these bands: the lightest single band or pair of bands that ranks above them.
 * Null at the top. What progression offers a band exercise instead of more weight.
 */
export function nextBandsUp(ids, list = known) {
  const bands = cleanRanged(list)
  if (!bands.length) return null
  const cur = bandRank(ids || [], bands)
  const combos = []
  bands.forEach((a, i) => {
    combos.push([a.id])
    for (const b of bands.slice(i + 1)) combos.push([b.id, a.id])
  })
  let best = null, bestRank = Infinity
  for (const c of combos) {
    const r = bandRank(c, bands)
    // A single band beats a pair of the same rank: fewer bands to clip on.
    if (r > cur && (r < bestRank || (r === bestRank && c.length < best.length))) { best = c; bestRank = r }
  }
  return best
}

/** Whether an exercise is logged with bands: the lifter's own say first, else its equipment. */
export function usesBands(S, exId, cfg = null) {
  const own = isMap(S?.bandEx) ? S.bandEx[exId] : undefined
  if (typeof own === 'boolean') return own
  if (cfg && Array.isArray(cfg.bands) && cfg.bands.length) return true
  const eq = String(EXIDX[exId]?.eq || '').toLowerCase()
  return eq === 'band' || eq === 'resistance band'
}

/**
 * Whether any row of an entry carries weight: a left/right set's sides and every drop (a straight
 * set's or a side's) included. On a band exercise the bands are the resistance, so its Extra
 * weight field (a vest, a held plate) stays folded behind a "+" until a set or a drop has some.
 */
export function anyLoadIn(sets) {
  const loaded = row => Number(row?.w) > 0
    || (Array.isArray(row?.drops) && row.drops.some(d => Number(d?.w) > 0))
  return (Array.isArray(sets) ? sets : []).some(s => loaded(s) || loaded(s?.sides?.L) || loaded(s?.sides?.R))
}

/** S.bandEx with the lifter's choice for `exId`; the equipment's own default takes the key away. */
export function withBandEx(map, exId, on, byDefault = false) {
  const out = { ...(isMap(map) ? map : {}) }
  if (!!on === !!byDefault) delete out[exId]
  else out[exId] = !!on
  return out
}

/** The CSV cell for a set's bands: names joined by " + ", empty without any. */
export function bandsCell(set, list = known) {
  const ids = setBandsOf(set)
  return ids.length ? bandText(ids, list) : ''
}

/**
 * A CSV cell back into band ids, matching names to `list` (case and spaces aside). A name that is
 * not there yet becomes a new band, returned in `added` for the importer to keep.
 */
export function bandsFromCell(text, list, now = Date.now()) {
  const bands = cleanBands(list)
  const names = String(text || '').split('+').map(s => s.trim()).filter(Boolean).slice(0, MAX_SET_BANDS)
  const ids = [], added = [], matched = []
  const key = s => s.toLocaleLowerCase().replace(/\s+/g, ' ')
  for (const name of names) {
    let b = [...bands, ...added].find(x => key(x.name) === key(name))
    if (!b && bands.length + added.length < MAX_BANDS) {
      b = cleanBand({ id: newBandId([...bands, ...added], now + added.length), name, color: BAND_COLORS[(bands.length + added.length) % BAND_COLORS.length] })
      if (b) added.push(b)
    }
    if (b && !ids.includes(b.id)) ids.push(b.id)
    matched.push(b ? b.id : null)
  }
  // `matched`: each name's band id in the cell's order, null for one left out at the band limit,
  // so a column that follows the names (band_counts) can tell a complete match from a lossy one.
  return { ids, added, matched }
}
