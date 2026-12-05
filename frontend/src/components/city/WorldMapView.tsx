import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ChevronRight, Edit3, Globe2, Layers, MapPin, RotateCcw, Search } from 'lucide-react';
import {
  buildUserWorld,
  CITIES_PER_STATE,
  CONTINENTS_PER_WORLD,
  COUNTRIES_PER_CONTINENT,
  PLACES_PER_CITY,
  STATES_PER_COUNTRY,
  getWorldRegions,
  loadWorldState,
  regionNameKey,
  defaultRegionName,
  renameWorldRegion,
  type SavedCityRecord,
  type WorldAddress,
  type WorldLevel,
  type WorldRegion,
} from '../../utils/worldStorage';
import { buildCityFromRun } from './cityLayout';
import { CityCanvas, isWebGLSupported, type CityCanvasHandle, type CitySelection } from './CityCanvas';
import type { QualityLevel } from './ReportDistrict';
import { WorldCanvas, type WorldCanvasHandle } from './WorldCanvas';

interface WorldMapViewProps {
  ownerKey: string;
  ownerDisplayName: string;
  quality: QualityLevel;
  onChangeQuality: (q: QualityLevel) => void;
  reducedMotion: boolean;
  isTabVisible: boolean;
  onBack: () => void;
  onOpenCityRun?: (city: SavedCityRecord) => void;
  initialRepoUrl?: string | null;
}

type ViewLevel = 'world' | WorldLevel;
const NEXT_LEVEL: Record<ViewLevel, WorldLevel | null> = { world: 'continent', continent: 'country', country: 'state', state: 'city', city: 'place', place: null };
const CAPACITY: Record<ViewLevel, number> = { world: CONTINENTS_PER_WORLD, continent: COUNTRIES_PER_CONTINENT, country: STATES_PER_COUNTRY, state: CITIES_PER_STATE, city: PLACES_PER_CITY, place: 30 };
const LEVEL_LABEL: Record<WorldLevel, string> = { continent: 'Continent', country: 'Country', state: 'State', city: 'City', place: 'Place' };
const MAP_STYLE: Record<WorldLevel, { fill: string; stroke: string; land: string }> = {
  continent: { fill: '#188f43', stroke: '#b0d948', land: '#146d3b' },
  country: { fill: '#79bd31', stroke: '#c8e957', land: '#4fa342' },
  state: { fill: '#a2d34b', stroke: '#e2ef78', land: '#84c949' },
  city: { fill: '#ddc58e', stroke: '#f4e1b0', land: '#d6bd83' },
  place: { fill: '#c7a773', stroke: '#f4e1b0', land: '#d6bd83' },
};

function regionLabel(level: WorldLevel, address: WorldAddress, names: Record<string, string>): string {
  return names[regionNameKey(level, address)] || defaultRegionName(level, address);
}

function parentAddressFor(level: ViewLevel, address: WorldAddress): Partial<WorldAddress> {
  if (level === 'world') return {};
  const keys: WorldLevel[] = ['continent', 'country', 'state', 'city', 'place'];
  const depth = keys.indexOf(level);
  const parent: Partial<WorldAddress> = {};
  keys.slice(0, depth + 1).forEach((key) => { parent[key] = address[key]; });
  return parent;
}

