export interface LanguageStat {
  name: string;
  percent: number;
}

export interface RepoStats {
  files: number;
  lines_of_code: number;
  folders: number;
}

export interface RepoActivity {
  default_branch?: string | null;
  stars: number;
  forks: number;
  open_issues: number;
  pushed_at?: string | null;
}

export interface QualityCheck {
  name: string;
  status: 'pass' | 'warn' | 'fail';
  detail: string;
}

export interface FolderTreeNode {
  name: string;
  path: string;
  type: 'dir' | 'file';
  children: FolderTreeNode[];
}

export interface RepoAnalysis {
  repo_url: string;
  languages: LanguageStat[];
  frameworks: string[];
  dependencies: string[];
  structure_summary: string;
  purpose_summary: string;
  stats?: RepoStats | null;
  activity?: RepoActivity | null;
  quality_checks?: QualityCheck[];
  framework_categories?: Record<string, string[]>;
  dependency_categories?: Record<string, string[]>;
  folder_tree?: FolderTreeNode[];
}

export type DifficultyLevel = 'easy' | 'medium' | 'hard';

export type ExperienceLevel = 'beginner' | 'intermediate' | 'advanced';

export type TaskPriority = 'high' | 'medium' | 'low';

export type TaskCategory =
  | 'feature'
  | 'bug_fix'
  | 'refactoring'
  | 'security'
  | 'testing'
  | 'documentation'
  | 'performance';

export interface Task {
  id: string;
  title: string;
  problem_statement: string;
  requirements: string[];
  acceptance_criteria: string[];
  difficulty: DifficultyLevel;
  language: string;
  priority: TaskPriority;
  estimated_time_minutes: number;
  learning_objectives: string[];
  dependencies: string[];
  category: TaskCategory;
}

export interface CodeFile {
  path: string;
  content: string;
}

export interface Solution {
  task_id: string;
  language: string;
  files: CodeFile[];
}

export interface TestSuite {
  task_id: string;
  framework: string;
  files: CodeFile[];
}

export interface ValidationResult {
  task_id: string;
  passed: boolean;
  tests_total: number;
  tests_passed: number;
  runtime_ms: number;
  errors: string[];
}

export interface Report {
  summary: string;
  reliability_score: number;
  diversity_score: number;
  per_task_results: ValidationResult[];
}

export type StageStatus = 'pending' | 'running' | 'done' | 'failed';

export interface StageState {
  name: string;
  label: string;
  status: StageStatus;
  started_at: string | null;
  finished_at: string | null;
  error: string | null;
}

export interface PipelineRunStatus {
  run_id: string;
  repo_url: string;
  experience_level?: ExperienceLevel;
  status: StageStatus;
  stages: StageState[];
  analysis: RepoAnalysis | null;
  tasks: Task[];
  solutions: Solution[];
  test_suites: TestSuite[];
  validation_results: ValidationResult[];
  report: Report | null;
}
