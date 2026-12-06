export type RepositoryTab = 'overview' | 'insights' | 'health' | 'timeline' | 'pr-review' | 'tasks' | 'code' | 'validation' | 'practice';

export const REPOSITORY_TABS: Array<{ id: RepositoryTab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'insights', label: 'Insights' },
  { id: 'health', label: 'Health' },
  { id: 'timeline', label: 'Timeline' },
  { id: 'pr-review', label: 'PR Review' },
  { id: 'tasks', label: 'Tasks' },
  { id: 'code', label: 'Code & Tests' },
  { id: 'validation', label: 'Validation report' },
  { id: 'practice', label: 'Practice' },
];
