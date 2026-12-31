// A set's band setup on the workout screens (band setups design PR 2, Brett's mockup A2): one
// compact chip per set in place of a chip for every band, and the sheet it opens, where the bands
// are picked and the set is singled or doubled (lib/band-setup.ts).
//
// The chip: DBL when doubled, one tall pill per band in its colour (2× before it for a count), and
// the set's range in the profile's unit ("171–331 lb", band setups PR 1) when every band has one,
// else the band names when they are short enough to fit beside the pills. The range adds the set's
// bar (band setups PR 6); a set with gear and no bands names its gear instead. Without a setup,
// "+ Bands".
import { useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t, tn, dateLocale } from '../lib/i18n.js'
import { bandsOf, setBandsOf, bandRingStyle, withBandRanges, bandRangeText } from '../lib/bands.js'
import { bandGearOf, setSetupRange, EMPTY_GEAR, withGearDefaults } from '../lib/band-gear.ts'
import { fmtNum } from '../lib/format.ts'
import { isWarmupRow } from '../lib/workout-model.ts'
import {
  setBandCounts, isDoubled, tapSetBand, withDoubled, canAddBand, bandRefusal, applySetupToRemaining,
  remainingSetIndexes, bandKits, bandKitOf, sameKit, setupText, shortBandNames, setBandTotal,
  withCopyDown, setupFollowers, copyDownOn, setNumberOf, editingDone, hasSetup, rigGearOf, withRigGear, MAX_SETUP_BANDS,
} from '../lib/band-setup.ts'
import { MAX_SET_BANDS } from '../lib/bands.js'
import { ladderStateOf, withLadderEntry } from '../lib/band-ladder.ts'
import { lastAtSetup, lastAtSetupText } from '../lib/setup-last.js'
import { Button, Segmented } from './ui.jsx'
import Icon from './Icon.jsx'
import { bandsSheet } from './Bands.jsx'
import { GearFields, gearSheet } from './BandGear.jsx'

// The names beside the pills stay within this many characters, so the chip stays one line on a
// phone: the full names ("Red + Yellow"), else short ones without the kit's prefix and loop size
// ("White + Black" for X3 White and X3 Black), else how many bands ("3 bands").
export const CHIP_NAMES_MAX = 16
const GREY = '#8d8d8d'

/** The chip under a set: its setup at a glance; a tap opens the editor. */
/** What the chip says beside the pills (CHIP_NAMES_MAX). */
export function chipNames(set, bands, S) {
  const ids = setBandCounts(set).map(c => c.id)
  if (!ids.length) return ''
  const byId = new Map(bands.map(b => [b.id, b]))
  const full = ids.map(id => byId.get(id)?.name || t('band')).join(' + ')
  if (full.length <= CHIP_NAMES_MAX) return full
  const short = shortBandNames(ids, bands, S).join(' + ')
  if (short.length <= CHIP_NAMES_MAX) return short
  const n = setBandTotal(set)
  return tn('{0} band', '{0} bands', n)
}

/**
 * The set's range as the chip and the sheet show it, the bar's weight included (band setups PR 6,
 * lib/band-gear.ts setSetupRange), '' when a band's range is unknown or the bar was deleted, and
 * for a bar of unknown weight (0 kg) alone, which says nothing. Without `gear` it is the bands'
 * own range, as the ladder's steps name it.
 */
export function setRangeText(set, ranged, unit, gear = EMPTY_GEAR) {
  const r = setSetupRange(set, ranged, gear)
  return r && r[1] > 0 ? bandRangeText(r, unit, fmtNum) : ''
}

/**
 * What a chip says for gear without bands (band setups PR 6): the bar, else the platform, else the
 * rope, by name; an entry since deleted by its kind ("Bar"); else "Spacers" or "Wedges". Never
 * empty for a set with gear, so the chip always has words and an accessible label.
 */
export function gearName(set, gear) {
  const g = rigGearOf(set)
  const name = (kind, id, word) => (id ? gear[kind].find(e => e.id === id)?.name || t(word) : '')
  return name('bars', g.bar, 'Bar') || name('platforms', g.plat, 'Platform') || name('ropes', g.rope, 'Rope')
    || (g.sp ? t('Spacers') : '') || (g.wd ? t('Wedges') : '')
}

