// The sports that came after the first fourteen: grappling, snowboarding and backcountry touring.
// Each one by every road an activity takes in (a name, Apple Health, Health Connect, a Strava
// archive), what it asks of the muscles, and what it leaves alone: a stored entry keeps the sport
// it was logged with.
import { readFileSync } from 'node:fs'
import { describe, it, expect } from 'vitest'
import {
  SPORTS, SPORT_LABEL, SPORT_ICON, SPORT_LOAD, EFFORT_SCALE, readActivity, activitiesOf, activityStimuli, withActivity, sportOfName, hkSportName,
  activitiesFromStravaExport, activitiesFromHealthExport, healthActivityId, mergeImportedActivities, mergeHealthActivities, splitSportWorkouts,
} from './activities.js'
import { hashId } from './weigh-ins.js'
import { kindOfSport } from './cardio-goals.js'
import { fatigueOf } from './recovery.ts'
import { MUSCLES } from './muscles.ts'
import { parseCSV } from './import-csv.js'

const at = (iso, h = 18) => new Date(`${iso}T${String(h).padStart(2, '0')}:00:00`).getTime()
const java = readFileSync(new URL('../../android/app/src/main/java/ch/duartesantos/opengym/HealthRead.java', import.meta.url), 'utf8')
const swift = readFileSync(new URL('../../ios/App/App/AppleHealthPlugin.swift', import.meta.url), 'utf8')
// The sport a Health Connect exercise type is filed under in HealthRead.java's table.
const hcSport = type => {
  const hit = [...java.matchAll(/sport\("(\w+)",([^;]*)\);/g)].find(m => new RegExp(`EXERCISE_TYPE_${type}\\b`).test(m[2]))
  return hit ? hit[1] : null
}
// The sport AppleHealthPlugin.swift's sportName returns for an HKWorkoutActivityType case.
const ahSport = type => {
  const hit = [...swift.matchAll(/case ([^:]+): return "(\w+)"/g)].find(m => new RegExp(`\\.${type}\\b`).test(m[1]))
  return hit ? hit[2] : null
}
const STRAVA_HEAD = 'Activity ID,Activity Date,Activity Name,Activity Type,Activity Description,Elapsed Time,Distance,Max Heart Rate,Elapsed Time,Distance'
const strava = (type, name = 'Session') => activitiesFromStravaExport(parseCSV([STRAVA_HEAD, `1,"Jan 4, 2027, 9:00:00 AM",${name},${type},,1,1,1,7200,0`].join('\n')))[0]?.sport
const hkExport = type => activitiesFromHealthExport(`<HealthData><Workout workoutActivityType="HKWorkoutActivityType${type}" duration="60" durationUnit="min" sourceName="Watch" startDate="2027-01-04 09:00:00 +0100"/></HealthData>`)[0]?.sport
// Fatigue the morning after one session of `sport` lasting `min` minutes.
const after = (sport, min, extra = {}) => {
  const start = at('2027-01-04', 9), now = at('2027-01-04', 21)
  const S = { activities: { a: { d: '2027-01-04', sport, min, at: start, ...extra } } }
  return fatigueOf([], now, { activities: activityStimuli(S, now) })
}

describe('sports: every one is complete', () => {
  it('has a label, an icon and a load on the existing scale', () => {
    for (const s of SPORTS) {
      expect(SPORT_LABEL[s], s).toBeTruthy()
      expect(SPORT_ICON[s], s).toBeTruthy()
      const load = SPORT_LOAD[s]
      expect(load, s).toBeTruthy()
      // the scale the first fourteen sit on: yoga's 0.5 to climbing's 3.5 sets per 30 minutes
      expect(load.sets, s).toBeGreaterThanOrEqual(0.5)
      expect(load.sets, s).toBeLessThanOrEqual(3.5)
      for (const [slug, w] of Object.entries(load.muscles)) {
        expect(MUSCLES, `${s}: ${slug}`).toContain(slug)
        expect(w, `${s}: ${slug}`).toBeGreaterThan(0)
        expect(w, `${s}: ${slug}`).toBeLessThanOrEqual(1)
      }
    }
  })
})

