/**
 * Vanilla DOM UI. All logic lives in `src/core`; this file only renders state
 * and turns user actions into core transitions on the store.
 *
 * Rendering is a full re-render of the habit list on every change (the list
 * is small); focus is restored via `data-focus` keys. User text is only ever
 * set through `textContent`/attributes, never `innerHTML`.
 */
import {
  addHabit,
  currentStreak,
  deleteHabit,
  editHabit,
  getHabit,
  heatmap,
  isCheckedIn,
  longestStreak,
  MAX_NAME_LENGTH,
  toggleCheckIn,
  todayKey,
  weeklyCompletion,
  type AppState,
  type DateKey,
  type Habit,
} from '../core';
import { formatDate, heatmapCellLabel, streakLabel, targetLabel } from './format';
import type { ImportResult } from '../storage';
import { applyImport } from './persistence';
import type { Store } from './store';

export interface AppDeps {
  now?: () => Date;
  confirm?: (message: string) => boolean;
  /** Download the given state as a file. Shows an Export button when set. */
  exportState?: (state: AppState) => void;
  /** Let the user pick a file to import. Shows an Import button when set. */
  pickImport?: () => Promise<ImportResult | null>;
  /** Message to announce right after mounting (e.g. a load warning). */
  initialMessage?: string;
}

export interface MountedApp {
  /** Show a message in the status line. */
  announce(message: string): void;
  unmount(): void;
}