type Point = [number, number];
const clipVoronoiCell = (poly: Point[], site: Point, other: Point): Point[] => {
  const a = 2 * (other[0] - site[0]); const b = 2 * (other[1] - site[1]);
  const bound = other[0] ** 2 + other[1] ** 2 - site[0] ** 2 - site[1] ** 2;
  const value = (p: Point) => bound - a * p[0] - b * p[1];
  const result: Point[] = [];
  for (let i = 0; i < poly.length; i += 1) {
    const start = poly[i]; const end = poly[(i + 1) % poly.length];
    const ds = value(start); const de = value(end); const startInside = ds >= -1e-7; const endInside = de >= -1e-7;
    if (startInside) result.push(start);
    if (startInside !== endInside) { const t = ds / (ds - de); result.push([start[0] + (end[0] - start[0]) * t, start[1] + (end[1] - start[1]) * t]); }
  }
  return result;
};
const smoothCellPath = (poly: Point[]) => {
  if (poly.length < 3) return '';
  const before = poly.map((p, i) => { const prev = poly[(i + poly.length - 1) % poly.length]; return [p[0] + (prev[0] - p[0]) * 0.12, p[1] + (prev[1] - p[1]) * 0.12] as Point; });
  const after = poly.map((p, i) => { const next = poly[(i + 1) % poly.length]; return [p[0] + (next[0] - p[0]) * 0.12, p[1] + (next[1] - p[1]) * 0.12] as Point; });
  return `M ${before[0][0]} ${before[0][1]} ${poly.map((p, i) => `Q ${p[0]} ${p[1]} ${after[i][0]} ${after[i][1]} L ${before[(i + 1) % poly.length][0]} ${before[(i + 1) % poly.length][1]}`).join(' ')} Z`;
};
function buildVoronoi(level: WorldLevel) {
  const capacity = level === 'continent' || level === 'country' || level === 'state' ? 50 : level === 'city' ? 30 : 10;
  const columns = level === 'place' ? 5 : level === 'city' ? 6 : 10;
  const rows = Math.ceil(capacity / columns);
  const points: Point[] = Array.from({ length: capacity }, (_, index) => {
    let seed = (index + 1) * 0x45d9f3b + level.length * 971;
    const random = () => { seed = (Math.imul(seed ^ (seed >>> 16), 0x45d9f3b) + 0x27100001) >>> 0; return seed / 0xffffffff; };
    const width = 80 / columns; const height = 64 / rows;
    return [20 + (index % columns + 0.5 + (random() - 0.5) * 0.2) * width, 18 + (Math.floor(index / columns) + 0.5 + (random() - 0.5) * 0.2) * height];
  });
  const bounds: Point[] = [[15, 10], [105, 10], [105, 90], [15, 90]];
  const makeCell = (index: number) => points.reduce((poly, other, j) => j === index ? poly : clipVoronoiCell(poly, points[index], other), [...bounds]);
  for (let pass = 0; pass < 2; pass += 1) points.forEach((_, index) => { const cell = makeCell(index); if (cell.length) points[index] = [cell.reduce((sum, p) => sum + p[0], 0) / cell.length, cell.reduce((sum, p) => sum + p[1], 0) / cell.length]; });
  return points.map((point, index) => ({ point, path: smoothCellPath(makeCell(index)) }));
}

