/**
 * Derived statistics: streaks, weekly completion and heatmap data.
 *
 * ## Streak semantics
 * - A streak is a run of **consecutive calendar days** that each have a
 *   check-in. It is day-based regardless of `targetDaysPerWeek`.
 * - **Current streak**: the run ending today. If today is not checked in
 *   (yet), the run ending *yesterday* still counts — the day isn't over, so an
 *   unchecked today never breaks a streak. If neither today nor yesterday is
 *   checked, the current streak is 0.
 * - **Longest streak**: the longest run anywhere in the history, including
 *   the current one.
 * - Check-ins dated after `today` (e.g. clock changes, imported data) are
 *   ignored by all statistics.
 */
import { addDays, diffDays, startOfWeek, type DateKey, type WeekStart } from './dates';
import { getCheckIns, getHabit, type AppState } from './habits';

function pastCheckIns(state: AppState, habitId: string, today: DateKey): DateKey[] {
  return getCheckIns(state, habitId).filter((d) => d <= today);
}

/** Current streak length in days (see module docs). */
export function currentStreak(state: AppState, habitId: string, today: DateKey): number {
  const days = new Set(pastCheckIns(state, habitId, today));
  let cursor = days.has(today) ? today : addDays(today, -1);
  let count = 0;
  while (days.has(cursor)) {
    count++;
    cursor = addDays(cursor, -1);
  }
  return count;
}

/** Longest streak length in days (see module docs). */
export function longestStreak(state: AppState, habitId: string, today: DateKey): number {
  const days = pastCheckIns(state, habitId, today); // sorted, unique
  let best = 0;
  let run = 0;
  for (let i = 0; i < days.length; i++) {
    run = i > 0 && diffDays(days[i - 1], days[i]) === 1 ? run + 1 : 1;
    if (run > best) best = run;
  }
  return best;
}

export interface WeeklyCompletion {
  /** Check-ins in the week containing `today`, up to and including today. */
  count: number;
  target: number;
  /** `count / target` as a percentage, capped at 100, rounded to an integer. */
  percent: number;
}

/** Completion for the week (starting on `weekStartsOn`) that contains `today`. */
export function weeklyCompletion(
  state: AppState,
  habitId: string,
  today: DateKey,
  weekStartsOn: WeekStart = 1,
): WeeklyCompletion {
  const habit = getHabit(state, habitId);
  if (!habit) throw new Error(`Unknown habit: ${habitId}`);
  const weekStart = startOfWeek(today, weekStartsOn);
  const count = pastCheckIns(state, habitId, today).filter((d) => d >= weekStart).length;
  const target = habit.targetDaysPerWeek;
  const percent = Math.min(100, Math.round((count / target) * 100));
  return { count, target, percent };
}

export interface HeatmapCell {
  date: DateKey;
  checked: boolean;
  /** Day is after `today` (rendered as empty/disabled). */
  future: boolean;
}

/** One column of the heatmap: 7 cells starting on the week start day. */
export type HeatmapWeek = HeatmapCell[];

export const HEATMAP_WEEKS = 12;

/**
 * Heatmap grid of `weeks` full weeks ending with the week containing `today`.
 * Returns weeks oldest-first; each week has exactly 7 days starting on
 * `weekStartsOn`. Days after `today` are marked `future` and never `checked`.
 */
export function heatmap(
  state: AppState,
  habitId: string,
  today: DateKey,
  weeks: number = HEATMAP_WEEKS,
  weekStartsOn: WeekStart = 1,
): HeatmapWeek[] {
  if (!Number.isInteger(weeks) || weeks < 1) throw new RangeError('weeks must be a positive integer');
  const days = new Set(pastCheckIns(state, habitId, today));
  const first = addDays(startOfWeek(today, weekStartsOn), -7 * (weeks - 1));
  const grid: HeatmapWeek[] = [];
  for (let w = 0; w < weeks; w++) {
    const week: HeatmapWeek = [];
    for (let d = 0; d < 7; d++) {
      const date = addDays(first, w * 7 + d);
      const future = date > today;
      week.push({ date, checked: !future && days.has(date), future });
    }
    grid.push(week);
  }
  return grid;
}
