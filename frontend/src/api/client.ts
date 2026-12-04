import type { ExperienceLevel, PipelineRunStatus, Report } from '../types/api';

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) || 'http://localhost:8000';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
    ...init,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`API ${res.status}: ${text || res.statusText}`);
  }
  return (await res.json()) as T;
}

export async function runPipeline(
  repoUrl: string,
  numTasks = 3,
  experienceLevel: ExperienceLevel = 'intermediate'
): Promise<PipelineRunStatus> {
  return request<PipelineRunStatus>('/run-pipeline', {
    method: 'POST',
    body: JSON.stringify({
      repo_url: repoUrl,
      num_tasks: numTasks,
      experience_level: experienceLevel,
    }),
  });
}

export async function getPipelineRun(runId: string): Promise<PipelineRunStatus> {
  return request<PipelineRunStatus>(`/pipeline/${encodeURIComponent(runId)}`);
}

export async function getLatestPipelineRun(): Promise<PipelineRunStatus> {
  return request<PipelineRunStatus>('/pipeline/latest');
}

export async function getReport(runId?: string): Promise<Report> {
  const query = runId ? `?run_id=${encodeURIComponent(runId)}` : '';
  return request<Report>(`/report${query}`);
}
