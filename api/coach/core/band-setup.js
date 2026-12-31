/* Whether a logged set has a band setup: bands, or band gear (a bar, platform or rope, spacers or
 * wedges). The server's copy of frontend/src/lib/band-setup.ts hasSetup, for the estimated one-rep
 * maxes the api works out itself (coach/core/context.js recordsOf, coach/cohort.js,
 * trainers/projections.js): a band's load changes through the rep, so a set with a setup has no
 * one-rep max, and its added weight alone is only part of the load (frontend onerm.ts hasNoOneRm).
 * frontend/src/lib/coach-parity.test.js holds the two answers together. Pure, no node or DOM imports.
 *
 *   set.bands                  band ids; an id is 1 to 40 of [A-Za-z0-9_.-], at most four distinct
 *   set.rig.bar, .plat, .rope  a gear id, any non-empty string
 *   set.rig.sp, .wd            spacers and wedges, a whole number from 1 to 20
 *
 * A rig with only `dbl` (doubled) or `n` (counts) and no bands is no setup. */

const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v);
const okId = v => typeof v === 'string' && /^[\w.-]{1,40}$/.test(v) && !(v in Object.prototype);
const gearId = v => typeof v === 'string' && v.trim() !== '';
const gearCount = v => { const n = Number(v); return v != null && v !== '' && Number.isInteger(n) && n >= 1 && n <= 20; };

export function hasSetup(set) {
  if (!isMap(set)) return false;
  if (Array.isArray(set.bands) && set.bands.some(okId)) return true;
  const rig = isMap(set.rig) ? set.rig : null;
  if (!rig) return false;
  return gearId(rig.bar) || gearId(rig.plat) || gearId(rig.rope) || gearCount(rig.sp) || gearCount(rig.wd);
}
