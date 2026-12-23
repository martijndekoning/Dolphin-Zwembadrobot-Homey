'use strict';

// Shared test data and a fake Homey for the device class.
// The robot state is shaped like a real Dolphin M5 shadow, with made-up serials.

const Module = require('module');

const MOTOR_UNIT = 'TEST0001MU';
const POWER_SUPPLY = 'TEST0002PS';

function sampleDay(mode = 'all') {
  return { isEnabled: true, time: { hours: 0, minutes: 1 }, cleaningMode: { mode } };
}

/** Reported shadow state of an M5 that is cleaning (started 00:01 local, 150 min). */
function sampleReported(overrides = {}) {
  return {
    dynamicTopics: [`Maytronics/${POWER_SUPPLY}/main`],
    robotSerial: MOTOR_UNIT,
    isConnected: { connected: true },
    systemState: {
      pwsState: 'on', robotState: 'scanning', robotType: 'M5', isBusy: false, rTurnOnCount: 26, timeZone: 60, timeZoneName: 'Europe/Amsterdam',
    },
    debug: { WIFI_RSSI: -50 },
    filterBagIndication: { state: 0, resetFBI: false },
    cycleInfo: { cleaningMode: { cycleTime: 150, mode: 'all' }, cycleStartTimeUTC: Date.parse('2026-12-22T23:01:00Z') / 1000 },
    robotError: { errorCode: 0, turnOnCount: 0 },
    pwsError: { errorCode: 255, turnOnCount: 65535 },
    weeklySettings: {
      isInRepeatMode: true,
      triggeredBy: 1,
      sunday: sampleDay(),
      monday: sampleDay(),
      tuesday: sampleDay(),
      wednesday: sampleDay(),
      thursday: sampleDay(),
      friday: sampleDay(),
      saturday: sampleDay(),
    },
    delay: {
      isEnabled: false, triggeredBy: 255, startTime: { hours: 255, minutes: 255 }, cleaningMode: { mode: 'all' },
    },
    versions: { pwsVersion: { pwsHwVersion: '00', pwsSwVersion: '08.0008' }, robotVersion: { muHwVersion: '21', muSwVersion: 'DC1F' } },
    featureEn: {
      delay: 'disable', floor: 'disable', short: 'disable', pickup: 'disable', fbiLED: 'disable',
    },
    wifi: { netName: 'TestNet' },
    ...overrides,
  };
}

/** Load the device class with a stand-in for the 'homey' module. */
function loadDeviceClass() {
  const original = Module._load;
  Module._load = function load(request, ...rest) {
    if (request === 'homey') return { Device: class {} };
    return original.call(this, request, ...rest);
  };
  try {
    return require('../drivers/dolphin/device');
  } finally {
    Module._load = original;
  }
}

/** A device instance wired to in-memory settings, store and capabilities. */
function makeDevice({ settings = {}, store = {}, reported } = {}) {
  const DolphinDevice = loadDeviceClass();
  const caps = {};
  const sent = [];
  const triggers = [];
  const notifications = [];
  const dev = new DolphinDevice();
  Object.assign(dev, {
    getSettings: () => ({ ...settings }),
    getSetting: (k) => settings[k],
    setSettings: async (c) => { Object.assign(settings, c); },
    getStoreValue: (k) => store[k],
    setStoreValue: async (k, v) => { store[k] = v; },
    hasCapability: () => true,
    getCapabilityValue: (c) => caps[c],
    setCapabilityValue: async (c, v) => { caps[c] = v; },
    getName: () => 'Pool',
    getData: () => ({ id: MOTOR_UNIT }),
    log: () => {},
    error: () => {},
    homey: {
      clock: { getTimezone: () => 'Europe/Amsterdam' },
      __: (k) => k,
      setTimeout: () => 0,
      clearTimeout: () => {},
      notifications: { createNotification: async (n) => { notifications.push(n.excerpt); } },
    },
    driver: { scheduledNotStarted: { trigger: async (d, tokens) => { triggers.push(tokens); } } },
  });
  dev._timers = {};
  dev._lang = 'nl';
  dev._reported = reported || { systemState: { pwsState: 'off', robotState: 'notConnected' } };
  dev.mqtt = {
    connected: true,
    supportsMode: (m) => !['short', 'floor', 'pickup'].includes(m),
    startCleaning: (m) => { sent.push(m); },
  };
  return {
    dev, settings, store, caps, sent, triggers, notifications,
  };
}

/** Make Date.now return a fixed time; returns a setter and a restore function. */
function fakeNow(iso) {
  const real = Date.now;
  let now = Date.parse(iso);
  Date.now = () => now;
  return {
    set: (value) => { now = typeof value === 'number' ? value : Date.parse(value); },
    add: (ms) => { now += ms; },
    get: () => now,
    restore: () => { Date.now = real; },
  };
}

module.exports = {
  MOTOR_UNIT, POWER_SUPPLY, sampleReported, makeDevice, fakeNow,
};
