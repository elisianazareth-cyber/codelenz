export type MapPoint = [number, number];
export interface MapCell { point: MapPoint; polygon: MapPoint[]; path: string }

const LEVELS = ['continent', 'country', 'state', 'city', 'place'] as const;
const CAPACITY: Record<(typeof LEVELS)[number], number> = { continent: 10, country: 50, state: 50, city: 30, place: 10 };
const geometryCache = new Map<string, MapCell[]>();
const hash = (value: string) => { let h = 2166136261; for (const char of value) h = Math.imul(h ^ char.charCodeAt(0), 16777619); return h >>> 0; };
const randomFor = (seed: string) => { let value = hash(seed) || 1; return () => { value = (Math.imul(value ^ (value >>> 16), 0x45d9f3b) + 0x27100001) >>> 0; return value / 0xffffffff; }; };

export function pointInPolygon(point: MapPoint, polygon: MapPoint[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i]; const [xj, yj] = polygon[j];
    const cross = (point[0] - xi) * (yj - yi) - (point[1] - yi) * (xj - xi);
    const dot = (point[0] - xi) * (point[0] - xj) + (point[1] - yi) * (point[1] - yj);
    if (Math.abs(cross) < 1e-6 && dot <= 1e-6) return true;
    const crosses = yi > point[1] !== yj > point[1] && point[0] < ((xj - xi) * (point[1] - yi)) / ((yj - yi) || 1e-12) + xi;
    if (crosses) inside = !inside;
  }
  return inside;
}

function clipHalfPlane(polygon: MapPoint[], site: MapPoint, other: MapPoint): MapPoint[] {
  const a = 2 * (other[0] - site[0]); const b = 2 * (other[1] - site[1]);
  const bound = other[0] ** 2 + other[1] ** 2 - site[0] ** 2 - site[1] ** 2;
  const value = (p: MapPoint) => bound - a * p[0] - b * p[1];
  const result: MapPoint[] = [];
  for (let i = 0; i < polygon.length; i += 1) {
    const start = polygon[i]; const end = polygon[(i + 1) % polygon.length];
    const ds = value(start); const de = value(end); const si = ds >= -1e-7; const ei = de >= -1e-7;
    if (si) result.push(start);
    if (si !== ei) { const t = ds / (ds - de); result.push([start[0] + (end[0] - start[0]) * t, start[1] + (end[1] - start[1]) * t]); }
  }
  return result;
}

export function smoothPolygonPath(poly: MapPoint[]): string {
  if (poly.length < 3) return '';
  const before = poly.map((p, i) => { const prev = poly[(i + poly.length - 1) % poly.length]; return [p[0] + (prev[0] - p[0]) * 0.12, p[1] + (prev[1] - p[1]) * 0.12] as MapPoint; });
  const after = poly.map((p, i) => { const next = poly[(i + 1) % poly.length]; return [p[0] + (next[0] - p[0]) * 0.12, p[1] + (next[1] - p[1]) * 0.12] as MapPoint; });
  return `M ${before[0][0]} ${before[0][1]} ${poly.map((p, i) => `Q ${p[0]} ${p[1]} ${after[i][0]} ${after[i][1]} L ${before[(i + 1) % poly.length][0]} ${before[(i + 1) % poly.length][1]}`).join(' ')} Z`;
}

function baseCoastline(): MapPoint[] {
  return Array.from({ length: 96 }, (_, i) => {
    const angle = i / 96 * Math.PI * 2;
    const radius = 1 + 0.008 * Math.sin(angle * 3 + 0.4) + 0.006 * Math.cos(angle * 5 - 0.7);
    return [60 + Math.cos(angle) * 48 * radius, 50 + Math.sin(angle) * 39 * radius];
  });
}

function partition(parent: MapPoint[], level: (typeof LEVELS)[number], seed: string): MapCell[] {
  const cacheKey = `${level}:${seed}`;
  const cached = geometryCache.get(cacheKey);
  if (cached) return cached;
  const capacity = CAPACITY[level];
  const columns = level === 'place' ? 5 : level === 'city' ? 6 : level === 'continent' ? 4 : 10;
  const rows = Math.ceil(capacity / columns);
  const minX = Math.min(...parent.map((p) => p[0])); const maxX = Math.max(...parent.map((p) => p[0]));
  const minY = Math.min(...parent.map((p) => p[1])); const maxY = Math.max(...parent.map((p) => p[1]));
  const random = randomFor(`${level}:${seed}`);
  const center: MapPoint = [parent.reduce((s, p) => s + p[0], 0) / parent.length, parent.reduce((s, p) => s + p[1], 0) / parent.length];
  const points = Array.from({ length: capacity }, (_, i) => {
    let candidate: MapPoint = center;
    for (let attempt = 0; attempt < 80; attempt += 1) {
      const col = i % columns; const row = Math.floor(i / columns);
      candidate = [minX + ((col + 0.5 + (random() - 0.5) * 0.62) / columns) * (maxX - minX), minY + ((row + 0.5 + (random() - 0.5) * 0.62) / rows) * (maxY - minY)];
      if (pointInPolygon(candidate, parent)) return candidate;
    }
    let projected = candidate;
    for (let attempt = 0; attempt < 20 && !pointInPolygon(projected, parent); attempt += 1) projected = [(projected[0] + center[0]) / 2, (projected[1] + center[1]) / 2];
    return projected;
  });
  const makeCell = (i: number) => points.reduce((poly, other, j) => i === j ? poly : clipHalfPlane(poly, points[i], other), parent.map((p) => [...p] as MapPoint));
  for (let pass = 0; pass < 2; pass += 1) points.forEach((_, i) => { const polygon = makeCell(i); if (polygon.length) points[i] = [polygon.reduce((s, p) => s + p[0], 0) / polygon.length, polygon.reduce((s, p) => s + p[1], 0) / polygon.length]; });
  const result = points.map((point, i) => { const polygon = makeCell(i); return { point, polygon, path: smoothPolygonPath(polygon) }; });
  geometryCache.set(cacheKey, result);
  if (geometryCache.size > 600) geometryCache.delete(geometryCache.keys().next().value!);
  return result;
}

export function worldCells(level: (typeof LEVELS)[number], address: { continent: number; country: number; state: number; city: number }): { coastline: MapPoint[]; cells: MapCell[] } {
  let coastline = baseCoastline();
  const parts = LEVELS.slice(0, LEVELS.indexOf(level));
  const addressValues = [address.continent, address.country, address.state, address.city];
  let seedParts: number[] = [];
  for (const part of parts) {
    const candidates = partition(coastline, part, seedParts.join('.'));
    coastline = candidates[addressValues[LEVELS.indexOf(part)]]?.polygon ?? candidates[0].polygon;
    seedParts.push(addressValues[LEVELS.indexOf(part)] ?? 0);
  }
  return { coastline, cells: partition(coastline, level, seedParts.join('.')) };
}
