import type { CodeExplanation, DifficultyResult, InsightEnvelope, InsightFeature, InsightHistory, InsightRun, PracticeAttempt, PRReview, RoadmapItem, SkillProfile } from '../types/insights';
const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) || 'http://localhost:8000';
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, { headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) }, ...init });
  if (!response.ok) throw new Error(`API ${response.status}: ${await response.text() || response.statusText}`);
  return response.json() as Promise<T>;
}
const route = (owner: string, repo: string) => `/insights/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
export const getInsights = (owner: string, repo: string) => request<InsightHistory>(route(owner, repo));
export const runInsights = (owner: string, repo: string) => request<InsightRun>(`${route(owner, repo)}/run`, { method: 'POST' });
export const getInsightFeature = (owner: string, repo: string, feature: InsightFeature) => request<InsightEnvelope>(`${route(owner, repo)}/${feature}`);
export const getInsightFiles = (owner: string, repo: string) => request<{ commit: string | null; files: string[]; status?: string; error?: string }>(`${route(owner, repo)}/files`);
export const explainInsightPath = (owner: string, repo: string, payload: { path?: string; symbol?: string; overview?: boolean; repository_summary?: string }) => request<InsightEnvelope<CodeExplanation>>(`${route(owner, repo)}/explain`, { method: 'POST', body: JSON.stringify(payload) });
export const generateInsightRoadmap = (owner: string, repo: string) => request<InsightEnvelope<{ short_term: RoadmapItem[]; long_term: RoadmapItem[]; source_findings: unknown[]; fallback?: boolean }>>(`${route(owner, repo)}/roadmap/generate`, { method: 'POST' });
export const calculateTaskDifficulty = (owner: string, repo: string, tasks: Array<{ task_id: string; title: string; problem_statement: string; requirements: string[]; acceptance_criteria: string[] }>) => request<InsightEnvelope<{ tasks: Record<string, DifficultyResult> }>>(`${route(owner, repo)}/difficulty`, { method: 'POST', body: JSON.stringify({ tasks }) });
export const reviewGithubChange = (url: string) => request<InsightEnvelope<PRReview>>('/insights/pr-review', { method: 'POST', body: JSON.stringify({ url }) });
export const getSkillProfile = (userId: string) => request<InsightEnvelope<SkillProfile>>(`/insights/practice/${encodeURIComponent(userId)}/profile`);
export const submitPractice = (userId: string, payload: { task_id: string; task_type: string; difficulty_level: string; elapsed_seconds: number; solution: unknown; tests: unknown }) => request<{ result: { passed: boolean; tests_passed: number; tests_total: number; runtime_ms: number; errors: string[] }; attempt: PracticeAttempt }>(`/insights/practice/${encodeURIComponent(userId)}/submit`, { method: 'POST', body: JSON.stringify({ user_id: userId, ...payload }) });
