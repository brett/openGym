// Band gear (band setups design PR 6, lib/band-gear.ts): the bar, platform and rope pickers and
// the spacers and wedges steppers of a band setup, shared by the band sheet (a set, live or in a
// past workout being edited) and the slot editor (a plan's first set); and Settings, Equipment,
// Bars, platforms and ropes, the sheet that edits S.bandGear.
import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { fmtNum } from '../lib/format.ts'
import { KG_PER_LB, bandRangeText } from '../lib/bands.js'
import {
  GEAR_KINDS, GEAR_RIG_KEY, GEAR_LIST_MAX, GEAR_NAME_MAX, BAR_KG_MAX,
  isEmptyGear, bandGearOf, cleanGear, newGearId, withGearPreset,
} from '../lib/band-gear.ts'
import { GEAR_PRESETS } from '../lib/band-gear-presets.ts'
import { SP_WD_MAX } from '../lib/band-setup.ts'
import { Row, SelectRow, Stepper, Button, NumberField } from './ui.jsx'
import { DraftField } from './Bands.jsx'

const TITLE = { bars: () => t('Bar'), platforms: () => t('Platform'), ropes: () => t('Rope') }

/**
 * `value` is the setup's gear (rigGearOf); `onChange(patch)` gets withRigGear's patch: an id, or
 * null for None; a count for spacers and wedges. `onOpenGear` opens Settings' gear sheet, offered
 * when the profile has no gear yet. A picker shows when its list has entries or the set still
 * names an entry since deleted (so None can clear it); spacers and wedges need no list.
 */
export function GearFields({ value, gear, onChange, onOpenGear }) {
  const [more, setMore] = useState(() => value.sp > 0 || value.wd > 0)
  return <div className="setup-gear" role="group" aria-label={t('Bars, platforms and ropes')}>
    {isEmptyGear(gear) && onOpenGear && <Row icon="kettlebell" iconTint="var(--pink)" title={t('Bars, platforms and ropes')} accessory="chevron" onClick={onOpenGear} />}
    {GEAR_KINDS.filter(kind => gear[kind].length || value[GEAR_RIG_KEY[kind]]).map(kind => {
      const k = GEAR_RIG_KEY[kind]
      const id = value[k] || ''
      const known = !id || gear[kind].some(e => e.id === id)
      return <SelectRow key={kind} title={TITLE[kind]()} value={id}
        onChange={v => onChange({ [k]: v || null })}
        options={[
          { value: '', label: t('None') },
          ...gear[kind].map(e => ({ value: e.id, label: e.name })),
          // A deleted entry still on the set: shown by its kind, so it can be changed.
          ...(known ? [] : [{ value: id, label: TITLE[kind]() }]),
        ]} />
    })}
    {/* One label both ways, as the other disclosure toggles (sheets.jsx, the TM's More): some
        packs translate "Less" as a quantity ("few"), not as "show less". */}
    <Button size="sm" variant="ghost" trailingIcon={more ? 'chevronUp' : 'chevronDown'} aria-expanded={more}
      onClick={() => setMore(m => !m)}>{t('More')}</Button>
    {more && <>
      <Row title={t('Spacers')}><Stepper value={value.sp} min={0} max={SP_WD_MAX} decimal={false} ariaLabel={t('Spacers')} onChange={v => onChange({ sp: v })} /></Row>
      <Row title={t('Wedges')}><Stepper value={value.wd} min={0} max={SP_WD_MAX} decimal={false} ariaLabel={t('Wedges')} onChange={v => onChange({ wd: v })} /></Row>
    </>}
  </div>
}

const update = (...a) => useStore.getState().update(...a)
// One change is one update and one stamp; an emptied gear takes the key away.
const saveGear = next => update(s => {
  const g = cleanGear(next)
  if (isEmptyGear(g)) delete s.bandGear
  else s.bandGear = g
})
const LIST = [
  { kind: 'bars', heading: () => t('Bars'), add: () => t('Add a bar'), name: n => t('Bar {0}', n) },
  { kind: 'platforms', heading: () => t('Platforms'), add: () => t('Add a platform'), name: n => t('Platform {0}', n) },
  { kind: 'ropes', heading: () => t('Ropes'), add: () => t('Add a rope'), name: n => t('Rope {0}', n) },
]

/**
 * A bar's weight in the profile's unit, saved in kg (at most BAR_KG_MAX) once: when the field is
 * left, the entry closes or the page is hidden, never per keystroke (as Bands.jsx BandRangeFields).
 * A field not typed in keeps the stored kg, not its value rounded for display.
 */
