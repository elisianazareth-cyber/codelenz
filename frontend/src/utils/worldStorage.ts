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
  address: WorldAddress;
  run: PipelineRunStatus;
}

export interface WorldStoreState {
  cities: SavedCityRecord[];
  names: Record<string, string>;
}

export interface WorldAddress {
  continent: number;
  country: number;
  state: number;
  city: number;
  place: number;
}

export type WorldLevel = 'continent' | 'country' | 'state' | 'city' | 'place';

export interface WorldRegion {
  key: string;
  level: WorldLevel;
  index: number;
  name: string;
  places: SavedCityRecord[];
  address: WorldAddress;
  childCount: number;
  capacity: number;
  isComplete: boolean;
}

export interface WorldCountry {
  name: string;
  places: SavedCityRecord[];
  continents: WorldRegion[];
  counts: WorldCounts;
}

export interface WorldCounts {
  places: number;
  cities: number;
  states: number;
  countries: number;
  continents: number;
}

const LEGACY_WORLD_PREFIXES = ['codelenz_user_world_v1_', 'codelenz_user_world_v2_'];
const WORLD_PREFIX = 'codelenz_user_world_v3_';
export const CONTINENTS_PER_WORLD = 10;
export const COUNTRIES_PER_CONTINENT = 50;
export const STATES_PER_COUNTRY = 50;
export const CITIES_PER_STATE = 30;
export const PLACES_PER_CITY = 10;
export const COUNTRIES_PER_WORLD = CONTINENTS_PER_WORLD * COUNTRIES_PER_CONTINENT;
export const STATES_PER_CONTINENT = COUNTRIES_PER_CONTINENT * STATES_PER_COUNTRY;
export const CITIES_PER_COUNTRY = STATES_PER_COUNTRY * CITIES_PER_STATE;
export const PLACES_PER_STATE = CITIES_PER_STATE * PLACES_PER_CITY;
export const PLACES_PER_COUNTRY = STATES_PER_COUNTRY * PLACES_PER_STATE;
export const PLACES_PER_CONTINENT = COUNTRIES_PER_CONTINENT * PLACES_PER_COUNTRY;
export const PLACES_PER_WORLD = CONTINENTS_PER_WORLD * PLACES_PER_CONTINENT;

export function addressForPlace(placeNumber: number): WorldAddress {
  const n = Math.max(0, Math.floor(placeNumber));
  return {
    continent: Math.floor(n / PLACES_PER_CONTINENT) % CONTINENTS_PER_WORLD,
    country: Math.floor(n / PLACES_PER_COUNTRY) % COUNTRIES_PER_CONTINENT,
    state: Math.floor(n / PLACES_PER_STATE) % STATES_PER_COUNTRY,
    city: Math.floor(n / PLACES_PER_CITY) % CITIES_PER_STATE,
    place: n % PLACES_PER_CITY,
  };
}

export function hasBuiltRepositoryData(record: SavedCityRecord): boolean {
  const run = record.run;
  return Boolean(run.analysis || run.tasks.length || run.solutions.length || run.test_suites.length || run.validation_results.length);
}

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
    address: existing?.address ?? addressForPlace(existing?.slotIndex ?? slotIndex),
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
      address: item.address ?? addressForPlace(item.slotIndex ?? orderedKeys.length),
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
        address: existing.address ?? addressForPlace(existing.slotIndex),
        foundedAt: existing.foundedAt,
      });
    }
  }

  return orderedKeys.map((k) => byRepo.get(k)!).sort((a, b) => a.slotIndex - b.slotIndex);
}

