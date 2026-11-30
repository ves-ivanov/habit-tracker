import './style.css';
import { createEmptyState, type AppState } from './core';
import { mountApp } from './ui/app';
import { createStore } from './ui/store';

/*
 * PERSISTENCE HOOK — state is in memory only for now.
 * Once `src/storage` (todos#9, habit-tracker PR #2) is on main, wire it here:
 *
 *   import { loadState, saveState } from './storage';
 *   function loadInitialState(): AppState { return loadState().state; }
 *   function persist(state: AppState): void { saveState(state); }
 */
function loadInitialState(): AppState {
  return createEmptyState();
}
function persist(state: AppState): void {
  void state;
}

const root = document.querySelector<HTMLDivElement>('#app');
if (root) {
  mountApp(root, createStore({ initial: loadInitialState(), persist }));
}
