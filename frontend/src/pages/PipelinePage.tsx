import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileCode2,
  Folder,
  FolderOpen,
  GitBranch,
  Layers,
  Package,
  ShieldCheck,
  Star,
  XCircle,
} from 'lucide-react';
import type {
  FolderTreeNode,
  PipelineRunStatus,
  QualityCheck,
  RepoAnalysis,
  StageState,
} from '../types/api';
import type { PageId } from '../components/Navbar';
import { StageCard } from '../components/StageCard';
import { STAGE_COLORS, STAGE_ORDER } from '../utils/stageColors';
import { StatusBadge } from '../components/StatusBadge';
import { GRAPH_PALETTE, SegmentedBar } from '../components/BarCharts';
import { CityView } from '../components/city/CityView';
import { isWebGLSupported } from '../components/city/CityCanvas';
import { calculateTaskDifficulty } from '../api/insights';
import type { DifficultyResult } from '../types/insights';
import {
  CATEGORY_TIERS,
  DEPENDENCY_CATALOG,
  FRAMEWORK_CATALOG,
  LANGUAGE_CATALOG,
  TechGlyph,
  getLanguageTier,
  normalizeDepName,
} from '../components/TechStackIcons';

interface PipelinePageProps {
  run: PipelineRunStatus | null;
  hydratedRunId?: string | null;
  onNavigate: (page: PageId) => void;
  onOpenWorld?: () => void;
  onViewInWorld?: (repoUrl: string) => void;
}

type DockMode = 'languages' | 'frameworks' | 'dependencies';

const DEFAULT_STAGES: StageState[] = [
  { name: 'repo_analysis', label: 'Repository Analysis', status: 'pending', started_at: null, finished_at: null, error: null },
  { name: 'task_generation', label: 'Task Generation', status: 'pending', started_at: null, finished_at: null, error: null },
  { name: 'solution_generation', label: 'Solution Generation', status: 'pending', started_at: null, finished_at: null, error: null },
  { name: 'test_generation', label: 'Test Generation', status: 'pending', started_at: null, finished_at: null, error: null },
  { name: 'validation', label: 'Validation & Report', status: 'pending', started_at: null, finished_at: null, error: null },
];

const STAGE_DESCRIPTIONS: Record<string, string> = {
  repo_analysis: 'Inspects repository tree, languages, frameworks, and purpose.',
  task_generation: 'Synthesizes diverse coding tasks grounded in the repo.',
  solution_generation: 'Produces candidate implementation files per task.',
  test_generation: 'Builds tests solely from task acceptance criteria.',
  validation: 'Runs isolated checks and aggregates reliability metrics.',
};

interface SquircleTileProps {
  name: string;
  active: boolean;
  selected: boolean;
  subtitle: string;
  borderGradient: string;
  glowShadow: string;
  onHover: (name: string | null) => void;
  onClick: () => void;
}

