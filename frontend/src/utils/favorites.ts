import { normalizeRepoKey } from './worldStorage';

const FAVORITES_KEY = 'codelenz_favorite_repositories_v1';

export function loadFavoriteRepositories(): string[] {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(FAVORITES_KEY) || '[]');
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

export function isFavoriteRepository(repoUrl: string, favorites = loadFavoriteRepositories()): boolean {
  return favorites.includes(normalizeRepoKey(repoUrl));
}

export function toggleFavoriteRepository(repoUrl: string): string[] {
  const key = normalizeRepoKey(repoUrl);
  const current = loadFavoriteRepositories();
  const next = current.includes(key) ? current.filter((item) => item !== key) : [...current, key];
  try {
    window.localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage restrictions.
  }
  return next;
}