describe('sports: grappling', () => {
  it('is a sport of its own, kept when read back', () => {
    expect(SPORTS).toContain('grapple')
    expect(SPORT_LABEL.grapple).toBe('Grappling')
    expect(readActivity({ d: '2027-01-04', sport: 'grapple', min: 90 }).sport).toBe('grapple')
  })
  it('takes BJJ, judo, wrestling and sambo by name; striking stays boxing and martial arts', () => {
    for (const name of ['BJJ', 'Jiu-Jitsu', 'Brazilian jiu jitsu', 'Jiujitsu open mat', 'Judo', 'Wrestling practice', 'No-gi grappling', 'Grappling', 'Sambo'])
      expect(sportOfName(name), name).toBe('grapple')
    for (const name of ['Boxing', 'Kickboxing', 'Muay Thai', 'MMA', 'Karate', 'Taekwondo', 'Martial arts', 'Kampfsport'])
      expect(sportOfName(name), name).toBe('fight')
  })
  it('Apple Health Wrestling is grappling; Martial Arts stays boxing and martial arts', () => {
    expect(hkSportName('HKWorkoutActivityTypeWrestling')).toBe('grapple')
    expect(hkSportName('HKWorkoutActivityTypeMartialArts')).toBe('fight')
    expect(hkExport('Wrestling')).toBe('grapple')
    expect(ahSport('wrestling')).toBe('grapple')
    expect(ahSport('martialArts')).toBe('fight')
    expect(ahSport('boxing')).toBe('fight')
  })
  it('Health Connect has no wrestling: Martial Arts stays boxing and martial arts', () => {
    expect(hcSport('MARTIAL_ARTS')).toBe('fight')
    expect(hcSport('BOXING')).toBe('fight')
    expect(java).not.toMatch(/EXERCISE_TYPE_WRESTLING/)
  })
  it('a Strava workout named for it is grappling', () => {
    expect(strava('Workout', 'BJJ')).toBe('grapple')
    expect(strava('Workout', 'Boxing')).toBe('fight')
  })
  it('a normal 90-minute class gives the forearms about nine sets', () => {
    const S = { activities: { a: { d: '2027-01-04', sport: 'grapple', min: 90, at: at('2027-01-04', 19) } } }
    const [stim] = activityStimuli(S, at('2027-01-05', 8))
    expect(stim.sets.forearm).toBeCloseTo(9, 5)
    expect(stim.sets.adductors).toBeCloseTo(4.5, 5)
    const f = after('grapple', 90)
    expect(f.forearm).toBeGreaterThan(f.quadriceps)
    expect(f.forearm).toBeGreaterThan(0)
  })
  it('counts as cardio of any kind, as boxing does', () => {
    expect(kindOfSport('grapple')).toBe(kindOfSport('fight'))
  })
})

describe('sports: snowboarding', () => {
  it('is a sport of its own, kept when read back', () => {
    expect(SPORTS).toContain('snowboard')
    expect(SPORT_LABEL.snowboard).toBe('Snowboarding')
    expect(readActivity({ d: '2027-01-04', sport: 'snowboard', min: 240 }).sport).toBe('snowboard')
  })
  it('takes snowboarding by name; skiing stays skiing', () => {
    for (const name of ['Snowboarding', 'Snowboard day', 'snowboarden']) expect(sportOfName(name), name).toBe('snowboard')
    for (const name of ['Skiing', 'Ski day', 'Skifahren', 'Langlauf', 'Cross-country ski']) expect(sportOfName(name), name).toBe('ski')
  })
  it('Health Connect, Apple Health and Strava snowboarding is snowboarding; their skiing stays skiing', () => {
    expect(hcSport('SNOWBOARDING')).toBe('snowboard')
    expect(hcSport('SKIING')).toBe('ski')
    expect(ahSport('snowboarding')).toBe('snowboard')
    expect(ahSport('downhillSkiing')).toBe('ski')
    expect(hkSportName('HKWorkoutActivityTypeSnowboarding')).toBe('snowboard')
    expect(hkSportName('HKWorkoutActivityTypeDownhillSkiing')).toBe('ski')
    expect(hkExport('Snowboarding')).toBe('snowboard')
    expect(strava('Snowboard')).toBe('snowboard')
    expect(strava('Alpine Ski')).toBe('ski')
    expect(strava('NordicSki')).toBe('ski')
  })
  it('works the legs, the shins and the trunk; counts as skiing for cardio goals, as it did', () => {
    const f = after('snowboard', 120)
    for (const m of ['quadriceps', 'gluteal', 'calves', 'tibialis', 'obliques', 'abs']) expect(f[m], m).toBeGreaterThan(0)
    expect(f.lats).toBe(0)
    expect(kindOfSport('snowboard')).toBe('ski')
  })
})

