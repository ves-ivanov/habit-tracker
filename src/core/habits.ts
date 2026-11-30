/**
 * Habit state and pure state transitions.
 *
 * Every function returns a *new* `AppState` and never mutates its input, so
 * the UI can keep previous states (undo) and persistence can diff/serialize
 * freely. The state is plain JSON (no Dates, Maps or Sets).
 */
import { isValidDateKey, type DateKey } from './dates';

export interface Habit {
  id: string;
  name: string;
  /** How many days per week the user aims to check in, 1–7. */
  targetDaysPerWeek: number;
  /** ISO-8601 timestamp of creation. */
  createdAt: string;
}

export interface AppState {
  habits: Habit[];
  /** Check-ins per habit id: sorted, de-duplicated local date keys. */
  checkIns: Record<string, DateKey[]>;
}

export interface HabitInput {
  name: string;
  targetDaysPerWeek: number;
}

export interface AddHabitOptions {
  /** Explicit id (defaults to `crypto.randomUUID()`). */
  id?: string;
  /** Creation time (defaults to now). */
  now?: Date;
}

export const MAX_NAME_LENGTH = 100;

export function createEmptyState(): AppState {
  return { habits: [], checkIns: {} };
}

function validateName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length === 0) throw new Error('Habit name must not be empty');
  if (trimmed.length > MAX_NAME_LENGTH) {
    throw new Error(`Habit name must be at most ${MAX_NAME_LENGTH} characters`);
  }
  return trimmed;
}

function validateTarget(target: number): number {
  if (!Number.isInteger(target) || target < 1 || target > 7) {
    throw new RangeError('targetDaysPerWeek must be an integer from 1 to 7');
  }
  return target;
}

function generateId(): string {
  return globalThis.crypto.randomUUID();
}

export function getHabit(state: AppState, id: string): Habit | undefined {
  return state.habits.find((h) => h.id === id);
}

function requireHabit(state: AppState, id: string): Habit {
  const habit = getHabit(state, id);
  if (!habit) throw new Error(`Unknown habit: ${id}`);
  return habit;
}

/** Add a habit. Throws on invalid input or a duplicate id. */
export function addHabit(state: AppState, input: HabitInput, opts: AddHabitOptions = {}): AppState {
  const id = opts.id ?? generateId();
  if (getHabit(state, id)) throw new Error(`Habit id already exists: ${id}`);
  const habit: Habit = {
    id,
    name: validateName(input.name),
    targetDaysPerWeek: validateTarget(input.targetDaysPerWeek),
    createdAt: (opts.now ?? new Date()).toISOString(),
  };
  return {
    habits: [...state.habits, habit],
    checkIns: { ...state.checkIns, [id]: [] },
  };
}

/** Edit a habit's name and/or target. `id` and `createdAt` are immutable. */
export function editHabit(state: AppState, id: string, changes: Partial<HabitInput>): AppState {
  requireHabit(state, id);
  return {
    ...state,
    habits: state.habits.map((h) =>
      h.id !== id
        ? h
        : {
            ...h,
            ...(changes.name !== undefined && { name: validateName(changes.name) }),
            ...(changes.targetDaysPerWeek !== undefined && {
              targetDaysPerWeek: validateTarget(changes.targetDaysPerWeek),
            }),
          },
    ),
  };
}

/** Delete a habit and all its check-ins. Unknown ids are a no-op. */
export function deleteHabit(state: AppState, id: string): AppState {
  if (!getHabit(state, id)) return state;
  const checkIns = { ...state.checkIns };
  delete checkIns[id];
  return { habits: state.habits.filter((h) => h.id !== id), checkIns };
}

export function getCheckIns(state: AppState, id: string): DateKey[] {
  return state.checkIns[id] ?? [];
}

export function isCheckedIn(state: AppState, id: string, date: DateKey): boolean {
  return getCheckIns(state, id).includes(date);
}

/**
 * Set whether `habitId` is checked in on `date`. Idempotent.
 */
export function setCheckIn(state: AppState, habitId: string, date: DateKey, checked: boolean): AppState {
  requireHabit(state, habitId);
  if (!isValidDateKey(date)) throw new RangeError(`Invalid date key: ${JSON.stringify(date)}`);
  const current = getCheckIns(state, habitId);
  const has = current.includes(date);
  if (has === checked) return state;
  const next = checked ? [...current, date].sort() : current.filter((d) => d !== date);
  return { ...state, checkIns: { ...state.checkIns, [habitId]: next } };
}

/** Toggle the check-in of `habitId` on `date`. */
export function toggleCheckIn(state: AppState, habitId: string, date: DateKey): AppState {
  return setCheckIn(state, habitId, date, !isCheckedIn(state, habitId, date));
}
