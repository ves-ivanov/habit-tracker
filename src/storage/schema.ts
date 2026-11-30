/**
 * Versioned, validated (de)serialization of `AppState`.
 *
 * Everything here is pure: no DOM, no storage. Persisted/exported data is
 * wrapped in an envelope `{ version, data }` so the shape can evolve; older
 * envelopes are upgraded step by step through `MIGRATIONS` before being
 * validated against the current shape.
 */
import { isValidDateKey, MAX_NAME_LENGTH, type AppState, type DateKey, type Habit } from '../core';

/** Version of the shape `serializeState` writes. Bump when `AppState` changes. */
export const SCHEMA_VERSION = 1;

export interface Envelope {
  version: number;
  data: unknown;
}

/**
 * A migration upgrades the `data` of an envelope from version `n` to `n + 1`.
 * It receives untrusted data and may throw; its output is validated anyway.
 */
export type Migration = (data: unknown) => unknown;

/**
 * `MIGRATIONS[n]` upgrades data from version `n` to `n + 1`.
 * Example for a future v2: `{ 1: (d) => ({ ...(d as object), archived: [] }) }`.
 */
export const MIGRATIONS: Readonly<Record<number, Migration>> = {};

/** Thrown for any data that is not a valid (or migratable) persisted state. */
export class StateValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StateValidationError';
  }
}

function fail(message: string): never {
  throw new StateValidationError(message);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function checkKeys(obj: Record<string, unknown>, allowed: readonly string[], where: string): void {
  for (const key of Object.keys(obj)) {
    if (!allowed.includes(key)) fail(`${where}: unexpected field "${key}"`);
  }
}

function validateHabit(value: unknown, index: number): Habit {
  const where = `habits[${index}]`;
  if (!isPlainObject(value)) fail(`${where}: must be an object`);
  checkKeys(value, ['id', 'name', 'targetDaysPerWeek', 'createdAt'], where);
  const { id, name, targetDaysPerWeek, createdAt } = value;
  if (typeof id !== 'string' || id.length === 0) fail(`${where}.id: must be a non-empty string`);
  if (typeof name !== 'string') fail(`${where}.name: must be a string`);
  if (name.trim().length === 0) fail(`${where}.name: must not be empty`);
  if (name.trim().length > MAX_NAME_LENGTH) {
    fail(`${where}.name: must be at most ${MAX_NAME_LENGTH} characters`);
  }
  if (
    typeof targetDaysPerWeek !== 'number' ||
    !Number.isInteger(targetDaysPerWeek) ||
    targetDaysPerWeek < 1 ||
    targetDaysPerWeek > 7
  ) {
    fail(`${where}.targetDaysPerWeek: must be an integer from 1 to 7`);
  }
  if (typeof createdAt !== 'string' || Number.isNaN(Date.parse(createdAt))) {
    fail(`${where}.createdAt: must be an ISO-8601 timestamp`);
  }
  return { id, name: name.trim(), targetDaysPerWeek, createdAt };
}

/**
 * Validate an untrusted value as a current-version `AppState`.
 *
 * Strict about shape and types (unknown fields, wrong types, duplicate ids,
 * check-ins for unknown habits and invalid dates are all rejected). The only
 * normalization is harmless: names are trimmed, check-in dates sorted and
 * de-duplicated, and habits without a check-in entry get `[]`.
 * Returns a fresh object that shares nothing with the input.
 */
export function validateAppState(value: unknown): AppState {
  if (!isPlainObject(value)) fail('state: must be an object');
  checkKeys(value, ['habits', 'checkIns'], 'state');
  if (!Array.isArray(value.habits)) fail('state.habits: must be an array');
  if (!isPlainObject(value.checkIns)) fail('state.checkIns: must be an object');

  const habits = value.habits.map((h, i) => validateHabit(h, i));
  const ids = new Set<string>();
  for (const h of habits) {
    if (ids.has(h.id)) fail(`state.habits: duplicate id "${h.id}"`);
    ids.add(h.id);
  }

  const checkIns: Record<string, DateKey[]> = {};
  for (const [habitId, dates] of Object.entries(value.checkIns)) {
    const where = `state.checkIns["${habitId}"]`;
    if (!ids.has(habitId)) fail(`${where}: no habit with this id`);
    if (!Array.isArray(dates)) fail(`${where}: must be an array`);
    for (const d of dates) {
      if (typeof d !== 'string' || !isValidDateKey(d)) {
        fail(`${where}: invalid date ${JSON.stringify(d)} (expected YYYY-MM-DD)`);
      }
    }
    checkIns[habitId] = [...new Set(dates as DateKey[])].sort();
  }
  for (const id of ids) checkIns[id] ??= [];

  return { habits, checkIns };
}

/**
 * Upgrade envelope data from `fromVersion` to `SCHEMA_VERSION`.
 * Throws for versions newer than this app or with a missing migration step.
 */
export function migrate(
  fromVersion: number,
  data: unknown,
  migrations: Readonly<Record<number, Migration>> = MIGRATIONS,
  targetVersion: number = SCHEMA_VERSION,
): unknown {
  if (!Number.isInteger(fromVersion) || fromVersion < 1) {
    fail(`version: must be a positive integer, got ${JSON.stringify(fromVersion)}`);
  }
  if (fromVersion > targetVersion) {
    fail(`version ${fromVersion} is newer than this app supports (${targetVersion}); please update the app`);
  }
  let current = data;
  for (let v = fromVersion; v < targetVersion; v++) {
    const step = migrations[v];
    if (!step) fail(`no migration from version ${v} to ${v + 1}`);
    try {
      current = step(current);
    } catch (err) {
      fail(`migration from version ${v} failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return current;
}

/** Wrap `state` in a current-version envelope (a fresh, JSON-safe object). */
export function toEnvelope(state: AppState): Envelope {
  return { version: SCHEMA_VERSION, data: validateAppState(state) };
}

/** Parse an already-decoded envelope: check it, migrate it, validate it. */
export function fromEnvelope(
  value: unknown,
  migrations?: Readonly<Record<number, Migration>>,
  targetVersion?: number,
): AppState {
  if (!isPlainObject(value)) fail('file: expected an object with "version" and "data"');
  checkKeys(value, ['version', 'data'], 'file');
  if (!('version' in value)) fail('file: missing "version"');
  if (!('data' in value)) fail('file: missing "data"');
  if (typeof value.version !== 'number') fail('version: must be a number');
  return validateAppState(migrate(value.version, value.data, migrations, targetVersion));
}

/** Serialize to JSON text. `pretty` indents for human-readable exports. */
export function serializeState(state: AppState, pretty = false): string {
  return JSON.stringify(toEnvelope(state), null, pretty ? 2 : undefined);
}

/** Parse JSON text into a validated `AppState`. Throws `StateValidationError`. */
export function parseState(text: string, migrations?: Readonly<Record<number, Migration>>): AppState {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    fail('not valid JSON');
  }
  return fromEnvelope(raw, migrations);
}