export function SetupChip({ set, onOpen, label, disabled = false, className = '' }) {
  const list = useStore(s => s.S.bands)
  const specs = useStore(s => s.S.bandSpecs)
  const unit = useStore(s => s.S.unit)
  const gearRaw = useStore(s => s.S.bandGear)
  const gear = bandGearOf({ bandGear: gearRaw })
  const bands = bandsOf({ bands: list })
  const byId = new Map(bands.map(b => [b.id, b]))
  const counts = setBandCounts(set)
  const dbl = isDoubled(set)
  const said = setupText(set, bands)
  if (!hasSetup(set) && !dbl) {
    return <div className={'setupchip-row ' + className}>
      <button type="button" className="chip add setupchip-add" disabled={disabled} aria-label={label ? `${label}: ${t('+ Bands')}` : undefined} onClick={onOpen}>
        {t('+ Bands')}
      </button>
    </div>
  }
  const range = setRangeText(set, withBandRanges(list, specs), unit, gear)
  const names = counts.length ? (range ? '' : chipNames(set, bands, { bandSpecs: specs })) : gearName(set, gear)
  const spoken = [said || names, range].filter(Boolean).join(' · ')
  return <div className={'setupchip-row ' + className}>
    <button type="button" className="chip setupchip nocap" disabled={disabled} aria-label={label ? `${label}: ${spoken}` : spoken} onClick={onOpen}>
      {dbl && <span className="setup-dbl">{t('DBL')}</span>}
      {counts.map(c => <span key={c.id} className="setup-band" aria-hidden="true">
        {c.count > 1 && <span className="setup-n">{c.count}×</span>}
        <span className="setup-pill band-ring" style={bandRingStyle(byId.get(c.id)?.color || GREY)} />
      </span>)}
      {range && <span className="setup-range" aria-hidden="true">{range}</span>}
      {names && <span className="setup-names" aria-hidden="true">{names}</span>}
      <Icon name="chevronRight" />
    </button>
  </div>
}

/**
 * Under a band set's chip (band setups PR 5): what was done last time at this setup and set number
 * (lib/setup-last.js). `entry` and `H` are the STORED entry and history (sessionHistory), never the
 * exView ones, so the keys are the ones the sets were logged with; the line shows reps and a label.
 */
export function SetupLastLine({ entry, i, H }) {
  const text = lastAtSetupText(lastAtSetup(H, entry, i))
  return text ? <div className="setup-last small dim nocap">{t('Last time: {0}', text)}</div> : null
}

/**
 * One band's tile: a tap picks the band, a second tap takes it off. There is no long press, so no
 * onContextMenu either: the old one only kept the platform's menu from cutting into the hold that
 * took a band away (c7aca2643), and a hold or right-click now does what it does on any button.
 */
function BandTile({ band, picked, canAdd, onTap }) {
  return <div className={'setup-tile' + (picked ? ' on' : '') + (!canAdd ? ' full' : '')}>
    <button type="button" className="setup-tile-main" aria-label={band.name} aria-pressed={picked} onClick={onTap}>
      <span className="setup-swatch band-ring" style={bandRingStyle(band.color || GREY)} aria-hidden="true">
        {picked && <span className="setup-tick"><Icon name="check" /></span>}
      </span>
      <span className="setup-tile-name">{band.name}</span>
    </button>
  </div>
}

/**
 * The editor for set `setIdx` of the active workout's entry `entryIdx`, read live from the store so
 * every tap shows at once. Kit tabs (band setups PR 1's bandSpecs[id].kit) appear only when a band
 * has a kit, opening on the kit of the set's bands.
 */