describe('sports: backcountry touring', () => {
  it('is one sport for ski touring and splitboarding, kept when read back', () => {
    expect(SPORTS).toContain('backcountry')
    expect(SPORT_LABEL.backcountry).toBe('Ski touring & splitboarding')
    expect(readActivity({ d: '2027-01-04', sport: 'backcountry', min: 240 }).sport).toBe('backcountry')
  })
  it('takes touring, skimo, splitboarding and ski randonnée by name; a hike stays a hike', () => {
    for (const name of ['Backcountry', 'Backcountry snowboarding', 'Backcountry ski', 'Ski touring', 'Skitouring', 'Skimo race', 'Splitboard tour', 'Splitboarding',
      'Ski randonnée', 'Ski randonnee', 'Ski rando', 'Ski de randonnée', 'Randonnée à ski', 'Skitour', 'Skitouren', 'Scialpinismo'])
      expect(sportOfName(name), name).toBe('backcountry')
    for (const name of ['Backcountry day', 'Backcountry boarding', 'Backcountry riding']) expect(sportOfName(name), name).toBe('backcountry')
    for (const name of ['Hiking', 'Randonnée', 'Wandern', 'Backcountry hike', 'Backcountry hiking']) expect(sportOfName(name), name).toBe('hike')
    // a backcountry run or ride is still a run or a ride
    expect(sportOfName('Backcountry trail run')).toBe('run')
    expect(sportOfName('Backcountry mountain bike')).toBe('ride')
    expect(sportOfName('Backcountry swim')).toBe('swim')
    expect(sportOfName('Backcountry riding MTB')).toBe('ride')
    expect(sportOfName('Backcountry tour on a mountain bike')).toBe('ride')
    expect(sportOfName('Skiing')).toBe('ski')
    expect(sportOfName('Snowboarding')).toBe('snowboard')
  })
  it('Strava Backcountry Ski is touring; Health Connect and Apple Health have no type for it, so their skiing stays skiing', () => {
    expect(strava('Backcountry Ski')).toBe('backcountry')
    expect(strava('BackcountrySki')).toBe('backcountry')
    expect(strava('Alpine Ski')).toBe('ski')
    expect(strava('Workout', 'Skimo intervals')).toBe('backcountry')
    expect(hcSport('SKIING')).toBe('ski')
    expect(hkSportName('HKWorkoutActivityTypeCrossCountrySkiing')).toBe('ski')
    expect(java).not.toMatch(/"backcountry"/)
    expect(swift).not.toMatch(/"backcountry"/)
  })
  it('counts as skiing for cardio goals, as it did', () => {
    expect(kindOfSport('backcountry')).toBe('ski')
  })
  it('a 4-hour tour is mostly the climb: hips, hamstrings and calves, and more load in all than 4 hours on the lifts', () => {
    const touring = after('backcountry', 240), riding = after('snowboard', 240)
    const total = f => Object.values(f).reduce((n, v) => n + v, 0)
    // Four hours of either reaches the cap of 12 sets on the legs they share, so the totals are
    // closer than the sets asked: touring asks a third more sets, and reads heavier in all.
    const asked = sport => Object.values(activityStimuli({ activities: { a: { d: '2027-01-04', sport, min: 240, at: at('2027-01-04', 9) } } }, at('2027-01-04', 21))[0].sets).reduce((n, v) => n + v, 0)
    expect(asked('backcountry')).toBeGreaterThan(asked('snowboard') * 1.3)
    expect(total(touring)).toBeGreaterThan(total(riding) * 1.1)
    for (const m of ['hip-flexors', 'hamstring']) {
      expect(touring[m], m).toBeGreaterThan(0.3)
      expect(riding[m], m).toBe(0)
    }
    expect(touring.calves).toBeGreaterThan(riding.calves)
    expect(touring.gluteal).toBeGreaterThan(riding.gluteal)
    // and the board's own work stays the board's: shins and the trunk's turning
    expect(riding.tibialis).toBeGreaterThan(touring.tibialis)
    expect(riding.obliques).toBeGreaterThan(touring.obliques)
    // in sets, before the cap: touring asks more of its sport per minute than the lifts do
    expect(SPORT_LOAD.backcountry.sets).toBeGreaterThan(SPORT_LOAD.snowboard.sets)
  })
  it('scales by its minutes like every other sport: two hours is half of four, before the cap', () => {
    const now = at('2027-01-05', 8)
    const sets = min => activityStimuli({ activities: { a: { d: '2027-01-04', sport: 'backcountry', min, at: at('2027-01-04', 8) } } }, now)[0].sets
    for (const [m, v] of Object.entries(sets(240))) expect(sets(120)[m], m).toBeCloseTo(v / 2, 9)
  })
})

