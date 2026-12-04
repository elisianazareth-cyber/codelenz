import type { PipelineRunStatus } from '../types/api';
import { loadRunHistoryFromStorage } from './runStorage';

export interface SavedCityRecord {
  runId: string;
  repoKey: string;
  repoUrl: string;
  repoName: string;
  dominantLanguage: string;
  placeCount: number;
  progressPct: number;
  reliabilityScore: number;
  diversityScore: number;
  passedTasks: number;
  failedTasks: number;
  foundedAt: string;
  updatedAt: string;
  slotIndex: number;
  run: PipelineRunStatus;
}

export interface WorldStoreState {
  cities: SavedCityRecord[];
  countryName?: string;
  stateNames: Record<string, string>;
}

export interface WorldStateGroup {
  id: string;
  name: string;
  defaultName: string;
  dominantLanguage: string;
  cities: SavedCityRecord[];
  isComplete: boolean; // 50 cities = 1 state
  gridX: number;
  gridZ: number;
}

export interface WorldCountry {
  id: string;
  name: string;
  defaultName: string;
  states: WorldStateGroup[];
  isComplete: boolean; // 50 states = 1 country
  totalCities: number;
}

const LEGACY_WORLD_PREFIX = 'codelenz_user_world_v1_';
const WORLD_PREFIX = 'codelenz_user_world_v2_';
export const CITIES_PER_STATE = 50;
export const STATES_PER_COUNTRY = 50;

export function extractRepoDisplayName(repoUrl: string): string {
  try {
    const parsed = new URL(repoUrl);
    return parsed.pathname.replace(/^\/+|\/+$/g, '').replace(/\.git$/, '') || repoUrl;
  } catch {
    return repoUrl;
  }
}

export function normalizeRepoKey(repoUrl: string): string {
  return extractRepoDisplayName(repoUrl).trim().toLowerCase();
}

export function getDominantLanguage(run: PipelineRunStatus): string {
  const langs = run.analysis?.languages ?? [];
  if (langs.length === 0) {
    const taskLang = run.tasks[0]?.language?.trim();
    return taskLang || 'General';
  }
  const sorted = [...langs].sort((a, b) => b.percent - a.percent);
  return sorted[0]?.name?.trim() || 'General';
}

export function getWorldOwnerKey(userEmailOrName?: string | null): string {
  const cleaned = (userEmailOrName || 'default').trim().toLowerCase();
  return `${WORLD_PREFIX}${cleaned || 'default'}`;
}

export function countRealBuiltPlacesFromRun(run: PipelineRunStatus): number {
  let count = 0;
  const a = run.analysis;
  if (a) {
    if (a.languages.length > 0) count += 1;
    if (a.frameworks.length > 0) count += 1;
    if (a.dependencies.length > 0) count += 1;
    if (a.structure_summary.trim() || (a.folder_tree?.length ?? 0) > 0) count += 1;
    if ((a.quality_checks?.length ?? 0) > 0 || a.stats) count += 1;
    if (a.purpose_summary.trim()) count += 1;
  }
  count += Math.min(6, (run.tasks ?? []).length);
  count += Math.min(6, (run.solutions ?? []).length);
  count += Math.min(6, (run.test_suites ?? []).length);
  count += Math.min(6, (run.validation_results ?? []).length);
  return Math.min(30, count);
}

function normalizeScoreValue(score: number | undefined): number {
  if (typeof score !== 'number' || Number.isNaN(score)) return 0;
  return score > 0 && score <= 1 ? Math.round(score * 100) : Math.round(score);
}

function toRecordFromRun(
  run: PipelineRunStatus,
  placeCountOverride?: number,
  existing?: SavedCityRecord,
  slotIndex = 0
): SavedCityRecord {
  const repoName = extractRepoDisplayName(run.repo_url);
  const repoKey = normalizeRepoKey(run.repo_url);
  const placeCount =
    typeof placeCountOverride === 'number'
      ? Math.min(30, Math.max(0, placeCountOverride))
      : countRealBuiltPlacesFromRun(run);
  const passedTasks = (run.validation_results ?? []).filter((r) => r.passed).length;
  const failedTasks = (run.validation_results ?? []).filter((r) => !r.passed).length;
  const nowIso = new Date().toISOString();

  return {
    runId: run.run_id,
    repoKey,
    repoUrl: run.repo_url,
    repoName,
    dominantLanguage: getDominantLanguage(run),
    placeCount,
    progressPct: Math.round((placeCount / 30) * 100),
    reliabilityScore: normalizeScoreValue(run.report?.reliability_score),
    diversityScore: normalizeScoreValue(run.report?.diversity_score),
    passedTasks,
    failedTasks,
    foundedAt: existing?.foundedAt || nowIso,
    updatedAt: nowIso,
    slotIndex: existing?.slotIndex ?? slotIndex,
    run,
  };
}

