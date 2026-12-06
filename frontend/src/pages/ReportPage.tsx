import React, { useEffect, useId, useState } from 'react';
import { BarChart3, Download, RefreshCw } from 'lucide-react';
import { getReport } from '../api/client';
import {
  SegmentedBar,
  VerticalTrendBarChart,
} from '../components/BarCharts';
import { chartColor, chartScale } from '../utils/chartPalette';
import type { Report } from '../types/api';
import { StatusBadge } from '../components/StatusBadge';
import { downloadValidationReportPdf } from '../utils/reportPdf';

interface ReportPageProps {
  report: Report | null;
  onReportLoaded: (report: Report) => void;
  allowLatestRefresh?: boolean;
}

interface ScoreGaugeProps {
  label: string;
  score: number;
  subtitle: string;
  variant?: 'blue' | 'orchid';
}

const ScoreGauge: React.FC<ScoreGaugeProps> = ({
  label,
  score,
  subtitle,
}) => {
  const gradId = useId().replace(/:/g, '');
  const clamped = Math.max(0, Math.min(100, score));
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  const scale = chartScale(10);
  const gradientStops = { start: scale[0], mid: scale[4], end: scale[9] };
  const barGradient = `linear-gradient(90deg, ${gradientStops.start} 0%, ${gradientStops.mid} 55%, ${gradientStops.end} 100%)`;

  return (
    <div className="cl-card flex items-center gap-5 rounded-xl p-5">
      <div className="relative h-28 w-28 shrink-0">
        <svg className="h-28 w-28 -rotate-90" viewBox="0 0 104 104">
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="104" y2="104" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor={gradientStops.start} />
              <stop offset="55%" stopColor={gradientStops.mid} />
              <stop offset="100%" stopColor={gradientStops.end} />
            </linearGradient>
          </defs>
          <circle
            cx="52"
            cy="52"
            r={radius}
            fill="none"
            stroke="var(--cl-track)"
            strokeWidth="9"
          />
          <circle
            cx="52"
            cy="52"
            r={radius}
            fill="none"
            stroke={`url(#${gradId})`}
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            style={{ transition: 'stroke-dashoffset 0.5s ease' }}
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center font-mono text-xl font-bold text-[var(--cl-text)]">
          {clamped.toFixed(1)}%
        </div>
      </div>

      <div>
        <h3 className="font-mono text-base font-semibold text-[var(--cl-text)]">{label}</h3>
        <p className="mt-1 text-xs leading-relaxed text-[var(--cl-text-secondary)]">{subtitle}</p>
        <div
          className="mt-3 h-2 w-40 overflow-hidden rounded-full"
          style={{ backgroundColor: 'var(--cl-track)' }}
        >
          <div
            className="h-full rounded-full transition-all duration-500"
            style={{ width: `${clamped}%`, background: barGradient }}
          />
        </div>
      </div>
    </div>
  );
};

