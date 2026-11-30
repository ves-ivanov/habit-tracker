import { describe, expect, it } from 'vitest';
import { addDays, type DateKey } from './dates';
import { addHabit, createEmptyState, setCheckIn, type AppState } from './habits';
import { currentStreak, heatmap, HEATMAP_WEEKS, longestStreak, weeklyCompletion } from './stats';

function state(dates: DateKey[], target = 3): AppState {
  let s = addHabit(createEmptyState(), { name: 'H', targetDaysPerWeek: target }, { id: 'h' });
  for (const d of dates) s = setCheckIn(s, 'h', d, true);
  return s;
}

function range(start: DateKey, count: number): DateKey[] {
  return Array.from({ length: count }, (_, i) => addDays(start, i));
}

describe('currentStreak', () => {
  it('is 0 with no check-ins', () => {
    expect(currentStreak(state([]), 'h', '2024-01-10')).toBe(0);
  });

  it('counts consecutive days ending today', () => {
    expect(currentStreak(state(range('2024-01-06', 5)), 'h', '2024-01-10')).toBe(5);
  });

  it('does not break when today is not yet checked', () => {
    expect(currentStreak(state(range('2024-01-06', 4)), 'h', '2024-01-10')).toBe(4);
  });

  it('is 0 when the last check-in was before yesterday', () => {
    expect(currentStreak(state(range('2024-01-01', 5)), 'h', '2024-01-10')).toBe(0);
  });

  it('stops at gaps', () => {
    const s = state(['2024-01-01', '2024-01-02', '2024-01-04', '2024-01-05']);
    expect(currentStreak(s, 'h', '2024-01-05')).toBe(2);
    expect(currentStreak(s, 'h', '2024-01-06')).toBe(2);
    expect(currentStreak(s, 'h', '2024-01-03')).toBe(2);
  });

  it('just today counts as 1', () => {
    expect(currentStreak(state(['2024-01-10']), 'h', '2024-01-10')).toBe(1);
  });

  it('spans month and year boundaries', () => {
    expect(currentStreak(state(range('2023-12-29', 5)), 'h', '2024-01-02')).toBe(5);
    expect(currentStreak(state(range('2024-02-27', 4)), 'h', '2024-03-01')).toBe(4); // leap day
  });

  it('ignores future check-ins', () => {
    const s = state(['2024-01-09', '2024-01-11', '2024-01-12']);
    expect(currentStreak(s, 'h', '2024-01-10')).toBe(1);
  });

  it('returns 0 for unknown habits', () => {
    expect(currentStreak(state(['2024-01-10']), 'other', '2024-01-10')).toBe(0);
  });
});

describe('longestStreak', () => {
  it('is 0 with no check-ins', () => {
    expect(longestStreak(state([]), 'h', '2024-01-10')).toBe(0);
  });

  it('finds the longest run among several', () => {
    const s = state([...range('2024-01-01', 3), ...range('2024-01-10', 6), ...range('2024-01-20', 2)]);
    expect(longestStreak(s, 'h', '2024-01-31')).toBe(6);
  });

  it('includes the current run', () => {
    const s = state([...range('2024-01-01', 2), ...range('2024-01-05', 4)]);
    expect(longestStreak(s, 'h', '2024-01-08')).toBe(4);
  });

  it('single isolated days give 1', () => {
    expect(longestStreak(state(['2024-01-01', '2024-01-03', '2024-01-05']), 'h', '2024-02-01')).toBe(1);
  });

  it('spans year rollover', () => {
    expect(longestStreak(state(range('2023-12-25', 14)), 'h', '2024-02-01')).toBe(14);
  });

  it('ignores future check-ins', () => {
    expect(longestStreak(state(range('2024-01-08', 5)), 'h', '2024-01-09')).toBe(2);
  });
});

