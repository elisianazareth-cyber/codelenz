import React from 'react';
import { ArrowUpRight, CalendarClock, RefreshCw } from 'lucide-react';
import { DataCard, FavoriteButton, StatusChip } from '../components/DashboardPrimitives';
import { CodeViewerPage } from './CodeViewerPage';
import { HealthPage } from './HealthPage';
import { InsightsPage } from './InsightsPage';
import { PRReviewPage } from './PRReviewPage';
import { PracticePage } from './PracticePage';
import { ReportPage } from './ReportPage';
import { TasksPage } from './TasksPage';
import { TimelinePage } from './TimelinePage';
import type { PipelineRunStatus } from '../types/api';
import { REPOSITORY_TABS, type RepositoryTab } from '../types/repository';
import { extractRepoDisplayName, normalizeRepoKey } from '../utils/worldStorage';

interface RepositoryPageProps {
  run: PipelineRunStatus;
  history: PipelineRunStatus[];
  tab: RepositoryTab;
  onTabChange: (tab: RepositoryTab) => void;
  onOpenRun: (run: PipelineRunStatus) => void;
  onReanalyze: (repoUrl: string) => void;
  onViewInWorld: (repoUrl: string) => void;
  userId: string | null;
  selectedTaskId: string | null;
  onSelectTask: (taskId: string) => void;
  favorite: boolean;
  onToggleFavorite: (repoUrl: string) => void;
}

const lastAnalyzed = (run: PipelineRunStatus) => {
  const times = run.stages.flatMap((stage) => [stage.finished_at, stage.started_at]).filter(Boolean) as string[];
  const latest = times.map((time) => new Date(time)).filter((date) => !Number.isNaN(date.valueOf())).sort((a, b) => b.valueOf() - a.valueOf())[0];
  return latest?.toLocaleString() ?? 'Date unavailable';
};

export const RepositoryPage: React.FC<RepositoryPageProps> = ({ run, history, tab, onTabChange, onOpenRun, onReanalyze, onViewInWorld, userId, selectedTaskId, onSelectTask, favorite, onToggleFavorite }) => {
  const analysis = run.analysis;
  const completion = run.status === 'done' ? 100 : Math.round((run.stages.filter((stage) => stage.status === 'done').length / Math.max(1, run.stages.length)) * 100);
  const relatedRuns = history.filter((item) => normalizeRepoKey(item.repo_url) === normalizeRepoKey(run.repo_url));
  const name = extractRepoDisplayName(run.repo_url);
  const openTab = (next: RepositoryTab) => onTabChange(next);

  return <section className="space-y-4">
    <header className="rounded-2xl border border-[var(--cl-border)] bg-[var(--cl-surface)] p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1"><p className="text-xs uppercase tracking-wider text-[var(--cl-text-muted)]">Repository</p><h1 className="mt-1 break-all text-2xl font-bold">{name}</h1><div className="mt-2 flex flex-wrap items-center gap-2">{analysis?.languages.map((language) => <span key={language.name} className="inline-flex items-center gap-1.5 rounded-full bg-[var(--cl-surface-soft)] px-2 py-1 text-xs"><i className="h-2 w-2 rounded-full bg-[var(--cl-accent)]"/>{language.name}</span>)}<StatusChip status={run.status}/><span className="rounded-full bg-[var(--cl-surface-soft)] px-2 py-1 text-xs">{completion}% complete</span></div></div>
        <div className="flex flex-wrap items-center gap-2"><FavoriteButton active={favorite} onClick={() => onToggleFavorite(run.repo_url)} label={favorite ? 'Unstar repository' : 'Star repository'}/><button type="button" onClick={() => onViewInWorld(run.repo_url)} className="dashboard-button">View in World <ArrowUpRight className="h-4 w-4"/></button><button type="button" onClick={() => onReanalyze(run.repo_url)} className="glow-btn inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold"><RefreshCw className="h-4 w-4"/>Re-analyze</button></div>
      </div>
      <p className="mt-3 flex items-center gap-2 text-xs text-[var(--cl-text-muted)]"><CalendarClock className="h-3.5 w-3.5"/>Last analyzed {lastAnalyzed(run)}</p>
    </header>

    <div role="tablist" aria-label={`${name} repository sections`} className="flex snap-x gap-1 overflow-x-auto border-b border-[var(--cl-border)]" onKeyDown={(event) => { if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return; event.preventDefault(); const current = REPOSITORY_TABS.findIndex((item) => item.id === tab); const step = event.key === 'ArrowRight' ? 1 : -1; const next = REPOSITORY_TABS[(current + step + REPOSITORY_TABS.length) % REPOSITORY_TABS.length]; onTabChange(next.id); document.getElementById(`repo-tab-${next.id}`)?.focus(); }}>
      {REPOSITORY_TABS.map((item) => <button key={item.id} id={`repo-tab-${item.id}`} type="button" role="tab" aria-selected={tab === item.id} tabIndex={tab === item.id ? 0 : -1} onClick={() => openTab(item.id)} className={`shrink-0 snap-start border-b-2 px-3 py-2.5 text-xs font-medium transition ${tab === item.id ? 'border-[var(--cl-accent-pink)] text-[var(--cl-text)]' : 'border-transparent text-[var(--cl-text-muted)] hover:text-[var(--cl-text)]'}`}>{item.label}</button>)}
    </div>

    <div role="tabpanel" aria-labelledby={`repo-tab-${tab}`} key={`${run.repo_url}-${tab}`}>
      {tab === 'overview' && <Overview run={run}/>}
      {tab === 'insights' && <InsightsPage repoUrl={run.repo_url} repoSummary={analysis?.purpose_summary || analysis?.structure_summary || ''}/>}
      {tab === 'health' && <HealthPage history={relatedRuns} repoUrl={run.repo_url} showRepositorySelector={false}/>}
      {tab === 'timeline' && <TimelinePage history={relatedRuns} repoUrl={run.repo_url} onOpenRun={onOpenRun} showRepositorySelector={false}/>}
      {tab === 'pr-review' && <PRReviewPage repoUrl={run.repo_url}/>}
      {tab === 'tasks' && <TasksPage tasks={run.tasks} onInspectTask={(id) => { onSelectTask(id); onTabChange('code'); }}/>}
      {tab === 'code' && <CodeViewerPage tasks={run.tasks} solutions={run.solutions} testSuites={run.test_suites} selectedTaskId={selectedTaskId} onSelectTask={onSelectTask}/>}
      {tab === 'validation' && <ReportPage report={run.report} onReportLoaded={() => undefined} allowLatestRefresh={false}/>}
      {tab === 'practice' && <PracticePage run={run} userId={userId}/>}
    </div>
  </section>;
};

