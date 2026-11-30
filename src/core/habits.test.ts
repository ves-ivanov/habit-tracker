import { describe, expect, it } from 'vitest';
import {
  addHabit,
  createEmptyState,
  deleteHabit,
  editHabit,
  getCheckIns,
  getHabit,
  isCheckedIn,
  MAX_NAME_LENGTH,
  setCheckIn,
  toggleCheckIn,
  type AppState,
} from './habits';

const NOW = new Date('2024-01-10T12:00:00.000Z');

function withHabit(id = 'h1', target = 3): AppState {
  return addHabit(createEmptyState(), { name: 'Read', targetDaysPerWeek: target }, { id, now: NOW });
}

describe('createEmptyState', () => {
  it('is empty and JSON-serializable', () => {
    const s = createEmptyState();
    expect(s).toEqual({ habits: [], checkIns: {} });
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });
});

describe('addHabit', () => {
  it('adds a habit with trimmed name and empty check-ins', () => {
    const s = addHabit(createEmptyState(), { name: '  Run  ', targetDaysPerWeek: 5 }, { id: 'a', now: NOW });
    expect(s.habits).toEqual([
      { id: 'a', name: 'Run', targetDaysPerWeek: 5, createdAt: '2024-01-10T12:00:00.000Z' },
    ]);
    expect(s.checkIns).toEqual({ a: [] });
  });

  it('generates unique ids by default', () => {
    let s = createEmptyState();
    s = addHabit(s, { name: 'A', targetDaysPerWeek: 1 });
    s = addHabit(s, { name: 'B', targetDaysPerWeek: 7 });
    expect(s.habits[0].id).not.toBe(s.habits[1].id);
    expect(s.habits[0].id.length).toBeGreaterThan(0);
  });

  it('does not mutate the input state', () => {
    const before = createEmptyState();
    const snapshot = structuredClone(before);
    addHabit(before, { name: 'A', targetDaysPerWeek: 1 });
    expect(before).toEqual(snapshot);
  });

  it('validates name', () => {
    const s = createEmptyState();
    expect(() => addHabit(s, { name: '   ', targetDaysPerWeek: 1 })).toThrow(/empty/);
    expect(() => addHabit(s, { name: 'x'.repeat(MAX_NAME_LENGTH + 1), targetDaysPerWeek: 1 })).toThrow(
      /at most/,
    );
    expect(() => addHabit(s, { name: 'x'.repeat(MAX_NAME_LENGTH), targetDaysPerWeek: 1 })).not.toThrow();
  });

  it.each([0, 8, -1, 2.5, Number.NaN])('rejects targetDaysPerWeek=%s', (t) => {
    expect(() => addHabit(createEmptyState(), { name: 'A', targetDaysPerWeek: t })).toThrow(RangeError);
  });

  it.each([1, 7])('accepts targetDaysPerWeek=%s', (t) => {
    expect(addHabit(createEmptyState(), { name: 'A', targetDaysPerWeek: t }).habits[0].targetDaysPerWeek).toBe(t);
  });

  it('rejects duplicate ids', () => {
    expect(() => addHabit(withHabit('x'), { name: 'B', targetDaysPerWeek: 1 }, { id: 'x' })).toThrow(/exists/);
  });
});

