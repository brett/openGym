import { describe, it, expect } from 'vitest'
import { bestSetOf, e1rmSeries, best1RM, is1RMRecord, hasNoOneRm } from './onerm.ts'
import { insightsFor, sessionInsights } from './coach-insights.js'
import { topLiftsOf } from './report.js'
import { performanceTrend } from './deload-cycle.js'
import { perSetSessions } from './per-set.js'
import { relativeSeries } from './relative-strength.js'
import { resolveCurrent } from './structuralBalance.js'
import { biggestPr } from './wrapped.js'

// Band setups design: a set done with bands or band gear (a bar, platform, rope, spacers or wedges)
// has no estimated one-rep max, because a band's load changes through the rep. Its added weight is
// only part of the load, so an estimate from it is neither the lift's max nor comparable with one.
// Every e1RM in the app comes from bestSetOf or reads the same rule (hasNoOneRm).
const LIFT = '0025' // barbell bench press
const SQUAT = '0043'
const done = (w, r, extra = {}) => ({ w, r, done: true, ...extra })
const band = (w, r, extra = {}) => done(w, r, { bands: ['r'], ...extra })
const gear = (w, r, extra = {}) => done(w, r, { rig: { bar: 'cyberbar' }, ...extra })
const entry = (sets, id = LIFT) => ({ id, target: { mode: 'reps' }, sets })
const DAY = 86400000
const T0 = Date.parse('2026-06-01T10:00:00Z')
const wo = (i, entries, extra = {}) => ({ id: 'w' + i, d: new Date(T0 + i * DAY).toISOString().slice(0, 10), start: T0 + i * DAY, name: 'Push', entries, ...extra })
const state = (workouts, extra = {}) => ({ unit: 'kg', workouts, bodyweight: [], ...extra })

describe('hasNoOneRm', () => {
  it('is true for bands and for gear, false for a plain row or a rig that is no setup', () => {
    expect(hasNoOneRm(band(20, 8))).toBe(true)
    expect(hasNoOneRm(gear(20, 8))).toBe(true)
    expect(hasNoOneRm(done(20, 8, { rig: { sp: 2 } }))).toBe(true)
    expect(hasNoOneRm(done(20, 8))).toBe(false)
    // A doubling or a count left behind without bands is no setup (band-setup.ts hasSetup).
    expect(hasNoOneRm(done(20, 8, { rig: { dbl: true, n: { r: 2 } } }))).toBe(false)
    expect(hasNoOneRm(done(20, 8, { bands: [] }))).toBe(false)
    expect(hasNoOneRm(null)).toBe(false)
  })
})

describe('bestSetOf leaves band and gear sets out', () => {
  it('a band set with added weight has no estimate', () => {
    expect(bestSetOf(entry([band(40, 8)]))).toBeNull()
    expect(bestSetOf(entry([gear(40, 8)]))).toBeNull()
  })
  it('a per-side band row has none either', () => {
    expect(bestSetOf(entry([band(20, 16, { sides: { L: { w: 20, r: 8, done: true }, R: { w: 20, r: 8, done: true } } })]))).toBeNull()
  })
  it('in a mixed entry the plain set is the estimate, however heavy the band set', () => {
    expect(bestSetOf(entry([band(100, 5), done(60, 5)]))).toEqual({ est: 70, w: 60, r: 5 })
  })
  it('plain, body-weight-with-weight and doubled-without-bands sets keep their estimate', () => {
    expect(bestSetOf(entry([done(100, 5)]))?.est).toBe(116.7)
    expect(bestSetOf(entry([done(10, 6)], '0651'))?.est).toBeGreaterThan(0) // weighted pull-up
    expect(bestSetOf(entry([done(100, 5, { rig: { dbl: true } })]))?.est).toBe(116.7)
  })
})

describe('the history reads past band sets', () => {
  const S = () => state([
    wo(0, [entry([done(80, 5)])]),
    wo(1, [entry([band(120, 5)])]),
    wo(2, [entry([band(150, 3), done(85, 5)])]),
  ])
  it('e1rmSeries has no point for a band-only session and the plain set for a mixed one', () => {
    expect(e1rmSeries(S(), LIFT, 'epley').map(p => [p.w, p.r])).toEqual([[80, 5], [85, 5]])
  })
  it('best1RM (and so the training max it seeds) is the best plain set', () => {
    expect(best1RM(S(), LIFT, 'epley')).toMatchObject({ w: 85, r: 5 })
    expect(best1RM(state([wo(0, [entry([band(120, 5)])])]), LIFT, 'epley')).toBeNull()
  })
  it('a band session is no e1RM record', () => {
    expect(is1RMRecord(state([wo(0, [entry([done(80, 5)])])]), LIFT, entry([band(200, 5)]))).toBeNull()
  })
})

