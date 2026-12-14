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

/** Hours between UTC and UTC-12, the last time zone on Earth to reach a new day. */
const LATEST_TIME_ZONE_OFFSET_HOURS = 12;

/** Today's date as YYYY-MM-DD on the local calendar. */
export function getTodayDateString(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Whole days from today (local calendar) until the event date; 0 on the day itself. */
export function getDaysUntilEvent(eventDate: string, today: string = getTodayDateString()): number {
  return Math.max(0, daysBetween(today, eventDate));
}

/**
 * Today's date (YYYY-MM-DD) in UTC-12. The server cannot know the visitor's time zone,
 * so it only rejects a date that is already in the past everywhere; the form applies
 * the stricter local-calendar check in the browser.
 */
export function getEarliestTimeZoneTodayDateString(now: Date = new Date()): string {
  return new Date(now.getTime() - LATEST_TIME_ZONE_OFFSET_HOURS * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
}

/** True for a real YYYY-MM-DD calendar date (so "2027-02-30" is rejected). */
export function isValidCalendarDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = parseYmd(dateStr);
  const parsed = new Date(Date.UTC(y, m - 1, d));
  return (
    parsed.getUTCFullYear() === y && parsed.getUTCMonth() === m - 1 && parsed.getUTCDate() === d
  );
}
