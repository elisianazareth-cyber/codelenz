import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Compass,
  FileText,
  Globe2,
  Layers,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import type { PipelineRunStatus, StageState } from '../../types/api';
import { GRAPH_PALETTE, SegmentedBar } from '../BarCharts';
import { CodeBlock } from '../CodeBlock';
import type { PageId } from '../Navbar';
import {
  getWorldOwnerKey,
  saveCompletedCityToWorld,
} from '../../utils/worldStorage';
import {
  buildCityFromRun,
  ISLAND_CENTERS,
  type BuiltCitySummary,
  type CityPlace,
  type DistrictSummary,
} from './cityLayout';
import {
  CityCanvas,
  isWebGLSupported,
  type CityCanvasHandle,
  type CitySelection,
} from './CityCanvas';
import type { QualityLevel } from './ReportDistrict';
import { loadCitySnapshot } from '../../utils/cityPersistence';
import { normalizeRepoKey } from '../../utils/worldStorage';
import { explainInsightPath } from '../../api/insights';
import type { CodeExplanation, DifficultyResult, InsightEnvelope } from '../../types/insights';
import { stageColor } from '../../utils/stageColors';

interface CityViewProps {
  run: PipelineRunStatus | null;
  difficultyLevels?: Record<string, DifficultyResult>;
  hydratedRunId?: string | null;
  onNavigate: (page: PageId) => void;
  onSwitchToSimpleView: (reason?: string) => void;
  onOpenWorld?: () => void;
  onViewInWorld?: (repoUrl: string) => void;
}

function getGameLoaderStatus(
  run: PipelineRunStatus | null,
  builtCity: BuiltCitySummary
): {
  headline: string;
  detail: string;
  stagePct: number;
  failedReason: string | null;
} {
  if (!run) {
    return {
      headline: 'Preparing world...',
      detail: 'Start a repository analysis to enter the 3D city.',
      stagePct: 0,
      failedReason: null,
    };
  }

  const stages: StageState[] = run.stages ?? [];
  const failedStage = stages.find((s) => s.status === 'failed');
  const doneStagesCount = stages.filter((s) => s.status === 'done').length;
  const stagePct =
    run.status === 'done'
      ? Math.max(20, Math.min(100, doneStagesCount * 20))
      : Math.min(100, doneStagesCount * 20);

  if (run.status === 'done') {
    const passed = (run.validation_results ?? []).filter((v) => v.passed).length;
    const total = (run.validation_results ?? []).length;
    const headline = builtCity.isFullCity ? 'City complete!' : 'Town complete!';
    const detail =
      total > 0
        ? `${builtCity.builtCount}/30 places built · ${passed}/${total} validations passed`
        : `${builtCity.builtCount}/30 places built`;
    return {
      headline,
      detail,
      stagePct: 100,
      failedReason: failedStage?.error ?? null,
    };
  }

  if (run.status === 'failed') {
    return {
      headline: failedStage
        ? `${failedStage.label} failed`
        : 'Pipeline stopped with an error',
      detail: `${builtCity.builtCount}/30 places built (${builtCity.progressPct}%)`,
      stagePct,
      failedReason:
        failedStage?.error ||
        'A pipeline stage failed. Missing buildings appear as not constructed.',
    };
  }

  const runningStage = stages.find((s) => s.status === 'running');
  const activeName = runningStage?.name ?? '';

  if (activeName === 'validation' || run.test_suites.length > 0 && run.validation_results.length > 0) {
    const target = Math.max(run.tasks.length, run.validation_results.length, 1);
    return {
      headline: 'Validating...',
      detail: `${run.validation_results.length} of ${target} checked`,
      stagePct: Math.max(stagePct, 80),
      failedReason: failedStage?.error ?? null,
    };
  }

  if (activeName === 'test_generation' || (run.solutions.length > 0 && run.test_suites.length === 0)) {
    const target = Math.max(run.tasks.length, run.test_suites.length, 1);
    return {
      headline: 'Generating tests...',
      detail:
        run.test_suites.length > 0
          ? `${run.test_suites.length} of ${target} ready`
          : `Building test lab for ${builtCity.repoName}`,
      stagePct: Math.max(stagePct, 60),
      failedReason: failedStage?.error ?? null,
    };
  }

  if (activeName === 'solution_generation' || (run.tasks.length > 0 && run.solutions.length === 0)) {
    const target = Math.max(run.tasks.length, run.solutions.length, 1);
    return {
      headline: 'Generating solutions...',
      detail:
        run.solutions.length > 0
          ? `${run.solutions.length} of ${target} built`
          : `Constructing solution studios`,
      stagePct: Math.max(stagePct, 40),
      failedReason: failedStage?.error ?? null,
    };
  }

  if (activeName === 'task_generation' || (run.analysis && run.tasks.length === 0)) {
    const langs = (run.analysis?.languages ?? [])
      .slice(0, 2)
      .map((l) => `${l.name} ${Math.round(l.percent)}%`)
      .join(', ');
    return {
      headline: 'Generating tasks...',
      detail:
        run.tasks.length > 0
          ? `${run.tasks.length} ready${langs ? ` · ${langs}` : ''}`
          : langs || 'Synthesizing coding tasks from repository analysis',
      stagePct: Math.max(stagePct, 20),
      failedReason: failedStage?.error ?? null,
    };
  }

  const langs = (run.analysis?.languages ?? [])
    .slice(0, 3)
    .map((l) => `${l.name} ${Math.round(l.percent)}%`)
    .join(', ');

  return {
    headline: 'Analyzing repository...',
    detail: langs || `Scanning ${builtCity.repoName}`,
    stagePct: Math.max(stagePct, run.analysis ? 20 : 5),
    failedReason: failedStage?.error ?? null,
  };
}

