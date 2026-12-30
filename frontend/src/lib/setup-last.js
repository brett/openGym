// Last time per setup (band setups PR 5): for a band set, the reps last done at the same setup
// (lib/band-fingerprint.ts setupKey) and the same work-set number, from the history before this
// session, in every routine, skipping excluded sessions; else last session's set at that number
// with its own setup. Muted under the set's setup chip; the chips that fill from it are PR 7.
import { gymSplitView } from './gym-split.js'
import { entryExcluded, lastEntryFor } from './history.ts'
import { isWarmupRow, isSideSet, partialsOf } from './workout-model.ts'
import { setupKey, setupLabel } from './band-fingerprint.ts'
import { rangedBandsOf } from './bands.js'
import { t } from './i18n-core.ts'

const num = v => Number(v) || 0
// Reps and partials of a row or of one side (a side carries its own `lp`, workout-model.ts).
const valueOf = s => ({ r: Math.round(num(s?.r)), lp: partialsOf(s) })
const cache = new WeakMap()

/** `${key}#${n}#${side or -}` → { r, lp, d }, the newest done one, for exercise `exId` in `H`. */
export function setupLastIndex(H, exId) {
  const view = gymSplitView(H, exId)
  const ws = view?.workouts
  if (!Array.isArray(ws)) return new Map()
  let byEx = cache.get(ws)
  if (!byEx) { byEx = new Map(); cache.set(ws, byEx) }
  if (byEx.has(exId)) return byEx.get(exId)
  const idx = new Map()
  // Oldest first, entries in order: a later write is newer and wins.
  for (const w of ws) {
    for (const en of w?.entries || []) {
      if (en?.id !== exId || entryExcluded(w, en)) continue
      let n = 0
      for (const row of en.sets || []) {
        if (!row || isWarmupRow(row)) continue
        n++
        for (const side of isSideSet(row) ? ['L', 'R'] : [null]) {
          const s = side ? row.sides[side] : row
          if (s?.done !== true) continue
          const key = setupKey(row, en, { side })
          if (key) idx.set(`${key}#${n}#${side || '-'}`, { ...valueOf(s), d: w.d })
        }
      }
    }
  }
  byEx.set(exId, idx)
  return idx
}

/** Last time for row `i` of `entry`: exact at its setup, else last session's set at that number. */
export function lastAtSetup(H, entry, i) {
  const row = entry?.sets?.[i]
  if (!row || isWarmupRow(row) || !setupKey(row, entry)) return null
  const n = entry.sets.slice(0, i + 1).filter(x => !isWarmupRow(x)).length
  const idx = setupLastIndex(H, entry.id)
  if (isSideSet(row)) {
    // Each side on its own: its exact match, else last session's same side at that number, which
    // brings its setup's label (a side never borrows the other side's verdict).
    const prev = lastEntryFor(H, entry.id, entry.rid)?.sets?.[n - 1]
    const label = prev ? setupLabel(prev, rangedBandsOf(H)) : ''
    const one = side => {
      const hit = idx.get(`${setupKey(row, entry, { side })}#${n}#${side}`)
      if (hit) return { r: hit.r, lp: hit.lp, exact: true }
      const ps = prev ? (isSideSet(prev) ? prev.sides[side] : prev) : null
      return ps ? { ...valueOf(ps), exact: false } : null
    }
    const L = one('L'), R = one('R')
    if (!L && !R) return null
    return { exact: !!(L?.exact && R?.exact), value: { L, R }, ...(L?.exact && R?.exact ? {} : { label }) }
  } else {
    const hit = idx.get(`${setupKey(row, entry)}#${n}#-`)
    if (hit) return { exact: true, value: { r: hit.r, lp: hit.lp } }
  }
  // Fallback: last session's set at that number. lastEntryFor keeps done work sets only, so this
  // is the n-th DONE work set of that session, not its n-th row (spec, "Last time per setup").
  const prev = lastEntryFor(H, entry.id, entry.rid)?.sets?.[n - 1]
  return prev ? { exact: false, set: prev, label: setupLabel(prev, rangedBandsOf(H)) } : null
}

const repsText = v => (v ? String(v.r) + (v.lp > 0 ? ` +${v.lp}` : '') : '–')
/** "9", "8 +2", "L 8 +2 / R 7", or the fallback's reps and its setup: "9 · 2× Yellow". */
export function lastAtSetupText(last) {
  if (!last) return ''
  if (last.value && 'L' in last.value) {
    const v = last.value
    const text = `${t('L')} ${repsText(v.L)} / ${t('R')} ${repsText(v.R)}`
    return last.label ? `${text} · ${last.label}` : text
  }
  if (last.exact) {
    return repsText(last.value)
  }
  const s = last.set
  const v = isSideSet(s)
    ? `${t('L')} ${repsText(valueOf(s.sides.L))} / ${t('R')} ${repsText(valueOf(s.sides.R))}`
    : repsText(valueOf(s))
  return last.label ? `${v} · ${last.label}` : v
}
