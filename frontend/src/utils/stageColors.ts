export const STAGE_COLORS = {
  analysis: '#86A81B',
  tasks: '#B0D12A',
  solutions: '#D4F53C',
  tests: '#E2F96E',
  validation: '#EEFCA0',
} as const;

export const STAGE_TEXT_COLOR = '#1A1D2E' as const;
export const stageColors = STAGE_COLORS;
export const stageTextColors: Record<StageKey, typeof STAGE_TEXT_COLOR> = {
  analysis: STAGE_TEXT_COLOR,
  tasks: STAGE_TEXT_COLOR,
  solutions: STAGE_TEXT_COLOR,
  tests: STAGE_TEXT_COLOR,
  validation: STAGE_TEXT_COLOR,
};
export type StageKey = keyof typeof STAGE_COLORS;

export const STAGE_ORDER: StageKey[] = ['analysis', 'tasks', 'solutions', 'tests', 'validation'];

const STAGE_ALIASES: Record<StageKey, string[]> = {
  analysis: ['repo_analysis', 'repository analysis', 'analysis'],
  tasks: ['task_generation', 'task generation', 'tasks'],
  solutions: ['solution_generation', 'solution generation', 'solutions'],
  tests: ['test_generation', 'test generation', 'tests'],
  validation: ['validation', 'sandbox validation', 'validation & report'],
};

export function stageKeyFromName(name: string): StageKey {
  const normalized = name.trim().toLowerCase();
  return STAGE_ORDER.find((key) => STAGE_ALIASES[key].includes(normalized)) ?? 'analysis';
}

export function stageColor(name: string): string {
  return STAGE_COLORS[stageKeyFromName(name)];
}

export function stageStateStyle(name: string, status: string): { backgroundColor: string; borderColor: string; color: string; opacity?: number } {
  const color = stageColor(name);
  if (status === 'running') return { backgroundColor: color, borderColor: color, color: STAGE_TEXT_COLOR };
  if (status === 'done') return { backgroundColor: `${color}26`, borderColor: color, color };
  return { backgroundColor: 'transparent', borderColor: `${color}70`, color, opacity: 0.72 };
}
