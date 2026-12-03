import React, { useEffect, useState } from 'react';
import { BarChart3, RefreshCw } from 'lucide-react';
import { getReport } from '../api/client';
import type { Report } from '../types/api';
import { StatusBadge } from '../components/StatusBadge';

interface ReportPageProps {
  report: Report | null;
  onReportLoaded: (report: Report) => void;
}

interface ScoreGaugeProps {
  label: string;
  score: number;
  subtitle: string;
}

const ScoreGauge: React.FC<ScoreGaugeProps> = ({ label, score, subtitle }) => {
  const clamped = Math.max(0, Math.min(100, score));
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div className="flex items-center gap-5 rounded-xl border border-[#1f1a6b] bg-[#120a52] p-5">
      <div className="relative h-28 w-28 shrink-0">
        <svg className="h-28 w-28 -rotate-90" viewBox="0 0 104 104">
          <circle
            cx="52"
            cy="52"
            r={radius}
            fill="none"
            stroke="#1f1a6b"
            strokeWidth="9"
          />
          <circle
            cx="52"
            cy="52"
            r={radius}
            fill="none"
            stroke="#00ff9c"
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            style={{ transition: 'stroke-dashoffset 0.5s ease' }}
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center font-mono text-xl font-bold text-[#00ff9c]">
          {clamped.toFixed(1)}%
        </div>
      </div>

      <div>
        <h3 className="font-mono text-base font-semibold text-[#e6e8ff]">{label}</h3>
        <p className="mt-1 text-xs leading-relaxed text-[#e6e8ff]/70">{subtitle}</p>
        <div className="mt-3 h-1.5 w-40 overflow-hidden rounded-full bg-[#0a013e]">
          <div
            className="h-full rounded-full bg-[#00ff9c]"
            style={{ width: `${clamped}%` }}
          />
        </div>
      </div>
    </div>
  );
};

export const ReportPage: React.FC<ReportPageProps> = ({ report, onReportLoaded }) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadLatestReport = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getReport();
      onReportLoaded(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load report');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!report) {
      void loadLatestReport();
    }
  }, []);

  if (loading && !report) {
    return (
      <div className="rounded-xl border border-[#1f1a6b] bg-[#120a52] p-10 text-center font-mono text-sm text-[#00ff9c]">
        Loading validation report...
      </div>
    );
  }

  if (!report) {
    return (
      <div className="rounded-xl border border-[#1f1a6b] bg-[#120a52] p-10 text-center">
        <BarChart3 className="mx-auto h-10 w-10 text-[#00ff9c]/70" />
        <h2 className="mt-3 font-mono text-lg font-semibold text-[#e6e8ff]">
          Report Unavailable
        </h2>
        <p className="mt-1 text-sm text-[#ff4d5e]">{error || 'No report data found.'}</p>
      </div>
    );
  }

  const passedTasks = report.per_task_results.filter((r) => r.passed).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#1f1a6b] bg-[#120a52] p-5">
        <div>
          <h1 className="font-mono text-xl font-bold text-[#e6e8ff]">
            Final Validation Report
          </h1>
          <p className="mt-1 text-sm text-[#e6e8ff]/80">{report.summary}</p>
        </div>
        <button
          type="button"
          onClick={loadLatestReport}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg border border-[#1f1a6b] bg-[#0a013e] px-3.5 py-2 font-mono text-xs text-[#e6e8ff] transition hover:border-[#00ff9c]/60 hover:text-[#00ff9c]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Reliability & Diversity Charts */}
      <div className="grid gap-5 md:grid-cols-2">
        <ScoreGauge
          label="Reliability Score"
          score={report.reliability_score}
          subtitle="Percentage of generated unit tests passing across all validated tasks."
        />
        <ScoreGauge
          label="Diversity Score"
          score={report.diversity_score}
          subtitle="Coverage across repository modules, languages, and difficulty tiers."
        />
      </div>

      {/* Per-Task Pass Rate Bar Chart */}
      <div className="rounded-xl border border-[#1f1a6b] bg-[#120a52] p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-mono text-sm font-semibold text-[#e6e8ff]">
            Per-Task Test Pass Rate
          </h2>
          <span className="font-mono text-xs text-[#00ff9c]">
            {passedTasks}/{report.per_task_results.length} tasks passed
          </span>
        </div>
        <div className="space-y-3">
          {report.per_task_results.map((res) => {
            const pct =
              res.tests_total > 0
                ? Math.round((res.tests_passed / res.tests_total) * 100)
                : 0;
            return (
              <div key={res.task_id} className="space-y-1">
                <div className="flex justify-between font-mono text-xs">
                  <span className="text-[#e6e8ff]">{res.task_id}</span>
                  <span className={res.passed ? 'text-[#00ff9c]' : 'text-[#ff4d5e]'}>
                    {res.tests_passed}/{res.tests_total} tests ({pct}%) · {res.runtime_ms}ms
                  </span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-[#0a013e]">
                  <div
                    className={`h-full rounded-full ${
                      res.passed ? 'bg-[#00ff9c]' : 'bg-[#ff4d5e]'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Pass / Fail Results Table */}
      <div className="overflow-hidden rounded-xl border border-[#1f1a6b] bg-[#120a52]">
        <div className="border-b border-[#1f1a6b] px-5 py-3.5">
          <h2 className="font-mono text-sm font-semibold text-[#e6e8ff]">
            Sandbox Execution Matrix
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#1f1a6b] bg-[#0a013e] font-mono text-[11px] uppercase text-[#e6e8ff]/65">
              <tr>
                <th className="px-5 py-3">Task ID</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3">Tests Passed</th>
                <th className="px-5 py-3">Runtime</th>
                <th className="px-5 py-3">Diagnostics</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1f1a6b]">
              {report.per_task_results.map((row) => (
                <tr key={row.task_id} className="hover:bg-[#0a013e]/50">
                  <td className="px-5 py-3.5 font-mono font-semibold text-[#e6e8ff]">
                    {row.task_id}
                  </td>
                  <td className="px-5 py-3.5">
                    <StatusBadge
                      status={row.passed ? 'passed' : 'failed'}
                      label={row.passed ? 'PASS' : 'FAIL'}
                    />
                  </td>
                  <td className="px-5 py-3.5 font-mono text-[#e6e8ff]">
                    {row.tests_passed} / {row.tests_total}
                  </td>
                  <td className="px-5 py-3.5 font-mono text-[#e6e8ff]/80">
                    {row.runtime_ms} ms
                  </td>
                  <td className="px-5 py-3.5 font-mono">
                    {row.errors.length === 0 ? (
                      <span className="text-[#00ff9c]/85">All assertions passed</span>
                    ) : (
                      <ul className="space-y-1 text-[#ff4d5e]">
                        {row.errors.map((err, i) => (
                          <li key={i}>{err}</li>
                        ))}
                      </ul>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
