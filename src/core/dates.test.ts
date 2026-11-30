import { afterEach, describe, expect, it } from 'vitest';
import {
  addDays,
  compareDateKeys,
  dayOfWeek,
  diffDays,
  fromDateKey,
  isValidDateKey,
  startOfWeek,
  toDateKey,
  todayKey,
} from './dates';

// Minimal typing so we don't need @types/node just for TZ switching.
const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;
const ORIGINAL_TZ = env.TZ;

afterEach(() => {
  env.TZ = ORIGINAL_TZ;
});

describe('isValidDateKey', () => {
  it('accepts real dates', () => {
    expect(isValidDateKey('2024-01-01')).toBe(true);
    expect(isValidDateKey('2024-02-29')).toBe(true); // leap year
    expect(isValidDateKey('2000-02-29')).toBe(true); // divisible by 400
    expect(isValidDateKey('2023-12-31')).toBe(true);
  });

  it('rejects malformed or impossible dates', () => {
    for (const bad of [
      '',
      '2024-1-01',
      '2024-01-1',
      '24-01-01',
      '2024/01/01',
      '2024-01-01T00:00',
      '2023-02-29',
      '1900-02-29',
      '2024-13-01',
      '2024-00-10',
      '2024-04-31',
      '2024-01-00',
      '2024-01-32',
    ]) {
      expect(isValidDateKey(bad), bad).toBe(false);
    }
  });
});

describe('toDateKey / fromDateKey', () => {
  it('formats with zero padding', () => {
    expect(toDateKey(new Date(2024, 0, 5))).toBe('2024-01-05');
    expect(toDateKey(new Date(2024, 11, 31))).toBe('2024-12-31');
  });

  it('round-trips', () => {
    for (const key of ['2024-01-01', '2024-02-29', '2023-12-31', '1999-07-04']) {
      expect(toDateKey(fromDateKey(key))).toBe(key);
    }
  });

  it('fromDateKey returns local midnight', () => {
    const d = fromDateKey('2024-03-10');
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()]).toEqual([
      2024, 2, 10, 0, 0,
    ]);
  });

  it('fromDateKey throws on invalid keys', () => {
    expect(() => fromDateKey('2023-02-29')).toThrow(RangeError);
  });

  it('todayKey uses the given clock', () => {
    expect(todayKey(new Date(2024, 5, 15, 12))).toBe('2024-06-15');
  });

  it.each(['America/Los_Angeles', 'Pacific/Kiritimati', 'Pacific/Pago_Pago', 'Asia/Kolkata', 'UTC'])(
    'uses the local calendar day near midnight (TZ=%s)',
    (tz) => {
      env.TZ = tz;
      // Late evening and just after midnight local time must map to the local date,
      // even though their UTC date differs in most of these zones.
      expect(toDateKey(new Date(2024, 0, 1, 23, 59))).toBe('2024-01-01');
      expect(toDateKey(new Date(2024, 0, 2, 0, 1))).toBe('2024-01-02');
      expect(toDateKey(new Date(2023, 11, 31, 23, 30))).toBe('2023-12-31');
      if (tz === 'America/Los_Angeles') {
        // Sanity check that TZ switching is effective: the naive UTC approach is off by one here.
        expect(new Date(2024, 0, 1, 23, 59).toISOString().slice(0, 10)).toBe('2024-01-02');
      }
    },
  );
});

describe('addDays / diffDays', () => {
  it('handles month, year and leap-day rollover', () => {
    expect(addDays('2024-01-31', 1)).toBe('2024-02-01');
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(addDays('2023-02-28', 1)).toBe('2023-03-01');
    expect(addDays('2023-12-31', 1)).toBe('2024-01-01');
    expect(addDays('2024-01-01', -1)).toBe('2023-12-31');
    expect(addDays('2024-03-01', -1)).toBe('2024-02-29');
    expect(addDays('2024-01-01', 366)).toBe('2025-01-01');
    expect(addDays('2024-05-05', 0)).toBe('2024-05-05');
  });

  it('is unaffected by DST transitions', () => {
    for (const tz of ['America/New_York', 'Europe/Berlin', 'Australia/Sydney']) {
      env.TZ = tz;
      expect(addDays('2024-03-09', 1)).toBe('2024-03-10');
      expect(addDays('2024-03-10', 1)).toBe('2024-03-11');
      expect(addDays('2024-03-31', 1)).toBe('2024-04-01');
      expect(addDays('2024-10-27', 1)).toBe('2024-10-28');
      expect(addDays('2024-04-07', 1)).toBe('2024-04-08');
      expect(diffDays('2024-03-01', '2024-04-01')).toBe(31);
      expect(diffDays('2024-10-01', '2024-11-30')).toBe(60);
    }
  });

  it('diffDays is signed', () => {
    expect(diffDays('2024-01-01', '2024-01-01')).toBe(0);
    expect(diffDays('2023-12-31', '2024-01-01')).toBe(1);
    expect(diffDays('2024-01-01', '2023-12-31')).toBe(-1);
    expect(diffDays('2024-01-01', '2025-01-01')).toBe(366);
    expect(diffDays('2023-01-01', '2024-01-01')).toBe(365);
  });
});

describe('dayOfWeek / startOfWeek', () => {
  it('computes the weekday', () => {
    expect(dayOfWeek('2024-01-01')).toBe(1); // Monday
    expect(dayOfWeek('2023-12-31')).toBe(0); // Sunday
    expect(dayOfWeek('2024-02-29')).toBe(4); // Thursday
    expect(dayOfWeek('1970-01-01')).toBe(4); // Thursday
    expect(dayOfWeek('1969-12-28')).toBe(0); // Sunday, before epoch
  });

  it('finds the Monday-based week start, crossing year boundaries', () => {
    expect(startOfWeek('2024-01-01')).toBe('2024-01-01');
    expect(startOfWeek('2024-01-07')).toBe('2024-01-01'); // Sunday belongs to prior Monday
    expect(startOfWeek('2023-12-31')).toBe('2023-12-25');
    expect(startOfWeek('2025-01-01')).toBe('2024-12-30');
    expect(startOfWeek('2024-03-03')).toBe('2024-02-26');
  });

  it('supports Sunday-based weeks', () => {
    expect(startOfWeek('2023-12-31', 0)).toBe('2023-12-31');
    expect(startOfWeek('2024-01-06', 0)).toBe('2023-12-31');
    expect(startOfWeek('2024-01-07', 0)).toBe('2024-01-07');
  });
});

describe('compareDateKeys', () => {
  it('orders chronologically', () => {
    expect(compareDateKeys('2023-12-31', '2024-01-01')).toBe(-1);
    expect(compareDateKeys('2024-01-01', '2024-01-01')).toBe(0);
    expect(compareDateKeys('2024-10-01', '2024-09-30')).toBe(1);
  });
});
