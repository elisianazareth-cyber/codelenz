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
import { StatusBadge } from '../components/StatusBadge';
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
  onNavigate: (page: PageId) => void;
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
        background: active ? borderGradient : 'rgba(255, 255, 255, 0.12)',
        boxShadow: active ? glowShadow : 'none',
      }}
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-[14px] bg-[#09061a] text-white/90">
        <TechGlyph name={name} className="h-6 w-6" />
      </div>
    </button>

    <div className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-2.5 -translate-x-1/2 whitespace-nowrap rounded-lg border border-white/15 bg-[#050114]/95 px-2.5 py-1.5 text-center opacity-0 shadow-xl backdrop-blur-md transition duration-150 group-hover:opacity-100 group-focus-within:opacity-100">
      <div className="font-mono text-xs font-semibold text-white">{name}</div>
      <div className="font-mono text-[10px] text-white/70">{subtitle}</div>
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
          isDir ? 'text-white/90 hover:bg-white/[0.06]' : 'cursor-default text-white/65'
        }`}
        style={{ paddingLeft: `${depth * 14 + 8}px` }}
      >
        {isDir ? (
          <>
            {expanded ? (
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#22d3ee]" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-white/45" />
            )}
            {expanded ? (
              <FolderOpen className="h-3.5 w-3.5 shrink-0 text-[#00ff9c]" />
            ) : (
              <Folder className="h-3.5 w-3.5 shrink-0 text-[#22d3ee]" />
            )}
          </>
        ) : (
          <>
            <span className="w-3.5 shrink-0" />
            <FileCode2 className="h-3.5 w-3.5 shrink-0 text-white/45" />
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
  if (status === 'pass') return <CheckCircle2 className="h-4 w-4 text-[#00ff9c]" />;
  if (status === 'warn') return <AlertTriangle className="h-4 w-4 text-amber-400" />;
  return <XCircle className="h-4 w-4 text-[#ff4d5e]" />;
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

export const PipelinePage: React.FC<PipelinePageProps> = ({ run, onNavigate }) => {
  const stages = run?.stages?.length ? run.stages : DEFAULT_STAGES;
  const doneCount = stages.filter((s) => s.status === 'done').length;
  const progressPct = Math.round((doneCount / stages.length) * 100);

  const stage1 = stages[0];
  const analysis = run?.analysis ?? null;

  const [dockMode, setDockMode] = useState<DockMode>('languages');
  const [hoveredName, setHoveredName] = useState<string | null>(null);
  const [pinnedLang, setPinnedLang] = useState<string | null>(null);
  const [barsMounted, setBarsMounted] = useState(false);

  useEffect(() => {
    setBarsMounted(false);
    const id = window.requestAnimationFrame(() => setBarsMounted(true));
    return () => window.cancelAnimationFrame(id);
  }, [analysis?.repo_url, analysis?.languages.length]);

  const sortedLanguages = analysis
    ? [...analysis.languages].sort((a, b) => b.percent - a.percent)
    : [];
  const activeLangName = dockMode === 'languages' ? hoveredName ?? pinnedLang : pinnedLang;

  // Build maps for the interactive squircle icon grid
  const detectedLangMap = new Map(
    sortedLanguages.map((l) => [l.name.toLowerCase(), l])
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

  return (
    <div className="space-y-6">
      {/* Header summary */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/15 bg-[#120a52]/85 p-5">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="font-mono text-xl font-bold text-[#e6e8ff]">
              Pipeline Progress
            </h1>
            {run && <StatusBadge status={run.status} />}
          </div>
          <p className="mt-1 font-mono text-xs text-[#e6e8ff]/70">
            {run
              ? `Run ${run.run_id} · ${run.repo_url}`
              : 'Start an analysis from the Home page to watch live stages.'}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-right font-mono text-xs">
            <div className="text-[#00ff9c]">{progressPct}% complete</div>
            <div className="text-[#e6e8ff]/60">
              {doneCount}/{stages.length} stages
            </div>
          </div>
          {run?.status === 'done' && (
            <button
              type="button"
              onClick={() => onNavigate('report')}
              className="glow-btn inline-flex items-center gap-1.5 rounded-lg bg-[#1668ff] px-4 py-2 font-mono text-xs font-semibold text-white hover:bg-[#2575ff]"
            >
              <span>View Report</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Pipeline progress bar */}
      <div className="h-2 w-full overflow-hidden rounded-full border border-white/15 bg-[#120a52]">
        <div
          className="h-full bg-[#00ff9c] transition-all duration-300"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* 5-Stage Stepper */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {stages.map((stage, index) => (
          <StageCard
            key={stage.name}
            index={index}
            stage={stage}
            description={STAGE_DESCRIPTIONS[stage.name] || ''}
          />
        ))}
      </div>

      {/* Loading skeleton while Stage 1 is running */}
      {stage1?.status === 'running' && !analysis && (
        <div className="animate-pulse space-y-5 rounded-xl border border-white/15 bg-[#120a52]/80 p-6">
          <div className="h-5 w-64 rounded bg-white/10" />
          <div className="h-4 w-full rounded bg-white/10" />
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="h-20 rounded-xl bg-[#0a013e]/80" />
            <div className="h-20 rounded-xl bg-[#0a013e]/80" />
            <div className="h-20 rounded-xl bg-[#0a013e]/80" />
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="h-56 rounded-xl bg-[#0a013e]/80" />
            <div className="h-56 rounded-xl bg-[#0a013e]/80" />
          </div>
        </div>
      )}

      {/* Clear Error State if Stage 1 fails */}
      {stage1?.status === 'failed' && (
        <div className="rounded-xl border border-[#ff4d5e]/60 bg-[#ff4d5e]/10 p-5">
          <div className="flex items-center gap-2 font-mono text-sm font-semibold text-[#ff4d5e]">
            <XCircle className="h-5 w-5" />
            <span>Repository Analysis Failed</span>
          </div>
          <p className="mt-2 font-mono text-xs text-[#e6e8ff]/85">
            {stage1.error || 'Unable to inspect the target GitHub repository.'}
          </p>
        </div>
      )}

      {/* Stage 1 Extended Repository Analysis View */}
      {analysis && (
        <div className="space-y-6 rounded-xl border border-white/15 bg-[#120a52]/85 p-6">
          {/* Purpose + Tech Stack Summary Card */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-5">
            <div className="max-w-3xl space-y-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-mono text-base font-semibold text-[#00ff9c]">
                  Stage 1 Output · Repository Analysis
                </h2>
                {analysis.activity?.default_branch && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-[#0a013e] px-2 py-0.5 font-mono text-[11px] text-white/80">
                    <GitBranch className="h-3 w-3 text-[#22d3ee]" />
                    {analysis.activity.default_branch}
                  </span>
                )}
                {typeof analysis.activity?.stars === 'number' &&
                  analysis.activity.stars > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-[#0a013e] px-2 py-0.5 font-mono text-[11px] text-amber-300">
                      <Star className="h-3 w-3" />
                      {analysis.activity.stars.toLocaleString()}
                    </span>
                  )}
              </div>
              <p className="font-mono text-xs text-[#22d3ee]">
                {buildTechStackSentence(analysis)}
              </p>
              <p className="text-sm leading-relaxed text-[#e6e8ff]/90">
                {analysis.purpose_summary}
              </p>
              <p className="text-xs text-[#e6e8ff]/65">{analysis.structure_summary}</p>
            </div>

            <span className="font-mono text-xs text-[#e6e8ff]/60">
              {analysis.repo_url}
            </span>
          </div>

          {/* Repo Stats Cards (Files, Lines of Code, Folders) + Quality Checklist */}
          <div className="grid gap-4 lg:grid-cols-12">
            <div className="grid gap-3 sm:grid-cols-3 lg:col-span-5">
              <div className="rounded-xl border border-white/15 bg-[#0a013e]/80 p-4">
                <div className="font-mono text-[11px] uppercase tracking-wider text-white/60">
                  Files
                </div>
                <div className="mt-1 font-mono text-2xl font-bold text-[#00ff9c]">
                  {(analysis.stats?.files ?? 0).toLocaleString()}
                </div>
                <div className="mt-0.5 text-[11px] text-white/50">Non-binary source</div>
              </div>
              <div className="rounded-xl border border-white/15 bg-[#0a013e]/80 p-4">
                <div className="font-mono text-[11px] uppercase tracking-wider text-white/60">
                  Lines of Code
                </div>
                <div className="mt-1 font-mono text-2xl font-bold text-[#22d3ee]">
                  {(analysis.stats?.lines_of_code ?? 0).toLocaleString()}
                </div>
                <div className="mt-0.5 text-[11px] text-white/50">Vendor &amp; lockfiles skipped</div>
              </div>
              <div className="rounded-xl border border-white/15 bg-[#0a013e]/80 p-4">
                <div className="font-mono text-[11px] uppercase tracking-wider text-white/60">
                  Folders
                </div>
                <div className="mt-1 font-mono text-2xl font-bold text-[#8b5cf6]">
                  {(analysis.stats?.folders ?? 0).toLocaleString()}
                </div>
                <div className="mt-0.5 text-[11px] text-white/50">Tracked directories</div>
              </div>
            </div>

            {/* Quality Checklist */}
            <div className="rounded-xl border border-white/15 bg-[#0a013e]/80 p-4 lg:col-span-7">
              <div className="mb-3 flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-wider text-white/80">
                <ShieldCheck className="h-4 w-4 text-[#00ff9c]" />
                <span>Repository Quality Checklist</span>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-5">
                {(analysis.quality_checks ?? []).map((qc) => (
                  <div
                    key={qc.name}
                    title={qc.detail}
                    className="flex items-center gap-2 rounded-lg border border-white/10 bg-[#120a52]/70 px-3 py-2"
                  >
                    <QualityIcon status={qc.status} />
                    <div className="min-w-0">
                      <div className="truncate font-mono text-xs font-medium text-white">
                        {qc.name}
                      </div>
                      <div className="truncate text-[10px] text-white/55">
                        {qc.status === 'pass'
                          ? 'Present'
                          : qc.status === 'warn'
                          ? 'Missing'
                          : 'Missing'}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Interactive Icon Dock Switcher (Languages | Frameworks & Tooling | Dependencies) */}
          <div className="rounded-xl border border-white/15 bg-[#0a013e]/75 p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-white/15 bg-[#120a52] p-1 font-mono text-xs">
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
                        ? 'bg-[#1668ff] font-semibold text-white'
                        : 'text-white/65 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <span className="font-mono text-xs text-white/60">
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
                      borderGradient={tier.borderGradient}
                      glowShadow={tier.glowShadow}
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
                {allFrameworkTiles.map((fwName) => {
                  const isDetected = detectedFwSet.has(fwName.toLowerCase());
                  const cat = fwCatLookup.get(fwName.toLowerCase()) ?? 'Backend';
                  const tier = CATEGORY_TIERS[cat] ?? CATEGORY_TIERS.Backend;

                  return (
                    <SquircleTile
                      key={fwName}
                      name={fwName}
                      active={isDetected}
                      selected={hoveredName === fwName}
                      subtitle={isDetected ? `${cat} · Detected` : `${cat} · Not detected`}
                      borderGradient={tier.borderGradient}
                      glowShadow={tier.glowShadow}
                      onHover={setHoveredName}
                      onClick={() => {}}
                    />
                  );
                })}
              </div>
            )}

            {dockMode === 'dependencies' && (
              <div className="flex flex-wrap gap-3">
                {allDepTiles.map((depShort) => {
                  const rawSpec = detectedDepMap.get(depShort);
                  const cat = depCatLookup.get(depShort) ?? 'Tooling';
                  const tier = CATEGORY_TIERS[cat] ?? CATEGORY_TIERS.Tooling;

                  return (
                    <SquircleTile
                      key={depShort}
                      name={depShort}
                      active={Boolean(rawSpec)}
                      selected={hoveredName === depShort}
                      subtitle={rawSpec ? `${rawSpec} · ${cat}` : `${cat} · Not detected`}
                      borderGradient={tier.borderGradient}
                      glowShadow={tier.glowShadow}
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
            {/* Languages Horizontal Bar Chart (Green #00ff9c, Cyan #22d3ee, Violet #8b5cf6, Red #ff4d5e lowest) */}
            <div className="space-y-3 xl:col-span-5">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-wider text-white/85">
                  <Layers className="h-4 w-4 text-[#00ff9c]" />
                  <span>Languages by LOC</span>
                </h3>
                <div className="flex flex-wrap gap-2.5 font-mono text-[10px] text-white/65">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-[#00ff9c]" />
                    50%+
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-[#22d3ee]" />
                    20–49%
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-[#8b5cf6]" />
                    5–19%
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-[#ff4d5e]" />
                    &lt;5%
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                {sortedLanguages.map((lang) => {
                  const tier = getLanguageTier(lang.percent);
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
                      className={`cursor-pointer rounded-lg border p-2.5 transition duration-200 ${
                        isHighlighted
                          ? 'border-white/30 bg-white/[0.07]'
                          : 'border-white/10 bg-[#0a013e]/75 hover:border-white/25'
                      } ${isDimmed ? 'opacity-50' : 'opacity-100'}`}
                    >
                      <div className="mb-1.5 flex items-center justify-between font-mono text-xs">
                        <div className="flex items-center gap-2">
                          <TechGlyph name={lang.name} className="h-4 w-4" />
                          <span className="font-medium text-white">{lang.name}</span>
                        </div>
                        <span className={`font-semibold ${tier.textClass}`}>
                          {lang.percent.toFixed(1)}%
                        </span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#050114]">
                        <div
                          className="h-full rounded-full transition-all duration-700 ease-out"
                          style={{
                            width: barsMounted
                              ? `${Math.max(2, Math.min(100, lang.percent))}%`
                              : '0%',
                            background: tier.barGradient,
                            boxShadow: isHighlighted ? tier.glowShadow : 'none',
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Grouped Frameworks & Dependencies */}
            <div className="space-y-5 xl:col-span-4">
              <div>
                <h3 className="mb-2.5 flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-wider text-white/85">
                  <Package className="h-4 w-4 text-[#00ff9c]" />
                  <span>Frameworks by Category</span>
                </h3>
                <div className="space-y-2.5 rounded-xl border border-white/15 bg-[#0a013e]/75 p-3.5">
                  {Object.entries(frameworkGroups).map(([category, items]) => {
                    const tier = CATEGORY_TIERS[category] ?? CATEGORY_TIERS.Backend;
                    return (
                      <div key={category}>
                        <div className="mb-1 flex items-center justify-between font-mono text-[11px]">
                          <span className={tier.textClass}>{category}</span>
                          <span className="text-white/45">{items.length}</span>
                        </div>
                        {items.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5">
                            {items.map((fw) => (
                              <span
                                key={fw}
                                className="rounded-md border border-white/15 bg-[#120a52] px-2 py-0.5 font-mono text-[11px] text-white/90"
                              >
                                {fw}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="font-mono text-[11px] text-white/35">
                            None detected
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div>
                <h3 className="mb-2.5 font-mono text-xs font-semibold uppercase tracking-wider text-white/85">
                  Dependencies ({analysis.dependencies.length})
                </h3>
                <div className="max-h-52 space-y-2 overflow-y-auto rounded-xl border border-white/15 bg-[#0a013e]/75 p-3.5">
                  {Object.entries(dependencyGroups)
                    .filter(([, items]) => items.length > 0)
                    .map(([category, items]) => {
                      const tier = CATEGORY_TIERS[category] ?? CATEGORY_TIERS.Tooling;
                      return (
                        <div key={category}>
                          <div className="mb-1 flex items-center justify-between font-mono text-[11px]">
                            <span className={tier.textClass}>{category}</span>
                            <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-white/75">
                              {items.length}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {items.map((dep) => (
                              <span
                                key={dep}
                                className="rounded border border-white/10 bg-[#120a52]/80 px-2 py-0.5 font-mono text-[11px] text-[#e6e8ff]/80"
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
              <h3 className="mb-2.5 font-mono text-xs font-semibold uppercase tracking-wider text-white/85">
                Folder Structure
              </h3>
              <div className="max-h-[420px] overflow-y-auto rounded-xl border border-white/15 bg-[#0a013e]/80 p-2.5">
                {(analysis.folder_tree ?? []).length > 0 ? (
                  (analysis.folder_tree ?? []).map((node) => (
                    <FolderTreeItem key={node.path} node={node} />
                  ))
                ) : (
                  <p className="p-2 font-mono text-xs text-white/50">
                    {analysis.structure_summary}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
