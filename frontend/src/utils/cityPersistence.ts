import type { PipelineRunStatus } from '../types/api';
import { normalizeRepoKey } from './worldStorage';

export type CityChangeKind = 'added' | 'changed' | 'removed';
export interface CityChange { category: 'languages' | 'frameworks' | 'dependencies' | 'tasks' | 'solutions' | 'tests' | 'validation'; kind: CityChangeKind; key: string; label: string; before?: string; after?: string; }
export interface CitySnapshotRecord { repoKey: string; latest: PipelineRunStatus; previous: PipelineRunStatus | null; changes: CityChange[]; lastAnalyzed: string; historyRunIds: string[]; slots: Record<string, number>; }
const STORAGE_KEY = 'codelenz_city_snapshots_v1';
const SLOTS_STORAGE_KEY = 'codelenz_city_slots_v1';
type Store = Record<string, CitySnapshotRecord>;

function readStore(): Store { try { const value: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || '{}'); return value && typeof value === 'object' && !Array.isArray(value) ? value as Store : {}; } catch { return {}; } }
function writeStore(store: Store): void { try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store)); } catch { /* Keep the app usable if local storage is full. */ } }
function readSlots(): Record<string, Record<string, number>> { try { const value: unknown = JSON.parse(window.localStorage.getItem(SLOTS_STORAGE_KEY) || '{}'); return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, Record<string, number>> : {}; } catch { return {}; } }
const normalize = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ');
function records(run: PipelineRunStatus): Record<CityChange['category'], Map<string, { label: string; value: unknown }>> {
  const output = { languages: new Map(), frameworks: new Map(), dependencies: new Map(), tasks: new Map(), solutions: new Map(), tests: new Map(), validation: new Map() } as Record<CityChange['category'], Map<string, { label: string; value: unknown }>>;
  run.analysis?.languages.forEach((item, index) => output.languages.set(normalize(item.name) || `slot-${index}`, { label: item.name, value: item.percent }));
  run.analysis?.frameworks.forEach((item, index) => output.frameworks.set(normalize(item) || `slot-${index}`, { label: item, value: item }));
  run.analysis?.dependencies.forEach((item, index) => output.dependencies.set(normalize(item) || `slot-${index}`, { label: item, value: item }));
  run.tasks.forEach((item, index) => output.tasks.set(normalize(item.id) || normalize(item.title) || `slot-${index}`, { label: item.title, value: item }));
  run.solutions.forEach((item, index) => output.solutions.set(normalize(item.task_id) || `slot-${index}`, { label: item.task_id || `Solution ${index + 1}`, value: item }));
  run.test_suites.forEach((item, index) => output.tests.set(normalize(item.task_id) || `slot-${index}`, { label: item.task_id || `Test ${index + 1}`, value: item }));
  run.validation_results.forEach((item, index) => output.validation.set(normalize(item.task_id) || `slot-${index}`, { label: item.task_id || `Validation ${index + 1}`, value: { passed: item.passed, tests_total: item.tests_total, tests_passed: item.tests_passed, errors: item.errors } }));
  return output;
}
export function diffCityRuns(previous: PipelineRunStatus, next: PipelineRunStatus): CityChange[] {
  const before = records(previous); const after = records(next); const changes: CityChange[] = [];
  (Object.keys(after) as CityChange['category'][]).forEach((category) => {
    const oldItems = before[category]; const newItems = after[category];
    newItems.forEach((item, key) => { if (!oldItems.has(key)) changes.push({ category, kind: 'added', key, label: item.label, after: JSON.stringify(item.value) }); else if (JSON.stringify(oldItems.get(key)?.value) !== JSON.stringify(item.value)) changes.push({ category, kind: 'changed', key, label: item.label, before: JSON.stringify(oldItems.get(key)?.value), after: JSON.stringify(item.value) }); });
    oldItems.forEach((item, key) => { if (!newItems.has(key)) changes.push({ category, kind: 'removed', key, label: item.label, before: JSON.stringify(item.value) }); });
  });
  return changes;
}
export function saveCitySnapshot(run: PipelineRunStatus): CitySnapshotRecord | null {
  if (typeof window === 'undefined' || !run.repo_url) return null;
  const repoKey = normalizeRepoKey(run.repo_url); const store = readStore(); const existing = store[repoKey];
  if (existing?.latest.run_id === run.run_id) { existing.latest = run; existing.lastAnalyzed = new Date().toISOString(); existing.historyRunIds = [...new Set([run.run_id, ...existing.historyRunIds])]; store[repoKey] = existing; writeStore(store); return existing; }
  const previous = existing?.latest ?? existing?.previous ?? null;
  const snapshot: CitySnapshotRecord = { repoKey, latest: run, previous, changes: previous ? diffCityRuns(previous, run) : [], lastAnalyzed: new Date().toISOString(), historyRunIds: [...new Set([run.run_id, ...(existing?.historyRunIds ?? [])])], slots: readSlots()[repoKey] ?? existing?.slots ?? {} };
  store[repoKey] = snapshot; writeStore(store); return snapshot;
}
export function loadCitySnapshot(repoUrl: string): CitySnapshotRecord | null { if (typeof window === 'undefined') return null; return readStore()[normalizeRepoKey(repoUrl)] ?? null; }
export function stableCityPlotIndex(repoUrl: string, district: string, itemKey: string, capacity: number, fallback: number): number {
  if (typeof window === 'undefined' || capacity <= 0) return fallback % Math.max(1, capacity);
  const repoKey = normalizeRepoKey(repoUrl); const store = readSlots(); const slots = store[repoKey] ?? {};
  const slotKey = `${district}:${normalize(itemKey)}`; const assigned = slots[slotKey];
  if (Number.isInteger(assigned) && assigned >= 0 && assigned < capacity) return assigned;
  const occupied = new Set(Object.entries(slots).filter(([key]) => key.startsWith(`${district}:`)).map(([, value]) => value));
  let chosen = fallback % capacity;
  for (let offset = 0; offset < capacity; offset += 1) { const candidate = (fallback + offset) % capacity; if (!occupied.has(candidate)) { chosen = candidate; break; } }
  slots[slotKey] = chosen; store[repoKey] = slots; try { window.localStorage.setItem(SLOTS_STORAGE_KEY, JSON.stringify(store)); } catch { /* Keep deterministic fallback if storage is unavailable. */ } return chosen;
}
export function latestCityChanges(repoUrl: string): CityChange[] { return loadCitySnapshot(repoUrl)?.changes ?? []; }
