/** Pure text helpers for the UI (unit-tested, no DOM). */
import { dayOfWeek, fromDateKey, type DateKey, type HeatmapCell } from '../core';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** e.g. "Mon, Jan 8, 2024". Locale-independent so tests are stable. */
export function formatDate(key: DateKey): string {
  const d = fromDateKey(key);
  return `${WEEKDAYS[dayOfWeek(key)]}, ${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

export function heatmapCellLabel(cell: HeatmapCell, today: DateKey): string {
  const when = cell.date === today ? `${formatDate(cell.date)} (today)` : formatDate(cell.date);
  if (cell.future) return `${when}: upcoming`;
  return `${when}: ${cell.checked ? 'done' : 'not done'}`;
}

export function targetLabel(target: number): string {
  return target === 7 ? 'every day' : `${target}× per week`;
}

export function streakLabel(days: number): string {
  return plural(days, 'day');
}
