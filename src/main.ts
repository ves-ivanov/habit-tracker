import './style.css';
import { downloadState, importStateFromPicker, loadState, saveState } from './storage';
import { mountApp, type MountedApp } from './ui/app';
import { createPersist, loadMessage } from './ui/persistence';
import { createStore } from './ui/store';

const root = document.querySelector<HTMLDivElement>('#app');
if (root) {
  const loaded = loadState();
  // Late-bound so save errors during the first render can still be reported.
  const ui: { app?: MountedApp } = {};
  const persist = createPersist(
    (state) => saveState(state),
    (message) => ui.app?.announce(message),
  );
  ui.app = mountApp(root, createStore({ initial: loaded.state, persist }), {
    exportState: (state) => downloadState(state),
    pickImport: () => importStateFromPicker(),
    initialMessage: loadMessage(loaded),
  });
}
