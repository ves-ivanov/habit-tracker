/**
 * Glue between the UI store and `src/storage`, kept DOM-free so it can be
 * unit-tested in the node test environment.
 */
import type { AppState } from '../core';
import { CORRUPT_BACKUP_KEY, type ImportResult, type LoadResult } from '../storage';
import { plural } from './format';
import type { Store } from './store';

/** Message to show after the initial load, or '' when nothing went wrong. */
export function loadMessage(result: LoadResult): string {
  switch (result.status) {
    case 'loaded':
    case 'empty':
      return '';
    case 'corrupt':
      return `Saved data could not be read (${result.error}). It was kept under “${CORRUPT_BACKUP_KEY}” in localStorage and the app started empty.`;
    case 'unavailable':
      return 'Browser storage is unavailable, so changes will not be saved. Use Export to keep a copy.';
  }
}

/**
 * Apply an import result to the store. Returns the message to announce, or
 * `null` when the user cancelled the file picker. Replacing existing habits
 * asks for confirmation first; on any failure the store is left untouched.
 */
export function applyImport(
  store: Store,
  result: ImportResult | null,
  confirmFn: (message: string) => boolean,
): string | null {
  if (result === null) return null;
  if (!result.ok) return result.error;
  const current = store.get();
  if (
    current.habits.length > 0 &&
    !confirmFn(`Replace your ${plural(current.habits.length, 'habit')} with the ${plural(result.state.habits.length, 'habit')} from this file? This cannot be undone.`)
  ) {
    return 'Import cancelled.';
  }
  store.replace(result.state);
  return `Imported ${plural(result.state.habits.length, 'habit')}.`;
}

/** Persistence hook for `createStore`: saves and reports failures once per distinct error. */
export function createPersist(
  save: (state: AppState) => string | null,
  onError: (message: string) => void,
): (state: AppState) => void {
  let lastError: string | null = null;
  return (state) => {
    const error = save(state);
    if (error !== null && error !== lastError) onError(`Could not save changes: ${error}. Use Export to keep a copy.`);
    lastError = error;
  };
}