describe('weeklyCompletion', () => {
  // 2024-01-08 is a Monday.
  it('is 0% with no check-ins', () => {
    expect(weeklyCompletion(state([], 3), 'h', '2024-01-10')).toEqual({ count: 0, target: 3, percent: 0 });
  });

  it('counts check-ins in the current Monday-based week', () => {
    const s = state(['2024-01-07', '2024-01-08', '2024-01-10'], 4); // Sunday belongs to previous week
    expect(weeklyCompletion(s, 'h', '2024-01-10')).toEqual({ count: 2, target: 4, percent: 50 });
  });

  it('caps at 100%', () => {
    const s = state(range('2024-01-08', 5), 3);
    expect(weeklyCompletion(s, 'h', '2024-01-12')).toEqual({ count: 5, target: 3, percent: 100 });
  });

  it('rounds the percentage', () => {
    expect(weeklyCompletion(state(['2024-01-08'], 3), 'h', '2024-01-08').percent).toBe(33);
    expect(weeklyCompletion(state(['2024-01-08', '2024-01-09'], 3), 'h', '2024-01-09').percent).toBe(67);
  });

  it('resets at the week boundary', () => {
    const s = state(range('2024-01-08', 7), 7);
    expect(weeklyCompletion(s, 'h', '2024-01-14').percent).toBe(100); // Sunday
    expect(weeklyCompletion(s, 'h', '2024-01-15').count).toBe(0); // next Monday
  });

  it('handles weeks spanning the year boundary', () => {
    // Week of Mon 2024-12-30 .. Sun 2025-01-05
    const s = state(['2024-12-29', '2024-12-30', '2024-12-31', '2025-01-01'], 2);
    expect(weeklyCompletion(s, 'h', '2025-01-02')).toEqual({ count: 3, target: 2, percent: 100 });
  });

  it('supports Sunday-based weeks', () => {
    const s = state(['2024-01-07', '2024-01-08'], 2);
    expect(weeklyCompletion(s, 'h', '2024-01-10', 0).count).toBe(2);
    expect(weeklyCompletion(s, 'h', '2024-01-10', 1).count).toBe(1);
  });

  it('ignores future check-ins in the same week', () => {
    const s = state(['2024-01-08', '2024-01-12'], 2);
    expect(weeklyCompletion(s, 'h', '2024-01-10').count).toBe(1);
  });

  it('throws for unknown habits', () => {
    expect(() => weeklyCompletion(state([]), 'nope', '2024-01-10')).toThrow(/Unknown/);
  });
});

describe('heatmap', () => {
  it('returns 12 weeks × 7 days ending with the current week by default', () => {
    const grid = heatmap(state([]), 'h', '2024-01-10');
    expect(grid).toHaveLength(HEATMAP_WEEKS);
    expect(grid.every((w) => w.length === 7)).toBe(true);
    expect(grid[11][0].date).toBe('2024-01-08'); // current week's Monday
    expect(grid[0][0].date).toBe('2023-10-23'); // 11 weeks earlier
    expect(grid[11][6].date).toBe('2024-01-14');
  });

  it('days are contiguous across the grid (month/year rollover)', () => {
    const flat = heatmap(state([]), 'h', '2024-01-10').flat();
    for (let i = 1; i < flat.length; i++) {
      expect(flat[i].date).toBe(addDays(flat[i - 1].date, 1));
    }
  });

  it('marks checked and future days', () => {
    const s = state(['2024-01-01', '2024-01-09', '2024-01-10', '2024-01-11']);
    const flat = heatmap(s, 'h', '2024-01-10').flat();
    const byDate = Object.fromEntries(flat.map((c) => [c.date, c]));
    expect(byDate['2024-01-01']).toEqual({ date: '2024-01-01', checked: true, future: false });
    expect(byDate['2024-01-02']).toEqual({ date: '2024-01-02', checked: false, future: false });
    expect(byDate['2024-01-10']).toEqual({ date: '2024-01-10', checked: true, future: false });
    // future days are never shown as checked
    expect(byDate['2024-01-11']).toEqual({ date: '2024-01-11', checked: false, future: true });
    expect(flat.filter((c) => c.future).map((c) => c.date)).toEqual(range('2024-01-11', 4));
    expect(flat.filter((c) => c.checked)).toHaveLength(3);
  });

  it('excludes check-ins outside the window', () => {
    const s = state(['2023-10-22', '2023-10-23']);
    const flat = heatmap(s, 'h', '2024-01-10').flat();
    expect(flat.filter((c) => c.checked).map((c) => c.date)).toEqual(['2023-10-23']);
  });

  it('has no future days when today is the last day of the week', () => {
    const flat = heatmap(state([]), 'h', '2024-01-14').flat();
    expect(flat.some((c) => c.future)).toBe(false);
    expect(flat.at(-1)?.date).toBe('2024-01-14');
  });

  it('supports custom week counts and Sunday-based weeks', () => {
    const grid = heatmap(state([]), 'h', '2024-01-10', 2, 0);
    expect(grid).toHaveLength(2);
    expect(grid[1][0].date).toBe('2024-01-07'); // Sunday
    expect(grid[0][0].date).toBe('2023-12-31');
  });

  it('rejects invalid week counts', () => {
    expect(() => heatmap(state([]), 'h', '2024-01-10', 0)).toThrow(RangeError);
    expect(() => heatmap(state([]), 'h', '2024-01-10', 1.5)).toThrow(RangeError);
  });
});
