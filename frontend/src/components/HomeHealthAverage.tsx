import React, { useEffect, useState } from 'react';
import type { PipelineRunStatus } from '../types/api';
import { getInsights } from '../api/insights';
import { calculateRepositoryHealth } from '../utils/health';
import { normalizeRepoKey } from '../utils/worldStorage';
import { chartColor } from '../utils/chartPalette';

export const HomeHealthAverage: React.FC<{ history: PipelineRunStatus[] }> = ({ history }) => {
  const [value, setValue] = useState<{ score: number; count: number } | null>(null);
  const keys = [...new Set(history.map((run) => normalizeRepoKey(run.repo_url)))].sort().join('|');
  const snapshot = history.map((run) => `${run.run_id}:${run.status}:${run.report?.reliability_score ?? ''}:${run.report?.diversity_score ?? ''}`).join('|');
  useEffect(() => {
    let live = true;
    const urls = [...new Map(history.map((run) => [normalizeRepoKey(run.repo_url), run.repo_url])).values()];
    void Promise.all(urls.map(async (url) => {
      try {
        const parts = new URL(url).pathname.split('/').filter(Boolean);
        if (parts.length < 2) return null;
        const insight = await getInsights(parts[0], parts[1].replace(/\.git$/, ''));
        const run = history.find((r) => normalizeRepoKey(r.repo_url) === normalizeRepoKey(url));
        return calculateRepositoryHealth(insight, run).score;
      } catch { return null; }
    })).then((scores) => { if (!live) return; const present = scores.filter((x): x is number => x !== null); setValue(present.length ? { score: Math.round(present.reduce((a, b) => a + b, 0) / present.length), count: present.length } : null); });
    return () => { live = false; };
  }, [keys, snapshot]);
  return <div className="dashboard-panel flex items-center justify-between gap-4 px-4 py-3"><div><h2 className="text-sm font-semibold">Average health across repositories</h2><p className="mt-0.5 text-xs text-[var(--cl-text-muted)]">Only repositories with real health metrics are included.</p></div>{value ? <div className="text-right"><div className="font-mono text-2xl font-bold" style={{ color: chartColor(value.score / 100) }}>{value.score}/100</div><div className="text-[10px] text-[var(--cl-text-muted)]">{value.count} repositories</div></div> : <div className="text-right text-xs text-[var(--cl-text-muted)]">No health data yet</div>}</div>;
};
