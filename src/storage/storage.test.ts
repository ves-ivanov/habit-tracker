import { describe, expect, it } from 'vitest';
import { addHabit, createEmptyState, setCheckIn, type AppState } from '../core';
import {
  CORRUPT_BACKUP_KEY,
  clearState,
  exportFileName,
  exportText,
  fromEnvelope,
  loadState,
  migrate,
  parseState,
  readImportFile,
  saveState,
  SCHEMA_VERSION,
  serializeState,
  StateValidationError,
  STORAGE_KEY,
  validateAppState,
  type StorageLike,
} from '.';

const NOW = new Date('2024-01-10T12:00:00.000Z');

function sample(): AppState {
  let s = addHabit(createEmptyState(), { name: 'Read', targetDaysPerWeek: 3 }, { id: 'h1', now: NOW });
  s = addHabit(s, { name: 'Run', targetDaysPerWeek: 5 }, { id: 'h2', now: NOW });
  s = setCheckIn(s, 'h1', '2024-01-09', true);
  s = setCheckIn(s, 'h1', '2024-01-08', true);
  return s;
}

class MemoryStorage implements StorageLike {
  map = new Map<string, string>();
  failSet: Error | null = null;
  failGet: Error | null = null;
  getItem(key: string): string | null {
    if (this.failGet) throw this.failGet;
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    if (this.failSet) throw this.failSet;
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

function envelope(data: unknown, version: unknown = SCHEMA_VERSION): string {
  return JSON.stringify({ version, data });
}

describe('serialize / parse', () => {
  it('round-trips state in a versioned envelope', () => {
    const s = sample();
    const text = serializeState(s);
    expect(JSON.parse(text)).toEqual({ version: SCHEMA_VERSION, data: s });
    expect(parseState(text)).toEqual(s);
  });

  it('round-trips the empty state', () => {
    expect(parseState(serializeState(createEmptyState()))).toEqual(createEmptyState());
  });

  it('returns a copy that shares nothing with the input', () => {
    const s = sample();
    const v = validateAppState(s);
    expect(v).toEqual(s);
    expect(v.habits[0]).not.toBe(s.habits[0]);
    expect(v.checkIns.h1).not.toBe(s.checkIns.h1);
  });

  it('pretty export text is indented and ends with a newline', () => {
    const text = exportText(sample());
    expect(text).toContain('\n  "version": 1');
    expect(text.endsWith('\n')).toBe(true);
    expect(parseState(text)).toEqual(sample());
  });

  it('normalizes check-in order/duplicates, trims names and fills missing check-in lists', () => {
    const data = {
      habits: [
        { id: 'a', name: '  Walk ', targetDaysPerWeek: 7, createdAt: NOW.toISOString() },
        { id: 'b', name: 'Read', targetDaysPerWeek: 1, createdAt: NOW.toISOString() },
      ],
      checkIns: { a: ['2024-01-03', '2024-01-01', '2024-01-03'] },
    };
    expect(parseState(envelope(data))).toEqual({
      habits: [
        { ...data.habits[0], name: 'Walk' },
        data.habits[1],
      ],
      checkIns: { a: ['2024-01-01', '2024-01-03'], b: [] },
    });
  });
});

describe('strict validation', () => {
  const habit = { id: 'a', name: 'Walk', targetDaysPerWeek: 3, createdAt: NOW.toISOString() };
  const bad: Array<[string, unknown, RegExp]> = [
    ['non-object state', [], /state: must be an object/],
    ['missing habits', { checkIns: {} }, /state.habits: must be an array/],
    ['missing checkIns', { habits: [] }, /state.checkIns: must be an object/],
    ['array checkIns', { habits: [], checkIns: [] }, /state.checkIns: must be an object/],
    ['extra state field', { habits: [], checkIns: {}, x: 1 }, /unexpected field "x"/],
    ['habit not object', { habits: ['a'], checkIns: {} }, /habits\[0\]: must be an object/],
    ['extra habit field', { habits: [{ ...habit, color: 'red' }], checkIns: {} }, /unexpected field "color"/],
    ['empty id', { habits: [{ ...habit, id: '' }], checkIns: {} }, /\.id: must be a non-empty string/],
    ['numeric id', { habits: [{ ...habit, id: 1 }], checkIns: {} }, /\.id/],
    ['blank name', { habits: [{ ...habit, name: '  ' }], checkIns: {} }, /\.name: must not be empty/],
    ['long name', { habits: [{ ...habit, name: 'x'.repeat(101) }], checkIns: {} }, /at most 100/],
    ['name not string', { habits: [{ ...habit, name: null }], checkIns: {} }, /\.name: must be a string/],
    ['target 0', { habits: [{ ...habit, targetDaysPerWeek: 0 }], checkIns: {} }, /targetDaysPerWeek/],
    ['target 8', { habits: [{ ...habit, targetDaysPerWeek: 8 }], checkIns: {} }, /targetDaysPerWeek/],
    ['target 2.5', { habits: [{ ...habit, targetDaysPerWeek: 2.5 }], checkIns: {} }, /targetDaysPerWeek/],
    ['target string', { habits: [{ ...habit, targetDaysPerWeek: '3' }], checkIns: {} }, /targetDaysPerWeek/],
    ['bad createdAt', { habits: [{ ...habit, createdAt: 'yesterday' }], checkIns: {} }, /createdAt/],
    ['duplicate ids', { habits: [habit, habit], checkIns: {} }, /duplicate id "a"/],
    ['check-ins for unknown habit', { habits: [habit], checkIns: { zz: [] } }, /no habit with this id/],
    ['check-ins not array', { habits: [habit], checkIns: { a: '2024-01-01' } }, /must be an array/],
    ['invalid date', { habits: [habit], checkIns: { a: ['2024-02-30'] } }, /invalid date "2024-02-30"/],
    ['non-string date', { habits: [habit], checkIns: { a: [20240101] } }, /invalid date 20240101/],
    ['prototype pollution key', JSON.parse('{"habits":[],"checkIns":{},"__proto__":{}}'), /unexpected field "__proto__"/],
  ];
  it.each(bad)('rejects %s', (_label, data, re) => {
    expect(() => validateAppState(data)).toThrow(StateValidationError);
    expect(() => validateAppState(data)).toThrow(re);
  });

  it('rejects non-JSON and bad envelopes', () => {
    expect(() => parseState('{nope')).toThrow(/not valid JSON/);
    expect(() => parseState('null')).toThrow(/expected an object/);
    expect(() => parseState(JSON.stringify(sample()))).toThrow(/unexpected field "habits"/);
    expect(() => parseState('{"data":{}}')).toThrow(/missing "version"/);
    expect(() => parseState('{"version":1}')).toThrow(/missing "data"/);
    expect(() => parseState(envelope({ habits: [], checkIns: {} }, '1'))).toThrow(/version: must be a number/);
    expect(() => parseState(envelope({ habits: [], checkIns: {} }, 0))).toThrow(/positive integer/);
    expect(() => parseState(envelope({ habits: [], checkIns: {} }, 1.5))).toThrow(/positive integer/);
  });

  it('rejects data from a newer app version', () => {
    expect(() => parseState(envelope({ habits: [], checkIns: {} }, SCHEMA_VERSION + 1))).toThrow(
      /newer than this app supports/,
    );
  });
});

describe('migrations', () => {
  it('is the identity at the current version', () => {
    const data = { any: 'thing' };
    expect(migrate(SCHEMA_VERSION, data)).toBe(data);
  });

  it('applies steps in order up to the target version', () => {
    const migrations = {
      1: (d: unknown) => ({ ...(d as object), step1: true }),
      2: (d: unknown) => ({ ...(d as object), step2: true }),
    };
    expect(migrate(1, {}, migrations, 3)).toEqual({ step1: true, step2: true });
    expect(migrate(2, {}, migrations, 3)).toEqual({ step2: true });
  });

  it('fails clearly on a missing or throwing step', () => {
    expect(() => migrate(1, {}, {}, 2)).toThrow(/no migration from version 1 to 2/);
    const boom = { 1: () => { throw new Error('boom'); } };
    expect(() => migrate(1, {}, boom, 2)).toThrow(/migration from version 1 failed: boom/);
  });

  it('fromEnvelope validates the migrated result', () => {
    const toV2 = { 1: (d: unknown) => ({ ...(d as object), habits: 'broken' }) };
    const v1 = { version: 1, data: { habits: [], checkIns: {} } };
    expect(fromEnvelope(v1)).toEqual(createEmptyState());
    // With a (hypothetical) bad v1→v2 migration, the output is still validated.
    expect(() => fromEnvelope(v1, toV2, 2)).toThrow(/state.habits: must be an array/);
  });
});

describe('localStorage', () => {
  it('loads empty state when nothing is saved', () => {
    const storage = new MemoryStorage();
    expect(loadState(storage)).toEqual({ status: 'empty', state: createEmptyState() });
  });

  it('saves and loads under the versioned key', () => {
    const storage = new MemoryStorage();
    expect(saveState(sample(), storage)).toBeNull();
    expect(JSON.parse(storage.map.get(STORAGE_KEY)!)).toMatchObject({ version: SCHEMA_VERSION });
    expect(loadState(storage)).toEqual({ status: 'loaded', state: sample() });
  });

  it('falls back to empty state on corrupt data and keeps a backup', () => {
    const storage = new MemoryStorage();
    storage.map.set(STORAGE_KEY, '{"version":1,"data":{"habits":"nope"}}');
    const res = loadState(storage);
    expect(res.status).toBe('corrupt');
    expect(res.state).toEqual(createEmptyState());
    expect(res.status === 'corrupt' && res.error).toMatch(/habits/);
    expect(storage.map.get(CORRUPT_BACKUP_KEY)).toBe('{"version":1,"data":{"habits":"nope"}}');
  });

  it('falls back to empty state on non-JSON data', () => {
    const storage = new MemoryStorage();
    storage.map.set(STORAGE_KEY, 'garbage');
    expect(loadState(storage).status).toBe('corrupt');
  });

  it('handles unavailable / throwing storage without throwing', () => {
    expect(loadState(undefined).status).toBe('unavailable');
    expect(saveState(sample(), undefined)).toMatch(/not available/);
    const storage = new MemoryStorage();
    storage.failGet = new Error('SecurityError');
    expect(loadState(storage)).toMatchObject({ status: 'unavailable', error: 'SecurityError' });
    storage.failSet = new Error('QuotaExceededError');
    expect(saveState(sample(), storage)).toBe('QuotaExceededError');
  });

  it('refuses to save an invalid state', () => {
    const storage = new MemoryStorage();
    const bad = { habits: [{ id: '', name: 'x', targetDaysPerWeek: 1, createdAt: NOW.toISOString() }], checkIns: {} };
    expect(saveState(bad, storage)).toMatch(/id/);
    expect(storage.map.has(STORAGE_KEY)).toBe(false);
  });

  it('clearState removes data and backup', () => {
    const storage = new MemoryStorage();
    saveState(sample(), storage);
    storage.map.set(CORRUPT_BACKUP_KEY, 'x');
    clearState(storage);
    expect(storage.map.size).toBe(0);
  });
});

describe('import / export files', () => {
  it('names exports by local date', () => {
    expect(exportFileName(new Date(2024, 0, 5, 23, 30))).toBe('habit-tracker-2024-01-05.json');
  });

  it('imports a valid exported file', async () => {
    const file = new Blob([exportText(sample())], { type: 'application/json' });
    expect(await readImportFile(file)).toEqual({ ok: true, state: sample() });
  });

  it('rejects invalid files with a clear message', async () => {
    const res = await readImportFile(new Blob(['{"version":1,"data":{"habits":[],"checkIns":{"x":[]}}}']));
    expect(res).toEqual({ ok: false, error: 'Import failed: state.checkIns["x"]: no habit with this id.' });
    expect(await readImportFile(new Blob(['not json']))).toEqual({ ok: false, error: 'Import failed: not valid JSON.' });
  });

  it('rejects oversized files without reading them', async () => {
    let read = false;
    const file = {
      size: 6 * 1024 * 1024,
      text: () => {
        read = true;
        return Promise.resolve('');
      },
    };
    expect(await readImportFile(file)).toMatchObject({ ok: false, error: expect.stringMatching(/larger than 5 MB/) });
    expect(read).toBe(false);
  });

  it('reports read errors', async () => {
    const file = { size: 1, text: () => Promise.reject(new Error('denied')) };
    expect(await readImportFile(file)).toEqual({ ok: false, error: 'Import failed: could not read file (denied).' });
  });
});
