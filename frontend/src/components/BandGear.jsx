// Band gear (band setups design PR 6, lib/band-gear.ts): the bar, platform and rope pickers and
// the spacers and wedges steppers of a band setup, shared by the band sheet (a set, live or in a
// past workout being edited) and the slot editor (a plan's first set).
import { useState } from 'react'
import { t } from '../lib/i18n.js'
import { GEAR_KINDS, GEAR_RIG_KEY, isEmptyGear } from '../lib/band-gear.ts'
import { SP_WD_MAX } from '../lib/band-setup.ts'
import { Row, SelectRow, Stepper, Button } from './ui.jsx'

const TITLES = { bars: 'Bar', platforms: 'Platform', ropes: 'Rope' }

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
      return <SelectRow key={kind} title={t(TITLES[kind])} value={id}
        onChange={v => onChange({ [k]: v || null })}
        options={[
          { value: '', label: t('None') },
          ...gear[kind].map(e => ({ value: e.id, label: e.name })),
          // A deleted entry still on the set: shown by its kind, so it can be changed.
          ...(known ? [] : [{ value: id, label: t(TITLES[kind]) }]),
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