export const ReportPage: React.FC<ReportPageProps> = ({ report, onReportLoaded, allowLatestRefresh = true }) => {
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
    if (!report && allowLatestRefresh) {
      void loadLatestReport();
    }
  }, []);

  if (loading && !report) {
    return (
      <div className="cl-card rounded-xl p-10 text-center font-mono text-sm text-[var(--cl-accent)]">
        Loading validation report...
      </div>
    );
  }

  if (!report) {
    return (
      <div className="cl-card rounded-xl p-10 text-center">
        <BarChart3 className="mx-auto h-10 w-10 text-[var(--cl-accent-pink)]" />
        <h2 className="mt-3 font-mono text-lg font-semibold text-[var(--cl-text)]">
          Report Unavailable
        </h2>
        <p className="mt-1 text-sm text-[var(--cl-danger)]">{error || 'No report data found.'}</p>
      </div>
    );
  }

  const passedTasks = report.per_task_results.filter((r) => r.passed).length;

  return (
    <div className="space-y-6">
      <div className="cl-card flex flex-wrap items-center justify-between gap-4 rounded-xl p-5">
        <div>
          <h1 className="font-mono text-xl font-bold text-[var(--cl-text)]">
            Final Validation Report
          </h1>
          <p className="mt-1 text-sm text-[var(--cl-text-secondary)]">{report.summary}</p>
        </div>
        <div className="flex items-center gap-2">{<button type="button" onClick={() => downloadValidationReportPdf(report)} className="inline-flex items-center gap-2 rounded-lg border border-[var(--cl-border)] bg-[var(--cl-surface-soft)] px-3.5 py-2 font-mono text-xs text-[var(--cl-text)] transition hover:border-[var(--cl-border-strong)]"><Download className="h-3.5 w-3.5"/><span>Download PDF</span></button>}{allowLatestRefresh && <button
          type="button"
          onClick={loadLatestReport}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg border border-[var(--cl-border)] bg-[var(--cl-surface-soft)] px-3.5 py-2 font-mono text-xs text-[var(--cl-text)] transition hover:border-[var(--cl-border-strong)]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>}</div>
      </div>

      {/* Reliability & Diversity Charts */}
      <div className="grid gap-5 md:grid-cols-2">
        <ScoreGauge
          label="Reliability Score"
          score={report.reliability_score}
          variant="blue"
          subtitle="Percentage of generated unit tests passing across all validated tasks."
        />
        <ScoreGauge
          label="Diversity Score"
          score={report.diversity_score}
          variant="orchid"
          subtitle="Coverage across repository modules, languages, and difficulty tiers."
        />
      </div>

      {/* Per-Task Bar Charts (Trendline Vertical Bars + Segmented Block Bars) */}
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="cl-card rounded-xl p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-mono text-sm font-semibold text-[var(--cl-text)]">
              Pass Rate Trend Overview
            </h2>
            <span className="font-mono text-xs text-[var(--cl-accent)]">
              {passedTasks}/{report.per_task_results.length} passed
            </span>
          </div>
          <VerticalTrendBarChart
            items={report.per_task_results.map((res) => ({
              label: res.task_id,
              value:
                res.tests_total > 0
                  ? Math.round((res.tests_passed / res.tests_total) * 100)
                  : 0,
              color: chartColor(res.tests_total ? res.tests_passed / res.tests_total : 0),
              meta: `${res.tests_passed}/${res.tests_total} · ${res.runtime_ms}ms`,
            }))}
          />
        </div>

        <div className="cl-card rounded-xl p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-mono text-sm font-semibold text-[var(--cl-text)]">
              Per-Task Test Pass Rate
            </h2>
            <span className="font-mono text-xs text-[var(--cl-accent)]">
              10-segment breakdown
            </span>
          </div>
          <div className="space-y-3.5">
            {report.per_task_results.map((res) => {
              const pct =
                res.tests_total > 0
                  ? Math.round((res.tests_passed / res.tests_total) * 100)
                  : 0;
              const segColor = chartColor(pct / 100);
              return (
                <div key={res.task_id} className="space-y-1.5">
                  <div className="flex justify-between font-mono text-xs">
                    <span className="font-semibold text-[var(--cl-text)]">{res.task_id}</span>
                    <span
                      className={
                        res.passed
                          ? 'text-[var(--cl-accent)]'
                          : 'text-[var(--cl-danger)]'
                      }
                    >
                      {res.tests_passed}/{res.tests_total} tests ({pct}%) · {res.runtime_ms}ms
                    </span>
                  </div>
                  <SegmentedBar
                    percent={pct}
                    color={segColor}
                    segments={10}
                    heightClass="h-3.5"
                  />
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Pass / Fail Results Table */}
      <div className="cl-card overflow-hidden rounded-xl">
        <div className="border-b border-[var(--cl-border)] px-5 py-3.5">
          <h2 className="font-mono text-sm font-semibold text-[var(--cl-text)]">
            Sandbox Execution Matrix
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--cl-border)] bg-[var(--cl-surface-soft)] font-mono text-[11px] uppercase text-[var(--cl-text-muted)]">
              <tr>
                <th className="px-5 py-3">Task ID</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3">Tests Passed</th>
                <th className="px-5 py-3">Runtime</th>
                <th className="px-5 py-3">Diagnostics</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--cl-border)]">
              {report.per_task_results.map((row) => (
                <tr key={row.task_id} className="hover:bg-[var(--cl-surface-soft)]">
                  <td className="px-5 py-3.5 font-mono font-semibold text-[var(--cl-text)]">
                    {row.task_id}
                  </td>
                  <td className="px-5 py-3.5">
                    <StatusBadge
                      status={row.passed ? 'passed' : 'failed'}
                      label={row.passed ? 'PASS' : 'FAIL'}
                    />
                  </td>
                  <td className="px-5 py-3.5 font-mono text-[var(--cl-text)]">
                    {row.tests_passed} / {row.tests_total}
                  </td>
                  <td className="px-5 py-3.5 font-mono text-[var(--cl-text-secondary)]">
                    {row.runtime_ms} ms
                  </td>
                  <td className="px-5 py-3.5 font-mono">
                    {row.errors.length === 0 ? (
                      <span className="text-[var(--cl-accent)]">All assertions passed</span>
                    ) : (
                      <ul className="space-y-1 text-[var(--cl-danger)]">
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