function SetupSheet({ entryIdx, setIdx, title, close }) {
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const sets = S.active?.entries?.[entryIdx]?.sets || []
  const set = sets[setIdx]
  const bands = bandsOf(S)
  const kits = bandKits(S, bands)
  const [tab, setTab] = useState(() => {
    const mine = setBandCounts(set).map(c => bandKitOf(S, c.id)).find(Boolean)
    return (mine && kits.find(k => sameKit(k, mine))) || 'all'
  })
  // The limit the last tap ran into (bandRefusal), named by the hint until the next change.
  const [refused, setRefused] = useState(null)
  // One edit is one store update: the row, and with copy-down on (Settings, S.setupCopyDown; band
  // setups PR 4) every later set still to do that had the row's old setup (lib/band-setup.ts
  // withCopyDown); while a past workout is edited, the done sets below too (PR 5, editingDone).
  // The sheet is Workout's and Focus's alike, so both copy down.
  const mutate = fn => update(s => {
    const e = s.active?.entries?.[entryIdx]
    const row = e?.sets?.[setIdx]
    if (!row) return
    const next = fn(row)
    e.sets = copyDownOn(s) ? withCopyDown(e.sets, setIdx, next, { done: editingDone(s) }) : e.sets.map((x, j) => (j === setIdx ? next : x))
  }, true)
  if (!set) return <><h3>{title}</h3><Button variant="primary" onClick={close}>{t('Done')}</Button></>
  const counts = setBandCounts(set)
  const isPicked = id => counts.some(c => c.id === id)
  const shown = tab === 'all' || !kits.includes(tab) ? bands : bands.filter(b => sameKit(bandKitOf(S, b.id), tab))
  const reach = { done: editingDone(S) }
  const rest = remainingSetIndexes(sets, setIdx, reach)
  // The sets the next change goes to as well (copy-down): "Also sets 3 and 5", numbered as the list
  // numbers them. Shown from a set without bands too: its first band goes to the empty sets below.
  const follow = copyDownOn(S) ? setupFollowers(sets, setIdx, set, reach) : []
  const followText = follow.length
    // The form is one set versus several, not the count: the count picks "one" for 21 in Russian,
    // Ukrainian and Lithuanian. 2 is a plural in every language and the count is not shown ({0}).
    ? tn('Also set {1}', 'Also sets {1}', follow.length === 1 ? 1 : 2,
      new Intl.ListFormat(dateLocale(), { type: 'conjunction' }).format(follow.map(j => fmtNum(setNumberOf(sets, j)))))
    : ''
  const tapBand = id => {
    const limit = bandRefusal(set, id)
    if (limit) { setRefused(limit); return }
    setRefused(null)
    mutate(row => firstBand(row, tapSetBand(row, id)))
  }
  // The mid-force ladder (band setups PR 3): an empty setup climbs in the kit of the tab shown.
  const ranged = withBandRanges(S.bands, S.bandSpecs)
  const gear = bandGearOf(S)
  // A set's first band brings the profile's default bar, platform and rope (bandGear.dflt), unless
  // the set names gear already (band setups PR 6). Never on a set that had bands, and only here:
  // Apply and the copy-down followers take the source set's gear as it is.
  const firstBand = (row, next) => (!setBandsOf(row).length && setBandsOf(next).length ? withGearDefaults(next, gear) : next)
  const ladder = ladderStateOf(S, set, tab !== 'all' && kits.includes(tab) ? tab : null)
  const stepTo = entry => { setRefused(null); mutate(row => firstBand(row, withLadderEntry(row, entry))) }
  const entrySet = entry => ({ bands: entry.ids, ...(isDoubled(set) ? { rig: { dbl: true } } : {}) })
  // Off with a reason the lifter can act on: the band to set a range for, or a band since deleted.
  // A kit with no values at all has no stepper and no note: it goes by list order.
  const why = ladder.off === 'deleted' ? t('A band of this set was deleted, so its range is unknown')
    : ladder.off === 'unranged' ? t('Set a range for {0}', bands.find(b => b.id === ladder.missing)?.name || t('band')) : ''
  const stepLabel = (word, entry) => (entry ? `${word}: ${setupText(entrySet(entry), bands)}, ${setRangeText(entrySet(entry), ranged, S.unit)}` : word)
  const applyRest = () => {
    update(s => {
      const e = s.active?.entries?.[entryIdx]
      if (e?.sets?.[setIdx]) e.sets = applySetupToRemaining(e.sets, setIdx, { done: editingDone(s) })
    }, true)
    close()
  }
  return <div className="setup-sheet">
    <h3>{title}</h3>
    {/* The set's range, else its bands by name (band setups PR 1), between the ladder's lighter
        and heavier steps (PR 3). A step puts that entry's bands on, one of each, doubling kept. The
        readout's range includes the set's bar (PR 6); the ladder's steps name the bands' own
        range, as the ladder orders them. */}
    {(bands.length > 0 || hasSetup(set)) && <div className="setup-range-slot" data-slot="range">
      <div className="setup-range-row">
        {ladder.valued && <button type="button" className="setup-step setup-step-lighter" disabled={!ladder.lighter} aria-label={stepLabel(t('Lighter'), ladder.lighter)}
          onClick={() => ladder.lighter && stepTo(ladder.lighter)}><Icon name="chevronLeft" /></button>}
        <div className="setup-range-read" role="status">{hasSetup(set) ? setRangeText(set, ranged, S.unit, gear) || setupText(set, bands) || gearName(set, gear) : '–'}</div>
        {ladder.valued && <button type="button" className="setup-step setup-step-heavier" disabled={!ladder.heavier} aria-label={stepLabel(t('Heavier'), ladder.heavier)}
          onClick={() => ladder.heavier && stepTo(ladder.heavier)}><Icon name="chevronRight" /></button>}
      </div>
      {(ladder.valued || ladder.off === 'deleted') && why && <div className="muted small setup-range-why">{why}</div>}
    </div>}
    {!bands.length ? <>
      <div className="muted small" style={{ marginBottom: 12 }}>{t('No bands yet. Add yours, then pick them here.')}</div>
      <Button icon="plus" onClick={() => bandsSheet()} style={{ marginBottom: 8 }}>{t('Add your bands')}</Button>
    </> : <>
      {kits.length > 0 && <Segmented className="setup-kits" value={tab} onChange={v => setTab(v)}
        options={[...kits.map(k => ({ value: k, label: k })), { value: 'all', label: t('All') }]} />}
      <div className="setup-tiles" role="group" aria-label={t('Bands')}>
        {shown.map(b => <BandTile key={b.id} band={b} picked={isPicked(b.id)} canAdd={canAddBand(set, b.id)}
          onTap={() => tapBand(b.id)} />)}
      </div>
      <div className="muted small setup-hint" role="status">
        {refused === 'total' ? t('At most {0} bands in all.', MAX_SETUP_BANDS)
          : refused ? t('At most {0} bands.', MAX_SET_BANDS) : t('Tap a band to pick it. Tap it again to take it off.')}
      </div>
    </>}
    {/* Doubling is of the bands: off until one is picked. */}
    <fieldset className="setup-dbl-field" disabled={!counts.length}>
      <Segmented className="setup-dbl-switch" value={isDoubled(set) ? 'dbl' : 'single'} onChange={v => mutate(row => withDoubled(row, v === 'dbl'))}
        options={[{ value: 'single', label: t('Singled') }, { value: 'dbl', label: t('Doubled') }]} />
    </fieldset>
    {/* Bar, platform and rope, then spacers and wedges under More (band setups PR 6). A change is
        one mutate, so it copies down like a band tap, live and in a past workout being edited
        (mutate passes { done: editingDone(s) }, PR 5). */}
    <GearFields value={rigGearOf(set)} gear={gear} onChange={patch => mutate(row => withRigGear(row, patch))} onOpenGear={() => gearSheet()} />
    {followText && <div className="muted small setup-follow" role="status">{followText}</div>}
    <div className="setup-actions">
      {/* A warm-up's bands are its own: never copied onto the work sets. Without bands or gear
          there is nothing to copy, and copying would clear the sets below. */}
      {!isWarmupRow(set) && <Button disabled={!rest.length || !hasSetup(set)} onClick={applyRest}>{t('Apply to the remaining sets')}</Button>}
      <Button variant="primary" onClick={close}>{t('Done')}</Button>
    </div>
  </div>
}

/** Opens the setup editor for one set of the active workout. */
export const setupSheet = ({ entryIdx, setIdx, title }) =>
  useUI.getState().openSheet(close => <SetupSheet entryIdx={entryIdx} setIdx={setIdx} title={title} close={close} />)