describe('editHabit', () => {
  it('updates name and target, keeping id and createdAt', () => {
    const s = editHabit(withHabit(), 'h1', { name: ' Write ', targetDaysPerWeek: 7 });
    expect(getHabit(s, 'h1')).toEqual({
      id: 'h1',
      name: 'Write',
      targetDaysPerWeek: 7,
      createdAt: '2024-01-10T12:00:00.000Z',
    });
  });

  it('allows partial edits', () => {
    const s = editHabit(withHabit('h1', 3), 'h1', { name: 'Walk' });
    expect(getHabit(s, 'h1')?.targetDaysPerWeek).toBe(3);
    expect(getHabit(s, 'h1')?.name).toBe('Walk');
  });

  it('validates and rejects unknown ids', () => {
    expect(() => editHabit(withHabit(), 'h1', { name: '' })).toThrow();
    expect(() => editHabit(withHabit(), 'h1', { targetDaysPerWeek: 9 })).toThrow(RangeError);
    expect(() => editHabit(withHabit(), 'nope', { name: 'X' })).toThrow(/Unknown/);
  });

  it('leaves other habits and check-ins untouched', () => {
    let s = withHabit('a');
    s = addHabit(s, { name: 'Other', targetDaysPerWeek: 2 }, { id: 'b', now: NOW });
    s = setCheckIn(s, 'a', '2024-01-10', true);
    const edited = editHabit(s, 'b', { name: 'Changed' });
    expect(edited.habits[0]).toBe(s.habits[0]);
    expect(edited.checkIns).toBe(s.checkIns);
  });
});

describe('deleteHabit', () => {
  it('removes the habit and its check-ins', () => {
    let s = withHabit('a');
    s = addHabit(s, { name: 'B', targetDaysPerWeek: 2 }, { id: 'b', now: NOW });
    s = setCheckIn(s, 'a', '2024-01-10', true);
    const after = deleteHabit(s, 'a');
    expect(after.habits.map((h) => h.id)).toEqual(['b']);
    expect(after.checkIns).toEqual({ b: [] });
    expect(s.checkIns.a).toEqual(['2024-01-10']); // input untouched
  });

  it('is a no-op for unknown ids', () => {
    const s = withHabit();
    expect(deleteHabit(s, 'nope')).toBe(s);
    expect(deleteHabit(createEmptyState(), 'nope')).toEqual(createEmptyState());
  });
});

describe('check-ins', () => {
  it('toggle adds then removes', () => {
    const s0 = withHabit();
    const s1 = toggleCheckIn(s0, 'h1', '2024-01-10');
    expect(isCheckedIn(s1, 'h1', '2024-01-10')).toBe(true);
    const s2 = toggleCheckIn(s1, 'h1', '2024-01-10');
    expect(isCheckedIn(s2, 'h1', '2024-01-10')).toBe(false);
    expect(getCheckIns(s2, 'h1')).toEqual([]);
    expect(getCheckIns(s0, 'h1')).toEqual([]); // immutable
  });

  it('keeps check-ins sorted and unique across month/year boundaries', () => {
    let s = withHabit();
    for (const d of ['2024-01-01', '2023-12-31', '2024-02-29', '2023-12-31', '2024-01-31']) {
      s = setCheckIn(s, 'h1', d, true);
    }
    expect(getCheckIns(s, 'h1')).toEqual(['2023-12-31', '2024-01-01', '2024-01-31', '2024-02-29']);
  });

  it('setCheckIn is idempotent and returns the same state when unchanged', () => {
    const s = setCheckIn(withHabit(), 'h1', '2024-01-10', true);
    expect(setCheckIn(s, 'h1', '2024-01-10', true)).toBe(s);
    const cleared = setCheckIn(s, 'h1', '2024-01-10', false);
    expect(setCheckIn(cleared, 'h1', '2024-01-10', false)).toBe(cleared);
  });

  it('rejects invalid dates and unknown habits', () => {
    expect(() => toggleCheckIn(withHabit(), 'h1', '2023-02-29')).toThrow(RangeError);
    expect(() => toggleCheckIn(withHabit(), 'h1', '2024-1-1')).toThrow(RangeError);
    expect(() => toggleCheckIn(withHabit(), 'nope', '2024-01-01')).toThrow(/Unknown/);
  });

  it('getCheckIns tolerates habits missing from the map', () => {
    const s: AppState = { habits: [{ id: 'z', name: 'Z', targetDaysPerWeek: 1, createdAt: '' }], checkIns: {} };
    expect(getCheckIns(s, 'z')).toEqual([]);
    expect(getCheckIns(toggleCheckIn(s, 'z', '2024-01-01'), 'z')).toEqual(['2024-01-01']);
  });
});
