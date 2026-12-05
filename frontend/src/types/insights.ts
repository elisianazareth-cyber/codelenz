export type InsightStatus = 'ok' | 'partial' | 'unavailable' | 'failed' | 'pending' | 'running';
export interface InsightEnvelope<T = unknown> { status: InsightStatus; data: T | null; error: string | null; generated_at: string; }
export interface InsightRun { repo_url: string; run_id: string; commit: string | null; status: InsightStatus; features: Record<string, InsightEnvelope>; generated_at: string; }
export interface InsightHistory { latest: InsightRun | null; previous: InsightRun | null; task_difficulty?: InsightEnvelope<{ tasks: Record<string, DifficultyResult> }> | null; }
export const INSIGHT_FEATURES = ['quality', 'debt', 'security', 'roadmap', 'explainer', 'pr_review', 'skills', 'health', 'timeline', 'architecture'] as const;
export type InsightFeature = typeof INSIGHT_FEATURES[number];
export type DifficultyLevel = 'Beginner' | 'Intermediate' | 'Advanced' | 'Expert';
export interface DifficultyResult { level: DifficultyLevel; score: number; reasons: string[]; related_files: string[]; code_lines: number; complex_functions: number; }
export interface RoadmapItem { title: string; why: string; effort: string; impact: string; dependencies: string[]; source_finding_ids: string[]; }
export interface CodeExplanation { target: string; what_it_does: string; steps: string[]; inputs_outputs: string; connections: string; beginner_summary: string; fallback?: boolean; }
export interface ReviewComment { file: string; line: number; severity: 'critical' | 'high' | 'medium' | 'low'; type: string; comment: string; source: string; cwe?: string; }
export interface PRReview { summary: string; verdict: 'approve' | 'needs changes' | 'risky'; files_reviewed: number; head_commit: string; comments: ReviewComment[]; per_file: Record<string, ReviewComment[]>; diff_truncated: boolean; read_only: true; }
export type PracticeTaskType = 'feature' | 'bug fix' | 'refactor' | 'tests' | 'performance';
export interface PracticeAttempt { attempt_id: string; task_id: string; task_type: PracticeTaskType; difficulty_level: string; language: string; passed: boolean; tests_passed: number; tests_total: number; time_taken_seconds: number; attempts: number; generated_at: string; }
export interface SkillMetric { score: number; attempts: number; passed: number; }
export interface SkillProfile { has_attempts: boolean; attempts: PracticeAttempt[]; per_task_type: Record<string, SkillMetric>; per_language: Record<string, SkillMetric>; difficulty_ceiling: string | null; strengths: string[]; weak_areas: string[]; summary: string; summary_source: 'llm' | 'mock' | null; }