describe('activities: effort', () => {
  it('keeps easy and hard; normal is no field at all, and anything else is dropped', () => {
    const base = { d: '2027-01-04', sport: 'grapple', min: 90 }
    expect(readActivity({ ...base, effort: 'easy' }).effort).toBe('easy')
    expect(readActivity({ ...base, effort: 'hard' }).effort).toBe('hard')
    for (const effort of ['normal', 'brutal', 3, null, undefined]) expect(readActivity({ ...base, effort }), String(effort)).not.toHaveProperty('effort')
    expect(withActivity({}, 'a', { ...base, effort: 'hard' }, 5).a).toMatchObject({ effort: 'hard', _ts: 5 })
  })
  it('scales the load by 0.6 or 1.4, before the per-session cap', () => {
    expect(EFFORT_SCALE).toEqual({ easy: 0.6, hard: 1.4 })
    const now = at('2027-01-05', 8)
    const forearm = effort => activityStimuli({ activities: { a: { d: '2027-01-04', sport: 'grapple', min: 90, at: at('2027-01-04', 19), ...(effort ? { effort } : {}) } } }, now)[0].sets.forearm
    expect(forearm()).toBeCloseTo(9, 5)
    expect(forearm('easy')).toBeCloseTo(5.4, 5)
    expect(forearm('hard')).toBeCloseTo(12.6, 5)
    // a hard class reaches the cap of 12 sets per muscle per session: the same as 12 would give
    const end = at('2027-01-04', 9) + 90 * 60e3
    const twelve = fatigueOf([], at('2027-01-04', 21), { activities: [{ timestamp: end, sets: { forearm: 12 } }] }).forearm
    expect(after('grapple', 90, { effort: 'hard' }).forearm).toBeCloseTo(twelve, 9)
    expect(after('grapple', 90, { effort: 'easy' }).forearm).toBeLessThan(after('grapple', 90).forearm)
  })
  it('an entry without one, as every entry before it, loads as it always did', () => {
    const now = at('2027-01-05', 8)
    const S = { activities: { a: { d: '2027-01-04', sport: 'run', min: 45, at: at('2027-01-04', 7) } } }
    expect(activityStimuli(S, now)[0].sets.calves).toBeCloseTo(3 * 45 / 30 * 0.8, 9)
  })
})

