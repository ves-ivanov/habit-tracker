/**
 * Tiny in-memory store for `AppState`.
 *
 * State changes go through `update(fn)` with a pure transition from
 * `src/core`. Errors thrown by the transition propagate and leave the state
 * untouched. `persist` is the persistence hook: it is called with every new
 * state (not for no-op updates).
 */
import { createEmptyState, type AppState } from '../core';

export type Listener = (state: AppState) => void;

export interface StoreOptions {
  initial?: AppState;
  /** Called after every state change, e.g. to save to localStorage. */
  persist?: (state: AppState) => void;
}

export interface Store {
  get(): AppState;
  update(fn: (state: AppState) => AppState): void;
  /** Replace the whole state (e.g. after an import). */
  replace(state: AppState): void;
  /** Returns an unsubscribe function. */
  subscribe(listener: Listener): () => void;
}

export function createStore(opts: StoreOptions = {}): Store {
  let state = opts.initial ?? createEmptyState();
  const listeners = new Set<Listener>();

  function set(next: AppState): void {
    if (next === state) return;
    state = next;
    opts.persist?.(state);
    for (const l of [...listeners]) l(state);
  }

  return {
    get: () => state,
    update: (fn) => set(fn(state)),
    replace: set,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
