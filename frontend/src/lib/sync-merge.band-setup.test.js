// Band setups PR 2: a set's `rig` (counts, doubling) is a field of the set inside a workout, so it
// syncs with the workout's own per-field merge (mergeEntry, `_f` stamps) and needs no rule of its own.
import { describe, expect, it } from 'vitest'
import { stampChange, mergeStates } from './sync-merge.ts'
import { withDoubled } from './band-setup.ts'

const clone = o => JSON.parse(JSON.stringify(o))
// What the store does on update(): copy, change (an edited workout gets a new _ts), stamp.
function edit(S, fn, wall) {
  const next = clone(S)
  fn(next)
  next.workouts[0]._ts = wall
  next._ts = stampChange(S, next, wall)
  return next
}
const base = () => ({
  _ts: 1000, unit: 'kg', bands: [{ id: 'r', name: 'Red', color: '#eb5757' }], routines: [], measurements: [], bodyweight: [], customEx: [],
  workouts: [{ id: 'w1', d: '2026-12-20', start: 1, end: 2, name: 'Bands', entries: [{ id: '1003', sets: [{ w: 0, r: 10, done: true, bands: ['r'] }] }], _ts: 900 }],
})

describe('a set\'s rig in a synced workout', () => {
  for (const order of ['phone newer', 'laptop newer']) {
    it(`keeps the doubled set and the other device's note (${order})`, () => {
      const S = base()
      const phone = edit(S, s => { s.workouts[0].entries[0].sets[0] = withDoubled({ ...s.workouts[0].entries[0].sets[0], rig: { n: { r: 2 } } }, true) }, order === 'phone newer' ? 5000 : 3000)
      const laptop = edit(S, s => { s.workouts[0].note = 'felt strong' }, order === 'phone newer' ? 3000 : 5000)
      for (const [a, b] of [[phone, laptop], [laptop, phone]]) {
        const w = mergeStates(a, b).workouts[0]
        expect(w.entries[0].sets[0].rig).toEqual({ n: { r: 2 }, dbl: true })
        expect(w.note).toBe('felt strong')
      }
    })
  }

  it('the newer edit of the sets wins whole, a rig taken away included', () => {
    const S = edit(base(), s => { s.workouts[0].entries[0].sets[0].rig = { dbl: true } }, 2000)
    const phone = edit(S, s => { s.workouts[0].entries[0].sets[0] = withDoubled(s.workouts[0].entries[0].sets[0], false) }, 6000)
    const laptop = edit(S, s => { s.workouts[0].entries[0].sets[0].r = 12 }, 4000)
    for (const [a, b] of [[phone, laptop], [laptop, phone]]) {
      const set = mergeStates(a, b).workouts[0].entries[0].sets[0]
      expect('rig' in set).toBe(false)
    }
  })
})
