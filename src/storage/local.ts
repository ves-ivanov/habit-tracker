/**
 * localStorage persistence. Takes a `Storage`-like object so tests can pass a
 * mock; defaults to `globalThis.localStorage` when available.
 */
import { createEmptyState, type AppState } from '../core';
import { parseState, serializeState } from './schema';

export const STORAGE_KEY = 'habit-tracker:state';
/** Where unreadable data is moved so a bad load never silently destroys it. */
export const CORRUPT_BACKUP_KEY = 'habit-tracker:state:corrupt';

export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export type LoadResult =
  | { status: 'loaded'; state: AppState }
  | { status: 'empty'; state: AppState }
  | { status: 'corrupt'; state: AppState; error: string }
  | { status: 'unavailable'; state: AppState; error: string };

function defaultStorage(): StorageLike | undefined {
  try {
    return globalThis.localStorage ?? undefined;
  } catch {
    // Accessing localStorage can throw (e.g. blocked site data).
    return undefined;
  }
}

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * Load the saved state. Never throws: missing data gives an empty state,
 * corrupt data gives an empty state (the raw text is copied to
 * `CORRUPT_BACKUP_KEY` first), and unavailable storage gives an empty state.
 */
export function loadState(storage: StorageLike | undefined = defaultStorage()): LoadResult {
  if (!storage) return { status: 'unavailable', state: createEmptyState(), error: 'localStorage is not available' };
  let raw: string | null;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch (err) {
    return { status: 'unavailable', state: createEmptyState(), error: message(err) };
  }
  if (raw === null) return { status: 'empty', state: createEmptyState() };
  try {
    return { status: 'loaded', state: parseState(raw) };
  } catch (err) {
    try {
      storage.setItem(CORRUPT_BACKUP_KEY, raw);
    } catch {
      // Best effort only.
    }
    return { status: 'corrupt', state: createEmptyState(), error: message(err) };
  }
}

/**
 * Save `state`. Returns `null` on success or an error message (quota
 * exceeded, storage unavailable, invalid state) — it never throws, so a
 * failed save can't break the UI.
 */
export function saveState(state: AppState, storage: StorageLike | undefined = defaultStorage()): string | null {
  if (!storage) return 'localStorage is not available';
  try {
    storage.setItem(STORAGE_KEY, serializeState(state));
    return null;
  } catch (err) {
    return message(err);
  }
}

/** Remove the saved state (and any corrupt backup). */
export function clearState(storage: StorageLike | undefined = defaultStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(STORAGE_KEY);
    storage.removeItem(CORRUPT_BACKUP_KEY);
  } catch {
    // Ignore.
  }
}
