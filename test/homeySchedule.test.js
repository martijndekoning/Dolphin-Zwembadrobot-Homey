'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const HS = require('../lib/homeySchedule');

const TZ = 'Europe/Amsterdam';
const day = (on, time = '00:01', mode = 'all', duration = 0) => ({
  on, time, mode, duration,
});

/** Every night Regular, Sunday Ultra clean. */
function sample(extra = {}) {
  const week = HS.fillWeek(null, 'daily', { on: true, time: '00:01', mode: 'all' });
  week.sunday = day(true, '00:01', 'ultra');
  return { hs_enabled: true, hs_paused: false, hs_week: week, ...extra };
}

test('time parsing', () => {
  assert.deepEqual(HS.parseTime('7:05'), { hours: 7, minutes: 5 });
  assert.equal(HS.parseTime('24:00'), null);
  assert.equal(HS.parseTime(''), null);
});

test('fill in days; other days stay as they are', () => {
  let week = HS.fillWeek(null, 'mon_fri', { on: true, time: '08:00', mode: 'water', duration: 60 });
  assert.deepEqual(week.friday, day(true, '08:00', 'water', 60));
  assert.equal(week.saturday.on, false);
  week = HS.fillWeek(week, 'saturday', { on: true, time: '09:00', mode: 'ultra' });
  week = HS.fillWeek(week, 'wednesday', { on: false });
  assert.equal(week.wednesday.on, false);
  assert.equal(week.wednesday.time, '08:00', 'a day turned off keeps its time');
  assert.equal(week.monday.mode, 'water');
  assert.deepEqual(Object.keys(HS.fillWeek(week, 'all', { on: false })).length, 7);
});

test('nothing is planned when the schedule is off', () => {
  assert.deepEqual(HS.entries(sample({ hs_enabled: false })), {});
  assert.equal(HS.summary(sample({ hs_enabled: false }), 'nl'), null);
});

test('summary groups days with the same settings', () => {
  assert.equal(HS.summary(sample(), 'nl'), 'ma–za 00:01 Normaal, zo 00:01 Ultra schoon');
  assert.equal(HS.summary(sample(), 'en'), 'Mon–Sat 00:01 Regular, Sun 00:01 Ultra clean');
  assert.equal(HS.summary(sample({ hs_paused: true }), 'nl'), 'Gepauzeerd: ma–za 00:01 Normaal, zo 00:01 Ultra schoon');
});

test('next start, in the Homey time zone', () => {
  const now = Date.parse('2026-12-26T12:00:00Z'); // Saturday afternoon
  const next = HS.nextOccurrence(sample(), {}, now, TZ);
  assert.equal(next.key, '2026-12-27 00:01');
  assert.equal(next.at, Date.parse('2026-12-26T23:01:00Z'));
  assert.equal(HS.occurrenceText(next, 'nl'), 'zo 00:01 · Ultra schoon (Homey)');
  assert.equal(HS.nextOccurrence(sample({ hs_paused: true }), {}, now, TZ), null);
});

test('summer time: 00:01 local is 22:01 UTC', () => {
  const next = HS.nextOccurrence(sample(), {}, Date.parse('2026-07-01T12:00:00Z'), TZ);
  assert.equal(next.at, Date.parse('2026-07-01T22:01:00Z'));
});

test('skip and one-time change', () => {
  const now = Date.parse('2026-12-26T12:00:00Z');
  const up = HS.upcomingOccurrence(sample(), now, TZ);
  assert.equal(HS.nextOccurrence(sample(), { skip: up.key }, now, TZ).key, '2026-12-28 00:01');
  const changed = HS.nextOccurrence(sample(), { override: { key: up.key, mode: 'water', duration: 90 } }, now, TZ);
  assert.equal(changed.mode, 'water');
  assert.equal(changed.duration, 90);
  assert.equal(changed.overridden, true);
});

test('a start is due within 10 minutes, once', () => {
  const at = Date.parse('2026-12-26T23:01:00Z');
  assert.equal(HS.dueOccurrence(sample(), {}, at - 1000, TZ), null);
  assert.equal(HS.dueOccurrence(sample(), {}, at + 5 * 60000, TZ).key, '2026-12-27 00:01');
  assert.equal(HS.dueOccurrence(sample(), { last: '2026-12-27 00:01' }, at + 60000, TZ), null);
  assert.equal(HS.dueOccurrence(sample(), {}, at + HS.DUE_WINDOW_MS, TZ), null);
});

test('not-started alert', () => {
  const at = Date.parse('2026-12-26T23:01:00Z');
  const opts = (extra) => ({
    nowMs: at + 11 * 60000, timeZone: TZ, alertMinutes: 10, isCleaning: false, ...extra,
  });
  assert.equal(HS.missedOccurrence(sample(), {}, opts()).key, '2026-12-27 00:01');
  assert.equal(HS.missedOccurrence(sample(), {}, opts({ isCleaning: true })), null);
  assert.equal(HS.missedOccurrence(sample(), {}, opts({ cleaningSinceMs: at + 60000 })), null);
  assert.equal(HS.missedOccurrence(sample(), {}, opts({ alertMinutes: 0 })), null);
  assert.equal(HS.missedOccurrence(sample(), { alerted: '2026-12-27 00:01' }, opts()), null);
});

test('planned today', () => {
  const week = HS.fillWeek(null, 'weekend', { on: true, time: '10:00', mode: 'all' });
  const sched = { hs_enabled: true, hs_week: week };
  assert.equal(HS.plannedToday(sched, Date.parse('2026-12-26T08:00:00Z'), TZ), true); // Saturday
  assert.equal(HS.plannedToday(sched, Date.parse('2026-12-28T08:00:00Z'), TZ), false); // Monday
});

test('migration: 0.4.x settings (days plus exceptions)', () => {
  const list = HS.compactEntries({
    hs_pattern: 'mon_sat', hs_time: '00:01', hs_mode: 'all', hs_duration: 0, hs_ex1_day: 'sunday', hs_ex1_mode: 'ultra', hs_ex1_duration: 0, hs_ex2_day: 'none',
  });
  const week = HS.weekFromEntries(list);
  assert.equal(HS.summary({ hs_enabled: true, hs_week: week }, 'nl'), 'ma–za 00:01 Normaal, zo 00:01 Ultra schoon');
});

test('migration: 0.3.0 settings per day', () => {
  const list = HS.legacyEntries({
    hs_monday_on: true, hs_monday_time: '07:00', hs_monday_mode: 'water', hs_friday_on: false,
  });
  assert.deepEqual(Object.keys(list), ['monday']);
  assert.equal(HS.legacyEntries({}), null);
});
