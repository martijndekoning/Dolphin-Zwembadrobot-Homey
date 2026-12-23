'use strict';

/** Pure functions that turn the robot's reported shadow into Homey values. */

const { modeName, dayName } = require('./texts');

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const DEFAULT_MODES = ['all', 'short', 'floor', 'water', 'ultra', 'stairs'];
const ERROR_CLEAN_CODES = [0, 255];

const FILTER_STATES = [
  ['empty', 0, 0],
  ['partially_full', 1, 25],
  ['getting_full', 26, 74],
  ['almost_full', 75, 99],
  ['full', 100, 100],
  ['fault', 101, 101],
  ['not_available', 102, 102],
];

function obj(v) {
  return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
}

/** Same mapping as the Home Assistant integration's calculated state. */
function calculateStatus(reported) {
  const sys = obj(reported.systemState);
  const pws = sys.pwsState || 'off';
  const robot = sys.robotState || 'notConnected';

  if (pws === 'error' || robot === 'fault') return 'error';
  if (pws === 'programming') {
    if (robot === 'programming') return 'programming';
    return robot !== 'finished' ? 'cleaning' : 'off';
  }
  if (pws === 'on') {
    if (robot === 'init') return 'init';
    return ['notConnected', 'finished'].includes(robot) ? 'off' : 'cleaning';
  }
  if (pws === 'holdDelay') return 'holddelay';
  if (pws === 'holdWeekly') return 'holdweekly';
  return 'off';
}

function isCleaningStatus(status) {
  return status === 'cleaning' || status === 'init';
}

function filterStatus(reported) {
  const { state } = obj(reported.filterBagIndication);
  if (typeof state !== 'number') return { id: 'unknown', percentage: null };
  const match = FILTER_STATES.find(([, min, max]) => state >= min && state <= max);
  return { id: match ? match[0] : 'unknown', percentage: state <= 100 ? state : null };
}

/** Error code that belongs to the current power-on, else 0. */
function currentError(reported, section) {
  const turnOnCount = obj(reported.systemState).rTurnOnCount || 0;
  const err = obj(reported[section]);
  return (err.turnOnCount || 0) === turnOnCount ? (err.errorCode || 0) : 0;
}

function isErrorCode(code) {
  return !ERROR_CLEAN_CODES.includes(code);
}

function cleanMode(reported) {
  return obj(obj(reported.cycleInfo).cleaningMode).mode || 'all';
}

/** Minutes left in the running cycle. */
function minutesLeft(reported, nowMs = Date.now()) {
  const cycleInfo = obj(reported.cycleInfo);
  const cycleTime = obj(cycleInfo.cleaningMode).cycleTime || 0;
  const startTs = cycleInfo.cycleStartTimeUTC || 0;
  if (calculateStatus(reported) !== 'cleaning' || !cycleTime || !startTs) return 0;
  const endTs = startTs + cycleTime * 60;
  return Math.max(0, Math.round((endTs - nowMs / 1000) / 60));
}

/** Minutes the last cycle ran, capped at its cycle time. */
function minutesCleaned(reported, nowMs = Date.now()) {
  const cycleInfo = obj(reported.cycleInfo);
  const cycleTime = obj(cycleInfo.cleaningMode).cycleTime || 0;
  const startTs = cycleInfo.cycleStartTimeUTC || 0;
  if (!startTs) return 0;
  const ran = Math.max(0, Math.round((nowMs / 1000 - startTs) / 60));
  return cycleTime ? Math.min(ran, cycleTime) : ran;
}

function validTime(t) {
  const time = obj(t);
  return Number.isInteger(time.hours) && Number.isInteger(time.minutes)
    && time.hours < 24 && time.minutes < 60 ? time : null;
}

function pad(n) {
  return String(n).padStart(2, '0');
}

/** Schedule entry of one day when it is on, else null. */
function daySchedule(reported, day) {
  const entry = obj(obj(reported.weeklySettings)[day]);
  const time = validTime(entry.time);
  if (!entry.isEnabled || !time) return null;
  return { time, mode: obj(entry.cleaningMode).mode || 'all' };
}

/** "ma 00:01 Normaal, di 00:01 Normaal" or null when nothing is on. */
function scheduleSummary(reported, lang) {
  const order = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
  const parts = order
    .map((day) => [day, daySchedule(reported, day)])
    .filter(([, s]) => s)
    .map(([day, s]) => `${dayName(day, lang)} ${pad(s.time.hours)}:${pad(s.time.minutes)} ${modeName(s.mode, lang)}`);
  return parts.length ? parts.join(', ') : null;
}

/**
 * Next planned cycle from the weekly schedule and a delayed start, in the
 * robot's local time (systemState.timeZone is its UTC offset in minutes).
 * Returns { text, at (ms), mode, delayed } or null.
 */