function formatDistrictCountText(summary: DistrictSummary): string {
  const shortName = summary.label.replace(/^\d+\.\s*/, '');
  if (summary.notConstructed > 0) {
    return `${shortName}: ${summary.built} built, ${summary.notConstructed} not constructed`;
  }
  return `${shortName}: ${summary.built} built`;
}

export const CityView: React.FC<CityViewProps> = ({
  run,
  difficultyLevels = {},
  hydratedRunId,
  onNavigate,
  onSwitchToSimpleView,
  onViewInWorld,
}) => {
  const { user } = useAuth();
  const ownerKey = getWorldOwnerKey(user?.email || user?.name);

  const [reducedMotion, setReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });
  const [isTabVisible, setIsTabVisible] = useState<boolean>(() =>
    typeof document === 'undefined' ? true : document.visibilityState !== 'hidden'
  );
  const [quality, setQuality] = useState<QualityLevel>(() =>
    reducedMotion ? 'low' : 'high'
  );

  const [enteredCity, setEnteredCity] = useState<boolean>(() =>
    Boolean(run && hydratedRunId === run.run_id && (run.status === 'done' || run.status === 'failed'))
  );
  const [selection, setSelection] = useState<CitySelection | null>(null);
  const [revealedIds, setRevealedIds] = useState<Set<string>>(new Set());
  const [skipAnimIds, setSkipAnimIds] = useState<Set<string>>(new Set());
  const [inspectingPlaceId, setInspectingPlaceId] = useState<string | null>(null);
  const [demolishingPlaces, setDemolishingPlaces] = useState<CityPlace[]>([]);
  const [buildingExplanation, setBuildingExplanation] = useState<InsightEnvelope<CodeExplanation> | null>(null);
  const [explanationBusy, setExplanationBusy] = useState(false);

  const canvasRef = useRef<CityCanvasHandle>(null);
  const lastRunIdRef = useRef<string | null>(null);

  const builtCity = useMemo(() => buildCityFromRun(run, difficultyLevels), [run, difficultyLevels]);
  const citySnapshot = useMemo(() => run?.repo_url ? loadCitySnapshot(run.repo_url) : null, [run?.repo_url, run?.run_id, run?.status]);
  const displayPlaces = useMemo(() => [...builtCity.places, ...demolishingPlaces], [builtCity.places, demolishingPlaces]);
  const loaderStatus = useMemo(() => getGameLoaderStatus(run, builtCity), [run, builtCity]);
  const webglSupported = useMemo(() => isWebGLSupported(), []);

  useEffect(() => {
    if (!webglSupported) {
      onSwitchToSimpleView('WebGL unavailable in this browser — switched to Simple view.');
    }
  }, [webglSupported, onSwitchToSimpleView]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVis = () => setIsTabVisible(document.visibilityState !== 'hidden');
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  // Reset or immediately hydrate when switching runs or refreshing an already-finished run
  useEffect(() => {
    const currentRunId = run?.run_id ?? null;
    if (currentRunId !== lastRunIdRef.current) {
      lastRunIdRef.current = currentRunId;
      setSelection(null);
      setBuildingExplanation(null);
      setInspectingPlaceId(null);

      const isHydratedSnapshot =
        Boolean(currentRunId) &&
        hydratedRunId === currentRunId &&
        (run?.status === 'done' || run?.status === 'failed');

      const existingTown = Boolean(citySnapshot?.latest.run_id !== currentRunId && citySnapshot && run?.repo_url && normalizeRepoKey(citySnapshot.latest.repo_url) === normalizeRepoKey(run.repo_url));
      if (isHydratedSnapshot || existingTown) {
        const allIds = new Set(builtCity.places.map((p) => p.id));
        setRevealedIds(allIds);
        setSkipAnimIds(allIds);
        setEnteredCity(true);
      } else {
        setRevealedIds(new Set());
        setSkipAnimIds(new Set());
        setEnteredCity(false);
      }
    }
  }, [run?.run_id, run?.status, hydratedRunId, builtCity.places, citySnapshot]);

  useEffect(() => {
    if (!run || !citySnapshot || citySnapshot.latest.run_id !== run.run_id || !citySnapshot.previous) return;
    const changedIds = new Set<string>();
    citySnapshot.changes.forEach((change) => {
      if (change.category === 'languages') builtCity.places.filter((place) => place.id.startsWith('s1-language-')).forEach((place) => changedIds.add(place.id));
      if (change.category === 'frameworks') changedIds.add('s1-frameworks');
      if (change.category === 'dependencies') changedIds.add('s1-dependencies');
      if (change.category === 'tasks' || change.category === 'solutions' || change.category === 'tests' || change.category === 'validation') {
        const stagePrefix = change.category === 'tasks' ? 'tasks' : change.category === 'solutions' ? 'solutions' : change.category === 'tests' ? 'tests' : 'validation';
        builtCity.places.filter((place) => place.stage === stagePrefix && normalizeRepoKey(`${change.key}`) === normalizeRepoKey(place.linkedTaskId || '')).forEach((place) => changedIds.add(place.id));
      }
    });
    if (changedIds.size) {
      setRevealedIds((current) => new Set([...current].filter((id) => !changedIds.has(id))));
      setSkipAnimIds((current) => new Set([...current].filter((id) => !changedIds.has(id))));
    }
    const previousPlaces = buildCityFromRun(citySnapshot.previous).places;
    const currentIds = new Set(builtCity.places.map((place) => place.id));
    const removedPlaces = previousPlaces.filter((place) => !currentIds.has(place.id)).map((place) => ({ ...place, status: 'demolishing' as const, badgeText: 'Removed' }));
    if (removedPlaces.length) {
      setDemolishingPlaces(removedPlaces);
      setRevealedIds((current) => new Set([...current, ...removedPlaces.map((place) => place.id)]));
      setSkipAnimIds((current) => new Set([...current, ...removedPlaces.map((place) => place.id)]));
      const timer = window.setTimeout(() => setDemolishingPlaces([]), reducedMotion ? 0 : 2200);
      return () => window.clearTimeout(timer);
    }
  }, [run?.run_id, run?.status, citySnapshot, builtCity.places, reducedMotion]);

  // Visual build queue: reveal places one-by-one at a watchable pace
  useEffect(() => {
    const placeIds = displayPlaces.map((p) => p.id);
    const nextUnrevealed = placeIds.find((id) => !revealedIds.has(id));
    if (!nextUnrevealed) return;

    if (reducedMotion || !isTabVisible) {
      setRevealedIds(new Set(placeIds));
      return;
    }

    const timer = window.setTimeout(() => {
      setRevealedIds((prev) => {
        const next = new Set(prev);
        next.add(nextUnrevealed);
        return next;
      });
    }, 260);

    return () => window.clearTimeout(timer);
  }, [displayPlaces, revealedIds, reducedMotion, isTabVisible]);

  // Brief inspector vehicle target during running validation
  useEffect(() => {
    const validationPlaces = builtCity.places.filter(
      (p) => p.stage === 'validation' && p.status !== 'not-constructed'
    );
    const latest = validationPlaces[validationPlaces.length - 1];
    if (!latest || run?.status !== 'running') {
      setInspectingPlaceId(null);
      return;
    }
    setInspectingPlaceId(latest.id);
  }, [builtCity.places, run?.status]);

  // Sync the active/completed repo into the user's SINGLE persistent World (deduped by repoKey)
  useEffect(() => {
    if (!run || !run.repo_url) return;
    if (builtCity.builtCount > 0 || run.status === 'done' || run.status === 'failed') {
      saveCompletedCityToWorld(ownerKey, run, builtCity.builtCount);
    }
  }, [run, ownerKey, builtCity.builtCount]);

  const selectedPlace = useMemo(() => {
    if (selection?.kind !== 'place' || !selection.placeId) return null;
    return displayPlaces.find((p) => p.id === selection.placeId) ?? null;
  }, [displayPlaces, selection]);

  const isFinished = run?.status === 'done' || run?.status === 'failed';
  const showGameLoaderOverlay = !enteredCity;
  const activeStage = run?.stages.find((stage) => stage.status === 'running') ?? run?.stages.find((stage) => stage.status === 'failed') ?? run?.stages.find((stage) => stage.status === 'pending') ?? [...(run?.stages ?? [])].reverse().find((stage) => stage.status === 'done');
  const activeStageColor = stageColor(activeStage?.name ?? 'analysis');

  return (
    <div className="relative h-[calc(100vh-5.5rem)] min-h-[540px] w-full overflow-hidden rounded-2xl border border-[#35ACBE]/30 bg-[#1A1D2E] text-[#F9FAFB] shadow-2xl">
      {/* FULL-SCREEN 3D CITY CANVAS */}
      <div className="absolute inset-0">
        <CityCanvas
          ref={canvasRef}
          hasAnalysis={Boolean(run?.analysis)}
          repoName={builtCity.repoName}
          progressPct={builtCity.progressPct}
          classification={builtCity.classification}
          isFinished={isFinished}
          terrain={builtCity.terrain}
          report={run?.report ?? null}
          places={displayPlaces}
          districtSummaries={builtCity.districtSummaries}
          revealedPlaceIds={revealedIds}
          skipAnimationIds={skipAnimIds}
          inspectingPlaceId={inspectingPlaceId}
          selection={selection}
          quality={quality}
          reducedMotion={reducedMotion}
          isTabVisible={isTabVisible}
          onSelect={(sel) => {
            setSelection(sel);
            if (sel) setEnteredCity(true);
          }}
          onSelectIsland={(island) => {
            const meta = ISLAND_CENTERS[island];
            canvasRef.current?.flyTo(meta.cameraPos, meta.center);
          }}
          onSceneReady={() => undefined}
          onWebGLUnavailable={(reason) => onSwitchToSimpleView(reason)}
        />
      </div>

      {/* TOP HUD BAR: City Name + Simple View */}
      <div className="pointer-events-none absolute top-3 left-3 right-3 z-20 flex flex-wrap items-center justify-between gap-2">
        <div className="pointer-events-auto flex items-center gap-2.5 rounded-xl border border-[#7DE2DF]/45 bg-[#1A1D2E]/88 px-3.5 py-2 backdrop-blur-md">
          <Sparkles className="h-4 w-4 text-[#7DE2DF]" />
          <span className="font-mono text-sm font-bold text-[#F9FAFB]">
            {builtCity.repoName}
          </span>
          <span className="rounded-md bg-[#35ACBE]/25 px-2 py-0.5 font-mono text-xs font-semibold text-[#7DE2DF]">
            {builtCity.progressPct}% · {builtCity.builtCount}/30
          </span>
        </div>

        <div className="pointer-events-auto flex flex-wrap items-center gap-2">
          {enteredCity && (
            <button
              type="button"
              onClick={() => canvasRef.current?.resetCamera()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-[#1A1D2E]/90 px-2.5 py-1.5 font-mono text-xs font-medium text-slate-200 backdrop-blur-sm hover:border-[#7DE2DF]/60"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset view
            </button>
          )}

          <button
            type="button"
            onClick={() => setQuality((q) => (q === 'high' ? 'low' : 'high'))}
            className="rounded-lg border border-slate-700 bg-[#1A1D2E]/90 px-2.5 py-1.5 font-mono text-xs font-medium text-slate-200 backdrop-blur-sm hover:border-[#7DE2DF]/60"
          >
            Quality: {quality === 'high' ? 'High' : 'Low'}
          </button>

          <button
            type="button"
            onClick={() => onSwitchToSimpleView()}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-[#1A1D2E]/90 px-2.5 py-1.5 font-mono text-xs font-medium text-slate-200 backdrop-blur-sm hover:border-[#7DE2DF]/60 focus:outline-none focus:ring-2 focus:ring-[#7DE2DF]"
          >
            <Layers className="h-3.5 w-3.5" />
            Simple view
          </button>
        </div>
      </div>

      {/* GAME-STYLE "ENTERING THE GAME" LOADING SCENE OVERLAY */}
      {showGameLoaderOverlay && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex flex-col justify-end bg-gradient-to-t from-[#1A1D2E] via-[#1A1D2E]/75 to-transparent pt-20">
          <div className="pointer-events-auto mx-auto w-full max-w-3xl px-6 pb-5 text-center">
            <div className="font-mono text-xs uppercase tracking-[0.2em]" style={{ color: activeStageColor }}>
              {builtCity.repoName} · {builtCity.classification}
            </div>

            <h1 className="mt-1.5 font-sans text-2xl font-bold tracking-tight sm:text-4xl" style={{ color: activeStageColor }}>
              {loaderStatus.headline}
            </h1>

            <p className="mt-1.5 font-mono text-xs text-slate-200 sm:text-sm">
              {loaderStatus.detail}
            </p>

            {loaderStatus.failedReason && (
              <div className="mx-auto mt-3 inline-flex max-w-xl items-center gap-2 rounded-xl border border-[#ff6b7a]/60 bg-[#ff6b7a]/15 px-3.5 py-2 text-xs text-[#fecdd3]">
                <AlertTriangle className="h-4 w-4 shrink-0 text-[#ff6b7a]" />
                <span>{loaderStatus.failedReason}</span>
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
              {isFinished ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setEnteredCity(true);
                      canvasRef.current?.resetCamera();
                    }}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#35ACBE] px-5 py-2.5 font-mono text-sm font-bold text-[#1A1D2E] shadow-lg transition hover:bg-[#7DE2DF]"
                  >
                    <Compass className="h-4 w-4" />
                  Enter place
                  </button>
                  {run?.repo_url && <button type="button" onClick={() => onViewInWorld?.(run.repo_url)} className="inline-flex items-center gap-2 rounded-xl border border-[#7DE2DF]/45 bg-[#1A1D2E] px-4 py-2.5 font-mono text-xs font-bold text-[#7DE2DF]"><Globe2 className="h-4 w-4"/>View in World</button>}
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setEnteredCity(true)}
                  className="rounded-lg border border-slate-600/80 bg-[#1A1D2E]/75 px-3.5 py-1.5 font-mono text-xs text-slate-300 hover:border-[#7DE2DF]/50 hover:text-white"
                >
                  Explore while building
                </button>
              )}
            </div>

            <div className="mt-4 flex items-center justify-between font-mono text-xs text-slate-300">
              <span style={{ color: activeStageColor }}>{activeStage?.label ?? 'Stage progress'}</span>
              <span className="font-bold" style={{ color: activeStageColor }}>{loaderStatus.stagePct}%</span>
            </div>
          </div>

          {/* Thin progress bar pinned at bottom edge */}
          <div className="flex h-1.5 w-full gap-px bg-slate-800/90">
            {(run?.stages ?? []).map((stage) => <div key={stage.name} className="h-full flex-1 bg-slate-700/80"><div className="h-full transition-all duration-300" style={{ width: stage.status === 'done' ? '100%' : stage.status === 'running' ? '55%' : '0%', backgroundColor: stageColor(stage.name) }} /></div>)}
          </div>
        </div>
      )}

      {/* EXPLORE CITY MODE: 5-DISTRICT COUNTS + NOT-CONSTRUCTED LEGEND */}
      {enteredCity && (
        <div className="pointer-events-none absolute bottom-3 left-3 right-3 z-20 flex flex-wrap items-end justify-between gap-2">
          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-xl border border-[#35ACBE]/40 bg-[#1A1D2E]/90 p-1.5 backdrop-blur-md">
            {builtCity.districtSummaries.map((dist) => (
              <button
                key={dist.stage}
                type="button"
                onClick={() =>
                  canvasRef.current?.flyTo(
                    [dist.center[0] + 12, 13, dist.center[1] + 13],
                    [dist.center[0], 0.5, dist.center[1]]
                  )
                }
                className="rounded-lg border bg-slate-900/70 px-2.5 py-1 font-mono text-[11px] text-slate-200 transition"
                style={{ borderColor: dist.accent }}
              >
                <span className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ backgroundColor: dist.accent }} />
                {formatDistrictCountText(dist)}
              </button>
            ))}

            {run?.report && (
              <button
                type="button"
                onClick={() => {
                  setSelection({ kind: 'report' });
                  canvasRef.current?.flyTo(
                    ISLAND_CENTERS.report.cameraPos,
                    ISLAND_CENTERS.report.center
                  );
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-[#4ade80]/50 bg-[#4ade80]/15 px-2.5 py-1 font-mono text-[11px] font-semibold text-[#4ade80] hover:bg-[#4ade80]/25"
              >
                <Award className="h-3 w-3" />
                Report Hall
              </button>
            )}
          </div>

          <div className="pointer-events-auto flex flex-wrap items-center gap-3 rounded-xl border border-slate-700/80 bg-[#1A1D2E]/90 px-3 py-1.5 font-mono text-[11px] text-slate-300 backdrop-blur-md">
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#4ade80]" /> Passed
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#ff6b7a]" /> Validation failed
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#fbbf24]" /> Not constructed
            </span>
          </div>
        </div>
      )}

      {/* SIDE INSPECTOR DRAWER WHEN CLICKING A PLACE, NOT-CONSTRUCTED PLOT, OR REPORT HALL */}
      {enteredCity && citySnapshot?.previous && citySnapshot.latest.run_id === run?.run_id && (
        <div className="absolute left-3 top-16 z-20 w-72 max-w-[calc(100vw-1.5rem)] rounded-xl border border-[var(--cl-border-strong)] bg-[var(--cl-surface-strong)]/95 p-3 text-[var(--cl-text)] shadow-xl backdrop-blur-md">
          <div className="flex items-center justify-between gap-2"><h2 className="font-mono text-xs font-bold">What changed</h2><span className="text-[10px] text-[var(--cl-text-muted)]">Last analyzed {new Date(citySnapshot.lastAnalyzed).toLocaleDateString()}</span></div>
          {citySnapshot.changes.length ? <><div className="mt-2 flex flex-wrap gap-2 text-[10px]"><span className="rounded bg-[var(--cl-surface-soft)] px-2 py-1">+{citySnapshot.changes.filter((change) => change.kind === 'added').length} added</span><span className="rounded bg-[var(--cl-surface-soft)] px-2 py-1">{citySnapshot.changes.filter((change) => change.kind === 'changed').length} changed</span><span className="rounded bg-[var(--cl-surface-soft)] px-2 py-1">−{citySnapshot.changes.filter((change) => change.kind === 'removed').length} removed</span></div><ul className="mt-2 max-h-24 space-y-1 overflow-y-auto text-[10px] text-[var(--cl-text-secondary)]">{citySnapshot.changes.slice(0, 8).map((change, index) => <li key={`${change.category}-${change.key}-${index}`}><span className="capitalize text-[var(--cl-accent)]">{change.kind}</span> {change.label} <span className="text-[var(--cl-text-muted)]">· {change.category}</span></li>)}</ul></> : <p className="mt-2 text-[10px] text-[var(--cl-text-secondary)]">No changes since last analysis.</p>}
        </div>
      )}

      {(selectedPlace || selection?.kind === 'report' || selection?.kind === 'analysis') && (
        <div className="absolute top-16 right-3 bottom-16 z-30 flex w-96 max-w-[92vw] flex-col overflow-hidden rounded-2xl border border-[#7DE2DF]/55 bg-[#151828]/96 shadow-2xl backdrop-blur-md">
          <div className="flex items-start justify-between gap-2 border-b border-slate-700/80 bg-[#1A1D2E] px-4 py-3">
            <div className="min-w-0">
              {selectedPlace ? (
                <>
                  <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#7DE2DF]">
                    <span style={{ color: stageColor(selectedPlace.stage) }}>District {selectedPlace.stageNumber} · {selectedPlace.stage}</span><span> · {selectedPlace.status}</span>
                  </div>
                  <h3 className="truncate text-sm font-bold text-[#F9FAFB]">
                    {selectedPlace.title}
                  </h3>
                  <p className="truncate text-xs text-slate-400">{selectedPlace.subtitle}</p>
                </>
              ) : selection?.kind === 'analysis' ? (
                <>
                  <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#7DE2DF]">Repository Analysis</div>
                  <h3 className="truncate text-sm font-bold text-[#F9FAFB]">{builtCity.repoName}</h3>
                </>
              ) : (
                <>
                  <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#4ade80]">
                    Report Hall
                  </div>
                  <h3 className="text-sm font-bold text-[#F9FAFB]">{builtCity.repoName}</h3>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSelection(null)}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              aria-label="Close inspector"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto p-4 text-xs">
            {selection?.kind === 'report' && run?.report && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-lg border border-slate-700 bg-[#1A1D2E] p-2.5">
                    <div className="text-[10px] text-slate-400">Reliability</div>
                    <div className="text-base font-bold text-[#4ade80]">
                      {Math.round(
                        run.report.reliability_score > 0 && run.report.reliability_score <= 1
                          ? run.report.reliability_score * 100
                          : run.report.reliability_score
                      )}
                      %
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-700 bg-[#1A1D2E] p-2.5">
                    <div className="text-[10px] text-slate-400">Diversity</div>
                    <div className="text-base font-bold text-[#7DE2DF]">
                      {Math.round(
                        run.report.diversity_score > 0 && run.report.diversity_score <= 1
                          ? run.report.diversity_score * 100
                          : run.report.diversity_score
                      )}
                      %
                    </div>
                  </div>
                </div>
                <p className="leading-relaxed text-slate-200">{run.report.summary}</p>
                <button
                  type="button"
                  onClick={() => onNavigate('report')}
                  className="w-full rounded-lg bg-[#35ACBE] py-2 font-mono font-bold text-[#1A1D2E]"
                >
                  Open Full Report Page
                </button>
              </div>
            )}

            {selection?.kind === 'analysis' && run?.analysis && (
              <div className="space-y-3">
                <div className="rounded-lg border border-slate-700 bg-[#1A1D2E] p-3"><div className="font-semibold text-slate-100">Stage 1 Output</div><p className="mt-1 leading-relaxed text-slate-300">{run.analysis.purpose_summary || run.analysis.structure_summary}</p>{run.analysis.stats && <div className="mt-2 grid grid-cols-3 gap-2 text-[10px]"><span>Files <b className="block text-white">{run.analysis.stats.files}</b></span><span>Lines <b className="block text-white">{run.analysis.stats.lines_of_code.toLocaleString()}</b></span><span>Folders <b className="block text-white">{run.analysis.stats.folders}</b></span></div>}<a href={run.analysis.repo_url} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-[11px] text-[#7DE2DF] underline">Open repository ↗</a>{run.analysis.activity && <div className="mt-1 text-[10px] text-slate-400">{run.analysis.activity.stars.toLocaleString()} stars · {run.analysis.activity.forks.toLocaleString()} forks</div>}</div>
                {builtCity.places.filter((place) => place.stage === 'analysis').map((place) => <div key={place.id} className="rounded-lg border border-slate-700/70 bg-[#1A1D2E]/70 p-3"><PlaceInspectorBody place={place}/></div>)}
              </div>
            )}

            {selectedPlace && <><PlaceInspectorBody place={selectedPlace} difficulty={difficultyLevels[selectedPlace.linkedTaskId || '']} /><div className="border-t border-slate-700 pt-3"><p className="mb-2 text-[10px] uppercase tracking-wider text-slate-400">Repository views</p><div className="grid grid-cols-2 gap-2">{([['insights', 'Insights'], ['health', 'Health'], ['timeline', 'Timeline'], ['pr_review', 'PR Review'], ...(user ? [['practice', 'Practice'] as const] : [])] as const).map(([page, label]) => <button type="button" key={page} onClick={() => onNavigate(page)} className="rounded-lg border border-slate-700 px-2 py-2 text-[10px] text-slate-200 hover:bg-slate-800">{label}</button>)}</div></div></>}
            {selectedPlace && (selectedPlace.payload.kind === 'task' || selectedPlace.payload.kind === 'solution') && <div className="space-y-2 border-t border-slate-700 pt-3"><button type="button" disabled={explanationBusy || !run?.repo_url} onClick={() => {
              if (!run?.repo_url) return;
              const parsed = new URL(run.repo_url);
              const [owner, repo] = parsed.pathname.split('/').filter(Boolean);
              if (!owner || !repo) return;
              setExplanationBusy(true);
              setBuildingExplanation(null);
              void explainInsightPath(owner, repo.replace(/\.git$/, ''), { overview: true, repository_summary: `${run.analysis?.purpose_summary || ''}\n${run.analysis?.structure_summary || ''}` })
                .then(setBuildingExplanation).catch((error) => setBuildingExplanation({ status: 'unavailable', data: null, error: error instanceof Error ? error.message : 'Explanation unavailable.', generated_at: new Date().toISOString() }))
                .finally(() => setExplanationBusy(false));
            }} className="w-full rounded-lg bg-[#35ACBE] px-3 py-2 font-mono text-[11px] font-bold text-[#1A1D2E] disabled:opacity-60">{explanationBusy ? 'Explaining…' : 'Explain this repository'} </button>
              {buildingExplanation?.error && <p className="text-[10px] text-amber-300">{buildingExplanation.error}</p>}{buildingExplanation?.data && <div className="rounded-lg bg-slate-900/80 p-3 text-[11px] text-slate-200"><div className="font-semibold text-[#7DE2DF]">{buildingExplanation.data.beginner_summary}</div><p className="mt-1">{buildingExplanation.data.what_it_does}</p></div>}</div>}
          </div>
        </div>
      )}
    </div>
  );
};

const PlaceInspectorBody: React.FC<{ place: CityPlace; difficulty?: DifficultyResult }> = ({ place, difficulty }) => {
  const { payload } = place;

  switch (payload.kind) {
    case 'not-constructed':
      return (
        <div className="space-y-3">
          <div className="rounded-xl border border-[#fbbf24]/55 bg-[#fbbf24]/10 p-3 space-y-1.5">
            <div className="flex items-center gap-2 font-mono font-bold text-[#fbbf24]">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>Not Constructed</span>
            </div>
            <div className="text-slate-300">
              Stage: <span className="font-semibold" style={{ color: stageColor(place.stage) }}>{payload.stageLabel}</span>
            </div>
            {payload.taskTitle && (
              <div className="text-slate-300">
                Task: <span className="font-semibold text-white">{payload.taskTitle}</span>
              </div>
            )}
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-900/75 p-3">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Reason</div>
            <p className="mt-1 leading-relaxed text-slate-200">{payload.reason}</p>
          </div>
        </div>
      );

    case 'analysis-languages':
      return (
        <div className="space-y-2.5">
          <div className="font-semibold text-slate-200">{payload.languageName || 'Detected Languages'}</div>
          {(payload.languageName ? payload.analysis.languages.filter((lang) => lang.name === payload.languageName) : payload.analysis.languages).map((lang, idx) => (
            <div key={lang.name} className="space-y-1">
              <div className="flex justify-between">
                <span>{lang.name}</span>
                <span className="text-slate-400">{lang.percent.toFixed(1)}%</span>
              </div>
              <SegmentedBar
                percent={lang.percent}
                color={GRAPH_PALETTE[idx % GRAPH_PALETTE.length]}
                segments={10}
                heightClass="h-2.5"
              />
            </div>
          ))}
        </div>
      );

    case 'analysis-frameworks':
      return (
        <div className="space-y-2">
          <div className="font-semibold text-slate-200">Frameworks & Stack</div>
          {payload.analysis.framework_categories ? Object.entries(payload.analysis.framework_categories).map(([category, items]) => <div key={category}><div className="mb-1 text-[10px] uppercase tracking-wide text-slate-400">{category}</div><div className="flex flex-wrap gap-1.5">{items.map((fw) => (
              <span
                key={fw}
                className="rounded-md border border-[#35ACBE]/40 bg-[#35ACBE]/15 px-2 py-1 text-[#7DE2DF]"
              >
                {fw}
              </span>
            ))}</div></div>) : <div className="flex flex-wrap gap-1.5">{payload.analysis.frameworks.map((fw) => <span key={fw} className="rounded-md border border-[#35ACBE]/40 bg-[#35ACBE]/15 px-2 py-1 text-[#7DE2DF]">{fw}</span>)}</div>}
        </div>
      );

    case 'analysis-dependencies':
      return (
        <div className="space-y-2">
          <div className="font-semibold text-slate-200">
            Dependencies ({payload.analysis.dependencies.length})
          </div>
          <div className="flex flex-wrap gap-1.5">
            {payload.analysis.dependencies.slice(0, 30).map((dep) => (
              <span
                key={dep}
                className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-slate-200"
              >
                {dep}
              </span>
            ))}
          </div>
        </div>
      );

    case 'analysis-structure':
      return (
        <div className="space-y-2">
          <div className="font-semibold text-slate-200">Folder Architecture</div>
          <div className="space-y-1">
            {payload.folderTree.map((node) => (
              <div
                key={node.path}
                className="flex items-center justify-between rounded border border-slate-800 bg-slate-900/70 px-2.5 py-1.5"
              >
                <span className="truncate font-mono text-slate-200">{node.name}</span>
                <span className="shrink-0 text-slate-400">
                  {node.type === 'dir' ? `${node.children.length} items` : 'file'}
                </span>
              </div>
            ))}
          </div>
        </div>
      );

    case 'analysis-quality':
      return (
        <div className="space-y-2.5">
          <div className="font-semibold text-slate-200">Quality & Health Signals</div>
          {payload.stats && (
            <div className="grid grid-cols-3 gap-1.5 text-[11px]">
              <div className="rounded border border-slate-800 bg-slate-900/70 p-2">
                <div className="text-slate-400">Files</div>
                <div className="font-bold text-slate-100">{payload.stats.files}</div>
              </div>
              <div className="rounded border border-slate-800 bg-slate-900/70 p-2">
                <div className="text-slate-400">Folders</div>
                <div className="font-bold text-slate-100">{payload.stats.folders}</div>
              </div>
              <div className="rounded border border-slate-800 bg-slate-900/70 p-2">
                <div className="text-slate-400">LOC</div>
                <div className="font-bold text-slate-100">{payload.stats.lines_of_code}</div>
              </div>
            </div>
          )}
          <div className="space-y-1.5">
            {payload.checks.map((chk) => (
              <div
                key={chk.name}
                className="flex items-start justify-between gap-2 rounded border border-slate-800 bg-slate-900/70 p-2"
              >
                <div>
                  <div className="font-semibold text-slate-100">{chk.name}</div>
                  {chk.detail && <div className="mt-0.5 text-slate-400">{chk.detail}</div>}
                </div>
                <span
                  className={
                    chk.status === 'pass'
                      ? 'font-semibold text-[#4ade80]'
                      : chk.status === 'warn'
                      ? 'font-semibold text-[#fbbf24]'
                      : 'font-semibold text-[#ff6b7a]'
                  }
                >
                  {chk.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      );

    case 'analysis-purpose':
      return (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 font-semibold text-slate-200">
            <FileText className="h-3.5 w-3.5 text-[#7DE2DF]" />
            Project Purpose
          </div>
          <p className="leading-relaxed text-slate-300">
            {payload.analysis.purpose_summary || payload.analysis.structure_summary}
          </p>
        </div>
      );

    case 'task':
      return (
        <div className="space-y-3">
          {difficulty && <div className="rounded-lg border border-[#7DE2DF]/30 bg-[#1A1D2E] p-2.5"><div className="flex items-center justify-between"><span className="font-semibold text-[#7DE2DF]">{difficulty.level}</span><span>{difficulty.score}/100</span></div><ul className="mt-1 list-disc space-y-0.5 pl-4 text-[10px] text-slate-300">{difficulty.reasons.map((reason, i) => <li key={i}>{reason}</li>)}</ul></div>}
          <div>
            <div className="text-[10px] uppercase text-slate-400">Problem Statement</div>
            <p className="mt-1 leading-relaxed text-slate-200">{payload.task.problem_statement}</p>
          </div>
          {payload.task.requirements.length > 0 && (
            <div>
              <div className="text-[10px] uppercase text-slate-400">Requirements</div>
              <ul className="mt-1 list-disc space-y-1 pl-4 text-slate-300">
                {payload.task.requirements.map((req, i) => (
                  <li key={i}>{req}</li>
                ))}
              </ul>
            </div>
          )}
          {payload.task.acceptance_criteria.length > 0 && (
            <div>
              <div className="text-[10px] uppercase text-slate-400">Acceptance Criteria</div>
              <ul className="mt-1 list-disc space-y-1 pl-4 text-slate-300">
                {payload.task.acceptance_criteria.map((ac, i) => (
                  <li key={i}>{ac}</li>
                ))}
              </ul>
            </div>
          )}
          {payload.extraTasks.length > 0 && (
            <div className="space-y-1.5 rounded-lg border border-slate-700 bg-slate-900/80 p-2.5">
              <div className="font-semibold text-[#7DE2DF]">
                Grouped Extra Tasks ({payload.extraTasks.length})
              </div>
              {payload.extraTasks.map((t) => (
                <div key={t.id} className="border-t border-slate-800 pt-1.5">
                  <div className="font-semibold text-slate-100">{t.title}</div>
                  <div className="mt-0.5 text-slate-400">{t.problem_statement}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      );

    case 'solution':
      return (
        <div className="space-y-3">
          {payload.task && (
            <div className="text-slate-300">
              Task: <span className="font-semibold text-white">{payload.task.title}</span>
            </div>
          )}
          {payload.solution.files.map((file) => (
            <CodeBlock
              key={file.path}
              filename={file.path}
              language={payload.solution.language}
              code={file.content}
            />
          ))}
          {payload.extraSolutions.length > 0 && (
            <div className="space-y-2 border-t border-slate-700 pt-2">
              <div className="font-semibold text-[#7DE2DF]">
                Grouped Additional Solutions ({payload.extraSolutions.length})
              </div>
              {payload.extraSolutions.map((sol) =>
                sol.files.map((f) => (
                  <CodeBlock
                    key={`${sol.task_id}-${f.path}`}
                    filename={`${sol.task_id}: ${f.path}`}
                    language={sol.language}
                    code={f.content}
                  />
                ))
              )}
            </div>
          )}
        </div>
      );

    case 'test':
      return (
        <div className="space-y-3">
          {payload.task && (
            <div className="text-slate-300">
              Test Suite for <span className="font-semibold text-white">{payload.task.title}</span>
            </div>
          )}
          {payload.testSuite.files.map((file) => (
            <CodeBlock
              key={file.path}
              filename={file.path}
              language={payload.testSuite.framework}
              code={file.content}
            />
          ))}
          {payload.extraTestSuites.length > 0 && (
            <div className="space-y-2 border-t border-slate-700 pt-2">
              <div className="font-semibold text-[#7DE2DF]">
                Grouped Additional Test Suites ({payload.extraTestSuites.length})
              </div>
              {payload.extraTestSuites.map((ts) =>
                ts.files.map((f) => (
                  <CodeBlock
                    key={`${ts.task_id}-${f.path}`}
                    filename={`${ts.task_id}: ${f.path}`}
                    language={ts.framework}
                    code={f.content}
                  />
                ))
              )}
            </div>
          )}
        </div>
      );

    case 'validation':
      return (
        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-lg border border-slate-700 bg-slate-900/80 p-3">
            <div className="flex items-center gap-2">
              {payload.result.passed ? (
                <CheckCircle2 className="h-4 w-4 text-[#4ade80]" />
              ) : (
                <ShieldCheck className="h-4 w-4 text-[#ff6b7a]" />
              )}
              <span className="font-bold text-slate-100">
                {payload.result.passed ? 'Validation Passed' : 'Validation Failed (Needs Repair)'}
              </span>
            </div>
            <span className="font-mono text-slate-300">
              {payload.result.tests_passed}/{payload.result.tests_total} ({payload.result.runtime_ms}ms)
            </span>
          </div>

          {payload.result.errors.length > 0 && (
            <div className="space-y-1 rounded-lg border border-[#ff6b7a]/50 bg-[#ff6b7a]/15 p-3">
              <div className="font-semibold text-[#ff6b7a]">Errors</div>
              {payload.result.errors.map((err, idx) => (
                <pre
                  key={idx}
                  className="whitespace-pre-wrap font-mono text-[11px] text-slate-200"
                >
                  {err}
                </pre>
              ))}
            </div>
          )}

          {payload.extraResults.length > 0 && (
            <div className="space-y-2 border-t border-slate-700 pt-2">
              <div className="font-semibold text-[#7DE2DF]">
                Grouped Extra Validations ({payload.extraResults.length})
              </div>
              {payload.extraResults.map((vr) => (
                <div
                  key={vr.task_id}
                  className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/70 p-2"
                >
                  <span>{vr.task_id}</span>
                  <span className={vr.passed ? 'text-[#4ade80]' : 'text-[#ff6b7a]'}>
                    {vr.tests_passed}/{vr.tests_total}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      );
  }
};
