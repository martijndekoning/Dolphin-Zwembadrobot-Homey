'use strict';

// Weekly schedule kept in the device settings and run by Homey itself.
// Pure functions: everything time related takes nowMs and a time zone.

const { modeName, dayName } = require('./texts');

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const WEEK = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
// How long after the planned time a missed start is still made up for
const DUE_WINDOW_MS = 10 * 60 * 1000;

const pad = (n) => String(n).padStart(2, '0');

/** "0:01", "00:01" or "23:59" → { hours, minutes }, else null. */
function parseTime(text) {
  const m = /^\s*(\d{1,2})[:.](\d{2})\s*$/.exec(String(text || ''));
  if (!m) return null;
  const hours = Number(m[1]);
  const minutes = Number(m[2]);
  if (hours > 23 || minutes > 59) return null;
  return { hours, minutes };
}

const formatTime = (t) => `${pad(t.hours)}:${pad(t.minutes)}`;

/** Offset of a time zone from UTC in minutes at a moment (e.g. 60 for Amsterdam in winter). */
function tzOffsetMinutes(ms, timeZone) {
  try {
    const parts = {};
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
    }).formatToParts(new Date(ms)).forEach((p) => { parts[p.type] = p.value; });
    const asUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour) % 24, Number(parts.minute));
    return Math.round((asUtc - Math.floor(ms / 60000) * 60000) / 60000);
  } catch (err) {
    return 0;
  }
}

/** Settings → { monday: { time, mode, duration }, ... } for the days that are on. */
function entries(settings) {
  const result = {};
  for (const day of WEEK) {
    if (!settings[`hs_${day}_on`]) continue;
    const time = parseTime(settings[`hs_${day}_time`]);
    if (!time) continue;
    result[day] = {
      time,
      mode: settings[`hs_${day}_mode`] || 'all',
      duration: Math.max(0, Number(settings[`hs_${day}_duration`]) || 0),
    };
  }
  return result;
}

/** Planned starts from yesterday until a week ahead, oldest first. */
function occurrences(settings, nowMs, timeZone) {
  const list = entries(settings);
  const offset = tzOffsetMinutes(nowMs, timeZone);
  const local = new Date(nowMs + offset * 60000); // read with UTC getters
  const result = [];
  for (let d = -1; d <= 7; d += 1) {
    const date = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + d));
    const day = DAYS[date.getUTCDay()];
    const entry = list[day];
    if (!entry) continue;
    const wall = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), entry.time.hours, entry.time.minutes);
    // Use the offset that applies at that moment (summer/winter time)
    const at = wall - tzOffsetMinutes(wall - offset * 60000, timeZone) * 60000;
    const key = `${date.toISOString().slice(0, 10)} ${formatTime(entry.time)}`;
    result.push({ key, at, day, ...entry });
  }
  return result.sort((a, b) => a.at - b.at);
}

/** Apply a one-time change of mode/duration to the occurrence it was made for. */
function withOverride(occ, state) {
  const o = state.override;
  if (!o || o.key !== occ.key) return occ;
  return {
    ...occ,
    mode: o.mode || occ.mode,
    duration: o.duration > 0 ? o.duration : occ.duration,
    overridden: true,
  };
}

/** Next planned start after now that is not skipped; null when paused or nothing is planned. */
function nextOccurrence(settings, state, nowMs, timeZone) {
  if (settings.hs_paused) return null;
  const next = occurrences(settings, nowMs, timeZone)
    .find((o) => o.at > nowMs && o.key !== state.skip);
  return next ? withOverride(next, state) : null;
}

/** The next start ignoring skips: what a skip or a one-time change applies to. */
function upcomingOccurrence(settings, nowMs, timeZone) {
  if (settings.hs_paused) return null;
  return occurrences(settings, nowMs, timeZone).find((o) => o.at > nowMs) || null;
}

/** A start that is due now and not handled yet, or null. */
function dueOccurrence(settings, state, nowMs, timeZone) {
  if (settings.hs_paused) return null;
  const due = occurrences(settings, nowMs, timeZone).find((o) => o.at <= nowMs
    && nowMs < o.at + DUE_WINDOW_MS
    && o.key !== state.last
    && o.key !== state.skip);
  return due ? withOverride(due, state) : null;
}

/**
 * A planned start after which the robot did not start cleaning within
 * alertMinutes. cleaningSinceMs: when the robot last started cleaning.
 */
function missedOccurrence(settings, state, { nowMs, timeZone, alertMinutes, isCleaning, cleaningSinceMs }) {
  if (settings.hs_paused || isCleaning || !(alertMinutes > 0)) return null;
  const limit = alertMinutes * 60000;
  const missed = occurrences(settings, nowMs, timeZone).find((o) => o.at + limit <= nowMs
    && nowMs < o.at + limit + 60 * 60000
    && o.key !== state.alerted
    && o.key !== state.skip);
  if (!missed) return null;
  // Started (also by itself or by hand) around the planned time: fine
  if (cleaningSinceMs && cleaningSinceMs >= missed.at - 5 * 60000) return null;
  return withOverride(missed, state);
}

/** Is a start planned today (local date)? */
function plannedToday(settings, nowMs, timeZone) {
  if (settings.hs_paused) return false;
  const offset = tzOffsetMinutes(nowMs, timeZone);
  const today = new Date(nowMs + offset * 60000).toISOString().slice(0, 10);
  return occurrences(settings, nowMs, timeZone).some((o) => o.key.startsWith(today));
}

/** "ma 00:01 · Ultra schoon (Homey)" */
function occurrenceText(occ, lang) {
  return `${dayName(occ.day, lang)} ${formatTime(occ.time)} · ${modeName(occ.mode, lang)} (Homey)`;
}

/** "ma–za 00:01 Normaal" style summary, or null when nothing is on. */
function summary(settings, lang) {
  const list = entries(settings);
  const parts = WEEK.filter((day) => list[day]).map((day) => {
    const e = list[day];
    const dur = e.duration ? ` ${e.duration} min` : '';
    return `${dayName(day, lang)} ${formatTime(e.time)} ${modeName(e.mode, lang)}${dur}`;
  });
  if (!parts.length) return null;
  const text = parts.join(', ');
  if (settings.hs_paused) return `${lang === 'nl' ? 'Gepauzeerd' : 'Paused'}: ${text}`;
  return text;
}

/** Settings changes for setting one day, or all days. */
function daySettings(day, { on, time, mode, duration }) {
  const days = day === 'all' ? WEEK : [day];
  const changes = {};
  for (const d of days) {
    changes[`hs_${d}_on`] = on;
    if (time !== undefined) changes[`hs_${d}_time`] = time;
    if (mode !== undefined) changes[`hs_${d}_mode`] = mode;
    if (duration !== undefined) changes[`hs_${d}_duration`] = duration;
  }
  return changes;
}

module.exports = {
  WEEK,
  DUE_WINDOW_MS,
  parseTime,
  formatTime,
  tzOffsetMinutes,
  entries,
  occurrences,
  nextOccurrence,
  upcomingOccurrence,
  dueOccurrence,
  missedOccurrence,
  plannedToday,
  occurrenceText,
  summary,
  daySettings,
};