describe('the coach, the debrief and the report', () => {
  const ws = [
    wo(0, [entry([done(80, 5)])]),
    wo(1, [entry([band(150, 5)])]),
    wo(2, [entry([done(82.5, 5), band(160, 5)])]),
  ]
  it('insightsFor counts a lift\'s plain sessions only', () => {
    const [lift] = insightsFor(state(ws), { from: ws[0].d, to: ws[2].d }).strength
    expect(lift.points.map(p => p.y)).toEqual([93.3, 96.3])
    expect(lift.sessions).toBe(2)
  })
  it('sessionInsights compares plain sets, and a band-only lift has no line', () => {
    const lifts = sessionInsights(state(ws), ws[2]).lifts
    expect(lifts).toEqual([expect.objectContaining({ id: LIFT, w: 82.5, r: 5, est: 96.3, prev: null })])
    expect(sessionInsights(state(ws), ws[1]).lifts).toEqual([])
  })
  it('the report trend skips band sets', () => {
    const r = { from: ws[0].d, to: ws[2].d }
    const [top] = topLiftsOf(state(ws), ws, r)
    expect(top.points.map(p => p.w)).toEqual([80, 82.5])
  })
})

describe('the other e1RM readers', () => {
  it('the deload trigger does not read a band set as a stronger session', () => {
    const sess = (d, id, sets) => ({ id: d + id, d, entries: [{ id, sets }] })
    const S = { weekStart: 1, workouts: [
      sess('2026-10-12', 'a', [done(100, 5)]), sess('2026-10-14', 'b', [done(80, 5)]),
      sess('2026-10-27', 'a', [done(95, 5), band(150, 5)]), sess('2026-10-29', 'b', [done(75, 5), band(150, 5)]),
    ] }
    expect(performanceTrend(S, '2026-11-04').trend).toBe('falling')
  })
  it('the per-set e1RM chart has no point for a band set; its weight chart keeps it', () => {
    const ws = [wo(0, [entry([done(60, 8), band(80, 8)])])]
    expect(perSetSessions(ws, LIFT, { metric: 'e1rm', formula: 'epley' })[0].sets.map(s => s.n)).toEqual([1])
    expect(perSetSessions(ws, LIFT)[0].sets.map(s => s.n)).toEqual([1, 2])
  })
  it('relative strength on the e1RM basis skips band sets, the top-set basis does not', () => {
    const S = state([wo(0, [entry([done(60, 5), band(100, 5)])], { bw: 80 })])
    expect(relativeSeries(S, LIFT, { basis: 'e1rm', formula: 'epley' })[0].load).toBe(70)
    expect(relativeSeries(S, LIFT, { basis: 'top' })[0].load).toBe(100)
    expect(relativeSeries(state([wo(0, [entry([band(100, 5)])], { bw: 80 })]), LIFT, { basis: 'e1rm' })).toEqual([])
  })
  it('the strength balance estimates from plain sets', () => {
    const S = state([wo(0, [entry([done(60, 5), gear(100, 5)])])])
    expect(resolveCurrent(S, [LIFT], 80).estKg).toBeCloseTo(70)
    expect(resolveCurrent(state([wo(0, [entry([band(100, 5)])])]), [LIFT], 80)).toBeNull()
  })
  it('wrapped\'s biggest record is measured on plain sets', () => {
    const before = wo(-200, [entry([done(80, 5)]), entry([done(100, 5)], SQUAT)])
    const year = wo(0, [entry([done(82.5, 5), band(140, 5)]), entry([done(110, 5)], SQUAT)], { prs: [LIFT, SQUAT] })
    const S = state([before, year])
    expect(biggestPr(S, 2026)).toMatchObject({ id: SQUAT, w: 110, gain: 10 })
    const onlyBand = wo(0, [entry([band(140, 5)])], { prs: [LIFT] })
    expect(biggestPr(state([onlyBand]), 2026)).toBeNull()
  })
  it('a record a band set earned is no plain record: the plain set beside it must beat the plain best', () => {
    // Codex round 1: plain 100 before, then plain 60 beside a band set that took the record.
    const before = wo(-200, [entry([done(100, 5)])])
    const year = wo(0, [entry([done(60, 5), band(140, 5)])], { prs: [LIFT] })
    expect(biggestPr(state([before, year]), 2026)).toBeNull()
    // Within the year too: plain 100 in March, then 60 beside a band record in June.
    const march = wo(-80, [entry([done(100, 5)])], { prs: [LIFT] })
    expect(biggestPr(state([march, year]), 2026)).toMatchObject({ id: LIFT, w: 100, d: march.d })
    // A plain set that does beat it still counts.
    const heavier = wo(0, [entry([done(105, 5), band(140, 5)])], { prs: [LIFT] })
    expect(biggestPr(state([before, heavier]), 2026)).toMatchObject({ id: LIFT, w: 105, gain: 5 })
  })
})