function nextCycle(reported, lang, nowMs = Date.now()) {
  const offsetMin = Number(obj(reported.systemState).timeZone) || 0;
  const local = new Date(nowMs + offsetMin * 60000); // read with UTC getters
  const nowMinutes = local.getUTCHours() * 60 + local.getUTCMinutes();
  const today = local.getUTCDay();
  const startOfLocalDay = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - offsetMin * 60000;

  const candidates = [];
  for (let d = 0; d < 8; d += 1) {
    const day = DAYS[(today + d) % 7];
    const s = daySchedule(reported, day);
    if (s) {
      const minutes = s.time.hours * 60 + s.time.minutes;
      if (d > 0 || minutes > nowMinutes) {
        candidates.push({ at: startOfLocalDay + (d * 1440 + minutes) * 60000, mode: s.mode, day, delayed: false, time: s.time });
      }
    }
  }

  const delay = obj(reported.delay);
  const delayTime = validTime(delay.startTime) || validTime(delay.time);
  if (delay.isEnabled && delayTime) {
    const minutes = delayTime.hours * 60 + delayTime.minutes;
    const d = minutes > nowMinutes ? 0 : 1;
    candidates.push({
      at: startOfLocalDay + (d * 1440 + minutes) * 60000,
      mode: obj(delay.cleaningMode).mode || 'all',
      day: DAYS[(today + d) % 7],
      delayed: true,
      time: delayTime,
    });
  }

  if (!candidates.length) return null;
  candidates.sort((a, b) => a.at - b.at);
  const next = candidates[0];
  const prefix = next.delayed ? (lang === 'nl' ? 'uitgesteld ' : 'delayed ') : '';
  return {
    ...next,
    text: `${prefix}${dayName(next.day, lang)} ${pad(next.time.hours)}:${pad(next.time.minutes)} · ${modeName(next.mode, lang)}`,
  };
}

/** "HH:mm" of a timestamp in the robot's local time (timeZone offset in minutes). */
function localTime(ms, reported) {
  const offsetMin = Number(obj(reported.systemState).timeZone) || 0;
  const d = new Date(ms + offsetMin * 60000);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/**
 * Timeline text for the start of a cycle.
 * name: device name; mode: clean mode id.
 */
function cycleStartText(reported, { name, mode, nowMs = Date.now() }, lang) {
  const startTs = obj(reported.cycleInfo).cycleStartTimeUTC;
  const startMs = startTs ? startTs * 1000 : nowMs;
  const cycleTime = obj(obj(reported.cycleInfo).cleaningMode).cycleTime || 0;
  const until = cycleTime ? ` ${lang === 'nl' ? 'tot ongeveer' : 'until about'} ${localTime(startMs + cycleTime * 60000, reported)}` : '';
  return lang === 'nl'
    ? `**${name}**: schoonmaak gestart om ${localTime(startMs, reported)}${until}, modus ${modeName(mode, lang)}`
    : `**${name}**: cleaning started at ${localTime(startMs, reported)}${until}, ${modeName(mode, lang)} mode`;
}

/**
 * Timeline text for the end of a cycle.
 * errors: [{ source, code, text }] seen during the cycle.
 */
function cycleEndText(reported, {
  name, mode, errors = [], nowMs = Date.now(),
}, lang) {
  const startTs = obj(reported.cycleInfo).cycleStartTimeUTC;
  const minutes = minutesCleaned(reported, nowMs);
  const span = startTs ? `${localTime(startTs * 1000, reported)}–${localTime(nowMs, reported)}, ` : '';
  const head = lang === 'nl'
    ? `**${name}**: schoonmaak klaar (${span}${minutes} min, ${modeName(mode, lang)})`
    : `**${name}**: cleaning finished (${span}${minutes} min, ${modeName(mode, lang)})`;
  if (!errors.length) return head;
  const list = errors.map((e) => `${e.text} (${e.code})`).join(', ');
  return `${head}. ${lang === 'nl' ? 'Fouten' : 'Errors'}: ${list}`;
}

/** Modes to offer: the features API list, else the usual ones, minus disabled ones. */
function supportedModes(reported, apiModes) {
  const features = obj(reported.featureEn);
  const base = Array.isArray(apiModes) && apiModes.length ? apiModes : DEFAULT_MODES;
  return base.filter((mode) => features[mode] !== 'disable');
}

module.exports = {
  calculateStatus,
  isCleaningStatus,
  filterStatus,
  currentError,
  isErrorCode,
  cleanMode,
  minutesLeft,
  minutesCleaned,
  daySchedule,
  scheduleSummary,
  nextCycle,
  supportedModes,
  localTime,
  cycleStartText,
  cycleEndText,
  DAYS,
  DEFAULT_MODES,
};
