import type { PipelineRunStatus } from '../types/api';
import type { InsightHistory } from '../types/insights';

export interface HealthMetric { key: string; label: string; value: number; weight: number; note: string; }
export interface RepositoryHealth { score: number | null; metrics: HealthMetric[]; missing: string[]; generatedTestPassRate: number | null; coveragePercent: number | null; outdatedDependencies: number | null; vulnerableDependencies: number | null; security: Record<string, number>; issues: Array<{ severity: string; title: string; detail: string }>; }

export function calculateRepositoryHealth(history: InsightHistory | null, run?: PipelineRunStatus): RepositoryHealth {
  const feature = history?.latest?.features || {};
  const quality = feature.quality?.data as { quality_score?: number; findings?: Array<{ file: string; type: string; severity?: string; line_start?: number }> } | undefined;
  const debt = feature.debt?.data as { technical_debt_score?: number; outdated_dependencies?: unknown[]; dependency_lookup_errors?: string[]; refactor_list?: Array<{ file: string; reason: string; effort?: string }> } | undefined;
  const securityData = feature.security?.data as { severity_summary?: Record<string, number>; findings?: Array<{ severity: string; type: string; file: string; line?: number }> } | undefined;
  const healthFeature = feature.health?.data as { coverage_percent?: number | null } | undefined;
  const report = run?.report;
  const rate = report?.per_task_results.length ? 100 * report.per_task_results.filter((r) => r.passed).length / report.per_task_results.length : null;
  const coverage = typeof healthFeature?.coverage_percent === 'number' ? healthFeature.coverage_percent : null;
  const testMetric = coverage ?? rate;
  const security = securityData?.severity_summary || {};
  const metrics: HealthMetric[] = [];
  if (typeof quality?.quality_score === 'number') metrics.push({ key: 'quality', label: 'Code quality', value: quality.quality_score, weight: 25, note: 'Static analysis quality score.' });
  if (typeof debt?.technical_debt_score === 'number') metrics.push({ key: 'debt', label: 'Debt health', value: 100 - debt.technical_debt_score, weight: 15, note: `Inverted technical debt score (${debt.technical_debt_score} is worse).` });
  if (securityData?.severity_summary) { const risk = (security.critical || 0) * 30 + (security.high || 0) * 15 + (security.medium || 0) * 5 + (security.low || 0); metrics.push({ key: 'security', label: 'Security', value: Math.max(0, 100 - risk), weight: 20, note: '100 minus 30×critical, 15×high, 5×medium, and 1×low findings.' }); }
  const outdated = debt?.dependency_lookup_errors?.length ? null : debt?.outdated_dependencies?.length ?? null;
  const vulnerable = (securityData as { vulnerable_dependencies?: unknown[] } | undefined)?.vulnerable_dependencies?.length ?? null;
  if (outdated !== null) metrics.push({ key: 'dependencies', label: 'Dependency health', value: Math.max(0, 100 - outdated * 5 - (vulnerable ?? 0) * 20), weight: 10, note: `${outdated} outdated pin(s)${vulnerable === null ? '; vulnerability scan unavailable' : ` and ${vulnerable} vulnerable package(s)`}.` });
  if (typeof report?.reliability_score === 'number') metrics.push({ key: 'reliability', label: 'Reliability', value: normalizeScore(report.reliability_score), weight: 10, note: 'Pipeline report reliability.' });
  if (typeof report?.diversity_score === 'number') metrics.push({ key: 'diversity', label: 'Diversity', value: normalizeScore(report.diversity_score), weight: 10, note: 'Pipeline report diversity.' });
  if (testMetric !== null) metrics.push({ key: 'tests', label: coverage !== null ? 'Repository test coverage' : 'Generated test pass rate', value: Math.max(0, Math.min(100, testMetric)), weight: 10, note: coverage !== null ? 'Read from a repository coverage report.' : 'Passed generated validation tests / total generated validation tests.' });
  const totalWeight = metrics.reduce((sum, m) => sum + m.weight, 0);
  const score = totalWeight ? Math.round(metrics.reduce((sum, m) => sum + m.value * m.weight, 0) / totalWeight) : null;
  const all = [...(securityData?.findings || []).map((f) => ({ severity: f.severity, title: f.type, detail: `${f.file}:${f.line ?? 0}` })), ...(quality?.findings || []).map((f) => ({ severity: f.severity || 'low', title: f.type, detail: `${f.file}:${f.line_start ?? 0}` })), ...(debt?.refactor_list || []).map((f) => ({ severity: f.effort === 'large' ? 'high' : 'medium', title: 'Refactor candidate', detail: `${f.file}: ${f.reason}` }))];
  const order: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };
  const missing = ['Code quality', 'Technical debt', 'Security', 'Dependency status', 'Pipeline reliability/diversity', 'Coverage or generated test pass rate'].filter((label) => !metrics.some((m) => label === m.label || (label === 'Pipeline reliability/diversity' && ['reliability', 'diversity'].some((k) => metrics.some((x) => x.key === k)))));
  return { score, metrics, missing, generatedTestPassRate: coverage === null ? rate : null, coveragePercent: coverage, outdatedDependencies: outdated, vulnerableDependencies: vulnerable, security, issues: all.sort((a, b) => (order[a.severity] ?? 4) - (order[b.severity] ?? 4)).slice(0, 20) };
}

function normalizeScore(value: number): number { const v = value > 1 ? value : value * 100; return Math.max(0, Math.min(100, v)); }
