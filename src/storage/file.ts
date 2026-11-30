/**
 * JSON export (download) and import (upload).
 *
 * `exportFileName` / `readImportFile` are pure-ish and tested; `downloadState`
 * and `pickImportFile` are thin DOM wrappers.
 */
import { toDateKey, type AppState } from '../core';
import { parseState, serializeState } from './schema';

/** Refuse absurdly large files before reading them. */
export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

export type ImportResult = { ok: true; state: AppState } | { ok: false; error: string };

export function exportFileName(now: Date = new Date()): string {
  return `habit-tracker-${toDateKey(now)}.json`;
}

/** Pretty-printed export text for `state`. */
export function exportText(state: AppState): string {
  return serializeState(state, true) + '\n';
}

/**
 * Read and validate an import file. Never throws and never touches app
 * state: on failure the caller simply keeps its current state.
 */
export async function readImportFile(file: Pick<Blob, 'size' | 'text'>): Promise<ImportResult> {
  if (file.size > MAX_IMPORT_BYTES) {
    return { ok: false, error: `Import failed: file is larger than ${MAX_IMPORT_BYTES / 1024 / 1024} MB.` };
  }
  let text: string;
  try {
    text = await file.text();
  } catch (err) {
    return { ok: false, error: `Import failed: could not read file (${err instanceof Error ? err.message : String(err)}).` };
  }
  try {
    return { ok: true, state: parseState(text) };
  } catch (err) {
    return { ok: false, error: `Import failed: ${err instanceof Error ? err.message : String(err)}.` };
  }
}

/** Trigger a browser download of `state` as JSON. */
export function downloadState(state: AppState, doc: Document = document, now: Date = new Date()): void {
  const blob = new Blob([exportText(state)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = doc.createElement('a');
  a.href = url;
  a.download = exportFileName(now);
  a.style.display = 'none';
  doc.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** Open a file picker for a `.json` file; resolves `null` if cancelled. */
export function pickImportFile(doc: Document = document): Promise<File | null> {
  return new Promise((resolve) => {
    const input = doc.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.addEventListener('change', () => resolve(input.files?.[0] ?? null), { once: true });
    input.addEventListener('cancel', () => resolve(null), { once: true });
    input.click();
  });
}

/** Pick a file and validate it. Resolves `null` if the user cancelled. */
export async function importStateFromPicker(doc: Document = document): Promise<ImportResult | null> {
  const file = await pickImportFile(doc);
  return file ? readImportFile(file) : null;
}
