// Resistance bands (lib/bands.js, Reddit): the chips under a set that say which bands it was done
// with, the same chips for a plan slot's starting bands, and the editor for your own bands
// (Settings → Equipment → Resistance bands).
import { useEffect, useId, useRef, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { fmtNum } from '../lib/format.ts'
import {
  bandRingStyle, bandsOf, cleanBands, starterBands, newBandId, setBandsOf, bandLabel, BAND_COLORS, BAND_PALETTE, inBandPalette, bandColourName,
  BAND_NAME_MAX, BAND_LEVEL_MAX, MAX_BANDS, bandSpecsOf, bandRangeInfo, specRange, bandRangeText, withBandRangeSet, withBandKitSet, withoutBandSpec,
  KG_PER_LB, BAND_KIT_MAX,
} from '../lib/bands.js'
import { bandKits } from '../lib/band-setup.ts'
import { Button, TextField, NumberField } from './ui.jsx'
import Icon from './Icon.jsx'
import { useListReorder, moved } from '../lib/use-list-reorder.js'

const update = (...a) => useStore.getState().update(...a)

/**
 * One chip per band; a tap picks or unpicks it. `value` is the picked ids, `onToggle(id)` the
 * tap. Without any bands yet, one chip that opens the editor instead.
 */
export function BandChips({ value, onToggle, className = '', label }) {
  const list = useStore(s => s.S.bands)
  const bands = bandsOf({ bands: list })
  const picked = new Set(value || [])
  if (!bands.length) {
    return <div className={'bandchips ' + className}>
      <button type="button" className="chip add" onClick={() => bandsSheet()}><Icon name="plus" />{t('Add your bands')}</button>
    </div>
  }
  return <div className={'bandchips ' + className} role="group" aria-label={label || t('Bands')}>
    {bands.map(b => (
      <button key={b.id} type="button" className={'chip band nocap band-ring' + (picked.has(b.id) ? ' on-band' : '')}
        style={bandRingStyle(b.color)} aria-pressed={picked.has(b.id)} onClick={() => onToggle(b.id)}>
        <span className="banddot" aria-hidden="true" />{b.name}{b.level && <span className="band-lvl">{b.level}</span>}
      </button>
    ))}
  </div>
}

/**
 * A text field that keeps what is typed while typing. Every keystroke saves, and saving trims
 * (cleanBand), so a space vanished the moment it was typed ("Level 3" came out "Level3") and an
 * emptied name snapped back to the old one (night QA 146). The draft shows until the field is left.
 */
export function DraftField({ value, onSave, ...rest }) {
  const [draft, setDraft] = useState(null)
  return <TextField className="input" {...rest} value={draft ?? value}
    onChange={e => { setDraft(e.target.value); onSave(e.target.value) }} onBlur={() => setDraft(null)} />
}

/** The editor: your bands, lightest first. Order is what "a heavier band" means to progression. */
function BandsSheet({ close }) {
  const S = useStore(s => s.S)
  const lb = S.unit === 'lb'
  const bands = bandsOf(S)
  const specs = bandSpecsOf(S)
  const [editing, setEditing] = useState(null)
  const save = list => update(s => { s.bands = cleanBands(list) })
  // A band's range and kit (band setups PR 1) live in S.bandSpecs, and setting a range also writes
  // the band's kg as its midpoint: both in one change, so one edit is one stamp to sync.
  const saveSpec = out => update(s => {
    if (out.bands) s.bands = out.bands
    if (Object.keys(out.bandSpecs).length) s.bandSpecs = out.bandSpecs
    else delete s.bandSpecs
  })
  const remove = id => {
    update(s => {
      s.bands = cleanBands(bands.filter(x => x.id !== id))
      const left = withoutBandSpec(s.bandSpecs, id)
      if (Object.keys(left).length) s.bandSpecs = left
      else delete s.bandSpecs
    })
    setEditing(null)
  }
  const move = (i, d) => {
    const j = i + d
    if (j < 0 || j >= bands.length) return
    const next = bands.slice()
    ;[next[i], next[j]] = [next[j], next[i]]
    save(next)
  }
  const patch = (id, p) => save(bands.map(b => (b.id === id ? { ...b, ...p } : b)))
  // Hold a band and drag it, like every list in the app; the arrows stay for a keyboard.
  const reorder = useListReorder(bands.length, (from, to) => save(moved(bands, from, to)))
  const add = () => {
    const id = newBandId(bands)
    save([...bands, { id, name: t('Band {0}', bands.length + 1), color: BAND_COLORS[bands.length % BAND_COLORS.length] }])
    setEditing(id)
  }
  // A range is stored in kg like every weight; shown and typed in the profile's unit. The fields
  // and the row show a tenth so a typed 7.5 stays 7.5; the setup chip and sheet show whole units.
  const shown = kg => (kg > 0 ? Math.round((lb ? kg / KG_PER_LB : kg) * 10) / 10 : null)
  const stored = v => (Number(v) > 0 ? (lb ? Number(v) * KG_PER_LB : Number(v)) : null)
  const kitListId = useId()
  const kits = bandKits(S, bands)
  return <>
    <h3>{t('Resistance bands')}</h3>
    <div className="muted small" style={{ marginBottom: 14 }}>
      {t('Lightest at the top. Tap a band under a set to say you used it, two at once if you doubled up. When every set hits the top of its reps, the next session hands you the next band.')}
    </div>
    <div className="muted small" style={{ marginBottom: 14 }}>{t('No colours on yours? Name them by level instead, like “Level 3”, and keep the grey.')}</div>
    {bands.length > 0 && <div className="list menu-list bandlist" style={{ marginBottom: 12 }} ref={reorder.listRef}>
      {bands.map((b, i) => <div key={b.id} className="bandrow" data-reorder-row data-reorder-key={b.id} style={reorder.rowStyle(i)} {...reorder.press(i)}>
        {bands.length > 1 && <button type="button" className="reorder-grip" aria-label={t('Move {0}', b.name)} title={t('Drag to reorder')} {...reorder.handle(i)}><Icon name="grip" /></button>}
        <button type="button" className="bandrow-main" data-row-open aria-expanded={editing === b.id} onClick={() => setEditing(editing === b.id ? null : b.id)}>
          <span className="banddot big" style={{ '--band': b.color }} aria-hidden="true" />
          <span className="bandrow-name">{bandLabel(b)}</span>
          <span className="dim small">{bandRangeText(bandRangeInfo(b, specs[b.id]).range, S.unit, fmtNum, true)}</span>
        </button>
        <button type="button" className="vh" aria-label={t('Move {0} up', b.name)} disabled={i === 0} onClick={() => move(i, -1)}><Icon name="chevronUp" /></button>
        <button type="button" className="vh" aria-label={t('Move {0} down', b.name)} disabled={i === bands.length - 1} onClick={() => move(i, 1)}><Icon name="chevronDown" /></button>
        {editing === b.id && <div className="bandedit">
          <DraftField value={b.name} maxLength={BAND_NAME_MAX} aria-label={t('Name')}
            onSave={v => { if (v.trim()) patch(b.id, { name: v }) }} />
          <DraftField value={b.level || ''} maxLength={BAND_LEVEL_MAX} aria-label={t('Level or strength (optional)')}
            placeholder={t('Level or strength (optional), like “Heavy”')} onSave={v => patch(b.id, { level: v })} />
          <div className="bandswatches" role="radiogroup" aria-label={t('Colour')}>
            {/* light, middle, dark: one column per hue */}
            {BAND_PALETTE.flat().map(c => <button key={c} type="button" role="radio" aria-checked={b.color === c} aria-label={bandColourName(c)}
              className={'bandswatch' + (b.color === c ? ' on' : '')} style={{ '--band': c }} onClick={() => patch(b.id, { color: c })} />)}
          </div>
          <BandColorInput value={b.color} onPick={c => patch(b.id, { color: c })} />
          <BandRangeFields band={b} spec={specs[b.id]} unit={S.unit} shown={shown} stored={stored}
            onSet={(lo, hi) => {
              // Saved as the editor closes, which removing the band also does: not for a band gone.
              const now = useStore.getState().S
              if (bandsOf(now).some(x => x.id === b.id)) saveSpec(withBandRangeSet(now, b.id, lo, hi))
            }} />
          {/* The kits already in use as suggestions, so a kit is picked, not retyped in another case. */}
          <DraftField value={typeof specs[b.id]?.kit === 'string' ? specs[b.id].kit : ''} maxLength={BAND_KIT_MAX} aria-label={t('Kit (optional)')}
            list={kits.length ? kitListId : undefined} placeholder={t('Kit (optional), like “X3”')} onSave={v => saveSpec(withBandKitSet(useStore.getState().S, b.id, v))} />
          <Button variant="danger" size="sm" icon="trash" onClick={() => remove(b.id)}>{t('Remove {0}', b.name)}</Button>
        </div>}
      </div>)}
    </div>}
    {kits.length > 0 && <datalist id={kitListId}>{kits.map(k => <option key={k} value={k} />)}</datalist>}
    {!bands.length && <Button onClick={() => save(starterBands())} style={{ marginBottom: 8 }}>{t('Start with the usual five')}</Button>}
    {bands.length < MAX_BANDS && <Button icon="plus" onClick={add} style={{ marginBottom: 8 }}>{t('Add a band')}</Button>}
    <Button variant="primary" onClick={close}>{t('Done')}</Button>
  </>
}

/**
 * A band's range, low and high in the profile's unit. One value is both: the high field stays
 * empty while the stored high equals the low, showing the low as its placeholder. A band with only
 * `kg` (an older app's, or the starter set) shows it as the low. A range an older app left behind
 * by changing the band's kg (lib/bands.js bandRangeInfo, stale) shows as it was, with a note.
 *
 * While the fields are being typed in they are drafts of this editor, and nothing is saved: saving
 * each keystroke stored every prefix, so a high typed after a low of 20 read "20" as one value and
 * emptied itself on the way to 200, and clearing the low to retype it filled it from the high
 * (review P1-1, P1-2). The range is saved once, when focus leaves the two fields, the editor
 * closes or the page is hidden; only then does one field left empty take the other's value. A field not touched keeps
 * its stored kg, not its value rounded to a tenth for display (review P3-5).
 */
function BandRangeFields({ band, spec, unit, shown, stored, onSet }) {
  const info = bandRangeInfo(band, spec)
  const own = specRange(spec) ? [spec.lo, spec.hi] : band.kg > 0 ? [band.kg, band.kg] : [null, null]
  const lo = shown(own[0]), hi = shown(own[1])
  // One value or a range is decided by the stored kg, not by the values rounded for display.
  const high = own[1] != null && own[1] !== own[0] ? hi : null
  // { lo, hi, loT, hiT }: the typed values and which of the two were typed in, null when nothing is.
  const [draft, setDraft] = useState(null)
  const edit = (key, v) => setDraft(d => ({ lo, hi: high, loT: false, hiT: false, ...d, [key]: v, [key + 'T']: true }))
  const commit = () => {
    const d = latest.current.draft
    if (!d) return
    setDraft(null)
    // A bound not typed in: its stored kg, or none when its field was empty (one value is both).
    const loKg = d.loT ? stored(d.lo) : own[0]
    const hiKg = d.hiT ? stored(d.hi) : high != null ? own[1] : null
    latest.current.onSet(loKg, hiKg)
  }
  const latest = useRef(null)
  latest.current = { draft, onSet, commit }
  // Closing the editor (the row tapped again, the sheet's Done) unmounts the fields without a blur.
  // A page sent to the background or discarded (a phone switching app) has no blur either (review N2).
  useEffect(() => {
    const hide = () => latest.current.commit()
    const vis = () => { if (document.visibilityState === 'hidden') hide() }
    document.addEventListener('visibilitychange', vis)
    window.addEventListener('pagehide', hide)
    return () => {
      document.removeEventListener('visibilitychange', vis)
      window.removeEventListener('pagehide', hide)
      hide()
    }
  }, [])
  const left = e => { if (!e.currentTarget.contains(e.relatedTarget)) commit() }
  const loShown = draft ? draft.lo : lo
  const hiShown = draft ? draft.hi : high
  return <>
    <div className="bandrange" role="group" aria-label={t('Range ({0}, optional)', unit)} onBlur={left}>
      <NumberField className="input" decimal nullable value={loShown ?? ''} placeholder={t('Low')}
        aria-label={t('Low ({0})', unit)} onChange={v => edit('lo', v)} />
      <span className="dim" aria-hidden="true">–</span>
      <NumberField className="input" decimal nullable value={hiShown ?? ''} placeholder={loShown != null ? fmtNum(loShown) : t('High')}
        aria-label={t('High ({0})', unit)} onChange={v => edit('hi', v)} />
    </div>
    {info.stale && <div className="small bandrange-stale" role="status">{t('Changed on another device: check the range')}</div>}
  </>
}

/**
 * Any colour at all, after the swatches: the system's colour picker. Saved once the picker is
 * closed (the native change event), not on every step of a drag through it, so one pick is one
 * edit to sync. Marked as picked while the band's colour is none of the swatches.
 */
function BandColorInput({ value, onPick }) {
  const ref = useRef(null)
  const pick = useRef(onPick)
  pick.current = onPick
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const on = () => { if (/^#[0-9a-f]{6}$/i.test(el.value)) pick.current(el.value.toLowerCase()) }
    el.addEventListener('change', on)
    return () => el.removeEventListener('change', on)
  }, [])
  // A swatch picked meanwhile: the picker opens on the band's colour, not on the last one typed.
  useEffect(() => { if (ref.current && ref.current.value !== value) ref.current.value = value }, [value])
  const own = !inBandPalette(value)
  return <label className={'bandcustom' + (own ? ' on' : '')}>
    <span className="bandswatch bandcustom-sw" style={{ '--band': value }} aria-hidden="true" />
    <input ref={ref} type="color" className="bandcustom-in" defaultValue={value} />
    <span>{t('Any colour')}</span>
  </label>
}

export const bandsSheet = () => useUI.getState().openSheet(close => <BandsSheet close={close} />)

/** "Red + Yellow" as dots, for a plan line or a summary. */
export function BandDots({ ids }) {
  const list = useStore(s => s.S.bands)
  const m = new Map(bandsOf({ bands: list }).map(b => [b.id, b]))
  const picked = setBandsOf({ bands: ids })
  if (!picked.length) return null
  return <span className="banddots" aria-hidden="true">{picked.map(id => <span key={id} className="banddot" style={{ '--band': m.get(id)?.color || '#8d8d8d' }} />)}</span>
}