function deduplicateCities(rawCities: SavedCityRecord[]): SavedCityRecord[] {
  const byRepo = new Map<string, SavedCityRecord>();
  const orderedKeys: string[] = [];

  for (const item of rawCities) {
    if (!item || !item.run || !item.repoUrl) continue;
    const key = (item.repoKey || normalizeRepoKey(item.repoUrl)).trim().toLowerCase();
    if (!key) continue;

    const placeCount = countRealBuiltPlacesFromRun(item.run);
    const normalized: SavedCityRecord = {
      ...item,
      repoKey: key,
      repoName: extractRepoDisplayName(item.repoUrl),
      dominantLanguage: getDominantLanguage(item.run),
      placeCount: item.placeCount || placeCount,
      progressPct: Math.round(((item.placeCount || placeCount) / 30) * 100),
      reliabilityScore: normalizeScoreValue(item.run.report?.reliability_score ?? item.reliabilityScore),
      diversityScore: normalizeScoreValue(item.run.report?.diversity_score ?? item.diversityScore),
      updatedAt: item.updatedAt || item.foundedAt || new Date().toISOString(),
    };

    const existing = byRepo.get(key);
    if (!existing) {
      orderedKeys.push(key);
      byRepo.set(key, normalized);
    } else {
      // Keep original slotIndex & earliest foundedAt, take newer/more-complete run
      const useNew =
        normalized.placeCount >= existing.placeCount ||
        normalized.updatedAt >= existing.updatedAt;
      byRepo.set(key, {
        ...(useNew ? normalized : existing),
        slotIndex: existing.slotIndex,
        foundedAt: existing.foundedAt,
      });
    }
  }

  return orderedKeys.map((k, idx) => ({
    ...byRepo.get(k)!,
    slotIndex: idx,
  }));
}

function migrateLegacyWorlds(ownerKey: string): WorldStoreState {
  const collectedCities: SavedCityRecord[] = [];
  let recoveredCountryName: string | undefined;
  let recoveredStateNames: Record<string, string> = {};

  if (typeof window === 'undefined') {
    return { cities: [], stateNames: {} };
  }

  try {
    // 1. Read canonical v2 store if present
    const v2Raw = window.localStorage.getItem(ownerKey);
    if (v2Raw) {
      const parsed = JSON.parse(v2Raw) as Partial<WorldStoreState>;
      if (Array.isArray(parsed.cities)) collectedCities.push(...parsed.cities);
      if (typeof parsed.countryName === 'string' && parsed.countryName.trim()) {
        recoveredCountryName = parsed.countryName;
      }
      if (parsed.stateNames && typeof parsed.stateNames === 'object') {
        recoveredStateNames = { ...recoveredStateNames, ...parsed.stateNames };
      }
    }

    // 2. Migrate & clean up any duplicate v1 world keys (fixes World 1 / World 2 bug)
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (!k || k === ownerKey) continue;
      if (k.startsWith(LEGACY_WORLD_PREFIX)) {
        const legacyRaw = window.localStorage.getItem(k);
        if (legacyRaw) {
          try {
            const parsed = JSON.parse(legacyRaw) as Partial<WorldStoreState>;
            if (Array.isArray(parsed.cities)) {
              collectedCities.push(...parsed.cities);
            }
            if (!recoveredCountryName && typeof parsed.countryName === 'string') {
              recoveredCountryName = parsed.countryName;
            }
            if (parsed.stateNames && typeof parsed.stateNames === 'object') {
              recoveredStateNames = { ...parsed.stateNames, ...recoveredStateNames };
            }
          } catch {
            // Ignore corrupt legacy entry
          }
        }
        keysToRemove.push(k);
      }
    }

    // 3. Also incorporate any persisted runs from History storage if missing
    const historyRuns = loadRunHistoryFromStorage();
    for (let i = historyRuns.length - 1; i >= 0; i -= 1) {
      const histRun = historyRuns[i];
      if (!histRun.repo_url) continue;
      const built = countRealBuiltPlacesFromRun(histRun);
      if (built > 0 || histRun.status === 'done' || histRun.status === 'failed') {
        collectedCities.push(toRecordFromRun(histRun, built));
      }
    }

    const deduped = deduplicateCities(collectedCities);
    const merged: WorldStoreState = {
      cities: deduped,
      countryName: recoveredCountryName,
      stateNames: recoveredStateNames,
    };

    if (keysToRemove.length > 0 || (!v2Raw && deduped.length > 0)) {
      window.localStorage.setItem(ownerKey, JSON.stringify(merged));
      keysToRemove.forEach((oldKey) => window.localStorage.removeItem(oldKey));
    }

    return merged;
  } catch {
    return { cities: [], stateNames: {} };
  }
}

