// Last time per setup (band setups PR 5): for a band set, the reps last done at the same setup
// (lib/band-fingerprint.ts setupKey) and the same work-set number, from the history before this
// session, in every routine, skipping excluded sessions; else last session's set at that number
// with its own setup, labelled with the bands and gear of `H` (the stored state, band setups PR 6).
// Muted under the set's setup chip; the chips that fill from it are PR 7.
import { gymSplitView } from './gym-split.js'
import { entryExcluded, entryRoutineId, lastAcrossRoutines } from './history.ts'
import { isWarmupRow, isSideSet, partialsOf, hasCompletedWork } from './workout-model.ts'
import { setupKey, setupLabel } from './band-fingerprint.ts'
import { rangedBandsOf } from './bands.js'
import { bandGearOf } from './band-gear.ts'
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

/**
 * The entry of the exercise's last session for "last time": lastEntryFor's choice (this gym's
 * sessions, the routine's own first unless last time means any workout, the first entry for the
 * routine in a workout, excluded sessions skipped), except that a session counts once any work
 * set has work in it, a per-side set with one side done included (hasCompletedWork). lastEntryFor
 * wants a fully done row, so a unilateral set saved with one side done would vanish from the line
 * and an older session would answer for it; its other callers keep that rule.
 */
function lastSessionEntry(H, exId, rid) {
  const ws = gymSplitView(H, exId)?.workouts || []
  const pick = slot => {
    for (let k = ws.length - 1; k >= 0; k--) {
      const w = ws[k]
      const en = (w?.entries || []).find(e => e && e.id === exId && (!slot || entryRoutineId(w, e) === slot))
      if (!en || entryExcluded(w, en)) continue
      if ((en.sets || []).some(x => x && !isWarmupRow(x) && hasCompletedWork(x))) return en
    }
    return null
  }
  return (rid && !lastAcrossRoutines(H) && pick(rid)) || pick(null)
}

/**
 * Last session's work row number `n` of the exercise (lastSessionEntry), counted as the list
 * counts it: every work row, done or not.
 */
function lastSessionRow(H, exId, rid, n) {
  const en = lastSessionEntry(H, exId, rid)
  return en ? en.sets.filter(x => x && !isWarmupRow(x))[n - 1] || null : null
}
const sideDone = (row, side) => row.sides?.[side]?.done === true
// Whether a fallback row says anything: done, or (per side) a side done, as the exact index and
// the session choice read it.
const rowDone = row => !!row && hasCompletedWork(row)

/** Last time for row `i` of `entry`: exact at its setup, else last session's set at that number. */
export function lastAtSetup(H, entry, i) {
  const row = entry?.sets?.[i]
  if (!row || isWarmupRow(row) || !setupKey(row, entry)) return null
  const n = entry.sets.slice(0, i + 1).filter(x => !isWarmupRow(x)).length
  const idx = setupLastIndex(H, entry.id)
  if (isSideSet(row)) {
    // Each side on its own: its exact match, else last session's same side at that number, which
    // brings its setup's label (a side never borrows the other side's verdict).
    const prev = lastSessionRow(H, entry.id, entry.rid, n)
    const label = prev ? setupLabel(prev, rangedBandsOf(H), bandGearOf(H)) : ''
    const one = side => {
      const hit = idx.get(`${setupKey(row, entry, { side })}#${n}#${side}`)
      if (hit) return { r: hit.r, lp: hit.lp, exact: true }
      const ps = !prev ? null : isSideSet(prev) ? (sideDone(prev, side) ? prev.sides[side] : null) : (prev.done === true ? prev : null)
      return ps ? { ...valueOf(ps), exact: false } : null
    }
    const L = one('L'), R = one('R')
    if (!L && !R) return null
    return { exact: !!(L?.exact && R?.exact), value: { L, R }, ...(L?.exact && R?.exact ? {} : { label }) }
  } else {
    const hit = idx.get(`${setupKey(row, entry)}#${n}#-`)
    if (hit) return { exact: true, value: { r: hit.r, lp: hit.lp } }
  }
  // Fallback: last session's set at that number, when it was done (spec, "Last time per setup").
  const prev = lastSessionRow(H, entry.id, entry.rid, n)
  return rowDone(prev) ? { exact: false, set: prev, label: setupLabel(prev, rangedBandsOf(H), bandGearOf(H)) } : null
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
    ? `${t('L')} ${repsText(sideDone(s, 'L') ? valueOf(s.sides.L) : null)} / ${t('R')} ${repsText(sideDone(s, 'R') ? valueOf(s.sides.R) : null)}`
    : repsText(valueOf(s))
  return last.label ? `${v} · ${last.label}` : v
}
