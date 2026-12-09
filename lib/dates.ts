/**
 * Calendar helpers for YYYY-MM-DD dates and HH:MM times.
 * Dates are treated as plain calendar days (computed in UTC) so results never shift
 * with the viewer's time zone or daylight-saving changes.
 */

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MINUTES_PER_DAY = 24 * 60;

/** Splits "YYYY-MM-DD" into numbers; a missing part becomes NaN. */
export function parseYmd(ymd: string): [year: number, month: number, day: number] {
  const [y = NaN, m = NaN, d = NaN] = ymd.split("-").map(Number);
  return [y, m, d];
}

function toUtcMs(ymd: string): number {
  const [y, m, d] = parseYmd(ymd);
  return Date.UTC(y, m - 1, d);
}

/** Whole days from `fromYmd` to `toYmd` (negative when `toYmd` is earlier). */
export function daysBetween(fromYmd: string, toYmd: string): number {
  return Math.round((toUtcMs(toYmd) - toUtcMs(fromYmd)) / MS_PER_DAY);
}

/** The calendar date `days` after `ymd` (use a negative number to go back). */
export function shiftDate(ymd: string, days: number): string {
  return new Date(toUtcMs(ymd) + days * MS_PER_DAY).toISOString().slice(0, 10);
}

/** Formats a calendar date for display, e.g. "Fri, 8 Jan 2027". */
export function formatDisplayDate(ymd: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(toUtcMs(ymd)));
}

/** Parses "HH:MM" into minutes since midnight. */
export function timeToMinutes(hhmm: string): number {
  const [h = NaN, m = NaN] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

/** Adds minutes to "HH:MM", wrapping around midnight. */
export function addMinutesToTime(hhmm: string, minutes: number): string {
  const total =
    (((timeToMinutes(hhmm) + minutes) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}
