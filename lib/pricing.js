/**
 * Peak/valley calendar and the official CNY price table.
 *
 * Shared by the tracker (which prices each settled turn) and the snapshot
 * (which shows the current window), so both always agree on what "peak" means.
 */

/** Ledger amounts are stored as plain CNY numbers; the legacy ledger uses 1e-8 units. */
export const LEGACY_UNIT = 1e8;

/** Peak windows in Beijing local hours: [startHour, endHour). */
const PEAK_HOURS = [
  [9, 12],
  [14, 18],
];

/**
 * Weekend valley pricing was introduced on Beijing 2026-08-23 00:00; earlier
 * buckets in a legacy ledger were charged by the old all-week rule.
 */
const WEEKEND_VALLEY_FROM_SEC = Math.floor(
  Date.UTC(2026, 7, 22, 16, 0, 0) / 1000,
);

/** Statutory holidays are valley-priced all day since Beijing 2026-09-19 00:00. */
const HOLIDAY_VALLEY_FROM_SEC = Math.floor(
  Date.UTC(2026, 8, 18, 16, 0, 0) / 1000,
);

/**
 * Days that are holidays for billing (only days off need listing: make-up
 * working weekends are already valley under the weekend rule).
 * Includes the 2027 holiday calendar.
 */
const HOLIDAY_VALLEY = {
  "2026-01-01": 1,
  "2026-01-02": 1,
  "2026-01-03": 1,
  "2026-02-15": 1,
  "2026-02-16": 1,
  "2026-02-17": 1,
  "2026-02-18": 1,
  "2026-02-19": 1,
  "2026-02-20": 1,
  "2026-02-21": 1,
  "2026-02-22": 1,
  "2026-02-23": 1,
  "2026-04-04": 1,
  "2026-04-05": 1,
  "2026-04-06": 1,
  "2026-05-01": 1,
  "2026-05-02": 1,
  "2026-05-03": 1,
  "2026-05-04": 1,
  "2026-05-05": 1,
  "2026-06-19": 1,
  "2026-06-20": 1,
  "2026-06-21": 1,
  "2026-09-25": 1,
  "2026-09-26": 1,
  "2026-09-27": 1,
  "2026-10-01": 1,
  "2026-10-02": 1,
  "2026-10-03": 1,
  "2026-10-04": 1,
  "2026-10-05": 1,
  "2026-10-06": 1,
  "2026-10-07": 1,
};

/** Beijing local hour/weekday/date for an epoch-second instant, read through UTC. */
function beijingParts(sec) {
  const bj = new Date(sec * 1000 + 8 * 3600 * 1000);
  return {
    hour: bj.getUTCHours(),
    dow: bj.getUTCDay(),
    day: bj.toISOString().slice(0, 10),
  };
}

/**
 * True when the instant is billed at peak price.
 *
 * @param sec - epoch seconds.
 */
export function isPeak(sec) {
  if (!Number.isFinite(sec)) return false;
  const { hour, dow, day } = beijingParts(sec);
  if (sec >= WEEKEND_VALLEY_FROM_SEC && (dow === 0 || dow === 6)) return false;
  if (sec >= HOLIDAY_VALLEY_FROM_SEC && HOLIDAY_VALLEY[day] === 1) return false;
  return PEAK_HOURS.some(([start, end]) => hour >= start && hour < end);
}

for (const [m, first, last] of [
  [1, 1, 3],
  [2, 5, 13],
  [4, 3, 5],
  [5, 1, 5],
  [6, 9, 9],
  [9, 15, 15],
  [10, 1, 7],
]) {
  for (let d = first; d <= last; d++)
    HOLIDAY_VALLEY[
      new Date(Date.UTC(2027, m - 1, d)).toISOString().slice(0, 10)
    ] = 1;
}