export function loadWorldState(ownerKey: string): WorldStoreState {
  return migrateLegacyWorlds(ownerKey);
}

function saveWorldState(ownerKey: string, state: WorldStoreState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ownerKey, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Save or update a repo city in the logged-in user's SINGLE persistent world.
 * Re-analyzing the same repo updates its existing slot in place instead of creating a new world/city.
 */
export function saveCompletedCityToWorld(
  ownerKey: string,
  run: PipelineRunStatus,
  placeCount: number
): WorldStoreState {
  const current = loadWorldState(ownerKey);
  if (!run.repo_url) return current;

  const repoKey = normalizeRepoKey(run.repo_url);
  const existing = current.cities.find(
    (c) => (c.repoKey || normalizeRepoKey(c.repoUrl)) === repoKey || c.runId === run.run_id
  );

  const nextRecord = toRecordFromRun(run, placeCount, existing, current.cities.length);

  const updatedCities = existing
    ? current.cities.map((c) =>
        (c.repoKey || normalizeRepoKey(c.repoUrl)) === repoKey || c.runId === run.run_id
          ? nextRecord
          : c
      )
    : [...current.cities, nextRecord];

  const deduped = deduplicateCities(updatedCities);
  const nextState: WorldStoreState = {
    ...current,
    cities: deduped,
  };
  saveWorldState(ownerKey, nextState);
  return nextState;
}

export function renameWorldCountry(ownerKey: string, newName: string): WorldStoreState {
  const current = loadWorldState(ownerKey);
  const trimmed = newName.trim();
  const next: WorldStoreState = {
    ...current,
    countryName: trimmed || undefined,
  };
  saveWorldState(ownerKey, next);
  return next;
}

export function renameWorldState(
  ownerKey: string,
  stateId: string,
  newName: string
): WorldStoreState {
  const current = loadWorldState(ownerKey);
  const trimmed = newName.trim();
  const nextNames = { ...current.stateNames };
  if (trimmed) {
    nextNames[stateId] = trimmed;
  } else {
    delete nextNames[stateId];
  }
  const next: WorldStoreState = {
    ...current,
    stateNames: nextNames,
  };
  saveWorldState(ownerKey, next);
  return next;
}

const DETERMINISTIC_STATE_SUFFIXES = [
  'Harborland',
  'Archipelago',
  'Bayview',
  'Crest',
  'Coast',
  'Horizon',
];

/**
 * Deterministically build the user's SINGLE Country -> States -> Cities hierarchy
 * strictly from stored real cities (empty slots remain ocean).
 * 30 places = 1 city; 50 cities = 1 state; 50 states = 1 country.
 * Every analyzed repository stays together inside the same State up to 50 cities.
 */
export function buildUserWorld(
  store: WorldStoreState,
  ownerDisplayName: string
): WorldCountry {
  const states: WorldStateGroup[] = [];
  const total = store.cities.length;
  const stateCount = total === 0 ? 0 : Math.min(STATES_PER_COUNTRY, Math.ceil(total / CITIES_PER_STATE));

  for (let sIdx = 0; sIdx < stateCount; sIdx += 1) {
    const chunk = store.cities.slice(sIdx * CITIES_PER_STATE, (sIdx + 1) * CITIES_PER_STATE);
    const langFreq = new Map<string, number>();
    chunk.forEach((c) => {
      const l = c.dominantLanguage || 'General';
      langFreq.set(l, (langFreq.get(l) ?? 0) + 1);
    });
    const dominantLanguage =
      [...langFreq.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'General';

    const stateId = `state-${sIdx + 1}`;
    const suffix = DETERMINISTIC_STATE_SUFFIXES[sIdx % DETERMINISTIC_STATE_SUFFIXES.length];
    const defaultName = `State ${sIdx + 1} · ${suffix}`;
    const col = sIdx % 8;
    const row = Math.floor(sIdx / 8);

    states.push({
      id: stateId,
      defaultName,
      name: store.stateNames[stateId] || defaultName,
      dominantLanguage,
      cities: chunk,
      isComplete: chunk.length >= CITIES_PER_STATE,
      gridX: (col - 3.5) * 18,
      gridZ: (row - 1.5) * 18,
    });
  }

  const cleanUser = ownerDisplayName.trim() || 'Explorer';
  const defaultCountryName = `${cleanUser}'s Archipelago`;

  return {
    id: 'world-main',
    defaultName: defaultCountryName,
    name: store.countryName || defaultCountryName,
    states,
    isComplete: states.length >= STATES_PER_COUNTRY,
    totalCities: store.cities.length,
  };
}