function migrateLegacyWorlds(ownerKey: string): WorldStoreState {
  const collectedCities: SavedCityRecord[] = [];
  const recoveredNames: Record<string, string> = {};

  if (typeof window === 'undefined') {
    return { cities: [], names: {} };
  }

  try {
    // 1. Read canonical v2 store if present
    const v2Raw = window.localStorage.getItem(ownerKey);
    if (v2Raw) {
      const parsed = JSON.parse(v2Raw) as Partial<WorldStoreState> & { countryName?: string; stateNames?: Record<string, string> };
      if (Array.isArray(parsed.cities)) collectedCities.push(...parsed.cities);
      if (parsed.names && typeof parsed.names === 'object') Object.assign(recoveredNames, parsed.names);
      if (parsed.countryName?.trim()) recoveredNames['country:0:0:0:0'] = parsed.countryName;
      for (const [stateId, name] of Object.entries(parsed.stateNames ?? {})) {
        const match = /state-(\d+)/.exec(stateId);
        if (match && name) recoveredNames[`state:0:0:${Number(match[1]) - 1}:0`] = name;
      }
    }

    // 2. Migrate & clean up any duplicate v1 world keys (fixes World 1 / World 2 bug)
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (!k || k === ownerKey) continue;
      if (LEGACY_WORLD_PREFIXES.some((prefix) => k.startsWith(prefix))) {
        const legacyRaw = window.localStorage.getItem(k);
        if (legacyRaw) {
          try {
            const parsed = JSON.parse(legacyRaw) as Partial<WorldStoreState> & { countryName?: string; stateNames?: Record<string, string> };
            if (Array.isArray(parsed.cities)) {
              collectedCities.push(...parsed.cities);
            }
            if (parsed.names && typeof parsed.names === 'object') Object.assign(recoveredNames, parsed.names);
            if (parsed.countryName?.trim() && !recoveredNames['country:0:0:0:0']) recoveredNames['country:0:0:0:0'] = parsed.countryName;
            for (const [stateId, name] of Object.entries(parsed.stateNames ?? {})) {
              const match = /state-(\d+)/.exec(stateId);
              if (match && name) recoveredNames[`state:0:0:${Number(match[1]) - 1}:0`] = recoveredNames[`state:0:0:${Number(match[1]) - 1}:0`] || name;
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
      const repoAlreadyCollected = collectedCities.some((record) => record.repoKey === normalizeRepoKey(histRun.repo_url));
      const nextSlot = repoAlreadyCollected ? undefined : collectedCities.length;
      collectedCities.push(toRecordFromRun(histRun, built, undefined, nextSlot));
    }

    const deduped = deduplicateCities(collectedCities);
    const merged: WorldStoreState = {
      cities: deduped,
      names: recoveredNames,
    };

    if (keysToRemove.length > 0 || (!v2Raw && deduped.length > 0)) {
      window.localStorage.setItem(ownerKey, JSON.stringify(merged));
      keysToRemove.forEach((oldKey) => window.localStorage.removeItem(oldKey));
    }

    return merged;
  } catch {
    return { cities: [], names: {} };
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

  // A repository claims one of the world's fixed place slots on its first run.
  // Re-analysis updates that slot; it never allocates another one.
  if (!existing && current.cities.length >= PLACES_PER_WORLD) return current;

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
  return renameWorldRegion(ownerKey, 'country:0:0:0:0', newName);
}

export function renameWorldState(
  ownerKey: string,
  stateId: string,
  newName: string
): WorldStoreState {
  const index = Number(/state-(\d+)/.exec(stateId)?.[1] ?? 1) - 1;
  return renameWorldRegion(ownerKey, `state:0:0:${index}:0`, newName);
}

const NAME_FIRST = ['Aster', 'Cinder', 'Dawn', 'Elder', 'Frost', 'Glimmer', 'Hollow', 'Ivory', 'Juniper', 'Kestrel', 'Lunar', 'Morrow', 'North', 'Opal', 'Pine', 'Quiet'];
const NAME_LAST = ['Reach', 'Vale', 'March', 'Cove', 'Haven', 'Grove', 'Ridge', 'Coast', 'Meadow', 'Basin', 'Crest', 'Harbor', 'Delta', 'Forest', 'Isle', 'Plain'];

function stableHash(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) hash = Math.imul(hash ^ value.charCodeAt(index), 16777619);
  return hash >>> 0;
}

export function regionNameKey(level: WorldLevel, address: WorldAddress): string {
  const levels: WorldLevel[] = ['continent', 'country', 'state', 'city', 'place'];
  const depth = levels.indexOf(level) + 1;
  return `${level}:${levels.slice(0, depth).map((part) => address[part]).join(':')}`;
}

export function defaultRegionName(level: WorldLevel, address: WorldAddress): string {
  const levels: WorldLevel[] = ['continent', 'country', 'state', 'city', 'place'];
  const depth = levels.indexOf(level) + 1;
  const seed = stableHash(`${level}:${levels.slice(0, depth).map((part) => address[part]).join(':')}`);
  const labels: Record<WorldLevel, string> = { continent: 'Continent', country: 'Country', state: 'State', city: 'City', place: 'Place' };
  return `${labels[level]} ${address[level] + 1} - ${NAME_FIRST[seed % NAME_FIRST.length]} ${NAME_LAST[(seed >>> 8) % NAME_LAST.length]}`;
}

export function renameWorldRegion(ownerKey: string, key: string, newName: string): WorldStoreState {
  const current = loadWorldState(ownerKey);
  const names = { ...current.names };
  if (newName.trim()) names[key] = newName.trim();
  else delete names[key];
  const next = { ...current, names };
  saveWorldState(ownerKey, next);
  return next;
}

const CHILD_LIMIT: Record<WorldLevel, number> = { continent: COUNTRIES_PER_CONTINENT, country: STATES_PER_COUNTRY, state: CITIES_PER_STATE, city: PLACES_PER_CITY, place: 30 };
const LEVELS: WorldLevel[] = ['continent', 'country', 'state', 'city', 'place'];

export function getWorldRegions(records: SavedCityRecord[], level: WorldLevel, parentAddress: Partial<WorldAddress>, names: Record<string, string>): WorldRegion[] {
  const parentDepth = LEVELS.indexOf(level);
  const matching = records.filter((record) => {
    if (!hasBuiltRepositoryData(record)) return false;
    const address = record.address ?? addressForPlace(record.slotIndex);
    return LEVELS.slice(0, parentDepth).every((key) => address[key] === parentAddress[key]);
  });
  const groups = new Map<number, SavedCityRecord[]>();
  for (const record of matching) {
    const address = record.address ?? addressForPlace(record.slotIndex);
    const index = address[level];
    const group = groups.get(index) ?? [];
    group.push(record);
    groups.set(index, group);
  }
  return [...groups.entries()].sort(([a], [b]) => a - b).map(([index, places]) => {
    const address = places[0].address ?? addressForPlace(places[0].slotIndex);
    const nextLevel = LEVELS[parentDepth + 1];
    const childIndices = nextLevel ? new Set(places.map((place) => (place.address ?? addressForPlace(place.slotIndex))[nextLevel])) : new Set<number>();
    const key = regionNameKey(level, address);
    return {
      key, level, index, name: names[key] || defaultRegionName(level, address), places, address,
      childCount: nextLevel ? childIndices.size : places[0].placeCount,
      capacity: CHILD_LIMIT[level],
      isComplete: nextLevel ? childIndices.size >= CHILD_LIMIT[level] : places[0].progressPct >= 100,
    };
  });
}

export function getWorldCounts(records: SavedCityRecord[]): WorldCounts {
  const built = records.filter(hasBuiltRepositoryData);
  const occupied = (level: WorldLevel) => new Set(built.map((record) => regionNameKey(level, record.address ?? addressForPlace(record.slotIndex)))).size;
  return { places: built.length, cities: occupied('city'), states: occupied('state'), countries: occupied('country'), continents: occupied('continent') };
}

export function buildUserWorld(store: WorldStoreState, ownerDisplayName: string): WorldCountry {
  return {
    name: `${ownerDisplayName.trim() || 'Explorer'}'s World`,
    places: store.cities,
    continents: getWorldRegions(store.cities, 'continent', {}, store.names),
    counts: getWorldCounts(store.cities),
  };
}
