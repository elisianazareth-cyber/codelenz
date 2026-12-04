import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Edit3,
  Globe2,
  Layers,
  MapPin,
  RotateCcw,
  Search,
  Sparkles,
} from 'lucide-react';
import {
  buildUserWorld,
  CITIES_PER_STATE,
  loadWorldState,
  renameWorldCountry,
  renameWorldState,
  STATES_PER_COUNTRY,
  type SavedCityRecord,
  type WorldStoreState,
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
}

export const WorldMapView: React.FC<WorldMapViewProps> = ({
  ownerKey,
  ownerDisplayName,
  quality,
  onChangeQuality,
  reducedMotion,
  isTabVisible,
  onBack,
  onOpenCityRun,
}) => {
  const [worldStore, setWorldStore] = useState<WorldStoreState>(() => loadWorldState(ownerKey));
  const country = useMemo(
    () => buildUserWorld(worldStore, ownerDisplayName),
    [worldStore, ownerDisplayName]
  );

  const [lod, setLod] = useState<'world' | 'city'>('world');
  const [selectedCityRepoKey, setSelectedCityRepoKey] = useState<string | null>(
    () => worldStore.cities[0]?.repoKey ?? null
  );
  const [citySelection, setCitySelection] = useState<CitySelection | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [editingCountry, setEditingCountry] = useState(false);
  const [countryDraft, setCountryDraft] = useState(country.name);
  const [editingStateId, setEditingStateId] = useState<string | null>(null);
  const [stateDraft, setStateDraft] = useState('');
  const [webglUnavailable, setWebglUnavailable] = useState(!isWebGLSupported());
  const [simpleListMode, setSimpleListMode] = useState(false);

  const worldCanvasRef = useRef<WorldCanvasHandle>(null);
  const cityCanvasRef = useRef<CityCanvasHandle>(null);
  const flyTimerRef = useRef<number | null>(null);

  const activeCity = useMemo(
    () => worldStore.cities.find((c) => c.repoKey === selectedCityRepoKey) ?? null,
    [worldStore.cities, selectedCityRepoKey]
  );

  // Lazy-load full 3D city architecture strictly for the single city currently being viewed
  const builtSelectedCity = useMemo(
    () => (lod === 'city' && activeCity ? buildCityFromRun(activeCity.run) : null),
    [lod, activeCity]
  );

  const revealedCityPlaceIds = useMemo(() => {
    if (!builtSelectedCity) return new Set<string>();
    return new Set(builtSelectedCity.places.map((p) => p.id));
  }, [builtSelectedCity]);

  const filteredStates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return country.states;
    return country.states
      .map((st) => ({
        ...st,
        cities: st.cities.filter(
          (c) =>
            c.repoName.toLowerCase().includes(q) ||
            c.dominantLanguage.toLowerCase().includes(q) ||
            st.name.toLowerCase().includes(q)
        ),
      }))
      .filter((st) => st.cities.length > 0 || st.name.toLowerCase().includes(q));
  }, [country.states, searchQuery]);

  const selectedCityPlace = useMemo(() => {
    if (!builtSelectedCity || citySelection?.kind !== 'place' || !citySelection.placeId) {
      return null;
    }
    return builtSelectedCity.places.find((p) => p.id === citySelection.placeId) ?? null;
  }, [builtSelectedCity, citySelection]);

  const flyIntoCity = (city: SavedCityRecord) => {
    setSelectedCityRepoKey(city.repoKey);
    setCitySelection(null);
    worldCanvasRef.current?.focusCity(city.repoKey);

    if (flyTimerRef.current) window.clearTimeout(flyTimerRef.current);
    if (reducedMotion || simpleListMode || webglUnavailable) {
      setLod('city');
    } else {
      flyTimerRef.current = window.setTimeout(() => {
        setLod('city');
      }, 420);
    }
  };

  const handleSaveCountryRename = () => {
    const next = renameWorldCountry(ownerKey, countryDraft);
    setWorldStore(next);
    setEditingCountry(false);
  };

  const handleSaveStateRename = (stateId: string) => {
    const next = renameWorldState(ownerKey, stateId, stateDraft);
    setWorldStore(next);
    setEditingStateId(null);
  };

  const showFallback = webglUnavailable || simpleListMode;

  return (
    <div className="min-h-[calc(100vh-4.5rem)] bg-[#1A1D2E] text-[#F9FAFB] rounded-2xl border border-[#35ACBE]/30 overflow-hidden flex flex-col shadow-2xl">
      {/* Top World Bar & Breadcrumb (World > City) */}
      <div className="border-b border-[#35ACBE]/25 bg-[#121524] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800/80 border border-slate-700 text-xs font-medium text-slate-200 hover:border-[#7DE2DF]/50"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back
          </button>

          <nav aria-label="World breadcrumb" className="flex items-center gap-1.5 text-sm font-mono">
            <button
              type="button"
              onClick={() => {
                if (flyTimerRef.current) window.clearTimeout(flyTimerRef.current);
                setLod('world');
                setCitySelection(null);
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-semibold transition-colors ${
                lod === 'world'
                  ? 'bg-[#35ACBE]/25 text-[#7DE2DF] border border-[#7DE2DF]/50'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Globe2 className="w-3.5 h-3.5" />
              World
            </button>

            {lod === 'city' && activeCity && (
              <>
                <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
                <span className="px-2.5 py-1 rounded-md bg-[#4ade80]/15 border border-[#4ade80]/40 text-[#4ade80] font-semibold text-xs">
                  {activeCity.repoName} ({activeCity.progressPct}%)
                </span>
              </>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-2 flex-wrap font-mono">
          <span className="text-xs px-2.5 py-1 rounded-full bg-slate-800/80 border border-slate-700 text-[#7DE2DF]">
            Cities: {country.totalCities}/{CITIES_PER_STATE}
          </span>
          <span className="text-xs px-2.5 py-1 rounded-full bg-slate-800/80 border border-slate-700 text-slate-300">
            States: {country.states.length}/{STATES_PER_COUNTRY}
          </span>

          <button
            type="button"
            onClick={() => onChangeQuality(quality === 'high' ? 'low' : 'high')}
            className="px-2.5 py-1 rounded-lg bg-slate-800/80 border border-slate-700 text-xs font-medium text-slate-200 hover:border-[#7DE2DF]/50"
          >
            Quality: {quality === 'high' ? 'High' : 'Low'}
          </button>

          <button
            type="button"
            onClick={() =>
              lod === 'city'
                ? cityCanvasRef.current?.resetCamera()
                : worldCanvasRef.current?.resetCamera()
            }
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800/80 border border-slate-700 text-xs font-medium text-slate-200 hover:border-[#7DE2DF]/50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset view
          </button>

          <button
            type="button"
            onClick={() => setSimpleListMode((prev) => !prev)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800/80 border border-slate-700 text-xs font-medium text-slate-200 hover:border-[#7DE2DF]/50"
          >
            <Layers className="w-3.5 h-3.5" />
            {showFallback ? '3D World' : 'Simple view'}
          </button>
        </div>
      </div>

      {/* Places Directory Sidebar + Full Turquoise Ocean Viewport */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0">
        <aside className="w-full lg:w-[320px] border-b lg:border-b-0 lg:border-r border-[#35ACBE]/20 bg-[#151828] p-4 flex flex-col gap-3.5 overflow-y-auto max-h-[38vh] lg:max-h-none">
          {/* Single Country Card (Renamable) */}
          <div className="rounded-xl bg-[#1A1D2E] border border-[#35ACBE]/30 p-3">
            <div className="flex items-center justify-between gap-2">
              {editingCountry ? (
                <div className="flex items-center gap-1.5 flex-1">
                  <input
                    value={countryDraft}
                    onChange={(e) => setCountryDraft(e.target.value)}
                    className="flex-1 px-2 py-1 rounded bg-slate-900 border border-[#7DE2DF]/60 text-xs text-white"
                    aria-label="Country name"
                  />
                  <button
                    type="button"
                    onClick={handleSaveCountryRename}
                    className="px-2 py-1 rounded bg-[#35ACBE] text-[#1A1D2E] text-xs font-semibold"
                  >
                    Save
                  </button>
                </div>
              ) : (
                <>
                  <div>
                    <div className="text-[10px] font-mono uppercase tracking-wider text-[#7DE2DF]">
                      Your Persistent World
                    </div>
                    <div className="text-sm font-bold text-[#F9FAFB]">{country.name}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setCountryDraft(country.name);
                      setEditingCountry(true);
                    }}
                    title="Rename country"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-[#7DE2DF] hover:bg-slate-800"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>
            <div className="mt-1.5 text-[11px] font-mono text-slate-400">
              30 places = 1 city · 50 cities = 1 state · 50 states = 1 country
            </div>
          </div>

          {/* Search */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search cities, states, languages..."
              className="w-full pl-8 pr-3 py-2 rounded-lg bg-[#1A1D2E] border border-slate-700 text-xs text-[#F9FAFB] placeholder-slate-500 focus:outline-none focus:border-[#7DE2DF]"
            />
          </div>

          {/* Real Cities grouped in persistent States */}
          {worldStore.cities.length === 0 ? (
            <div className="rounded-xl bg-[#1A1D2E]/80 border border-slate-700/80 p-4 text-xs text-slate-300 space-y-2">
              <div className="font-semibold text-[#7DE2DF]">Empty Turquoise Ocean</div>
              <p className="text-slate-400 leading-relaxed">
                Analyze a repository to build your first island city. Land exists only where a real repo has been analyzed.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredStates.map((st) => (
                <div
                  key={st.id}
                  className="rounded-xl border border-slate-700/80 bg-[#1A1D2E]/80 p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    {editingStateId === st.id ? (
                      <div className="flex items-center gap-1.5 flex-1">
                        <input
                          value={stateDraft}
                          onChange={(e) => setStateDraft(e.target.value)}
                          className="flex-1 px-2 py-1 rounded bg-slate-900 border border-[#7DE2DF]/60 text-xs text-white"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveStateRename(st.id)}
                          className="px-2 py-1 rounded bg-[#35ACBE] text-[#1A1D2E] text-xs font-semibold"
                        >
                          Save
                        </button>
                      </div>
                    ) : (
                      <>
                        <div>
                          <div className="text-xs font-bold text-[#F9FAFB]">{st.name}</div>
                          <div className="text-[11px] font-mono text-[#7DE2DF]">
                            Cities: {st.cities.length}/{CITIES_PER_STATE}
                            {st.isComplete ? ' · Complete' : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingStateId(st.id);
                            setStateDraft(st.name);
                          }}
                          title="Rename state"
                          className="p-1 rounded text-slate-400 hover:text-[#7DE2DF]"
                        >
                          <Edit3 className="w-3 h-3" />
                        </button>
                      </>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    {st.cities.map((city) => {
                      const isCityActive = selectedCityRepoKey === city.repoKey && lod === 'city';
                      return (
                        <button
                          key={city.repoKey}
                          type="button"
                          onClick={() => flyIntoCity(city)}
                          className={`w-full text-left px-2.5 py-2 rounded-lg border text-xs transition-colors flex items-center justify-between gap-2 ${
                            isCityActive
                              ? 'bg-[#35ACBE]/20 border-[#7DE2DF] text-white'
                              : 'bg-slate-900/60 border-slate-800 text-slate-200 hover:border-[#35ACBE]/60'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-semibold truncate flex items-center gap-1.5 font-mono">
                              <MapPin className="w-3 h-3 text-[#7DE2DF] shrink-0" />
                              <span className="truncate">{city.repoName}</span>
                            </div>
                            <div className="text-[10px] text-slate-400 mt-0.5">
                              {city.placeCount}/30 places · {city.progressPct}% · {city.dominantLanguage}
                            </div>
                          </div>
                          <span
                            className={`text-[10px] px-1.5 py-0.5 rounded font-medium shrink-0 ${
                              city.placeCount >= 30
                                ? 'bg-[#4ade80]/20 text-[#4ade80]'
                                : 'bg-[#fbbf24]/20 text-[#fbbf24]'
                            }`}
                          >
                            {city.placeCount >= 30 ? 'City' : 'Town'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </aside>

        {/* Right Full Ocean / City Detail Viewport */}
        <div className="flex-1 relative min-h-[480px] bg-[#1A1D2E]">
          {showFallback ? (
            <div className="p-6 max-w-4xl mx-auto space-y-4 overflow-y-auto h-full">
              <div className="rounded-xl bg-[#35ACBE]/15 border border-[#7DE2DF]/40 p-4">
                <h2 className="text-base font-bold text-[#F9FAFB]">{country.name} — Simple World View</h2>
                <p className="text-xs text-slate-300 mt-1">
                  Cities: {country.totalCities}/{CITIES_PER_STATE} · States: {country.states.length}/{STATES_PER_COUNTRY}
                </p>
              </div>
              {country.states.map((st) => (
                <div key={st.id} className="rounded-xl bg-slate-900/70 border border-slate-700 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-[#7DE2DF]">{st.name}</h3>
                    <span className="text-xs font-mono text-slate-400">
                      {st.cities.length}/{CITIES_PER_STATE} cities
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {st.cities.map((c) => (
                      <div key={c.repoKey} className="rounded-lg bg-[#1A1D2E] border border-slate-700 p-3 flex items-center justify-between gap-2">
                        <div>
                          <div className="font-mono font-semibold text-sm text-white">{c.repoName}</div>
                          <div className="text-xs text-slate-400 mt-1">
                            {c.placeCount}/30 places ({c.progressPct}%) · {c.dominantLanguage} · {c.passedTasks} pass / {c.failedTasks} fail
                          </div>
                        </div>
                        {onOpenCityRun && (
                          <button
                            type="button"
                            onClick={() => onOpenCityRun(c)}
                            className="px-2.5 py-1 rounded bg-[#35ACBE] text-[#1A1D2E] text-xs font-bold shrink-0"
                          >
                            Open
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : lod === 'city' && builtSelectedCity && activeCity ? (
            <>
              <CityCanvas
                ref={cityCanvasRef}
                hasAnalysis={Boolean(activeCity.run.analysis)}
                repoName={builtSelectedCity.repoName}
                progressPct={builtSelectedCity.progressPct}
                classification={builtSelectedCity.classification}
                isFinished={activeCity.run.status === 'done'}
                terrain={builtSelectedCity.terrain}
                report={activeCity.run.report}
                places={builtSelectedCity.places}
                districtSummaries={builtSelectedCity.districtSummaries}
                revealedPlaceIds={revealedCityPlaceIds}
                skipAnimationIds={revealedCityPlaceIds}
                inspectingPlaceId={null}
                selection={citySelection}
                quality={quality}
                reducedMotion={reducedMotion}
                isTabVisible={isTabVisible}
                onSelect={setCitySelection}
                onSelectIsland={() => undefined}
                onSceneReady={() => undefined}
                onWebGLUnavailable={() => setWebglUnavailable(true)}
              />

              {/* Lazy-loaded Full 3D City HUD */}
              <div className="absolute top-3 left-3 right-3 pointer-events-none flex items-start justify-between gap-3">
                <div className="pointer-events-auto rounded-xl bg-[#1A1D2E]/92 border border-[#7DE2DF]/50 px-3 py-2 backdrop-blur-sm">
                  <div className="text-xs font-bold font-mono text-[#F9FAFB] flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#7DE2DF]" />
                    {builtSelectedCity.repoName} — {builtSelectedCity.progressPct}% ({builtSelectedCity.classification})
                  </div>
                  <div className="text-[11px] text-slate-300 mt-0.5">
                    {builtSelectedCity.builtCount}/30 built
                    {builtSelectedCity.notConstructedCount > 0
                      ? ` · ${builtSelectedCity.notConstructedCount} not constructed`
                      : ''}
                    {' · '}Reliability {activeCity.reliabilityScore}%
                  </div>
                </div>

                {onOpenCityRun && (
                  <button
                    type="button"
                    onClick={() => onOpenCityRun(activeCity)}
                    className="pointer-events-auto px-3 py-1.5 rounded-lg bg-[#35ACBE] text-[#1A1D2E] font-mono text-xs font-bold hover:bg-[#7DE2DF]"
                  >
                    Open in City Runner
                  </button>
                )}
              </div>

              {selectedCityPlace && (
                <div className="absolute bottom-3 right-3 w-80 max-w-[90vw] rounded-xl bg-[#1A1D2E]/95 border border-[#7DE2DF]/50 p-3.5 shadow-2xl">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[10px] font-mono uppercase tracking-wider text-[#7DE2DF]">
                        District {selectedCityPlace.stageNumber} · {selectedCityPlace.status}
                      </div>
                      <h4 className="text-sm font-bold text-white">{selectedCityPlace.title}</h4>
                      <p className="text-xs text-slate-300 mt-0.5">{selectedCityPlace.subtitle}</p>
                      {selectedCityPlace.payload.kind === 'not-constructed' && (
                        <p className="text-xs text-[#fbbf24] mt-2">
                          {selectedCityPlace.payload.reason}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setCitySelection(null)}
                      className="text-xs text-slate-400 hover:text-white"
                    >
                      Close
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <>
              <WorldCanvas
                ref={worldCanvasRef}
                country={country}
                selectedCityRepoKey={selectedCityRepoKey}
                quality={quality}
                reducedMotion={reducedMotion}
                isTabVisible={isTabVisible}
                onSelectCity={(city) => flyIntoCity(city)}
                onWebGLUnavailable={() => setWebglUnavailable(true)}
              />

              <div className="absolute top-3 left-3 pointer-events-none">
                <div className="rounded-xl bg-[#1A1D2E]/88 border border-[#35ACBE]/45 px-3 py-2 backdrop-blur-sm">
                  <div className="text-xs font-bold font-mono text-[#7DE2DF]">
                    {country.name} — {country.totalCities} {country.totalCities === 1 ? 'Place' : 'Places'}
                  </div>
                  <div className="text-[11px] text-slate-300 mt-0.5">
                    Click any island city to fly in and inspect its 5 districts.
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