function RegionMap({ level, regions, onSelect, fallback, onRegisterReset }: {
  level: WorldLevel;
  regions: WorldRegion[];
  onSelect: (region: WorldRegion) => void;
  fallback: boolean;
  onRegisterReset: (reset: () => void) => void;
}) {
  const colors = MAP_STYLE[level];
  const cells = useMemo(() => buildVoronoi(level), [level]);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; ox: number; oy: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  useEffect(() => { onRegisterReset(() => { setZoom(1); setOffset({ x: 0, y: 0 }); }); }, [onRegisterReset]);
  const landPath = level === 'place'
    ? 'M 12 44 C 13 28, 27 15, 43 17 C 53 5, 72 12, 78 20 C 98 18, 111 32, 107 45 C 116 58, 100 74, 84 72 C 73 84, 55 78, 46 73 C 28 82, 11 67, 16 54 C 10 51, 9 48, 12 44 Z'
    : 'M 12 43 C 9 29, 21 14, 36 17 C 47 5, 61 11, 68 16 C 83 8, 102 17, 102 30 C 116 36, 111 51, 105 56 C 108 70, 94 79, 80 72 C 68 84, 55 77, 46 73 C 31 81, 13 70, 17 57 C 8 53, 8 47, 12 43 Z';
  const gridTransform = `translate(${offset.x} ${offset.y}) translate(60 50) scale(${zoom}) translate(-60 -50)`;
  if (fallback) return <div className="grid grid-cols-1 gap-2 p-3 sm:grid-cols-2 xl:grid-cols-3">{regions.map((region) => <button key={region.key} type="button" onClick={() => onSelect(region)} className="rounded-lg border border-[#7DE2DF]/35 bg-[#1A1D2E] p-3 text-left hover:border-[#7DE2DF]"><span className="text-[10px] uppercase tracking-wide text-[#7DE2DF]">{LEVEL_LABEL[level]} {region.index + 1}</span><strong className="mt-1 block truncate font-mono text-sm text-white">{region.name}</strong><span className="mt-1 block text-[10px] text-slate-400">{region.places.length} built repo place{region.places.length === 1 ? '' : 's'}</span></button>)}</div>;
  return <div className="flex w-full items-center justify-center overflow-hidden p-2 sm:p-4"><svg viewBox="0 0 120 100" role="img" aria-label={`${level} map`} className="block aspect-[1.35] max-h-[calc(100vh-17rem)] min-h-[300px] w-full max-w-6xl touch-none rounded-xl border border-[#35ACBE]/30 shadow-inner"
    onWheel={(event) => { event.preventDefault(); setZoom((value) => Math.max(1, Math.min(3, value - event.deltaY * 0.001))); }} onPointerDown={(event) => { drag.current = { x: event.clientX, y: event.clientY, ox: offset.x, oy: offset.y, moved: false }; event.currentTarget.setPointerCapture(event.pointerId); }} onPointerMove={(event) => { const start = drag.current; if (!start) return; const dx = (event.clientX - start.x) / event.currentTarget.clientWidth * 120; const dy = (event.clientY - start.y) / event.currentTarget.clientHeight * 100; if (Math.abs(dx) + Math.abs(dy) > 0.4) start.moved = true; if (start.moved) setOffset({ x: start.ox + dx, y: start.oy + dy }); }} onPointerUp={() => { if (drag.current?.moved) { suppressClick.current = true; window.setTimeout(() => { suppressClick.current = false; }, 0); } drag.current = null; }}>
    <defs><linearGradient id="world-ocean" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#075879"/><stop offset="1" stopColor="#0b8aae"/></linearGradient><linearGradient id="world-land" x1="0" y1="0" x2="1" y2="1"><stop stopColor={colors.land}/><stop offset="1" stopColor={colors.fill}/></linearGradient><pattern id="world-waves" width="9" height="6" patternUnits="userSpaceOnUse"><path d="M0 3 Q2 1 4.5 3 T9 3" fill="none" stroke="#80d7e3" strokeOpacity=".14" strokeWidth=".3"/></pattern><clipPath id="region-land-clip"><path d={landPath}/></clipPath></defs>
    <rect width="120" height="100" fill="url(#world-ocean)"/><rect width="120" height="100" fill="url(#world-waves)"/>
    <path d={landPath} transform="translate(60 50) scale(1.045) translate(-60 -50)" fill="#168fbd" stroke="#42c6e9" strokeWidth="1.2"/>
    <path d={landPath} fill="url(#world-land)" stroke={level === 'place' ? '#ead39d' : colors.stroke} strokeWidth=".8"/>
    <g transform={gridTransform} clipPath="url(#region-land-clip)" style={{ transition: 'transform 240ms ease-out' }}>
      {regions.map((region) => {
        const cell = cells[region.index];
        const shape = cell?.path ?? '';
        const [x, y] = cell?.point ?? [60, 50];
        return <g key={region.key} role="button" tabIndex={0} aria-label={`${LEVEL_LABEL[level]} ${region.index + 1}: ${region.name}`} onClick={() => { if (suppressClick.current) return; onSelect(region); }} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') onSelect(region); }} className="cursor-pointer"><title>{region.name}</title>
          <path d={shape} fill="url(#world-land)" stroke={colors.stroke} strokeWidth={level === 'place' ? 0.8 : 0.55} style={{ filter: 'drop-shadow(0 0.35px 0.45px rgba(0,0,0,.28))' }} className="transition hover:brightness-110"/>
          <text x={x} y={y} textAnchor="middle" dominantBaseline="central" fill="#1A1D2E" fontSize={level === 'place' ? 3.2 : 3.6} fontWeight="700" pointerEvents="none">{region.index + 1}</text>
          {level === 'place' && <><rect x={x - 7} y={y - 2.4} width="14" height="1.8" rx=".55" fill="#1A1D2E" fillOpacity=".86" pointerEvents="none"/><text x={x} y={y - 1.5} textAnchor="middle" dominantBaseline="central" fill="#fff" fontSize=".8" pointerEvents="none">{region.places[0]?.repoName.split('/').slice(-1)[0].slice(0, 22)}</text><text x={x} y={y + 1.7} textAnchor="middle" dominantBaseline="central" fill="#1A1D2E" fontSize="1.15" fontWeight="700" pointerEvents="none">{region.places[0]?.progressPct ?? 0}%</text></>}
        </g>;
      })}
    </g>
  </svg></div>;
}

