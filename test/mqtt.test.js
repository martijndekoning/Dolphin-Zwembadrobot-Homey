'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { DolphinMqtt, parseTime } = require('../lib/DolphinMqtt');
const { sampleReported, MOTOR_UNIT, POWER_SUPPLY } = require('./helpers');

const SHADOW = `$aws/things/${MOTOR_UNIT}/shadow`;
const DYNAMIC = `Maytronics/${POWER_SUPPLY}/main`;

function connectedClient() {
  const sent = [];
  const m = new DolphinMqtt({
    motorUnitSerial: MOTOR_UNIT, serial: POWER_SUPPLY, clientId: 'test', log: () => {},
  });
  m.client = {
    connected: true,
    publish: (topic, payload) => { sent.push([topic, payload ? JSON.parse(payload) : null]); },
    subscribe: (topic, opts, cb) => { sent.push(['SUBSCRIBE', topic]); cb(); },
  };
  m._onMessage(`${SHADOW}/get/accepted`, Buffer.from(JSON.stringify({ state: { reported: sampleReported(), desired: {} } })));
  sent.length = 0;
  return { m, sent };
}

const desired = (msg) => msg[1].state.desired;

test('time parsing', () => {
  assert.deepEqual(parseTime('08:30'), { hours: 8, minutes: 30 });
  assert.throws(() => parseTime('25:00'));
});

test('feature checks of an M5', () => {
  const { m } = connectedClient();
  assert.equal(m.supportsMode('all'), true);
  assert.equal(m.supportsMode('pickup'), false);
  assert.equal(m.supportsDelay(), false);
  assert.equal(m.hasLed(), false);
});

test('start, cycle time and stop', () => {
  const { m, sent } = connectedClient();
  m.startCleaning('ultra');
  m.setCycleTime(180);
  m.stop();
  assert.deepEqual(desired(sent[0]), { cleaningMode: { mode: 'ultra' } });
  assert.deepEqual(desired(sent[1]), { cycleInfo: { cycleTime: 180 } });
  assert.deepEqual(desired(sent[2]), { systemState: { pwsState: 'off' } });
  sent.forEach(([topic]) => assert.equal(topic, `${SHADOW}/update`));
});

test('weekly schedule: one day and all days off', () => {
  const { m, sent } = connectedClient();
  m.setSchedule('monday', true, 'ultra', '08:30');
  assert.deepEqual(desired(sent[0]), {
    weeklySettings: { triggeredBy: 0, monday: { isEnabled: true, cleaningMode: { mode: 'ultra' }, time: { hours: 8, minutes: 30 } } },
  });
  m.setSchedule('all', false, 'all', null);
  const week = desired(sent[1]).weeklySettings;
  assert.equal(Object.keys(week).length, 8);
  assert.deepEqual(week.sunday, { isEnabled: false, cleaningMode: { mode: 'all' }, time: { hours: 255, minutes: 255 } });
});

test('delayed start and LED', () => {
  const { m, sent } = connectedClient();
  m.setDelay(true, 'all', '07:05');
  m.setLed({ ledEnable: true });
  assert.deepEqual(desired(sent[0]), { delay: { isEnabled: true, cleaningMode: { mode: 'all' }, time: { hours: 7, minutes: 5 } } });
  assert.deepEqual(desired(sent[1]), { led: { ledEnable: true, ledIntensity: 80, ledMode: 1 } });
});

test('joystick and temperature go to the dynamic topic', () => {
  const { m, sent } = connectedClient();
  m.drive('forward');
  m.drive('stop');
  m.exitManual();
  m.requestTemperature();
  assert.deepEqual(sent.map(([t]) => t), [DYNAMIC, DYNAMIC, DYNAMIC, DYNAMIC]);
  assert.deepEqual(sent[0][1], { content: { speed: 100, direction: 'forward' }, type: 'pwsRequest', description: 'joystick' });
  assert.deepEqual(sent[1][1].content, { speed: 0, direction: 'stop' });
  assert.deepEqual(sent[2][1].content, { rcMode: 'exit' });
  assert.deepEqual(sent[3][1], {
    robotSerial: POWER_SUPPLY, msmu: MOTOR_UNIT, type: 'pwsRequest', description: 'temperature',
  });
});

test('temperature responses are passed on, own requests are ignored', () => {
  const { m } = connectedClient();
  const seen = [];
  m.on('dynamic', (type, content) => seen.push([type, content]));
  m._onMessage(DYNAMIC, Buffer.from(JSON.stringify({ type: 'pwsRequest', description: 'joystick', content: {} })));
  m._onMessage(DYNAMIC, Buffer.from(JSON.stringify({ type: 'iotResponse', content: { temperature: 27.5 } })));
  assert.equal(seen.length, 1);
  assert.equal(seen[0][1].temperature, 27.5);
});
