import React, { useEffect, useMemo, useState } from 'react';
import { Award, FileCheck2, GitBranch, ListChecks, ScrollText, ShieldAlert, TestTube2, Wrench, XCircle } from 'lucide-react';
import type { PipelineRunStatus } from '../types/api';
import { getInsights } from '../api/insights';
import type { InsightHistory } from '../types/insights';
import { diffCityRuns } from '../utils/cityPersistence';
import { countRealBuiltPlacesFromRun, normalizeRepoKey } from '../utils/worldStorage';

type Event = { id: string; kind: string; title: string; detail: string; at: string | null; run: PipelineRunStatus; milestone?: boolean };
const icon: Record<string, React.ComponentType<{ className?: string }>> = { run: GitBranch, tasks: ListChecks, solutions: FileCheck2, tests: TestTube2, failure: XCircle, validation: ShieldAlert, change: Wrench, milestone: Award, score: ScrollText };
function timeOf(run: PipelineRunStatus, stage?: string): string | null { const found = stage ? run.stages.find((s) => s.name === stage) : null; const times = run.stages.flatMap((s) => [s.finished_at, s.started_at]).filter(Boolean); return found?.finished_at || found?.started_at || times[times.length - 1] || null; }

export const TimelinePage: React.FC<{ history: PipelineRunStatus[]; repoUrl: string; onOpenRun: (run: PipelineRunStatus) => void; showRepositorySelector?: boolean }> = ({ history, repoUrl, onOpenRun, showRepositorySelector = true }) => {
  const repos = [...new Map(history.map((r) => [normalizeRepoKey(r.repo_url), r.repo_url])).values()];
  const [selectedRepo, setSelectedRepo] = useState(repoUrl);
  const [insights, setInsights] = useState<InsightHistory | null>(null);
  const [filters, setFilters] = useState<string[]>(['all']);
  const [leftId, setLeftId] = useState(''); const [rightId, setRightId] = useState('');
  useEffect(() => setSelectedRepo(repoUrl), [repoUrl]);
  useEffect(() => { let live = true; try { const parts = new URL(selectedRepo).pathname.split('/').filter(Boolean); if (parts.length >= 2) void getInsights(parts[0], parts[1].replace(/\.git$/, '')).then((x) => { if (live) setInsights(x); }).catch(() => { if (live) setInsights(null); }); } catch { setInsights(null); } return () => { live = false; }; }, [selectedRepo]);
  const runs = history.filter((r) => normalizeRepoKey(r.repo_url) === normalizeRepoKey(selectedRepo)).sort((a, b) => new Date(timeOf(a) || 0).getTime() - new Date(timeOf(b) || 0).getTime());
  useEffect(() => { if (runs.length) { setLeftId(runs[0].run_id); setRightId(runs[runs.length - 1].run_id); } }, [selectedRepo, history.length]);
  const events = useMemo(() => {
    const values: Event[] = [];
    runs.forEach((run, index) => {
      values.push({ id: `${run.run_id}-run`, kind: 'run', title: 'Repository analysis run', detail: `${run.status} · ${run.repo_url}`, at: timeOf(run, 'repo_analysis'), run, milestone: index === 0 });
      if (run.tasks.length) values.push({ id: `${run.run_id}-tasks`, kind: 'tasks', title: 'Tasks generated', detail: `${run.tasks.length} task(s)`, at: timeOf(run, 'task_generation'), run });
      if (run.solutions.length) values.push({ id: `${run.run_id}-solutions`, kind: 'solutions', title: 'Solutions generated', detail: `${run.solutions.length} solution(s)`, at: timeOf(run, 'solution_generation'), run });
      if (run.test_suites.length) values.push({ id: `${run.run_id}-tests`, kind: 'tests', title: 'Test suites generated', detail: `${run.test_suites.length} suite(s)`, at: timeOf(run, 'test_generation'), run });
      run.validation_results.forEach((result) => values.push({ id: `${run.run_id}-${result.task_id}`, kind: result.passed ? 'validation' : 'failure', title: result.passed ? 'Validation passed' : 'Validation failed', detail: `${result.task_id} · ${result.tests_passed}/${result.tests_total} tests`, at: timeOf(run, 'validation'), run, milestone: result.passed && !runs.slice(0, index).some((old) => old.validation_results.some((v) => v.passed)) }));
      const built = countRealBuiltPlacesFromRun(run);
      if (built >= 30) values.push({ id: `${run.run_id}-city`, kind: 'milestone', title: '100% city completed', detail: `${built}/30 real places built`, at: timeOf(run), run, milestone: true });
      if (index > 0) {
        const changes = diffCityRuns(runs[index - 1], run);
        if (changes.length) values.push({ id: `${run.run_id}-changes`, kind: 'change', title: 'Run snapshot changes', detail: `${changes.length} changed repository/pipeline item(s)`, at: timeOf(run), run });
        const prevScore = runs[index - 1].report?.reliability_score;
        const nextScore = run.report?.reliability_score;
        if (typeof prevScore === 'number' && typeof nextScore === 'number') {
          const a = prevScore > 1 ? prevScore : prevScore * 100; const b = nextScore > 1 ? nextScore : nextScore * 100; const delta = Math.round(b - a);
          if (Math.abs(delta) >= 10) values.push({ id: `${run.run_id}-reliability-change`, kind: 'milestone', title: delta > 0 ? 'Large reliability improvement' : 'Large reliability regression', detail: `${delta > 0 ? '+' : ''}${delta} points compared with the previous run.`, at: timeOf(run, 'validation'), run, milestone: true });
        }
      }
    });
    const before = insights?.previous; const after = insights?.latest;
    if (before && after && runs.length) {
      for (const key of ['quality', 'debt', 'security'] as const) {
        const getValue = (obj: typeof before) => (obj.features[key]?.data as Record<string, unknown> | undefined)?.[key === 'quality' ? 'quality_score' : key === 'debt' ? 'technical_debt_score' : 'severity_summary'];
        const a = getValue(before); const b = getValue(after);
        if (JSON.stringify(a) !== JSON.stringify(b)) values.push({ id: `score-${key}`, kind: 'score', title: `${key} score changed`, detail: `${JSON.stringify(a ?? 'unavailable')} → ${JSON.stringify(b ?? 'unavailable')}`, at: after.generated_at, run: runs[runs.length - 1] });
      }
    }
    return values.sort((a, b) => new Date(b.at || 0).getTime() - new Date(a.at || 0).getTime());
  }, [runs, insights]);
  const shown = filters.includes('all') ? events : events.filter((e) => filters.includes(e.kind) || (filters.includes('milestones') && e.milestone));
  const first = runs.find((r) => r.run_id === leftId); const second = runs.find((r) => r.run_id === rightId);
  const changes = first && second ? diffCityRuns(first, second) : [];
  const toggle = (value: string) => setFilters((old) => value === 'all' ? ['all'] : [...old.filter((x) => x !== 'all'), ...(old.includes(value) ? [] : [value])].filter((x) => x !== value || !old.includes(value)));
  return <section className="space-y-6"><header className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-sm text-[var(--cl-text-muted)]">Stored analysis and pipeline snapshots</p><h1 className="mt-1 text-3xl font-bold">Development timeline</h1></div>{showRepositorySelector && <select aria-label="Select repository" value={selectedRepo} onChange={(e) => setSelectedRepo(e.target.value)} className="max-w-full rounded-lg border border-[var(--cl-border)] bg-[var(--cl-surface)] px-3 py-2 text-sm"><option value={selectedRepo}>{selectedRepo || 'Select repository'}</option>{repos.filter((r) => r !== selectedRepo).map((r) => <option key={r}>{r}</option>)}</select>}</header>
    <div className="flex flex-wrap gap-2">{[['all', 'All'], ['run', 'Runs'], ['tasks', 'Tasks'], ['solutions', 'Solutions'], ['tests', 'Tests'], ['failure', 'Failures'], ['validation', 'Validations'], ['change', 'Changes'], ['score', 'Score changes'], ['milestones', 'Milestones']].map(([id, label]) => <button type="button" key={id} onClick={() => toggle(id)} className={`rounded-full border px-3 py-1 text-xs ${filters.includes(id) ? 'border-[var(--cl-accent)] bg-[var(--cl-surface-soft)]' : 'border-[var(--cl-border)] text-[var(--cl-text-muted)]'}`}>{label}</button>)}</div>
    {!runs.length ? <div className="rounded-2xl border border-[var(--cl-border)] p-10 text-center text-sm text-[var(--cl-text-secondary)]">No saved runs for this repository yet.</div> : <div className="grid gap-5 xl:grid-cols-[1.3fr_1fr]"><article className="rounded-2xl border border-[var(--cl-border)] bg-[var(--cl-surface)] p-5"><h2 className="mb-4 font-semibold">Repository events</h2>{shown.length ? <div className="space-y-0">{shown.map((event) => { const Icon = event.milestone ? Award : icon[event.kind] || GitBranch; return <div key={event.id} className="relative flex gap-3 border-l border-[var(--cl-border)] pb-5 pl-5 last:border-transparent"><span className="absolute -left-3 top-0 flex h-6 w-6 items-center justify-center rounded-full border border-[var(--cl-border)] bg-[var(--cl-surface)]"><Icon className="h-3 w-3 text-[var(--cl-accent-pink)]"/></span><div className="min-w-0 flex-1"><div className="flex flex-wrap justify-between gap-2"><h3 className="text-sm font-semibold">{event.title}</h3><time className="text-[10px] text-[var(--cl-text-muted)]">{event.at ? new Date(event.at).toLocaleString() : 'Date unavailable'}</time></div><p className="mt-1 text-xs text-[var(--cl-text-secondary)]">{event.detail}</p></div><button type="button" onClick={() => onOpenRun(event.run)} className="h-fit rounded border border-[var(--cl-border)] px-2 py-1 text-[10px]">Open town</button></div>; })}</div> : <p className="py-8 text-center text-sm text-[var(--cl-text-muted)]">No events match these filters.</p>}</article>
      <div className="space-y-4"><article className="rounded-2xl border border-[var(--cl-border)] bg-[var(--cl-surface)] p-5"><h2 className="font-semibold">Compare two runs</h2>{runs.length < 2 ? <p className="mt-3 text-sm text-[var(--cl-text-muted)]">A comparison is available after a second stored run.</p> : <><div className="mt-3 grid gap-2 sm:grid-cols-2"><select value={leftId} onChange={(e) => setLeftId(e.target.value)} className="rounded border border-[var(--cl-border)] bg-[var(--cl-surface)] p-2 text-xs">{runs.map((r) => <option key={r.run_id} value={r.run_id}>{r.run_id} · {timeOf(r) ? new Date(timeOf(r)!).toLocaleDateString() : 'date unavailable'}</option>)}</select><select value={rightId} onChange={(e) => setRightId(e.target.value)} className="rounded border border-[var(--cl-border)] bg-[var(--cl-surface)] p-2 text-xs">{runs.map((r) => <option key={r.run_id} value={r.run_id}>{r.run_id} · {timeOf(r) ? new Date(timeOf(r)!).toLocaleDateString() : 'date unavailable'}</option>)}</select></div>{first && second && <div className="mt-4"><p className="text-xs text-[var(--cl-text-muted)]">{first.tasks.length} → {second.tasks.length} tasks · {first.solutions.length} → {second.solutions.length} solutions · {first.validation_results.filter((x) => x.passed).length} → {second.validation_results.filter((x) => x.passed).length} validations passed</p><div className="mt-3 max-h-64 space-y-2 overflow-y-auto">{changes.length ? changes.map((c, i) => <div key={`${c.category}-${c.key}-${i}`} className="rounded-lg bg-[var(--cl-surface-soft)] p-2 text-xs"><span className="font-semibold capitalize">{c.kind} {c.category}:</span> {c.label}</div>) : <p className="text-xs text-[var(--cl-text-muted)]">No differences between these snapshots.</p>}</div></div>}</>}</article>
      <article className="rounded-2xl border border-[var(--cl-border)] bg-[var(--cl-surface)] p-5"><h2 className="font-semibold">Score snapshots</h2>{insights?.latest ? <div className="mt-2 space-y-2 text-xs text-[var(--cl-text-secondary)]">{[insights.previous, insights.latest].filter(Boolean).map((snap) => <div key={snap!.run_id} className="rounded bg-[var(--cl-surface-soft)] p-2">{snap!.run_id} · {new Date(snap!.generated_at).toLocaleString()} · commit {snap!.commit?.slice(0, 8) || 'unavailable'}</div>)}</div> : <p className="mt-2 text-xs text-[var(--cl-text-muted)]">No saved Insights score snapshots.</p>}</article></div></div>}</section>;
};
