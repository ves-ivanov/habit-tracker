/**
 * Timezone-safe local-date helpers.
 *
 * All calendar dates are represented as `DateKey` strings in the form
 * `YYYY-MM-DD`, interpreted in the user's *local* calendar. We never go through
 * `Date#toISOString()` (which is UTC and causes off-by-one errors near
 * midnight), and day arithmetic is done on calendar components so DST
 * transitions (23h / 25h days) cannot skew results.
 */

/** A local calendar date formatted as `YYYY-MM-DD`. */
export type DateKey = string;

/** 0 = weeks start on Sunday, 1 = weeks start on Monday. */
export type WeekStart = 0 | 1;

const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

const pad = (n: number, width = 2): string => String(n).padStart(width, '0');

/** Format a `Date` as a local `YYYY-MM-DD` key. */
export function toDateKey(date: Date): DateKey {
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Today's local date key. */
export function todayKey(now: Date = new Date()): DateKey {
  return toDateKey(now);
}

/** True if `key` is a well-formed, real calendar date (e.g. rejects `2023-02-29`). */
export function isValidDateKey(key: string): key is DateKey {
  const m = DATE_KEY_RE.exec(key);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1) return false;
  return d <= daysInMonth(y, mo);
}

function assertDateKey(key: string): void {
  if (!isValidDateKey(key)) throw new RangeError(`Invalid date key: ${JSON.stringify(key)}`);
}

function daysInMonth(year: number, month1: number): number {
  // Date.UTC with day 0 of next month = last day of this month; UTC avoids DST.
  return new Date(Date.UTC(year, month1, 0)).getUTCDate();
}

/** Parse a key into its numeric parts. Throws on invalid keys. */
function parts(key: DateKey): [number, number, number] {
  assertDateKey(key);
  return [Number(key.slice(0, 4)), Number(key.slice(5, 7)), Number(key.slice(8, 10))];
}

/** Day number since the Unix epoch for a calendar date (timezone independent). */
function dayNumber(key: DateKey): number {
  const [y, m, d] = parts(key);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

function fromDayNumber(n: number): DateKey {
  const dt = new Date(n * 86_400_000);
  return `${pad(dt.getUTCFullYear(), 4)}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

/** Convert a key to a local `Date` at local midnight. */
export function fromDateKey(key: DateKey): Date {
  const [y, m, d] = parts(key);
  const dt = new Date(y, m - 1, d);
  // Years 0–99 are mapped to 1900–1999 by the Date constructor; fix that.
  dt.setFullYear(y);
  return dt;
}

/** Add (or subtract, with a negative `days`) calendar days. */
export function addDays(key: DateKey, days: number): DateKey {
  return fromDayNumber(dayNumber(key) + days);
}

/** Number of calendar days from `a` to `b` (`b - a`). */
export function diffDays(a: DateKey, b: DateKey): number {
  return dayNumber(b) - dayNumber(a);
}

/** Day of week: 0 = Sunday … 6 = Saturday. */
export function dayOfWeek(key: DateKey): number {
  // 1970-01-01 was a Thursday (4).
  return (((dayNumber(key) + 4) % 7) + 7) % 7;
}

/** First day of the week containing `key`. */
export function startOfWeek(key: DateKey, weekStartsOn: WeekStart = 1): DateKey {
  const offset = (dayOfWeek(key) - weekStartsOn + 7) % 7;
  return addDays(key, -offset);
}

/** Compare two keys; works because the format sorts lexicographically. */
export function compareDateKeys(a: DateKey, b: DateKey): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
