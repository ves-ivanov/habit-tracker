import { describe, expect, it, vi } from 'vitest';
import { addHabit, createEmptyState, toggleCheckIn } from '../core';
import { formatDate, heatmapCellLabel, plural, streakLabel, targetLabel } from './format';
import { applyImport, createPersist, loadMessage } from './persistence';
import { createStore } from './store';

describe('store', () => {
  const NOW = new Date('2024-01-10T12:00:00Z');

  it('starts empty by default or from the initial state', () => {
    expect(createStore().get()).toEqual(createEmptyState());
    const initial = addHabit(createEmptyState(), { name: 'Read', targetDaysPerWeek: 3 }, { id: 'h1', now: NOW });
    expect(createStore({ initial }).get()).toBe(initial);
  });

  it('applies transitions, notifies listeners and calls the persistence hook', () => {
    const persist = vi.fn();
    const store = createStore({ persist });
    const listener = vi.fn();
    store.subscribe(listener);
    store.update((s) => addHabit(s, { name: 'Read', targetDaysPerWeek: 3 }, { id: 'h1', now: NOW }));
    store.update((s) => toggleCheckIn(s, 'h1', '2024-01-10'));
    expect(store.get().checkIns.h1).toEqual(['2024-01-10']);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(persist).toHaveBeenCalledTimes(2);
    expect(persist).toHaveBeenLastCalledWith(store.get());
  });

  it('skips no-op updates', () => {
    const persist = vi.fn();
    const store = createStore({ persist });
    store.update((s) => s);
    expect(persist).not.toHaveBeenCalled();
  });

  it('leaves state untouched when a transition throws', () => {
    const persist = vi.fn();
    const store = createStore({ persist });
    const before = store.get();
    expect(() => store.update((s) => addHabit(s, { name: '  ', targetDaysPerWeek: 3 }))).toThrow();
    expect(store.get()).toBe(before);
    expect(persist).not.toHaveBeenCalled();
  });

  it('replace swaps the whole state; unsubscribe stops notifications', () => {
    const store = createStore();
    const listener = vi.fn();
    const off = store.subscribe(listener);
    const next = addHabit(createEmptyState(), { name: 'Run', targetDaysPerWeek: 7 }, { id: 'x', now: NOW });
    store.replace(next);
    expect(store.get()).toBe(next);
    off();
    store.replace(createEmptyState());
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe('format', () => {
  it('plural / streak / target labels', () => {
    expect(plural(1, 'day')).toBe('1 day');
    expect(plural(0, 'day')).toBe('0 days');
    expect(streakLabel(5)).toBe('5 days');
    expect(targetLabel(3)).toBe('3× per week');
    expect(targetLabel(7)).toBe('every day');
  });

  it('formats dates locale-independently', () => {
    expect(formatDate('2024-01-08')).toBe('Mon, Jan 8, 2024');
    expect(formatDate('2024-02-29')).toBe('Thu, Feb 29, 2024');
  });

  it('labels heatmap cells', () => {
    const today = '2024-01-10';
    expect(heatmapCellLabel({ date: '2024-01-08', checked: true, future: false }, today)).toBe('Mon, Jan 8, 2024: done');
    expect(heatmapCellLabel({ date: '2024-01-09', checked: false, future: false }, today)).toBe('Tue, Jan 9, 2024: not done');
    expect(heatmapCellLabel({ date: today, checked: true, future: false }, today)).toBe('Wed, Jan 10, 2024 (today): done');
    expect(heatmapCellLabel({ date: '2024-01-11', checked: false, future: true }, today)).toBe('Thu, Jan 11, 2024: upcoming');
  });
});

describe('persistence glue', () => {
  const NOW = new Date('2024-01-10T12:00:00Z');
  const one = addHabit(createEmptyState(), { name: 'Read', targetDaysPerWeek: 3 }, { id: 'h1', now: NOW });
  const two = addHabit(one, { name: 'Run', targetDaysPerWeek: 2 }, { id: 'h2', now: NOW });

  it('loadMessage is silent for normal loads and explains problems', () => {
    expect(loadMessage({ status: 'loaded', state: one })).toBe('');
    expect(loadMessage({ status: 'empty', state: createEmptyState() })).toBe('');
    expect(loadMessage({ status: 'corrupt', state: createEmptyState(), error: 'bad json' })).toContain('bad json');
    expect(loadMessage({ status: 'unavailable', state: createEmptyState(), error: 'x' })).toContain('will not be saved');
  });

  it('applyImport: cancel, failure and import into an empty store', () => {
    const store = createStore();
    const confirm = vi.fn(() => true);
    expect(applyImport(store, null, confirm)).toBeNull();
    expect(applyImport(store, { ok: false, error: 'Import failed: nope.' }, confirm)).toBe('Import failed: nope.');
    expect(store.get()).toEqual(createEmptyState());
    expect(applyImport(store, { ok: true, state: two }, confirm)).toBe('Imported 2 habits.');
    expect(store.get()).toBe(two);
    expect(confirm).not.toHaveBeenCalled();
  });

  it('applyImport asks before replacing existing habits', () => {
    const store = createStore({ initial: one });
    expect(applyImport(store, { ok: true, state: two }, () => false)).toBe('Import cancelled.');
    expect(store.get()).toBe(one);
    const confirm = vi.fn(() => true);
    expect(applyImport(store, { ok: true, state: two }, confirm)).toBe('Imported 2 habits.');
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Replace your 1 habit with the 2 habits'));
    expect(store.get()).toBe(two);
  });

  it('createStore + createPersist saves every change and reports each new error once', () => {
    const saved: unknown[] = [];
    let error: string | null = null;
    const onError = vi.fn();
    const store = createStore({
      persist: createPersist((s) => {
        saved.push(s);
        return error;
      }, onError),
    });
    store.replace(one);
    error = 'QuotaExceededError';
    store.replace(two);
    store.replace(one);
    error = null;
    store.replace(two);
    expect(saved).toHaveLength(4);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith(expect.stringContaining('QuotaExceededError'));
  });
});