type Attrs = Record<string, string | number | boolean | undefined>;

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...children: Array<Node | string | null | undefined | false>
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    if (k === 'class') el.className = String(v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

export function mountApp(root: HTMLElement, store: Store, deps: AppDeps = {}): MountedApp {
  const now = deps.now ?? (() => new Date());
  const confirmFn = deps.confirm ?? ((m: string) => window.confirm(m));

  const list = h('ul', { class: 'habits', 'aria-label': 'Habits' });
  const status = h('p', { class: 'status', role: 'status', 'aria-live': 'polite' });
  const dialog = buildDialog();
  const addButton = h('button', { type: 'button', class: 'primary', 'data-focus': 'add' }, '+ Add habit');
  addButton.addEventListener('click', () => dialog.open(null));

  const fileButtons: HTMLButtonElement[] = [];
  const exportState = deps.exportState;
  if (exportState) {
    const btn = h('button', { type: 'button', class: 'ghost', 'data-focus': 'export' }, 'Export');
    btn.addEventListener('click', () => {
      exportState(store.get());
      announce('Exported your habits as JSON.');
    });
    fileButtons.push(btn);
  }
  const pickImport = deps.pickImport;
  if (pickImport) {
    const btn = h('button', { type: 'button', class: 'ghost', 'data-focus': 'import' }, 'Import');
    btn.addEventListener('click', () => {
      void pickImport().then(
        (result) => {
          const message = applyImport(store, result, confirmFn);
          if (message !== null) announce(message);
        },
        (err: unknown) => announce(`Import failed: ${err instanceof Error ? err.message : String(err)}.`),
      );
    });
    fileButtons.push(btn);
  }

  root.replaceChildren(
    h('header', { class: 'top' }, h('h1', {}, 'Habit Tracker'), h('div', { class: 'top-actions' }, ...fileButtons, addButton)),
    status,
    list,
    dialog.el,
  );

  function announce(message: string): void {
    status.textContent = message;
  }

  function render(state: AppState): void {
    const today = todayKey(now());
    const focusKey = (document.activeElement as HTMLElement | null)?.dataset?.focus;
    if (state.habits.length === 0) {
      list.replaceChildren(
        h('li', { class: 'empty' }, 'No habits yet. Add one to start tracking.'),
      );
    } else {
      list.replaceChildren(...state.habits.map((habit) => renderHabit(state, habit, today)));
    }
    if (focusKey) {
      root.querySelector<HTMLElement>(`[data-focus="${CSS.escape(focusKey)}"]`)?.focus();
    }
  }

  function renderHabit(state: AppState, habit: Habit, today: DateKey): HTMLLIElement {
    const done = isCheckedIn(state, habit.id, today);
    const week = weeklyCompletion(state, habit.id, today);
    const current = currentStreak(state, habit.id, today);
    const longest = longestStreak(state, habit.id, today);
    const titleId = `habit-${habit.id}-title`;

    const toggle = h(
      'button',
      {
        type: 'button',
        class: done ? 'toggle on' : 'toggle',
        'aria-pressed': String(done),
        'aria-label': `${habit.name}: done today`,
        'data-focus': `toggle:${habit.id}`,
      },
      h('span', { class: 'check', 'aria-hidden': 'true' }, done ? '✓' : ''),
      h('span', {}, done ? 'Done today' : 'Mark today'),
    );
    toggle.addEventListener('click', () => {
      store.update((s) => toggleCheckIn(s, habit.id, todayKey(now())));
      announce(`${habit.name}: ${isCheckedIn(store.get(), habit.id, todayKey(now())) ? 'done' : 'not done'} today`);
    });

    const edit = h('button', { type: 'button', class: 'ghost', 'data-focus': `edit:${habit.id}`, 'aria-label': `Edit ${habit.name}` }, 'Edit');
    edit.addEventListener('click', () => dialog.open(habit.id));
    const del = h('button', { type: 'button', class: 'ghost danger', 'aria-label': `Delete ${habit.name}` }, 'Delete');
    del.addEventListener('click', () => {
      if (!confirmFn(`Delete “${habit.name}” and all its check-ins? This cannot be undone.`)) return;
      store.update((s) => deleteHabit(s, habit.id));
      announce(`Deleted ${habit.name}`);
      addButton.focus();
    });

    const progress = h('div', {
      class: 'progress',
      role: 'progressbar',
      'aria-label': 'This week',
      'aria-valuemin': 0,
      'aria-valuemax': 100,
      'aria-valuenow': week.percent,
    });
    progress.append(h('span', { style: `width:${week.percent}%` }));

    return h(
      'li',
      { class: 'habit', 'aria-labelledby': titleId },
      h(
        'div',
        { class: 'habit-head' },
        h('div', { class: 'habit-title' }, h('h2', { id: titleId }, habit.name), h('p', { class: 'muted' }, targetLabel(habit.targetDaysPerWeek))),
        toggle,
      ),
      h(
        'dl',
        { class: 'stats' },
        h('div', {}, h('dt', {}, 'Current streak'), h('dd', {}, streakLabel(current))),
        h('div', {}, h('dt', {}, 'Longest streak'), h('dd', {}, streakLabel(longest))),
        h('div', {}, h('dt', {}, 'This week'), h('dd', {}, `${week.count}/${week.target} · ${week.percent}%`)),
      ),
      progress,
      renderHeatmap(state, habit, today),
      h('div', { class: 'actions' }, edit, del),
    );
  }

  function renderHeatmap(state: AppState, habit: Habit, today: DateKey): HTMLElement {
    const weeks = heatmap(state, habit.id, today);
    const grid = h('div', {
      class: 'heatmap',
      role: 'img',
      'aria-label': `${habit.name}: last ${weeks.length} weeks, ${weeks.flat().filter((c) => c.checked).length} days done`,
    });
    for (const week of weeks) {
      for (const cell of week) {
        const label = heatmapCellLabel(cell, today);
        grid.append(
          h('span', {
            class: `cell${cell.checked ? ' on' : ''}${cell.future ? ' future' : ''}${cell.date === today ? ' today' : ''}`,
            title: label,
            'aria-label': label,
          }),
        );
      }
    }
    return h(
      'figure',
      { class: 'heatmap-wrap' },
      grid,
      h('figcaption', { class: 'muted' }, `${formatDate(weeks[0][0].date)} – today`),
    );
  }

  function buildDialog(): { el: HTMLDialogElement; open: (id: string | null) => void } {
    const title = h('h2', { id: 'habit-dialog-title' });
    const name = h('input', {
      id: 'habit-name',
      name: 'name',
      required: true,
      maxlength: MAX_NAME_LENGTH,
      autocomplete: 'off',
    });
    const target = h('select', { id: 'habit-target', name: 'target' });
    for (let i = 1; i <= 7; i++) target.append(h('option', { value: i }, targetLabel(i)));
    const error = h('p', { class: 'error', role: 'alert' });
    const cancel = h('button', { type: 'button', class: 'ghost' }, 'Cancel');
    const submit = h('button', { type: 'submit', class: 'primary' }, 'Save');
    const form = h(
      'form',
      { method: 'dialog' },
      title,
      h('label', { for: 'habit-name' }, 'Name'),
      name,
      h('label', { for: 'habit-target' }, 'Target'),
      target,
      error,
      h('div', { class: 'actions' }, cancel, submit),
    );
    const el = h('dialog', { class: 'habit-dialog', 'aria-labelledby': 'habit-dialog-title' }, form);
    let editingId: string | null = null;

    cancel.addEventListener('click', () => el.close());
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = { name: name.value, targetDaysPerWeek: Number(target.value) };
      try {
        if (editingId) store.update((s) => editHabit(s, editingId as string, input));
        else store.update((s) => addHabit(s, input));
      } catch (err) {
        error.textContent = err instanceof Error ? err.message : String(err);
        name.focus();
        return;
      }
      announce(editingId ? `Saved ${input.name.trim()}` : `Added ${input.name.trim()}`);
      el.close();
    });

    return {
      el,
      open(id) {
        const habit = id ? getHabit(store.get(), id) : undefined;
        editingId = habit?.id ?? null;
        title.textContent = habit ? 'Edit habit' : 'New habit';
        name.value = habit?.name ?? '';
        target.value = String(habit?.targetDaysPerWeek ?? 7);
        error.textContent = '';
        el.showModal();
        name.focus();
      },
    };
  }

  render(store.get());
  const unsubscribe = store.subscribe(render);
  // Re-render when coming back to the tab so "today" rolls over at midnight.
  const onVisible = (): void => {
    if (document.visibilityState === 'visible') render(store.get());
  };
  document.addEventListener('visibilitychange', onVisible);
  if (deps.initialMessage) announce(deps.initialMessage);
  return {
    announce,
    unmount: () => {
      unsubscribe();
      document.removeEventListener('visibilitychange', onVisible);
    },
  };
}