const SquircleTile: React.FC<SquircleTileProps> = ({
  name,
  active,
  selected,
  subtitle,
  borderGradient,
  glowShadow,
  onHover,
  onClick,
}) => (
  <div className="group relative">
    <button
      type="button"
      onMouseEnter={() => onHover(name)}
      onMouseLeave={() => onHover(null)}
      onFocus={() => onHover(name)}
      onBlur={() => onHover(null)}
      onClick={onClick}
      aria-label={`${name}: ${subtitle}`}
      className={`relative rounded-[16px] p-[2px] transition duration-200 focus:outline-none ${
        active
          ? 'cursor-pointer hover:-translate-y-1 hover:scale-105'
          : 'cursor-default opacity-30 grayscale hover:opacity-55'
      } ${selected ? '-translate-y-1 scale-105' : ''}`}
      style={{
        background: active ? borderGradient : 'var(--cl-border)',
        boxShadow: active ? glowShadow : 'none',
      }}
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-[14px] bg-[#1A1D2E] text-[#F9FAFB]">
        <TechGlyph name={name} className="h-6 w-6" />
      </div>
    </button>

    <div className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-2.5 -translate-x-1/2 whitespace-nowrap rounded-lg border border-[#7DE2DF]/30 bg-[#1A1D2E]/95 px-2.5 py-1.5 text-center opacity-0 shadow-xl backdrop-blur-md transition duration-150 group-hover:opacity-100 group-focus-within:opacity-100">
      <div className="font-mono text-xs font-semibold text-[#F9FAFB]">{name}</div>
      <div className="font-mono text-[10px] text-[#7DE2DF]">{subtitle}</div>
    </div>
  </div>
);

const FolderTreeItem: React.FC<{ node: FolderTreeNode; depth?: number }> = ({
  node,
  depth = 0,
}) => {
  const [expanded, setExpanded] = useState(depth < 1);
  const isDir = node.type === 'dir';

  return (
    <div>
      <button
        type="button"
        onClick={() => isDir && setExpanded((prev) => !prev)}
        className={`flex w-full items-center gap-1.5 rounded px-2 py-1 text-left font-mono text-xs transition ${
          isDir
            ? 'text-[var(--cl-text)] hover:bg-[var(--cl-surface-soft)]'
            : 'cursor-default text-[var(--cl-text-secondary)]'
        }`}
        style={{ paddingLeft: `${depth * 14 + 8}px` }}
      >
        {isDir ? (
          <>
            {expanded ? (
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--cl-accent)]" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--cl-text-muted)]" />
            )}
            {expanded ? (
              <FolderOpen className="h-3.5 w-3.5 shrink-0 text-[var(--cl-accent-pink)]" />
            ) : (
              <Folder className="h-3.5 w-3.5 shrink-0 text-[var(--cl-accent)]" />
            )}
          </>
        ) : (
          <>
            <span className="w-3.5 shrink-0" />
            <FileCode2 className="h-3.5 w-3.5 shrink-0 text-[var(--cl-text-muted)]" />
          </>
        )}
        <span className="truncate">{node.name}</span>
      </button>

      {isDir && expanded && node.children.length > 0 && (
        <div>
          {node.children.map((child) => (
            <FolderTreeItem key={child.path} node={child} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  );
};

const QualityIcon: React.FC<{ status: QualityCheck['status'] }> = ({ status }) => {
  if (status === 'pass') return <CheckCircle2 className="h-4 w-4 text-[var(--cl-accent)]" />;
  if (status === 'warn') return <AlertTriangle className="h-4 w-4 text-[var(--cl-accent-pink)]" />;
  return <XCircle className="h-4 w-4 text-[var(--cl-danger)]" />;
};

function buildTechStackSentence(analysis: RepoAnalysis): string {
  const topLangs = [...analysis.languages]
    .sort((a, b) => b.percent - a.percent)
    .slice(0, 2)
    .map((l) => `${l.name} (${l.percent.toFixed(1)}%)`);
  const langClause = topLangs.length > 0 ? topLangs.join(' and ') : 'multiple languages';
  const fwClause =
    analysis.frameworks.length > 0
      ? ` with ${analysis.frameworks.slice(0, 5).join(', ')}`
      : '';
  return `Built primarily with ${langClause}${fwClause}.`;
}

export const PipelinePage: React.FC<PipelinePageProps> = ({
  run,
  hydratedRunId = null,
  onNavigate,
  onOpenWorld,
  onViewInWorld,
}) => {
  const [viewMode, setViewMode] = useState<'city' | 'simple'>('simple');
  const [selectedStageIndex, setSelectedStageIndex] = useState(0);
  const [webglFallbackNotice, setWebglFallbackNotice] = useState<string | null>(() =>
    isWebGLSupported()
      ? null
      : 'WebGL is unavailable in this browser; displaying Simple view.'
  );

  const stages = run?.stages?.length ? run.stages : DEFAULT_STAGES;
  const doneCount = stages.filter((s) => s.status === 'done').length;
  const progressPct = Math.round((doneCount / stages.length) * 100);

  const stage1 = stages[0];
  const analysis = run?.analysis ?? null;

  const [dockMode, setDockMode] = useState<DockMode>('languages');
  const [hoveredName, setHoveredName] = useState<string | null>(null);
  const [pinnedLang, setPinnedLang] = useState<string | null>(null);
  const [barsMounted, setBarsMounted] = useState(false);
  const [difficultyLevels, setDifficultyLevels] = useState<Record<string, DifficultyResult>>({});

  useEffect(() => {
    if (!run?.repo_url || !run.tasks.length) { setDifficultyLevels({}); return; }
    let cancelled = false;
    try {
      const parsed = new URL(run.repo_url);
      const [owner, repoName] = parsed.pathname.split('/').filter(Boolean);
      if (!owner || !repoName) return;
      void calculateTaskDifficulty(owner, repoName.replace(/\.git$/, ''), run.tasks.map((task) => ({ task_id: task.id, title: task.title, problem_statement: task.problem_statement, requirements: task.requirements, acceptance_criteria: task.acceptance_criteria })))
        .then((result) => { if (!cancelled && result.data?.tasks) setDifficultyLevels(result.data.tasks); })
        .catch(() => { /* Existing difficulty colors remain the fallback when source analysis is unavailable. */ });
    } catch { /* Unsupported repository URL; retain existing colors. */ }
    return () => { cancelled = true; };
  }, [run?.run_id, run?.repo_url, run?.tasks.length]);

  useEffect(() => {
    setBarsMounted(false);
    const id = window.requestAnimationFrame(() => setBarsMounted(true));
    return () => window.cancelAnimationFrame(id);
  }, [analysis?.repo_url, analysis?.languages.length]);

  const sortedLanguages = analysis
    ? [...analysis.languages].sort((a, b) => b.percent - a.percent)
    : [];
  const activeLangName = dockMode === 'languages' ? hoveredName ?? pinnedLang : pinnedLang;

  // Build maps for the interactive squircle icon grid (colored 1:1 with the bar graph palette)
  const detectedLangMap = new Map(
    sortedLanguages.map((l, idx) => [l.name.toLowerCase(), { ...l, color: GRAPH_PALETTE[idx % GRAPH_PALETTE.length] }])
  );
  const allLanguageTiles = [
    ...sortedLanguages.map((l) => l.name),
    ...LANGUAGE_CATALOG.filter((name) => !detectedLangMap.has(name.toLowerCase())),
  ];

  const detectedFwSet = new Set(
    (analysis?.frameworks ?? []).map((f) => f.toLowerCase())
  );
  const fwCatLookup = new Map<string, string>();
  if (analysis?.framework_categories) {
    Object.entries(analysis.framework_categories).forEach(([cat, items]) => {
      items.forEach((fw) => fwCatLookup.set(fw.toLowerCase(), cat));
    });
  }
  FRAMEWORK_CATALOG.forEach((entry) => {
    if (!fwCatLookup.has(entry.name.toLowerCase())) {
      fwCatLookup.set(entry.name.toLowerCase(), entry.category);
    }
  });
  const allFrameworkTiles = [
    ...(analysis?.frameworks ?? []),
    ...FRAMEWORK_CATALOG.map((f) => f.name).filter(
      (name) => !detectedFwSet.has(name.toLowerCase())
    ),
  ];

  // Dependencies for squircle dock + grouped list
  const detectedDepEntries = (analysis?.dependencies ?? []).map((raw) => ({
    raw,
    short: normalizeDepName(raw),
  }));
  const detectedDepMap = new Map(
    detectedDepEntries.map((entry) => [entry.short, entry.raw])
  );
  const depCatLookup = new Map<string, string>();
  if (analysis?.dependency_categories) {
    Object.entries(analysis.dependency_categories).forEach(([cat, items]) => {
      items.forEach((dep) => depCatLookup.set(normalizeDepName(dep), cat));
    });
  }
  DEPENDENCY_CATALOG.forEach((entry) => {
    if (!depCatLookup.has(entry.name.toLowerCase())) {
      depCatLookup.set(entry.name.toLowerCase(), entry.category);
    }
  });
  const allDepTiles = [
    ...detectedDepEntries.map((d) => d.short),
    ...DEPENDENCY_CATALOG.map((d) => d.name).filter((n) => !detectedDepMap.has(n)),
  ].slice(0, 24);

  const frameworkGroups: Record<string, string[]> = {
    Backend: analysis?.framework_categories?.Backend ?? [],
    Frontend: analysis?.framework_categories?.Frontend ?? [],
    Testing: analysis?.framework_categories?.Testing ?? [],
    Database: analysis?.framework_categories?.Database ?? [],
  };
  if (
    analysis &&
    Object.values(frameworkGroups).every((list) => list.length === 0) &&
    analysis.frameworks.length > 0
  ) {
    analysis.frameworks.forEach((fw) => {
      const cat = fwCatLookup.get(fw.toLowerCase()) ?? 'Backend';
      frameworkGroups[cat] = [...(frameworkGroups[cat] ?? []), fw];
    });
  }

  const dependencyGroups: Record<string, string[]> =
    analysis?.dependency_categories &&
    Object.values(analysis.dependency_categories).some((arr) => arr.length > 0)
      ? analysis.dependency_categories
      : {
          Dependencies: analysis?.dependencies ?? [],
        };

  if (viewMode === 'city') {
    return (
      <CityView
        run={run}
        difficultyLevels={difficultyLevels}
        hydratedRunId={hydratedRunId}
        onNavigate={onNavigate}
        onOpenWorld={onOpenWorld}
        onViewInWorld={onViewInWorld}
        onSwitchToSimpleView={(reason) => {
          if (reason) setWebglFallbackNotice(reason);
          setViewMode('simple');
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      {webglFallbackNotice && (
        <div className="cl-card flex items-center justify-between gap-3 rounded-xl border-[#fbbf24]/50 px-4 py-2.5 font-mono text-xs text-[#fbbf24]">
          <span>{webglFallbackNotice}</span>
        </div>
      )}

      {/* Header summary */}
      <div className="cl-card flex flex-wrap items-center justify-between gap-4 rounded-xl p-5">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="font-mono text-xl font-bold text-[var(--cl-text)]">
              Pipeline Progress
            </h1>
            {run && <StatusBadge status={run.status} />}
          </div>
          <p className="mt-1 font-mono text-xs text-[var(--cl-text-secondary)]">
            {run
              ? `Run ${run.run_id} · ${run.repo_url}${run.experience_level ? ` · ${run.experience_level}` : ''}`
              : 'Start an analysis from the Home page to watch live stages.'}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-right font-mono text-xs">
            <div className="font-semibold text-[var(--cl-accent-pink)]">{progressPct}% complete</div>
            <div className="text-[var(--cl-text-muted)]">
              {doneCount}/{stages.length} stages
            </div>
          </div>
          {run?.status === 'done' && (
            <button
              type="button"
              onClick={() => onNavigate('report')}
              className="glow-btn inline-flex items-center gap-1.5 rounded-lg px-4 py-2 font-mono text-xs font-semibold"
            >
              <span>View Report</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Pipeline progress bar */}
      <div className="flex h-2 w-full gap-1 overflow-hidden rounded-full" role="progressbar" aria-label="Pipeline stage progress" aria-valuenow={progressPct} aria-valuemin={0} aria-valuemax={100}>
        {stages.map((stage, index) => <div key={stage.name} className="h-full flex-1 overflow-hidden rounded-full" style={{ backgroundColor: 'var(--cl-track)' }}><div className="h-full transition-all duration-300" style={{ width: stage.status === 'done' ? '100%' : stage.status === 'running' ? '55%' : '0%', backgroundColor: STAGE_COLORS[STAGE_ORDER[index] ?? 'analysis'] }} /></div>)}
      </div>

      {/* 5-Stage Stepper */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {stages.map((stage, index) => (
          <StageCard
            key={stage.name}
            index={index}
            stage={stage}
            description={STAGE_DESCRIPTIONS[stage.name] || ''}
            selected={selectedStageIndex === index}
            onClick={() => setSelectedStageIndex(index)}
          />
        ))}
      </div>

      {/* Loading skeleton while Stage 1 is running */}
      {selectedStageIndex === 0 && stage1?.status === 'running' && !analysis && (
        <div className="cl-card animate-pulse space-y-5 rounded-xl p-6">
          <div className="h-5 w-64 rounded bg-[var(--cl-surface-soft)]" />
          <div className="h-4 w-full rounded bg-[var(--cl-surface-soft)]" />
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="h-20 rounded-xl bg-[var(--cl-surface-soft)]" />
            <div className="h-20 rounded-xl bg-[var(--cl-surface-soft)]" />
            <div className="h-20 rounded-xl bg-[var(--cl-surface-soft)]" />
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="h-56 rounded-xl bg-[var(--cl-surface-soft)]" />
            <div className="h-56 rounded-xl bg-[var(--cl-surface-soft)]" />
          </div>
        </div>
      )}

      {/* Clear Error State if Stage 1 fails */}
      {selectedStageIndex === 0 && stage1?.status === 'failed' && (
        <div className="cl-card rounded-xl border-rose-500/60 p-5">
          <div className="flex items-center gap-2 font-mono text-sm font-semibold text-[var(--cl-danger)]">
            <XCircle className="h-5 w-5" />
            <span>Repository Analysis Failed</span>
          </div>
          <p className="mt-2 font-mono text-xs text-[var(--cl-text-secondary)]">
            {stage1.error || 'Unable to inspect the target GitHub repository.'}
          </p>
        </div>
      )}

      {/* Stage 1 Extended Repository Analysis View */}
      {selectedStageIndex === 0 && analysis && (
        <div className="cl-card space-y-6 rounded-xl p-6">
          {/* Purpose + Tech Stack Summary Card */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--cl-border)] pb-5">
            <div className="max-w-3xl space-y-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-mono text-base font-semibold text-[var(--cl-accent-pink)]">
                  Stage 1 Output · Repository Analysis
                </h2>
                {analysis.activity?.default_branch && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-[var(--cl-border)] bg-[var(--cl-surface-soft)] px-2 py-0.5 font-mono text-[11px] text-[var(--cl-text)]">
                    <GitBranch className="h-3 w-3 text-[var(--cl-accent)]" />
                    {analysis.activity.default_branch}
                  </span>
                )}
                {typeof analysis.activity?.stars === 'number' &&
                  analysis.activity.stars > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-[var(--cl-border)] bg-[var(--cl-surface-soft)] px-2 py-0.5 font-mono text-[11px] text-[var(--cl-accent-pink)]">
                      <Star className="h-3 w-3" />
                      {analysis.activity.stars.toLocaleString()}
                    </span>
                  )}
              </div>
              <p className="font-mono text-xs text-[var(--cl-accent)]">
                {buildTechStackSentence(analysis)}
              </p>
              <p className="text-sm leading-relaxed text-[var(--cl-text)]">
                {analysis.purpose_summary}
              </p>
              <p className="text-xs text-[var(--cl-text-muted)]">{analysis.structure_summary}</p>
            </div>

            <span className="font-mono text-xs text-[var(--cl-text-muted)]">
              {analysis.repo_url}
            </span>
          </div>

          {/* Repo Stats Cards (Files, Lines of Code, Folders) + Quality Checklist */}
          <div className="grid gap-4 lg:grid-cols-12">
            <div className="grid gap-3 sm:grid-cols-3 lg:col-span-5">
              <div className="cl-card-soft rounded-xl p-4">
                <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--cl-text-muted)]">
                  Files
                </div>
                <div className="mt-1 font-mono text-2xl font-bold text-[var(--cl-accent)]">
                  {(analysis.stats?.files ?? 0).toLocaleString()}
                </div>
                <div className="mt-0.5 text-[11px] text-[var(--cl-text-muted)]">Non-binary source</div>
              </div>
              <div className="cl-card-soft rounded-xl p-4">
                <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--cl-text-muted)]">
                  Lines of Code
                </div>
                <div className="mt-1 font-mono text-2xl font-bold text-[var(--cl-accent-pink)]">
                  {(analysis.stats?.lines_of_code ?? 0).toLocaleString()}
                </div>
                <div className="mt-0.5 text-[11px] text-[var(--cl-text-muted)]">Vendor &amp; lockfiles skipped</div>
              </div>
              <div className="cl-card-soft rounded-xl p-4">
                <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--cl-text-muted)]">
                  Folders
                </div>
                <div className="mt-1 font-mono text-2xl font-bold text-[var(--cl-text)]">
                  {(analysis.stats?.folders ?? 0).toLocaleString()}
                </div>
                <div className="mt-0.5 text-[11px] text-[var(--cl-text-muted)]">Tracked directories</div>
              </div>
            </div>

            {/* Quality Checklist */}
            <div className="cl-card-soft rounded-xl p-4 lg:col-span-7">
              <div className="mb-3 flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-wider text-[var(--cl-text)]">
                <ShieldCheck className="h-4 w-4 text-[var(--cl-accent-pink)]" />
                <span>Repository Quality Checklist</span>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-5">
                {(analysis.quality_checks ?? []).map((qc) => (
                  <div
                    key={qc.name}
                    title={qc.detail}
                    className="cl-card flex items-center gap-2 rounded-lg px-3 py-2"
                  >
                    <QualityIcon status={qc.status} />
                    <div className="min-w-0">
                      <div className="truncate font-mono text-xs font-medium text-[var(--cl-text)]">
                        {qc.name}
                      </div>
                      <div className="truncate text-[10px] text-[var(--cl-text-muted)]">
                        {qc.status === 'pass' ? 'Present' : 'Missing'}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Interactive Icon Dock Switcher (Languages | Frameworks & Tooling | Dependencies) */}
          <div className="cl-card-soft rounded-xl p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="cl-card flex flex-wrap items-center gap-1.5 rounded-lg p-1 font-mono text-xs">
                {(
                  [
                    { id: 'languages', label: 'Languages' },
                    { id: 'frameworks', label: 'Frameworks & Tooling' },
                    { id: 'dependencies', label: 'Dependencies' },
                  ] as Array<{ id: DockMode; label: string }>
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setDockMode(tab.id);
                      setHoveredName(null);
                    }}
                    className={`rounded-md px-3 py-1.5 transition ${
                      dockMode === tab.id
                        ? 'glow-btn font-semibold'
                        : 'text-[var(--cl-text-secondary)] hover:text-[var(--cl-text)]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <span className="font-mono text-xs text-[var(--cl-text-muted)]">
                {hoveredName
                  ? hoveredName
                  : 'Glowing icons = detected in repo · Hover to inspect'}
              </span>
            </div>

            {dockMode === 'languages' && (
              <div className="flex flex-wrap gap-3">
                {allLanguageTiles.map((langName) => {
                  const match = detectedLangMap.get(langName.toLowerCase());
                  const tier = getLanguageTier(match?.percent ?? 0);
                  const barColor = match?.color ?? '#35ACBE';
                  const isHighlighted =
                    activeLangName?.toLowerCase() === langName.toLowerCase();

                  return (
                    <SquircleTile
                      key={langName}
                      name={langName}
                      active={Boolean(match)}
                      selected={isHighlighted}
                      subtitle={
                        match
                          ? `${match.percent.toFixed(1)}% · ${tier.label}`
                          : 'Not detected'
                      }
                      borderGradient={`linear-gradient(135deg, ${barColor} 0%, ${barColor}bb 100%)`}
                      glowShadow={`0 0 18px ${barColor}70`}
                      onHover={setHoveredName}
                      onClick={() => {
                        if (!match) return;
                        setPinnedLang((prev) =>
                          prev?.toLowerCase() === langName.toLowerCase() ? null : langName
                        );
                      }}
                    />
                  );
                })}
              </div>
            )}

            {dockMode === 'frameworks' && (
              <div className="flex flex-wrap gap-3">
                {allFrameworkTiles.map((fwName, idx) => {
                  const isDetected = detectedFwSet.has(fwName.toLowerCase());
                  const cat = fwCatLookup.get(fwName.toLowerCase()) ?? 'Backend';
                  const barColor = GRAPH_PALETTE[idx % GRAPH_PALETTE.length];

                  return (
                    <SquircleTile
                      key={fwName}
                      name={fwName}
                      active={isDetected}
                      selected={hoveredName === fwName}
                      subtitle={isDetected ? `${cat} · Detected` : `${cat} · Not detected`}
                      borderGradient={`linear-gradient(135deg, ${barColor} 0%, ${barColor}bb 100%)`}
                      glowShadow={`0 0 18px ${barColor}70`}
                      onHover={setHoveredName}
                      onClick={() => {}}
                    />
                  );
                })}
              </div>
            )}

            {dockMode === 'dependencies' && (
              <div className="flex flex-wrap gap-3">
                {allDepTiles.map((depShort, idx) => {
                  const rawSpec = detectedDepMap.get(depShort);
                  const cat = depCatLookup.get(depShort) ?? 'Tooling';
                  const barColor = GRAPH_PALETTE[idx % GRAPH_PALETTE.length];

                  return (
                    <SquircleTile
                      key={depShort}
                      name={depShort}
                      active={Boolean(rawSpec)}
                      selected={hoveredName === depShort}
                      subtitle={rawSpec ? `${rawSpec} · ${cat}` : `${cat} · Not detected`}
                      borderGradient={`linear-gradient(135deg, ${barColor} 0%, ${barColor}bb 100%)`}
                      glowShadow={`0 0 18px ${barColor}70`}
                      onHover={setHoveredName}
                      onClick={() => {}}
                    />
                  );
                })}
              </div>
            )}
          </div>

          {/* Lower Details Grid: Languages Bar Chart + Grouped Frameworks/Deps + Folder Tree */}
          <div className="grid gap-6 xl:grid-cols-12">
            {/* Languages Horizontal Bar Chart (lighter & darker shades of the twilight palette) */}
            <div className="space-y-3 xl:col-span-5">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-wider text-[var(--cl-text)]">
                  <Layers className="h-4 w-4 text-[var(--cl-accent-pink)]" />
                  <span>Languages by LOC</span>
                </h3>
                <div className="flex items-center gap-1.5 font-mono text-[10px] text-[var(--cl-text-muted)]">
                  {GRAPH_PALETTE.slice(0, 5).map((col) => (
                    <span
                      key={col}
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: col }}
                    />
                  ))}
                  <span className="ml-1">10-segment scale</span>
                </div>
              </div>

              <div className="space-y-2.5">
                {sortedLanguages.map((lang, idx) => {
                  const segColor = GRAPH_PALETTE[idx % GRAPH_PALETTE.length];
                  const isHighlighted =
                    activeLangName?.toLowerCase() === lang.name.toLowerCase();
                  const isDimmed = activeLangName !== null && !isHighlighted;

                  return (
                    <div
                      key={lang.name}
                      onMouseEnter={() => {
                        setDockMode('languages');
                        setHoveredName(lang.name);
                      }}
                      onMouseLeave={() => setHoveredName(null)}
                      onClick={() =>
                        setPinnedLang((prev) =>
                          prev?.toLowerCase() === lang.name.toLowerCase() ? null : lang.name
                        )
                      }
                      className={`cl-card-soft cursor-pointer rounded-lg p-2.5 transition duration-200 ${
                        isHighlighted
                          ? 'border-[var(--cl-border-strong)]'
                          : 'hover:border-[var(--cl-border-strong)]'
                      } ${isDimmed ? 'opacity-50' : 'opacity-100'}`}
                    >
                      <div className="mb-1.5 flex items-center justify-between font-mono text-xs">
                        <div className="flex items-center gap-2">
                          <TechGlyph name={lang.name} className="h-4 w-4" />
                          <span className="font-medium text-[var(--cl-text)]">{lang.name}</span>
                        </div>
                        <span
                          className="rounded px-1.5 py-0.5 font-semibold"
                          style={{
                            color: '#1A1D2E',
                            backgroundColor: segColor,
                          }}
                        >
                          {lang.percent.toFixed(1)}%
                        </span>
                      </div>
                      <SegmentedBar
                        percent={barsMounted ? Math.max(2, lang.percent) : 0}
                        color={segColor}
                        segments={10}
                        heightClass="h-3"
                        glow={isHighlighted ? `0 0 12px ${segColor}` : undefined}
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Grouped Frameworks & Dependencies */}
            <div className="space-y-5 xl:col-span-4">
              <div>
                <h3 className="mb-2.5 flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-wider text-[var(--cl-text)]">
                  <Package className="h-4 w-4 text-[var(--cl-accent-pink)]" />
                  <span>Frameworks by Category</span>
                </h3>
                <div className="cl-card-soft space-y-2.5 rounded-xl p-3.5">
                  {Object.entries(frameworkGroups).map(([category, items]) => {
                    const tier = CATEGORY_TIERS[category] ?? CATEGORY_TIERS.Backend;
                    return (
                      <div key={category}>
                        <div className="mb-1 flex items-center justify-between font-mono text-[11px]">
                          <span className={tier.textClass}>{category}</span>
                          <span className="text-[var(--cl-text-muted)]">{items.length}</span>
                        </div>
                        {items.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5">
                            {items.map((fw) => (
                              <span
                                key={fw}
                                className="cl-card rounded-md px-2 py-0.5 font-mono text-[11px] text-[var(--cl-text)]"
                              >
                                {fw}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="font-mono text-[11px] text-[var(--cl-text-muted)]">
                            None detected
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div>
                <h3 className="mb-2.5 font-mono text-xs font-semibold uppercase tracking-wider text-[var(--cl-text)]">
                  Dependencies ({analysis.dependencies.length})
                </h3>
                <div className="cl-card-soft max-h-52 space-y-2 overflow-y-auto rounded-xl p-3.5">
                  {Object.entries(dependencyGroups)
                    .filter(([, items]) => items.length > 0)
                    .map(([category, items]) => {
                      const tier = CATEGORY_TIERS[category] ?? CATEGORY_TIERS.Tooling;
                      return (
                        <div key={category}>
                          <div className="mb-1 flex items-center justify-between font-mono text-[11px]">
                            <span className={tier.textClass}>{category}</span>
                            <span className="rounded bg-[var(--cl-track)] px-1.5 py-0.5 text-[10px] text-[var(--cl-text-secondary)]">
                              {items.length}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {items.map((dep) => (
                              <span
                                key={dep}
                                className="cl-card rounded px-2 py-0.5 font-mono text-[11px] text-[var(--cl-text-secondary)]"
                              >
                                {dep}
                              </span>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>
            </div>

            {/* Collapsible Folder-Structure Tree */}
            <div className="xl:col-span-3">
              <h3 className="mb-2.5 font-mono text-xs font-semibold uppercase tracking-wider text-[var(--cl-text)]">
                Folder Structure
              </h3>
              <div className="cl-card-soft max-h-[420px] overflow-y-auto rounded-xl p-2.5">
                {(analysis.folder_tree ?? []).length > 0 ? (
                  (analysis.folder_tree ?? []).map((node) => (
                    <FolderTreeItem key={node.path} node={node} />
                  ))
                ) : (
                  <p className="p-2 font-mono text-xs text-[var(--cl-text-muted)]">
                    {analysis.structure_summary}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      {selectedStageIndex > 0 && <PipelineStageOutput run={run} stageIndex={selectedStageIndex} />}
    </div>
  );
};

const PipelineStageOutput: React.FC<{ run: PipelineRunStatus | null; stageIndex: number }> = ({ run, stageIndex }) => {
  const title = ['Repository Analysis', 'Task Generation', 'Solution Generation', 'Test Generation', 'Validation & Report'][stageIndex];
  const empty = (text: string) => <p className="p-5 text-sm text-[var(--cl-text-muted)]">{text}</p>;
  return <section className="cl-card overflow-hidden rounded-xl">
    <header className="border-b border-[var(--cl-border)] p-5"><h2 className="font-mono text-base font-semibold text-[var(--cl-accent)]">Stage {stageIndex + 1} Output · {title}</h2><p className="mt-1 text-xs text-[var(--cl-text-muted)]">Stored output from this repository run.</p></header>
    {stageIndex === 1 && (run?.tasks.length ? <div className="divide-y divide-[var(--cl-border)]">{run.tasks.map((task) => <article key={task.id} className="p-4"><h3 className="text-sm font-semibold">{task.title}</h3><p className="mt-1 text-xs text-[var(--cl-text-secondary)]">{task.problem_statement}</p><p className="mt-2 text-[11px] text-[var(--cl-text-muted)]">{task.language} · {task.difficulty} · {task.category}</p></article>)}</div> : empty('No generated tasks are available for this run.'))}
    {stageIndex === 2 && (run?.solutions.length ? <div className="divide-y divide-[var(--cl-border)]">{run.solutions.map((solution) => <article key={solution.task_id} className="p-4"><h3 className="font-mono text-sm font-semibold">Task {solution.task_id} · {solution.language}</h3><ul className="mt-2 space-y-1 text-xs text-[var(--cl-text-secondary)]">{solution.files.map((file) => <li key={file.path} className="font-mono">{file.path}</li>)}</ul></article>)}</div> : empty('No generated solutions are available for this run.'))}
    {stageIndex === 3 && (run?.test_suites.length ? <div className="divide-y divide-[var(--cl-border)]">{run.test_suites.map((suite) => <article key={suite.task_id} className="p-4"><h3 className="font-mono text-sm font-semibold">Task {suite.task_id} · {suite.framework}</h3><ul className="mt-2 space-y-1 text-xs text-[var(--cl-text-secondary)]">{suite.files.map((file) => <li key={file.path} className="font-mono">{file.path}</li>)}</ul></article>)}</div> : empty('No generated test suites are available for this run.'))}
    {stageIndex === 4 && (run?.report ? <div className="grid gap-4 p-5 sm:grid-cols-2"><div><p className="text-xs text-[var(--cl-text-muted)]">Summary</p><p className="mt-1 text-sm">{run.report.summary}</p></div><div className="space-y-2 text-sm"><p>Reliability: {run.report.reliability_score}%</p><p>Diversity: {run.report.diversity_score}%</p><p>Validated tasks: {run.report.per_task_results.length}</p></div></div> : empty('No validation report is available for this run.'))}
  </section>;
};
