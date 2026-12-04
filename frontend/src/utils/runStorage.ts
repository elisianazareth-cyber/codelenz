import type { PipelineRunStatus } from '../types/api';

const HISTORY_STORAGE_KEY = 'codelenz_run_history_v1';
const MAX_STORED_RUNS = 10;

/**
 * Load stored pipeline runs from browser localStorage (frontend-only persistence).
 */
export function loadRunHistoryFromStorage(): PipelineRunStatus[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PipelineRunStatus =>
        Boolean(item && typeof item === 'object' && typeof item.run_id === 'string')
    );
  } catch {
    return [];
  }
}

/**
 * Return the most recently persisted pipeline run, if any.
 */
export function loadLatestRunFromStorage(): PipelineRunStatus | null {
  const history = loadRunHistoryFromStorage();
  return history.length > 0 ? history[0] : null;
}

/**
 * Persist or update a pipeline run at the top of the localStorage history list.
 */
export function saveRunToStorage(run: PipelineRunStatus): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = loadRunHistoryFromStorage().filter((r) => r.run_id !== run.run_id);
    const next = [run, ...existing].slice(0, MAX_STORED_RUNS);
    window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore quota or storage restriction errors
  }
}