export const WorldMapView: React.FC<WorldMapViewProps> = ({ ownerKey, ownerDisplayName, quality, onChangeQuality, reducedMotion, isTabVisible, onBack, onOpenCityRun, initialRepoUrl }) => {
  const [worldStore, setWorldStore] = useState(() => loadWorldState(ownerKey));
  const world = useMemo(() => buildUserWorld(worldStore, ownerDisplayName), [worldStore, ownerDisplayName]);
  const [level, setLevel] = useState<ViewLevel>('world');
  const [address, setAddress] = useState<WorldAddress>({ continent: 0, country: 0, state: 0, city: 0, place: 0 });
  const [selectedRepoKey, setSelectedRepoKey] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [simpleView, setSimpleView] = useState(!isWebGLSupported());
  const [worldError, setWorldError] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [selection, setSelection] = useState<CitySelection | null>(null);
  const [celebration, setCelebration] = useState(false);
  const worldCanvasRef = useRef<WorldCanvasHandle>(null);
  const cityCanvasRef = useRef<CityCanvasHandle>(null);
  const mapResetRef = useRef<() => void>(() => undefined);

  const selectedPlace = worldStore.cities.find((record) => record.repoKey === selectedRepoKey) ?? null;
  const builtCity = useMemo(() => selectedPlace ? buildCityFromRun(selectedPlace.run) : null, [selectedPlace]);
  const visibleRegions = useMemo(() => {
    const next = NEXT_LEVEL[level];
    return next ? getWorldRegions(worldStore.cities, next, parentAddressFor(level, address), worldStore.names) : [];
  }, [worldStore, level, address]);
  const capacity = CAPACITY[level];
  const progressCount = level === 'world' ? world.continents.length : level === 'place' ? builtCity?.builtCount ?? 0 : visibleRegions.length;
  const currentNameKey = level === 'world' ? null : regionNameKey(level, address);
  const currentTitle = level === 'world' ? world.name : regionLabel(level, address, worldStore.names);
  const currentIsComplete = capacity > 0 && progressCount >= capacity;

  React.useEffect(() => {
    const nextStore = loadWorldState(ownerKey);
    setWorldStore(nextStore);
    if (initialRepoUrl) {
      const repo = nextStore.cities.find((item) => item.repoKey === initialRepoUrl.replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '').toLowerCase());
      const direct = repo || nextStore.cities.find((item) => item.repoUrl.toLowerCase() === initialRepoUrl.toLowerCase());
      if (direct) { setAddress(direct.address); setSelectedRepoKey(direct.repoKey); setLevel('place'); }
    }
  }, [ownerKey, initialRepoUrl]);

  const selectRegion = (region: WorldRegion) => {
    if (level === 'world') {
      worldCanvasRef.current?.focusContinent(region.index);
      if (reducedMotion || simpleView || worldError) setLevel('continent');
      else window.setTimeout(() => setLevel('continent'), 380);
      setAddress(region.address);
    } else if (region.level === 'place') {
      const place = region.places[0];
      if (!place) return;
      setAddress(place.address);
      setSelectedRepoKey(place.repoKey);
      setSelection(null);
      setLevel('place');
      if (currentIsComplete) setCelebration(true);
    } else {
      setAddress(region.address);
      setLevel(region.level);
      if (region.isComplete) setCelebration(true);
    }
  };

  const jumpToRepo = (place: SavedCityRecord) => {
    setAddress(place.address);
    setSelectedRepoKey(place.repoKey);
    setSelection(null);
    setLevel('place');
  };

  const goToLevel = (target: ViewLevel) => {
    setLevel(target);
    setSelection(null);
    if (target === 'world') setAddress({ continent: 0, country: 0, state: 0, city: 0, place: 0 });
    else {
      const depth = ['continent', 'country', 'state', 'city', 'place'].indexOf(target);
      const indices: WorldLevel[] = ['continent', 'country', 'state', 'city', 'place'];
      const next = { ...address };
      indices.slice(depth + 1).forEach((key) => { next[key] = 0; });
      setAddress(next);
    }
  };

  const renameCurrent = () => {
    if (!currentNameKey) return;
    setWorldStore(renameWorldRegion(ownerKey, currentNameKey, nameDraft));
    setEditingName(false);
  };

  const currentParentLevel = level === 'world' ? null : level;
  const repos = worldStore.cities.filter((place) => `${place.repoName} ${place.repoUrl}`.toLowerCase().includes(search.toLowerCase()));
  const placeSummary = selectedPlace && builtCity ? `${builtCity.builtCount}/30 district buildings` : 'No repository selected';
  const placeSelection = selection?.kind === 'place' && selection.placeId && builtCity ? builtCity.places.find((place) => place.id === selection.placeId) ?? null : null;
  const showFallback = simpleView || worldError;

  return <div className="min-h-[calc(100vh-4.5rem)] overflow-hidden rounded-2xl border border-[#35ACBE]/30 bg-[#1A1D2E] text-[#F9FAFB] shadow-2xl flex flex-col">
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#35ACBE]/25 bg-[#121524] px-4 py-3">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs text-slate-200"><ArrowLeft className="h-3.5 w-3.5"/>Back</button>
        <nav aria-label="World breadcrumb" className="flex flex-wrap items-center gap-1 font-mono text-xs">
          <button type="button" onClick={() => goToLevel('world')} className="rounded px-2 py-1 text-[#7DE2DF] hover:bg-[#35ACBE]/20">World</button>
          {(['continent', 'country', 'state', 'city'] as WorldLevel[]).map((part) => {
            const through = ['continent', 'country', 'state', 'city'].indexOf(part);
            if (level === 'world' || ['continent', 'country', 'state', 'city', 'place'].indexOf(level) < through) return null;
            const a = { ...address };
            const label = regionLabel(part, a, worldStore.names);
            return <React.Fragment key={part}><ChevronRight className="h-3 w-3 text-slate-500"/><button type="button" onClick={() => goToLevel(part)} className="max-w-40 truncate rounded px-2 py-1 text-[#7DE2DF] hover:bg-[#35ACBE]/20">{label}</button></React.Fragment>;
          })}
          {level === 'place' && selectedPlace && <><ChevronRight className="h-3 w-3 text-slate-500"/><span className="max-w-48 truncate rounded bg-[#7d52b8]/25 px-2 py-1 text-violet-200">Place: {selectedPlace.repoName}</span></>}
        </nav>
      </div>
      <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
        <span className="rounded-full border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-[#7DE2DF]">Places {world.counts.places} · Cities {world.counts.cities} · States {world.counts.states}</span>
        <span className="rounded-full border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-slate-300">Countries {world.counts.countries} · Continents {world.counts.continents}</span>
        <button type="button" onClick={() => onChangeQuality(quality === 'high' ? 'low' : 'high')} className="rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-slate-200">Quality: {quality === 'high' ? 'High' : 'Low'}</button>
        <button type="button" onClick={() => { if (level === 'world') worldCanvasRef.current?.resetCamera(); else if (level === 'place') cityCanvasRef.current?.resetCamera(); else mapResetRef.current(); }} className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-slate-200"><RotateCcw className="h-3 w-3"/>Recentre</button>
        <button type="button" onClick={() => setSimpleView((value) => !value)} className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-slate-200"><Layers className="h-3 w-3"/>{showFallback ? '3D World' : 'Simple view'}</button>
      </div>
    </header>

    <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
      <aside className="max-h-[34vh] w-full overflow-y-auto border-b border-[#35ACBE]/20 bg-[#151828] p-3 lg:max-h-none lg:w-[300px] lg:border-b-0 lg:border-r">
        <div className="mb-3 rounded-xl border border-[#35ACBE]/30 bg-[#1A1D2E] p-3">
          <div className="flex items-start justify-between gap-2">
            <div><div className="text-[10px] font-mono uppercase tracking-wider text-[#7DE2DF]">{level === 'world' ? 'Repository World' : LEVEL_LABEL[level]}</div><h2 className="mt-1 text-sm font-bold">{currentTitle}</h2></div>
            {currentNameKey && level !== 'place' && <button type="button" onClick={() => { setNameDraft(currentTitle); setEditingName((value) => !value); }} title={`Rename ${level}`} className="rounded p-1 text-slate-400 hover:text-[#7DE2DF]"><Edit3 className="h-3.5 w-3.5"/></button>}
          </div>
          {editingName && <div className="mt-2 flex gap-1"><input value={nameDraft} onChange={(event) => setNameDraft(event.target.value)} className="min-w-0 flex-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs"/><button type="button" onClick={renameCurrent} className="rounded bg-[#35ACBE] px-2 text-xs font-semibold text-[#1A1D2E]">Save</button></div>}
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] font-mono text-slate-400"><span>{level === 'world' ? `Continents ${progressCount}/${capacity}` : `${NEXT_LEVEL[level] ? `${LEVEL_LABEL[NEXT_LEVEL[level]!]}s` : 'Buildings'} ${progressCount}/${capacity}`}</span>{currentIsComplete && <span className="animate-pulse rounded bg-[#4ade80]/15 px-2 py-0.5 font-bold text-[#4ade80]">Complete</span>}</div>
          {celebration && currentIsComplete && <div className="mt-2 text-[10px] text-[#fbbf24]">All available positions are now built.</div>}
        </div>
        <label className="relative mb-3 block"><Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-500"/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find a repository" className="w-full rounded-lg border border-slate-700 bg-[#1A1D2E] py-2 pl-8 pr-3 text-xs text-white placeholder:text-slate-500"/></label>
        <div className="space-y-1.5">{repos.length ? repos.map((place) => <button key={place.repoKey} type="button" onClick={() => jumpToRepo(place)} className={`w-full rounded-lg border px-2.5 py-2 text-left ${selectedRepoKey === place.repoKey ? 'border-[#7DE2DF] bg-[#35ACBE]/15' : 'border-slate-800 bg-slate-900/50 hover:border-[#35ACBE]/60'}`}><span className="flex items-center gap-2 text-xs font-mono font-semibold"><MapPin className="h-3 w-3 shrink-0 text-[#7DE2DF]"/><span className="truncate">{place.repoName}</span></span><span className="mt-1 block pl-5 text-[10px] text-slate-400">{LEVEL_LABEL.place} {place.address.place + 1} · {place.progressPct}% districts</span></button>) : <div className="rounded-lg border border-slate-700 p-3 text-xs text-slate-400">Analyze a repository to create its place.</div>}</div>
      </aside>

      <main className="relative min-h-[480px] min-w-0 flex-1 bg-[#1A1D2E]">
        {level === 'world' && !showFallback ? <WorldCanvas ref={worldCanvasRef} country={world} selectedCityRepoKey={selectedRepoKey} quality={quality} reducedMotion={reducedMotion} isTabVisible={isTabVisible} onSelectCity={selectRegion} onWebGLUnavailable={() => setWorldError(true)} /> : null}
        {level === 'world' && showFallback && <div className="flex h-full min-h-[480px] items-center justify-center p-8"><div className="max-w-sm rounded-xl border border-[#35ACBE]/40 bg-[#121524] p-5 text-center"><Globe2 className="mx-auto h-9 w-9 text-[#7DE2DF]"/><h3 className="mt-3 text-sm font-bold">{world.counts.continents ? 'World map in simple view' : 'Analyze your first repository'}</h3><p className="mt-1 text-xs text-slate-400">{world.counts.continents ? 'Select an occupied continent below to explore its map.' : 'The world stays black until repository data builds its first continent.'}</p>{world.continents.map((region) => <button key={region.key} type="button" onClick={() => selectRegion(region)} className="mt-3 block w-full rounded border border-[#35ACBE]/30 p-2 text-xs text-[#7DE2DF]">{region.name} · {region.places.length} places</button>)}</div></div>}

        {level !== 'world' && level !== 'place' && <div key={level} className="map-level-enter flex min-h-0 h-full items-center justify-center overflow-auto p-2 sm:p-4">
          <div className="mx-auto max-w-5xl">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-3"><div><p className="text-[10px] font-mono uppercase tracking-wider text-[#7DE2DF]">{currentParentLevel ? LEVEL_LABEL[currentParentLevel] : 'World'} map</p><h1 className="mt-1 text-lg font-bold">{currentTitle}</h1></div><div className="rounded-lg border border-[#35ACBE]/35 bg-[#121524] px-3 py-2 font-mono text-xs text-slate-300">{NEXT_LEVEL[level] ? `${LEVEL_LABEL[NEXT_LEVEL[level]!]}s` : 'Regions'} {visibleRegions.length}/{capacity}{currentIsComplete && <span className="ml-2 text-[#4ade80]">Complete</span>}</div></div>
            {visibleRegions.length ? <RegionMap level={NEXT_LEVEL[level]!} regions={visibleRegions} onSelect={selectRegion} fallback={showFallback} onRegisterReset={(reset) => { mapResetRef.current = reset; }}/> : <div className="flex aspect-[1.5] max-h-[min(68vh,680px)] items-center justify-center rounded-xl border border-[#35ACBE]/30 bg-[#087a9e] p-6 text-center"><div className="max-w-sm rounded-xl bg-[#1A1D2E]/90 p-5"><h3 className="font-bold text-white">No built regions here yet</h3><p className="mt-1 text-xs text-slate-300">Only repository regions with real analysis or generated results appear on this map.</p></div></div>}
          </div>
        </div>}

        {level === 'place' && selectedPlace && builtCity && <>
          {!showFallback ? <CityCanvas ref={cityCanvasRef} hasAnalysis={Boolean(selectedPlace.run.analysis)} repoName={selectedPlace.repoName} progressPct={builtCity.progressPct} classification={builtCity.classification} isFinished={selectedPlace.run.status === 'done'} terrain={builtCity.terrain} report={selectedPlace.run.report} places={builtCity.places} districtSummaries={builtCity.districtSummaries} revealedPlaceIds={new Set(builtCity.places.map((place) => place.id))} skipAnimationIds={new Set(builtCity.places.map((place) => place.id))} inspectingPlaceId={null} selection={selection} quality={quality} reducedMotion={reducedMotion} isTabVisible={isTabVisible} onSelect={setSelection} onSelectIsland={() => undefined} onSceneReady={() => undefined} onWebGLUnavailable={() => setWorldError(true)} /> : <div className="h-full overflow-y-auto p-6"><div className="mx-auto max-w-3xl"><div className="rounded-xl border border-violet-400/40 bg-violet-950/30 p-4"><span className="text-[10px] uppercase tracking-wider text-violet-200">Repository place</span><h2 className="mt-1 text-lg font-bold">{selectedPlace.repoName}</h2><p className="mt-1 text-xs text-slate-300">{placeSummary} · {selectedPlace.progressPct}% complete</p></div><div className="mt-4 grid gap-2 sm:grid-cols-2">{builtCity.places.map((place) => <div key={place.id} className="rounded-lg border border-slate-700 bg-slate-900/60 p-3"><span className="text-[10px] text-[#7DE2DF]">District {place.stageNumber} · {place.status}</span><strong className="mt-1 block text-xs">{place.title}</strong><span className="mt-1 block text-[10px] text-slate-400">{place.subtitle}</span></div>)}</div></div></div>}
          <div className="pointer-events-none absolute left-3 right-3 top-3 flex items-start justify-between gap-3"><div className="pointer-events-auto rounded-xl border border-violet-300/60 bg-[#1A1D2E]/95 px-3 py-2 shadow-lg"><div className="text-[10px] uppercase tracking-wider text-violet-200">Place · {selectedPlace.repoName}</div><div className="mt-1 font-mono text-xs font-bold text-white">{builtCity.progressPct}% · {builtCity.builtCount}/30 district buildings</div></div>{onOpenCityRun && <button type="button" onClick={() => onOpenCityRun(selectedPlace)} className="pointer-events-auto rounded-lg bg-[#35ACBE] px-3 py-2 font-mono text-[10px] font-bold text-[#1A1D2E]">Open run</button>}</div>
          {placeSelection && <div className="absolute bottom-3 right-3 w-72 rounded-xl border border-[#7DE2DF]/50 bg-[#1A1D2E]/95 p-3 shadow-xl"><div className="text-[10px] text-[#7DE2DF]">{placeSelection.stage} · {placeSelection.status}</div><strong className="mt-1 block text-xs">{placeSelection.title}</strong><p className="mt-1 text-[10px] text-slate-300">{placeSelection.subtitle}</p><button type="button" onClick={() => setSelection(null)} className="mt-2 text-[10px] text-slate-400">Close</button></div>}
        </>}
      </main>
    </div>
  </div>;
};
