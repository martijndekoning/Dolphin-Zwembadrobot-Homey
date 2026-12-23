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

// Day patterns for the compact settings
const PATTERNS = {
  daily: WEEK,
  mon_sat: WEEK.slice(0, 6),
  mon_fri: WEEK.slice(0, 5),
  weekend: ['saturday', 'sunday'],
};

const duration = (v) => Math.max(0, Math.round(Number(v) || 0));

/**
 * The schedule in effect → { monday: { time, mode, duration }, ... } for the days that are on.
 * sched: the device settings plus hs_week (the per-day schedule from the week overview).
 *  - hs_pattern off: nothing
 *  - hs_pattern custom: hs_week as is
 *  - otherwise: the pattern days at hs_time in hs_mode, then up to two exceptions
 *    (a day with another mode/duration, or 'off' to skip it; a day outside the pattern is added)
 */
function entries(sched) {
  const pattern = sched.hs_pattern || 'off';
  const result = {};
  if (pattern === 'custom') {
    const week = sched.hs_week || {};
    for (const day of WEEK) {
      const d = week[day];
      const time = d && d.on && parseTime(d.time);
      if (time) result[day] = { time, mode: d.mode || 'all', duration: duration(d.duration) };
    }
    return result;
  }
  const days = PATTERNS[pattern];
  const time = parseTime(sched.hs_time);
  if (!days || !time) return result;
  for (const day of days) {
    result[day] = { time, mode: sched.hs_mode || 'all', duration: duration(sched.hs_duration) };
  }
  for (const n of [1, 2]) {
    const day = sched[`hs_ex${n}_day`];
    if (!day || day === 'none' || !WEEK.includes(day)) continue;
    const mode = sched[`hs_ex${n}_mode`] || 'off';
    if (mode === 'off') delete result[day];
    else result[day] = { time, mode, duration: duration(sched[`hs_ex${n}_duration`]) };
  }
  return result;
}

/** Entries → the per-day form used by the week overview. */
function weekFromEntries(list, fallbackTime = '00:01') {
  const week = {};
  for (const day of WEEK) {
    const e = list[day];
    week[day] = e
      ? { on: true, time: formatTime(e.time), mode: e.mode, duration: e.duration }
      : { on: false, time: fallbackTime, mode: 'all', duration: 0 };
  }
  return week;
}

const sameConfig = (a, b) => a && b && formatTime(a.time) === formatTime(b.time) && a.mode === b.mode && a.duration === b.duration;

/**
 * Express a per-day schedule as compact settings (pattern plus at most two
 * exceptions at the same time) when possible, else as custom with hs_week.
 */
function compactSettings(list) {
  const on = WEEK.filter((d) => list[d]);
  if (!on.length) return { hs_pattern: 'off' };
  // Most common configuration is the base
  let base = null; let best = 0;
  for (const d of on) {
    const count = on.filter((x) => sameConfig(list[x], list[d])).length;
    if (count > best) { best = count; base = list[d]; }
  }
  let choice = null;
  for (const [pattern, days] of Object.entries(PATTERNS)) {
    const ex = [];
    let ok = true;
    for (const d of WEEK) {
      const e = list[d];
      const inPattern = days.includes(d);
      if (inPattern && !e) ex.push({ day: d, mode: 'off', duration: 0 });
      else if (e && !(inPattern && sameConfig(e, base))) {
        if (formatTime(e.time) !== formatTime(base.time)) { ok = false; break; }
        ex.push({ day: d, mode: e.mode, duration: e.duration });
      }
    }
    if (ok && ex.length <= 2 && (!choice || ex.length < choice.ex.length)) choice = { pattern, ex };
  }
  if (!choice) return { hs_pattern: 'custom', hs_week: weekFromEntries(list, formatTime(base.time)) };
  const out = {
    hs_pattern: choice.pattern, hs_time: formatTime(base.time), hs_mode: base.mode, hs_duration: base.duration,
    hs_ex1_day: 'none', hs_ex1_mode: 'off', hs_ex1_duration: 0,
    hs_ex2_day: 'none', hs_ex2_mode: 'off', hs_ex2_duration: 0,
  };
  choice.ex.forEach((e, i) => {
    out[`hs_ex${i + 1}_day`] = e.day;
    out[`hs_ex${i + 1}_mode`] = e.mode;
    out[`hs_ex${i + 1}_duration`] = e.duration;
  });
  return out;
}

/** Per-day settings of version 0.3.0 (hs_monday_on …) → entries, or null when there are none. */
function legacyEntries(settings) {
  let found = false;
  const result = {};
  for (const day of WEEK) {
    if (settings[`hs_${day}_on`] !== undefined) found = true;
    const time = settings[`hs_${day}_on`] && parseTime(settings[`hs_${day}_time`]);
    if (time) {
      result[day] = { time, mode: settings[`hs_${day}_mode`] || 'all', duration: duration(settings[`hs_${day}_duration`]) };
    }
  }
  return found ? result : null;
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

/** "ma–za 00:01 Normaal, zo 00:01 Ultra schoon" style summary, or null when nothing is on. */
function summary(settings, lang) {
  const list = entries(settings);
  const parts = [];
  let i = 0;
  while (i < WEEK.length) {
    const e = list[WEEK[i]];
    if (!e) { i += 1; continue; }
    let j = i;
    while (j + 1 < WEEK.length && sameConfig(list[WEEK[j + 1]], e)) j += 1;
    const days = j === i ? dayName(WEEK[i], lang) : `${dayName(WEEK[i], lang)}–${dayName(WEEK[j], lang)}`;
    const dur = e.duration ? ` ${e.duration} min` : '';
    parts.push(`${days} ${formatTime(e.time)} ${modeName(e.mode, lang)}${dur}`);
    i = j + 1;
  }
  if (!parts.length) return null;
  const text = parts.join(', ');
  if (settings.hs_paused) return `${lang === 'nl' ? 'Gepauzeerd' : 'Paused'}: ${text}`;
  return text;
}

/**
 * Change one day (or all days) of the schedule in effect; returns the new
 * compact settings (or custom with hs_week when it no longer fits).
 */
function withDay(sched, day, { on, time, mode, duration: dur }) {
  const list = { ...entries(sched) };
  const days = day === 'all' ? WEEK : [day];
  for (const d of days) {
    if (!on) delete list[d];
    else list[d] = { time: parseTime(time), mode, duration: duration(dur) };
  }
  return compactSettings(list);
}

module.exports = {
  WEEK,
  PATTERNS,
  weekFromEntries,
  compactSettings,
  legacyEntries,
  withDay,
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
};
