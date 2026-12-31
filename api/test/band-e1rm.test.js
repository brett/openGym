/* A set with bands or band gear has no estimated one-rep max (band setups design; the app's
 * onerm.ts hasNoOneRm). The api works some e1RMs out itself: the Coach's records, the cohort and
 * the trainer's lifts. Each leaves those sets out, through coach/core/band-setup.js hasSetup. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { hasSetup } from '../coach/core/band-setup.js';
import { recordsOf } from '../coach/core/context.js';
import { project } from '../trainers/projections.js';
import { tempData, writeState, sampleState } from './helpers.mjs';

const NOW = Date.parse('2026-11-08T12:00:00Z');
const day = n => new Date(NOW - n * 86400000).toISOString().slice(0, 10);
const set = (w, r, extra = {}) => ({ w, r, done: true, ...extra });

test('hasSetup: bands or gear; a doubling or a count alone is none', () => {
  assert.equal(hasSetup(set(20, 8, { bands: ['r'] })), true);
  assert.equal(hasSetup(set(20, 8, { rig: { bar: 'cyberbar' } })), true);
  assert.equal(hasSetup(set(20, 8, { rig: { wd: 1 } })), true);
  assert.equal(hasSetup(set(20, 8)), false);
  assert.equal(hasSetup(set(20, 8, { bands: [], rig: { dbl: true, n: { r: 2 } } })), false);
  assert.equal(hasSetup(set(20, 8, { rig: { sp: 21, bar: ' ' } })), false);
  assert.equal(hasSetup(null), false);
});

test('the Coach\'s records leave band and gear sets out', () => {
  const S = { workouts: [
    { id: 'a', d: day(40), entries: [{ id: '0025', sets: [set(100, 5)] }] },
    { id: 'b', d: day(10), entries: [{ id: '0025', sets: [set(150, 5, { bands: ['r'] }), set(105, 5)] }] },
    { id: 'c', d: day(5), entries: [{ id: '0032', sets: [set(80, 5, { rig: { bar: 'cyberbar' } })] }] },
  ] };
  const r = recordsOf(S, NOW);
  assert.equal(r.find(x => x.id === '0025').best, 122.5);
  assert.equal(r.find(x => x.id === '0032'), undefined);
});

test('the trainer\'s lifts leave band and gear sets out', () => {
  const S = { unit: 'kg', weekStart: 1, workouts: [{ id: 'w1', d: '2026-11-03', name: 'Push', start: 1, end: 2,
    entries: [
      { id: 'bench', sets: [set(150, 5, { bands: ['r'] }), set(90, 5)] },
      { id: 'row', sets: [set(60, 8, { rig: { rope: 'r1' } })] },
    ] }] };
  const p = project(S, { metrics: 'view', workouts: 'view' }, { today: '2026-11-05' });
  assert.deepEqual(p.metrics.stats.lifts, [{ id: 'bench', e1rm: 105, before: null }]);
});

test('the cohort leaves band and gear sets out', async () => {
  const DIR = tempData();
  const cfg = await import('../coach/config.js');
  const jobs = await import('../coach/jobs.js');
  const cohort = await import('../coach/cohort.js');
  const daysAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };
  const lifter = (w, extra) => sampleState({ unit: 'kg', workouts: [{ id: 'w', d: daysAgo(3), name: 'A', start: 1, end: 60001, vol: 0, prs: [],
    entries: [{ id: '0001', sets: [set(w, 5), ...(extra ? [extra] : [])] }] }] });
  cfg.save({ enabled: true, provider: 'fixture', community: true });
  for (const [uid, w] of [['a', 100], ['b', 80], ['c', 60], ['d', 90]]) {
    writeState(DIR, uid, lifter(w, uid === 'a' ? set(200, 5, { bands: ['r'] }) : null));
    jobs.setShare(uid, true);
  }
  cohort.invalidate();
  const ex = cohort.computeCohort('a').exercises.find(x => x.id === '0001');
  assert.equal(ex.you, Math.round(100 * (1 + 5 / 30) * 10) / 10);
});
