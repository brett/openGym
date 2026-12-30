import Icon from './Icon.jsx'
import { t } from '../lib/i18n.js'
import { recordHintText } from '../lib/set-records.js'

// The record marks of lib/set-records.js, in the workout, in History and on the day's workout.
// A record is said in words, not only with the trophy, so each kind reads as the claim it is.

/**
 * The words for one record kind. On an assistance machine the load is help, so less is more. A set
 * with a setup (bands or gear, lib/band-fingerprint.ts) holds its reps against that setup.
 */
export function recordKindLabel(kind, assisted = false, setup = false) {
  if (kind === 'weight') return assisted ? t('Least help yet') : t('Heaviest yet')
  if (kind === 'reps') return setup ? t('Most reps at this setup') : assisted ? t('Most reps with this help') : t('Most reps at this weight')
  if (kind === 'e1rm') return t('Best e1RM')
  if (kind === 'volume') return t('Biggest set')
  return ''
}
export const recordKindsText = (kinds, assisted, setup = false) => (kinds || []).map(k => recordKindLabel(k, assisted, setup)).filter(Boolean).join(' · ')

/** Under a set row: the trophy and what kind of record the set just set. */
export function RecordMark({ kinds, assisted, setup = false }) {
  const text = recordKindsText(kinds, assisted, setup)
  if (!text) return null
  return <div className="setrec" role="status">
    <Icon name="trophy" /><span><b>{t('Record!')}</b> {text}</span>
  </div>
}

/** After a set in History or the day view: a small trophy with the kinds as its name. */
export function RecordBadge({ kinds, assisted, setup = false }) {
  const text = recordKindsText(kinds, assisted, setup)
  if (!text) return null
  return <span className="setrec-mark" role="img" aria-label={t('Record: {0}', text)} title={text}><Icon name="trophy" /></span>
}

export { recordHintText }

/** Under the next open set: how close it is to a record, quietly. */
export function RecordHintLine({ hint }) {
  const text = recordHintText(hint)
  if (!text) return null
  return <div className="setrec-hint"><Icon name="chartLine" /><span>{text}</span></div>
}
