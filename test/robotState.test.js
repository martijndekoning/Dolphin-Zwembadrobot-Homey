'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../lib/robotState');
const T = require('../lib/texts');
const { sampleReported } = require('./helpers');

const NOW = Date.parse('2026-12-23T01:21:00Z'); // 02:21 in Amsterdam

test('status, filter and errors of a cleaning robot', () => {
  const r = sampleReported();
  assert.equal(S.calculateStatus(r), 'cleaning');
  assert.equal(S.isCleaningStatus('cleaning'), true);
  assert.equal(S.filterStatus(r).id, 'empty');
  assert.equal(S.currentError(r, 'robotError'), 0);
  assert.equal(S.currentError(r, 'pwsError'), 0);
  assert.equal(S.isErrorCode(255), false);
  assert.equal(S.isErrorCode(14), true);
});

test('minutes left and minutes cleaned', () => {
  const r = sampleReported();
  assert.equal(S.minutesLeft(r, NOW), 10);
  assert.equal(S.minutesCleaned(r, Date.parse('2026-12-23T04:00:00Z')), 150);
});

test('next cycle from the robot schedule, in its own time zone', () => {
  const r = sampleReported();
  assert.equal(S.nextCycle(r, 'nl', Date.parse('2026-12-23T04:31:00Z')).text, 'do 00:01 · Normaal');
  assert.equal(S.nextCycle(r, 'en', Date.parse('2026-12-23T22:59:00Z')).text, 'Thu 00:01 · Regular');
  assert.equal(S.nextCycle({ ...r, weeklySettings: {} }, 'nl', NOW), null);
});

test('a delayed start comes before the weekly schedule', () => {
  const r = sampleReported({ delay: { isEnabled: true, startTime: { hours: 6, minutes: 0 }, cleaningMode: { mode: 'ultra' } } });
  assert.equal(S.nextCycle(r, 'nl', Date.parse('2026-12-23T04:31:00Z')).text, 'uitgesteld wo 06:00 · Ultra schoon');
});

test('schedule summary', () => {
  assert.equal(S.scheduleSummary(sampleReported(), 'nl'), 'ma 00:01 Normaal, di 00:01 Normaal, wo 00:01 Normaal, do 00:01 Normaal, vr 00:01 Normaal, za 00:01 Normaal, zo 00:01 Normaal');
});

test('supported modes follow featureEn and the features API', () => {
  const r = sampleReported();
  assert.deepEqual(S.supportedModes(r, null), ['all', 'water', 'ultra', 'stairs']);
  assert.deepEqual(S.supportedModes(r, ['all', 'short', 'stairs']), ['all', 'stairs']);
});

test('timeline texts for start and end of a cycle', () => {
  const r = sampleReported();
  const end = Date.parse('2026-12-23T01:31:00Z');
  assert.equal(S.cycleStartText(r, { name: 'Pool', mode: 'all' }, 'nl'), '**Pool**: schoonmaak gestart om 00:01 tot ongeveer 02:31, modus Normaal');
  assert.equal(S.cycleEndText(r, { name: 'Pool', mode: 'all', nowMs: end }, 'nl'), '**Pool**: schoonmaak klaar (00:01–02:31, 150 min, Normaal)');
  assert.equal(
    S.cycleEndText(r, {
      name: 'Pool', mode: 'ultra', nowMs: Date.parse('2026-12-23T00:10:00Z'), errors: [{ code: 14, text: 'Robot zit vast' }],
    }, 'nl'),
    '**Pool**: schoonmaak klaar (00:01–01:10, 69 min, Ultra schoon). Fouten: Robot zit vast (14)',
  );
  assert.equal(S.cycleEndText(r, { name: 'Pool', mode: 'all', nowMs: end }, 'en'), '**Pool**: cleaning finished (00:01–02:31, 150 min, Regular)');
});

test('error texts and instructions', () => {
  assert.equal(T.errorText(14, 'nl'), 'Robot zit vast');
  assert.equal(T.errorText(14, 'en'), 'Robot stuck');
  assert.match(T.errorText(999, 'nl'), /Onbekende fout 999/);
  assert.match(T.errorInstructions(7, 'nl'), /^1\. Haal/);
  assert.equal(T.modeName('ultra', 'nl'), 'Ultra schoon');
});