const Overview: React.FC<{ run: PipelineRunStatus }> = ({ run }) => {
  const analysis = run.analysis;
  if (!analysis) return <DataCard title="Repository overview" subtitle="Repository analysis is not available for this run"><p className="p-6 text-center text-sm text-[var(--cl-text-muted)]">No analysis data has been stored for this repository yet.</p></DataCard>;
  return <div className="space-y-4">
    <DataCard title="Overview" subtitle={analysis.purpose_summary || analysis.structure_summary || 'Repository analysis summary'}><p className="whitespace-pre-wrap p-4 text-sm leading-6 text-[var(--cl-text-secondary)]">{analysis.purpose_summary || analysis.structure_summary || 'No summary was returned.'}</p></DataCard>
    <div className="grid gap-4 sm:grid-cols-3">{[{ label: 'Files', value: analysis.stats?.files }, { label: 'Lines of code', value: analysis.stats?.lines_of_code }, { label: 'Folders', value: analysis.stats?.folders }].map((metric) => <DataCard key={metric.label} title={metric.label}><p className="p-4 font-mono text-2xl">{metric.value ?? '—'}</p></DataCard>)}</div>
    <div className="grid gap-4 xl:grid-cols-2"><DataCard title="Quality checklist" subtitle="Checks returned by repository analysis">{analysis.quality_checks?.length ? <ul className="divide-y divide-[var(--cl-border)]">{analysis.quality_checks.map((check) => <li key={`${check.name}-${check.detail}`} className="flex gap-3 px-4 py-3 text-sm"><span className="w-14 shrink-0 text-xs font-semibold uppercase">{check.status}</span><span><b>{check.name}</b><span className="mt-0.5 block text-xs text-[var(--cl-text-secondary)]">{check.detail}</span></span></li>)}</ul> : <p className="p-4 text-sm text-[var(--cl-text-muted)]">No quality checklist data is available.</p>}</DataCard>
      <DataCard title="Repository stack" subtitle="Detected languages, frameworks and dependencies"><div className="space-y-3 p-4"><StackList title="Languages" items={analysis.languages.map((item) => `${item.name} (${item.percent}%)`)}/><StackList title="Frameworks" items={analysis.frameworks}/><StackList title="Dependencies" items={analysis.dependencies}/></div></DataCard></div>
    <DataCard title="Folder structure" subtitle="Paths returned by the repository analyzer">{analysis.folder_tree?.length ? <div className="max-h-[30rem] overflow-auto p-4"><FolderNodes nodes={analysis.folder_tree}/></div> : <p className="p-4 text-sm text-[var(--cl-text-muted)]">No folder tree data is available.</p>}</DataCard>
  </div>;
};

const StackList: React.FC<{ title: string; items: string[] }> = ({ title, items }) => <div><h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--cl-text-muted)]">{title}</h3>{items.length ? <p className="mt-1 text-sm text-[var(--cl-text-secondary)]">{items.join(', ')}</p> : <p className="mt-1 text-sm text-[var(--cl-text-muted)]">No data</p>}</div>;
const FolderNodes: React.FC<{ nodes: import('../types/api').FolderTreeNode[] }> = ({ nodes }) => <ul className="space-y-1 font-mono text-xs">{nodes.map((node) => <li key={node.path}><details open={node.type === 'dir'}><summary className="cursor-pointer text-[var(--cl-text-secondary)]">{node.name}</summary>{node.children?.length ? <div className="ml-4 border-l border-[var(--cl-border)] pl-3"><FolderNodes nodes={node.children}/></div> : null}</details></li>)}</ul>;