describe('sports: a session imported again stays one', () => {
  // Ids from a file hash the sport; one that moved to a sport of its own keeps the id the old
  // rules gave it, so importing the same file again adds nothing, and a removed one stays removed.
  const start = Date.parse('2027-01-04T09:00:00+01:00')
  it('an Apple Health export: snowboarding and wrestling keep the ids skiing and boxing gave them', () => {
    const xml = type => `<HealthData><Workout workoutActivityType="HKWorkoutActivityType${type}" duration="60" durationUnit="min" sourceName="Watch" startDate="2027-01-04 09:00:00 +0100"/></HealthData>`
    expect(activitiesFromHealthExport(xml('Snowboarding'))[0].id).toBe('i' + hashId(`${start}|ski|60`))
    expect(activitiesFromHealthExport(xml('Wrestling'))[0].id).toBe('i' + hashId(`${start}|fight|60`))
    const list = activitiesFromHealthExport(xml('Snowboarding'))
    expect(mergeImportedActivities({ activities: { [list[0].id]: { _ts: 5 } } }, list)).toBe(0)
  })
  it('a Strava archive: Snowboard and Backcountry Ski keep the ids skiing gave them', () => {
    const t = Date.UTC(2027, 0, 4, 9)
    const row = type => activitiesFromStravaExport(parseCSV([STRAVA_HEAD, `1,"Jan 4, 2027, 9:00:00 AM",Day out,${type},,1,1,1,7200,0`].join('\n')))[0]
    expect(row('Snowboard')).toMatchObject({ sport: 'snowboard', id: 'i' + hashId(`${t}|ski|120`) })
    expect(row('Backcountry Ski')).toMatchObject({ sport: 'backcountry', id: 'i' + hashId(`${t}|ski|120`) })
  })
  it('a tour named in French was a hike, and keeps the id a hike gave it', () => {
    const t = Date.UTC(2027, 0, 4, 9)
    const row = name => activitiesFromStravaExport(parseCSV([STRAVA_HEAD, `1,"Jan 4, 2027, 9:00:00 AM",${name},Workout,,1,1,1,7200,0`].join('\n')))[0]
    for (const name of ['Ski randonnée', 'Ski de randonnée', 'Randonnée à ski']) expect(row(name), name).toMatchObject({ sport: 'backcountry', id: 'i' + hashId(`${t}|hike|120`) })
    expect(row('Ski touring')).toMatchObject({ sport: 'backcountry', id: 'i' + hashId(`${t}|ski|120`) })
    // whatever the old rules made of the name, word for word
    expect(row('Ski touring / hiking')).toMatchObject({ sport: 'backcountry', id: 'i' + hashId(`${t}|hike|120`) })
    expect(row('Ski touring - randonnées')).toMatchObject({ sport: 'backcountry', id: 'i' + hashId(`${t}|ski|120`) })
    expect(row('Backcountry snowboarding')).toMatchObject({ sport: 'backcountry', id: 'i' + hashId(`${t}|ski|120`) })
    expect(row('BJJ open mat')).toMatchObject({ sport: 'grapple', id: 'i' + hashId(`${t}|fight|120`) })
    // by type it was skiing, whatever its name says
    const typed = activitiesFromStravaExport(parseCSV([STRAVA_HEAD, `1,"Jan 4, 2027, 9:00:00 AM",Ski randonnée,Backcountry Ski,,1,1,1,7200,0`].join('\n')))[0]
    expect(typed).toMatchObject({ sport: 'backcountry', id: 'i' + hashId(`${t}|ski|120`) })
    // an import's session that was only sport, named the same way
    const w = { d: '2027-01-04', start: t, end: t + 7200e3, entries: [{ id: 'c1', sets: [{ min: 120 }] }] }
    const [a] = splitSportWorkouts([w], () => 'Ski randonnée').activities
    expect(a).toMatchObject({ sport: 'backcountry', id: 'i' + hashId(`2027-01-04|${t}|hike|120`) })
  })
  it('one of these sports is the same session as anything another source brought at the same start, both ways', () => {
    // Whatever the other source called it before (skiing by type, a hike or a run by its name, a
    // name only an exercise carried): two sports do not start within five minutes of each other.
    const t = at('2027-01-04', 9)
    const merged = (stored, incoming) => mergeImportedActivities(
      { activities: { s: { d: '2027-01-04', min: 240, at: t, src: 'hc', _ts: 1, ...stored } } },
      [{ id: 'iX', d: '2027-01-04', min: 240, at: t + 60e3, src: 'import', ...incoming }])
    for (const [old, now] of [['ski', 'backcountry'], ['hike', 'backcountry'], ['run', 'backcountry'], ['ski', 'snowboard'], ['fight', 'grapple'], ['yoga', 'grapple']]) {
      expect(merged({ sport: old }, { sport: now }), `${old} then ${now}`).toBe(0)
      expect(merged({ sport: now }, { sport: old }), `${now} then ${old}`).toBe(0)
    }
    // two of the old sports stay two, as before
    expect(merged({ sport: 'hike' }, { sport: 'ski' })).toBe(1)
    expect(merged({ sport: 'run', title: 'Skimo' }, { sport: 'ski' })).toBe(1)
    // and five minutes apart is another session
    expect(mergeImportedActivities({ activities: { s: { d: '2027-01-04', sport: 'ski', min: 240, at: t, src: 'hc', _ts: 1 } } },
      [{ id: 'iX', d: '2027-01-04', sport: 'backcountry', min: 240, at: t + 5 * 60e3, src: 'import' }])).toBe(1)
  })
  it('a tour an import named only by its exercise meets the watch\'s hike, before and after it is stored', () => {
    const t = at('2027-01-04', 9)
    const w = { d: '2027-01-04', name: 'Morning session', start: t, end: t + 7200e3, entries: [{ id: 'c1', sets: [{ min: 120 }] }] }
    const { activities } = splitSportWorkouts([w], () => 'Ski randonnée')
    expect(activities[0]).toMatchObject({ sport: 'backcountry', title: 'Morning session' })
    const S = { activities: { h: { d: '2027-01-04', sport: 'hike', min: 120, at: t, src: 'hc', _ts: 1 } } }
    expect(mergeImportedActivities(S, activities)).toBe(0)
    const T = {}
    expect(mergeImportedActivities(T, activities)).toBe(1)
    expect(mergeHealthActivities(T, [{ id: 'hk-1', sport: 'hike', start: t + 60e3, end: t + 7200e3 }], { src: 'ah', now: at('2027-01-05', 8) })).toEqual([])
  })
  it('a name the old rules read another way keeps that id: yoga for grappling was yoga', () => {
    const t = Date.UTC(2027, 0, 4, 9)
    const row = name => activitiesFromStravaExport(parseCSV([STRAVA_HEAD, `1,"Jan 4, 2027, 9:00:00 AM",${name},Workout,,1,1,1,7200,0`].join('\n')))[0]
    expect(row('Yoga for grappling')).toMatchObject({ sport: 'grapple', id: 'i' + hashId(`${t}|yoga|120`) })
    expect(row('Skimo trail run')).toMatchObject({ sport: 'backcountry', id: 'i' + hashId(`${t}|run|120`) })
    // one the old rules read as nothing made no activity before, and hashes its sport's old one
    expect(row('Skimo')).toMatchObject({ sport: 'backcountry', id: 'i' + hashId(`${t}|ski|120`) })
  })
  it('a session stored as skiing from one source is the snowboarding another brings', () => {
    const t = at('2027-01-04', 9)
    const S = { activities: { h: { d: '2027-01-04', sport: 'ski', min: 240, at: t, src: 'hc', _ts: 1 } } }
    expect(mergeImportedActivities(S, [{ id: 'iX', d: '2027-01-04', sport: 'snowboard', min: 240, at: t + 60e3, src: 'import' }])).toBe(0)
    expect(Object.keys(S.activities)).toEqual(['h'])
  })
  it('a health record without an id of its own keeps the id its old sport gave it', () => {
    const t = at('2027-01-04', 9)
    expect(healthActivityId({ start: t, sport: 'snowboard' }, 'hc')).toBe(healthActivityId({ start: t, sport: 'ski' }, 'hc'))
    expect(healthActivityId({ start: t, sport: 'grapple' }, 'ah')).toBe(healthActivityId({ start: t, sport: 'fight' }, 'ah'))
    // and one removed before stays removed
    const id = healthActivityId({ start: t, sport: 'ski' }, 'hc')
    const S = { activities: { [id]: { _ts: 5 } } }
    expect(mergeHealthActivities(S, [{ sport: 'snowboard', start: t, end: t + 3 * 3600e3 }], { src: 'hc', now: at('2027-01-05', 8) })).toEqual([])
  })
})

describe('sports: what is already stored stays as it was logged', () => {
  it('a session logged as skiing, before snowboarding was a sport, stays skiing', () => {
    const S = { activities: { a: { d: '2026-12-01', sport: 'ski', min: 240, title: 'Snowboarding', src: 'hc', _ts: 1 } } }
    expect(activitiesOf(S)[0].sport).toBe('ski')
  })
  it('a tour logged as skiing or as a hike stays what it was', () => {
    const S = { activities: {
      a: { d: '2026-12-01', sport: 'ski', min: 240, title: 'Ski touring', src: 'import', _ts: 1 },
      b: { d: '2026-12-02', sport: 'hike', min: 300, title: 'Ski randonnée', src: 'import', _ts: 1 },
    } }
    expect(activitiesOf(S).map(a => a.sport)).toEqual(['hike', 'ski'])
  })
  it('a class logged as boxing and martial arts is not moved by its title', () => {
    const S = { activities: { a: { d: '2026-12-01', sport: 'fight', min: 90, title: 'BJJ', src: 'manual', _ts: 1 } } }
    expect(activitiesOf(S)[0].sport).toBe('fight')
  })
})