function BarWeightField({ bar, unit, onSet }) {
  const lb = unit === 'lb'
  const shown = bar.kg > 0 ? Math.round((lb ? bar.kg / KG_PER_LB : bar.kg) * 10) / 10 : null
  // `edited` apart from the value: a cleared field is null, which is an edit (weight 0), not "no draft".
  const [draft, setDraft] = useState({ edited: false, v: null })
  const latest = useRef(null)
  latest.current = {
    commit: () => {
      const d = latest.current.draft
      if (!d.edited) return
      latest.current.draft = { edited: false, v: null }
      setDraft({ edited: false, v: null })
      const v = Number(d.v)
      latest.current.onSet(v > 0 ? Math.min(BAR_KG_MAX, lb ? v * KG_PER_LB : v) : 0)
    },
    draft, onSet,
  }
  // Closing the entry or the sheet unmounts the field without a blur; a page sent to the
  // background has none either.
  useEffect(() => {
    const hide = () => latest.current.commit()
    const vis = () => { if (document.visibilityState === 'hidden') hide() }
    document.addEventListener('visibilitychange', vis)
    window.addEventListener('pagehide', hide)
    return () => { document.removeEventListener('visibilitychange', vis); window.removeEventListener('pagehide', hide); hide() }
  }, [])
  return <NumberField className="input" decimal nullable value={draft.edited ? (draft.v ?? '') : (shown ?? '')} aria-label={t('Weight ({0})', unit)}
    onChange={v => { const d = { edited: true, v }; latest.current.draft = d; setDraft(d) }} onBlur={() => latest.current.commit()} />
}


function GearSheet({ close }) {
  const S = useStore(s => s.S)
  const gear = bandGearOf(S)
  const unit = S.unit === 'lb' ? 'lb' : 'kg'
  const [editing, setEditing] = useState(null)
  // Read the store at save time: a draft committed on unmount must not write over a newer edit.
  const now = () => bandGearOf(useStore.getState().S)
  const patch = (kind, id, p) => {
    const g = now()
    // An entry removed meanwhile (its weight committed as it unmounts) stays removed.
    if (!g[kind].some(e => e.id === id)) return
    saveGear({ ...g, [kind]: g[kind].map(e => (e.id === id ? { ...e, ...p } : e)) })
  }
  const remove = (kind, id) => {
    const g = now()
    saveGear({ ...g, [kind]: g[kind].filter(e => e.id !== id), dflt: Object.fromEntries(Object.entries(g.dflt).filter(([, v]) => v !== id)) })
    setEditing(null)
  }
  const add = l => {
    const g = now()
    if (g[l.kind].length >= GEAR_LIST_MAX) return
    const id = newGearId(g)
    saveGear({ ...g, [l.kind]: [...g[l.kind], { id, name: l.name(g[l.kind].length + 1), ...(l.kind === 'bars' ? { kg: 0 } : {}) }] })
    setEditing(id)
  }
  const presets = GEAR_PRESETS.filter(p => GEAR_KINDS.some(k => p.gear[k].some(e => !gear[k].some(x => x.id === e.id))))
  return <>
    <h3>{t('Bars, platforms and ropes')}</h3>
    {LIST.map(l => <div key={l.kind} className="gear-list" style={{ marginBottom: 12 }}>
      <div className="muted small">{l.heading()}</div>
      {gear[l.kind].length > 0 && <div className="list menu-list">
        {gear[l.kind].map(e => <div key={e.id} className="gear-row">
          <Row title={e.name} value={l.kind === 'bars' ? bandRangeText([e.kg, e.kg], unit, fmtNum, true) : undefined}
            accessory="chevron" onClick={() => setEditing(editing === e.id ? null : e.id)} />
          {editing === e.id && <div className="bandedit">
            <DraftField value={e.name} maxLength={GEAR_NAME_MAX} aria-label={t('Name')}
              onSave={v => { if (v.trim()) patch(l.kind, e.id, { name: v }) }} />
            {l.kind === 'bars' && <BarWeightField bar={e} unit={unit} onSet={kg => patch('bars', e.id, { kg })} />}
            <Button variant="danger" size="sm" icon="trash" onClick={() => remove(l.kind, e.id)}>{t('Remove {0}', e.name)}</Button>
          </div>}
        </div>)}
      </div>}
      {gear[l.kind].length < GEAR_LIST_MAX && <Button icon="plus" size="sm" onClick={() => add(l)}>{l.add()}</Button>}
    </div>)}
    {!isEmptyGear(gear) && <>
      <div className="muted small">{t('Defaults')}</div>
      {GEAR_KINDS.filter(k => gear[k].length).map(k => <SelectRow key={k} title={TITLE[k]()} value={gear.dflt[GEAR_RIG_KEY[k]] || ''}
        onChange={v => { const g = now(); saveGear({ ...g, dflt: { ...g.dflt, [GEAR_RIG_KEY[k]]: v || undefined } }) }}
        options={[{ value: '', label: t('None') }, ...gear[k].map(e => ({ value: e.id, label: e.name }))]} />)}
      <div className="muted small" style={{ margin: '6px 0 12px' }}>{t('A set’s first band brings these along. A bar’s weight is part of the set’s range.')}</div>
    </>}
    {presets.map(p => <Button key={p.id} onClick={() => saveGear(withGearPreset(now(), p.gear))} style={{ marginBottom: 8 }}>{t(p.label)}</Button>)}
    <Button variant="primary" onClick={close}>{t('Done')}</Button>
  </>
}

/** Settings, Equipment, Bars, platforms and ropes (band setups PR 6): S.bandGear's editor. */
export const gearSheet = () => useUI.getState().openSheet(close => <GearSheet close={close} />)
