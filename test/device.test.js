'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const api = require('../api');
const { makeDevice, fakeNow, sampleReported } = require('./helpers');

const OLD_OFF = {
  hs_pattern: 'off', hs_time: '00:01', hs_mode: 'all', hs_duration: 0, hs_ex1_day: 'sunday', hs_ex1_mode: 'ultra', hs_ex1_duration: 0, hs_ex2_day: 'none', hs_paused: false, hs_alert_minutes: 10,
};

function fullWeek() {
  const week = {};
  for (const d of ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']) {
    week[d] = {
      on: true, time: '00:01', mode: d === 'sunday' ? 'ultra' : 'all', duration: 0,
    };
  }
  return week;
}

async function ready(options) {
  const t = makeDevice(options);
  await t.dev._migrateSchedule();
  await t.dev._onHomeyScheduleChanged();
  return t;
}

const clock = fakeNow('2026-12-28T23:00:30Z'); // Tuesday 00:00:30 in Amsterdam
test.after(() => clock.restore());

test('migration keeps a schedule that was off, off', async () => {
  const t = await ready({ settings: { ...OLD_OFF }, store: { hs_migrated: true } });
  assert.equal(t.store.hs_enabled, false);
  assert.equal(t.settings.hs_summary, 'Uit');
  assert.equal(t.caps.dolphin_next_cycle, 'Niets gepland');
  assert.match(t.settings.hs_where, /Configureren/);
});

test('migration of an active 0.4.x schedule, then a start on time', async () => {
  clock.set('2026-12-28T23:00:30Z');
  const t = await ready({ settings: { ...OLD_OFF, hs_pattern: 'daily', hs_alert_minutes: 15 }, store: { hs_migrated: true } });
  assert.equal(t.store.hs_enabled, true);
  assert.equal(t.store.hs_alert_minutes, 15);
  assert.equal(t.settings.hs_summary, 'ma–za 00:01 Normaal, zo 00:01 Ultra schoon');
  assert.equal(t.caps.dolphin_next_cycle, 'di 00:01 · Normaal (Homey)');
  clock.add(60000);
  await t.dev._updateClock();
  assert.deepEqual(t.sent, ['all']);
});

test('migration of 0.3.0 per-day settings', async () => {
  const settings = {};
  for (const d of ['monday', 'tuesday', 'wednesday', 'thursday', 'friday']) {
    Object.assign(settings, { [`hs_${d}_on`]: true, [`hs_${d}_time`]: '07:00', [`hs_${d}_mode`]: 'water' });
  }
  const t = await ready({ settings });
  assert.equal(t.store.hs_enabled, true);
  assert.equal(t.settings.hs_summary, 'ma–vr 07:00 Waterlijn');
});

test('a new device starts with the schedule off', async () => {
  const t = await ready();
  assert.equal(t.store.hs_enabled, undefined);
  assert.equal(t.settings.hs_summary, 'Uit');
});

test('week overview: read, save, turn off', async () => {
  const t = await ready({ reported: { ...sampleReported(), systemState: { pwsState: 'off', robotState: 'notConnected' } } });
  const homey = { drivers: { getDriver: () => ({ getDevices: () => [t.dev] }) } };
  const [robot] = await api.getRobots({ homey });
  assert.equal(robot.enabled, false);
  assert.equal(robot.alertMinutes, 10);
  assert.deepEqual(robot.modes.map((m) => m.id), ['all', 'water', 'ultra', 'stairs']);

  const params = { id: robot.id };
  let result = await api.putWeek({
    homey, params, body: { enabled: true, paused: false, alertMinutes: 10, week: fullWeek() },
  });
  assert.equal(result.summary, 'ma–za 00:01 Normaal, zo 00:01 Ultra schoon');
  assert.equal(t.settings.hs_summary, result.summary);

  result = await api.putWeek({
    homey, params, body: { enabled: false, paused: false, alertMinutes: 10, week: fullWeek() },
  });
  assert.equal(result.enabled, false);
  assert.equal(result.week.sunday.mode, 'ultra', 'the week is kept while off');
  assert.equal(t.settings.hs_summary, 'Uit');
});

test('week overview rejects unsupported modes and bad times', async () => {
  const t = await ready();
  const homey = { drivers: { getDriver: () => ({ getDevices: () => [t.dev] }) } };
  const params = { id: t.dev.getData().id };
  const bad = (monday) => api.putWeek({ homey, params, body: { enabled: true, week: { ...fullWeek(), monday } } });
  await assert.rejects(bad({ on: true, time: '00:01', mode: 'short' }));
  await assert.rejects(bad({ on: true, time: '25:00', mode: 'all' }));
});

test('Flow actions change the schedule', async () => {
  const t = await ready();
  await t.dev.setHomeySchedule('mon_fri', '08:00', 'water', 60);
  assert.equal(t.store.hs_enabled, true);
  assert.equal(t.settings.hs_summary, 'ma–vr 08:00 Waterlijn 60 min');
  await t.dev.setHomeyScheduleDay('saturday', '09:00', 'ultra', 0);
  await t.dev.setHomeySchedulePaused(true);
  assert.equal(t.dev.isHomeySchedulePaused(), true);
  assert.match(t.settings.hs_summary, /^Gepauzeerd: ma–vr 08:00 Waterlijn 60 min, za 09:00 Ultra schoon$/);
  await t.dev.setHomeySchedulePaused(false);
  await t.dev.disableHomeyScheduleDay('all');
  assert.equal(t.store.hs_enabled, false);
  await assert.rejects(t.dev.setHomeyScheduleDay('monday', '99:00', 'all', 0));
});
