import type {
  FolderTreeNode,
  PipelineRunStatus,
  QualityCheck,
  RepoAnalysis,
  RepoStats,
  Solution,
  StageStatus,
  Task,
  TestSuite,
  ValidationResult,
} from '../../types/api';
import { stableCityPlotIndex } from '../../utils/cityPersistence';
import { STAGE_COLORS } from '../../utils/stageColors';

export type PlaceStage =
  | 'analysis'
  | 'tasks'
  | 'solutions'
  | 'tests'
  | 'validation';

export type PlaceKind =
  | 'house'
  | 'park'
  | 'garden'
  | 'market'
  | 'library'
  | 'museum'
  | 'office'
  | 'workshop'
  | 'tower'
  | 'observatory'
  | 'harbour'
  | 'lighthouse'
  | 'school'
  | 'lab'
  | 'stadium'
  | 'monument'
  | 'inspection-hall';

export type PlaceStatus =
  | 'built'
  | 'constructing'
  | 'demolishing'
  | 'stalled'
  | 'not-constructed'
  | 'passed'
  | 'failed';

function stablePlot(repoUrl: string, stage: PlaceStage, key: string, plots: CityPlot30[], fallback: number): CityPlot30 {
  return plots[stableCityPlotIndex(repoUrl, stage, key, plots.length, fallback)] ?? plots[fallback % plots.length];
}

function languageColor(name: string): string {
  const key = name.toLowerCase();
  if (key.includes('python')) return '#FACC15';
  if (key.includes('javascript')) return '#FB923C';
  if (key === 'css' || key.includes('sass')) return '#F43F5E';
  if (key === 'html') return '#FB923C';
  if (key.includes('shell') || key.includes('bash')) return '#A855F7';
  if (key.includes('typescript')) return '#3B82F6';
  return '#35ACBE';
}

function difficultyPalette(difficulty: Task['difficulty'], level?: string): PlacePalette {
  const levelColors: Record<string, string> = { Beginner: '#4ade80', Intermediate: '#FACC15', Advanced: '#FB923C', Expert: '#F43F5E' };
  const accent = (level && levelColors[level]) || (difficulty === 'hard' ? '#F43F5E' : difficulty === 'medium' ? '#FACC15' : '#4ade80');
  return { primary: accent, roof: accent, trim: '#F9FAFB', accent };
}

export interface CityPlot30 {
  id: string;
  district: PlaceStage;
  x: number;
  z: number;
  rotationY: number;
}

export interface PlacePalette {
  primary: string;
  roof: string;
  trim: string;
  accent: string;
}

export interface TerrainTheme {
  label: string;
  dominantLanguage: string;
  grassTop: string;
  grassRim: string;
  rockTop: string;
  rockMid: string;
  rockDeep: string;
  water: string;
  waterHighlight: string;
}

export interface DistrictSummary {
  stage: PlaceStage;
  stageNumber: 1 | 2 | 3 | 4 | 5;
  label: string;
  accent: string;
  center: [number, number];
  size: [number, number];
  built: number;
  notConstructed: number;
  validationFailed: number;
  stageStatus: StageStatus;
}

export type CityPlacePayload =
  | {
      kind: 'analysis-languages';
      analysis: RepoAnalysis;
      languageName?: string;
      languagePercent?: number;
    }
  | {
      kind: 'analysis-frameworks';
      analysis: RepoAnalysis;
    }
  | {
      kind: 'analysis-dependencies';
      analysis: RepoAnalysis;
    }
  | {
      kind: 'analysis-structure';
      analysis: RepoAnalysis;
      folderTree: FolderTreeNode[];
    }
  | {
      kind: 'analysis-quality';
      analysis: RepoAnalysis;
      checks: QualityCheck[];
      stats?: RepoStats | null;
    }
  | {
      kind: 'analysis-purpose';
      analysis: RepoAnalysis;
    }
  | {
      kind: 'task';
      task: Task;
      extraTasks: Task[];
    }
  | {
      kind: 'solution';
      solution: Solution;
      task?: Task;
      extraSolutions: Solution[];
    }
  | {
      kind: 'test';
      testSuite: TestSuite;
      task?: Task;
      extraTestSuites: TestSuite[];
    }
  | {
      kind: 'validation';
      result: ValidationResult;
      task?: Task;
      extraResults: ValidationResult[];
    }
  | {
      kind: 'not-constructed';
      stageLabel: string;
      taskTitle?: string;
      reason: string;
      detail?: string;
    };

export interface CityPlace {
  id: string;
  stage: PlaceStage;
  stageNumber: 1 | 2 | 3 | 4 | 5;
  title: string;
  subtitle: string;
  placeKind: PlaceKind;
  palette: PlacePalette;
  plot: CityPlot30;
  status: PlaceStatus;
  linkedTaskId?: string;
  badgeText?: string;
  footprintScale?: number;
  heightScale?: number;
  payload: CityPlacePayload;
}

export interface BuiltCitySummary {
  places: CityPlace[];
  districtSummaries: DistrictSummary[];
  builtCount: number;
  notConstructedCount: number;
  maxPlaces: 30;
  progressPct: number;
  isFullCity: boolean;
  classification: 'City' | 'Town';
  terrain: TerrainTheme;
  repoName: string;
  seed: number;
}

export interface IslandMeta {
  id: 'main' | 'report' | 'park';
  label: string;
  center: [number, number, number];
  cameraPos: [number, number, number];
}

export const ISLAND_CENTERS: Record<'main' | 'report' | 'park', IslandMeta> = {
  main: {
    id: 'main',
    label: 'City Core',
    center: [0, 0, 0],
    cameraPos: [34, 28, 34],
  },
  report: {
    id: 'report',
    label: 'Report Hall',
    center: [28.0, 0, 0],
    cameraPos: [42, 18, 18],
  },
  park: {
    id: 'park',
    label: 'Celebration Park',
    center: [-28.0, 0, 0],
    cameraPos: [-42, 18, 18],
  },
};

export interface DistrictSpec {
  stage: PlaceStage;
  stageNumber: 1 | 2 | 3 | 4 | 5;
  label: string;
  accent: string;
  center: [number, number];
  size: [number, number];
  rotationY: number;
}

export const DISTRICT_BUILDING_TYPE: Record<PlaceStage, PlaceKind> = {
  analysis: 'observatory',
  tasks: 'house',
  solutions: 'office',
  tests: 'lab',
  validation: 'inspection-hall',
};

export function districtBuildingType(stage: PlaceStage): PlaceKind {
  return DISTRICT_BUILDING_TYPE[stage];
}

export function assignDistrictBuildings<T>(stage: PlaceStage, items: readonly T[]): Array<{ item: T; placeKind: PlaceKind }> {
  const placeKind = districtBuildingType(stage);
  return items.map((item) => ({ item, placeKind }));
}

export const DISTRICT_SPECS: DistrictSpec[] = [
  {
    stage: 'analysis',
    stageNumber: 1,
    label: '1. Analysis',
    accent: STAGE_COLORS.analysis,
    center: [-10.0, -7.2],
    size: [8.4, 7.2],
    rotationY: 0,
  },
  {
    stage: 'tasks',
    stageNumber: 2,
    label: '2. Tasks',
    accent: STAGE_COLORS.tasks,
    center: [0.0, -7.2],
    size: [8.4, 7.2],
    rotationY: 0,
  },
  {
    stage: 'solutions',
    stageNumber: 3,
    label: '3. Solutions',
    accent: STAGE_COLORS.solutions,
    center: [10.0, -7.2],
    size: [8.4, 7.2],
    rotationY: 0,
  },
  {
    stage: 'tests',
    stageNumber: 4,
    label: '4. Tests',
    accent: STAGE_COLORS.tests,
    center: [-7.0, 6.8],
    size: [8.6, 7.2],
    rotationY: Math.PI,
  },
  {
    stage: 'validation',
    stageNumber: 5,
    label: '5. Validation',
    accent: STAGE_COLORS.validation,
    center: [7.0, 6.8],
    size: [8.6, 7.2],
    rotationY: Math.PI,
  },
];

function createDistrictPlots(spec: DistrictSpec): CityPlot30[] {
  const [cx, cz] = spec.center;
  const cols = [-2.5, 0, 2.5];
  const rows = [-1.5, 1.5];
  const plots: CityPlot30[] = [];
  let idx = 0;
  for (const rz of rows) {
    for (const rx of cols) {
      idx += 1;
      plots.push({
        id: `${spec.stage}-${idx}`,
        district: spec.stage,
        x: cx + rx,
        z: cz + rz,
        rotationY: spec.rotationY,
      });
    }
  }
  return plots;
}

export const DISTRICT_PLOTS: Record<PlaceStage, CityPlot30[]> = {
  analysis: createDistrictPlots(DISTRICT_SPECS[0]),
  tasks: createDistrictPlots(DISTRICT_SPECS[1]),
  solutions: createDistrictPlots(DISTRICT_SPECS[2]),
  tests: createDistrictPlots(DISTRICT_SPECS[3]),
  validation: createDistrictPlots(DISTRICT_SPECS[4]),
};

export const CITY_PLOTS_30: CityPlot30[] = [
  ...DISTRICT_PLOTS.analysis,
  ...DISTRICT_PLOTS.tasks,
  ...DISTRICT_PLOTS.solutions,
  ...DISTRICT_PLOTS.tests,
  ...DISTRICT_PLOTS.validation,
];

export interface TreeSpot {
  x: number;
  z: number;
  scale: number;
  variant: 0 | 1 | 2;
}

/**
 * Low-poly pine trees placed strictly on outer rims and the central-south boulevard park.
 */
export const PINE_TREES: TreeSpot[] = [
  { x: -15.4, z: -13.3, scale: 1.08, variant: 0 },
  { x: -15.6, z: -10.8, scale: 0.9, variant: 1 },
  { x: 15.4, z: -13.3, scale: 1.1, variant: 2 },
  { x: 15.6, z: -10.8, scale: 0.86, variant: 0 },
  { x: -15.4, z: 13.3, scale: 1.05, variant: 1 },
  { x: -13.2, z: 13.4, scale: 0.9, variant: 2 },
  { x: 15.4, z: 13.3, scale: 1.08, variant: 0 },
  { x: 13.2, z: 13.4, scale: 0.92, variant: 1 },
  // Central south park divider between Tests & Validation districts
  { x: -1.1, z: 6.2, scale: 1.0, variant: 0 },
  { x: 1.1, z: 6.2, scale: 0.95, variant: 2 },
  { x: 0.0, z: 9.0, scale: 1.06, variant: 1 },
  { x: -1.2, z: 11.4, scale: 0.88, variant: 0 },
  { x: 1.2, z: 11.4, scale: 0.92, variant: 2 },
];

export function hashString(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function extractRepoName(repoUrl: string): string {
  try {
    const u = new URL(repoUrl);
    return u.pathname.replace(/^\/+|\/+$/g, '').replace(/\.git$/, '') || repoUrl;
  } catch {
    return repoUrl || 'Repository';
  }
}

export function getTerrainTheme(analysis: RepoAnalysis | null): TerrainTheme {
  const sorted = [...(analysis?.languages ?? [])].sort((a, b) => b.percent - a.percent);
  const dominant = sorted[0]?.name ?? 'Default';
  const key = dominant.toLowerCase();

  if (key.includes('python')) {
    return {
      label: 'Emerald Meadow',
      dominantLanguage: dominant,
      grassTop: '#4ade80',
      grassRim: '#22c55e',
      rockTop: '#7b5843',
      rockMid: '#5a4032',
      rockDeep: '#432e24',
      water: '#35ACBE',
      waterHighlight: '#7DE2DF',
    };
  }
  if (key.includes('typescript') || key.includes('javascript')) {
    return {
      label: 'Coastal Teal Oasis',
      dominantLanguage: dominant,
      grassTop: '#34d399',
      grassRim: '#059669',
      rockTop: '#64748b',
      rockMid: '#475569',
      rockDeep: '#334155',
      water: '#35ACBE',
      waterHighlight: '#7DE2DF',
    };
  }
  if (key.includes('rust') || key.includes('go') || key.includes('c++') || key.includes('java')) {
    return {
      label: 'Highland Canyon',
      dominantLanguage: dominant,
      grassTop: '#84cc16',
      grassRim: '#65a30d',
      rockTop: '#925e43',
      rockMid: '#70442f',
      rockDeep: '#4f2f20',
      water: '#35ACBE',
      waterHighlight: '#7DE2DF',
    };
  }
  return {
    label: 'Laguna Archipelago',
    dominantLanguage: dominant,
    grassTop: '#2dd4bf',
    grassRim: '#0d9488',
    rockTop: '#7b5843',
    rockMid: '#5a4032',
    rockDeep: '#432e24',
    water: '#35ACBE',
    waterHighlight: '#7DE2DF',
  };
}

const VIBRANT_PALETTES: PlacePalette[] = [
  { primary: '#F9FAFB', roof: '#4ade80', trim: '#bbf7d0', accent: '#35ACBE' },
  { primary: '#fde68a', roof: '#f97316', trim: '#F9FAFB', accent: '#fbbf24' },
  { primary: '#fbcfe8', roof: '#ec4899', trim: '#F9FAFB', accent: '#fbbf24' },
  { primary: '#bae6fd', roof: '#3b82f6', trim: '#7DE2DF', accent: '#35ACBE' },
  { primary: '#ff6b7a', roof: '#1A1D2E', trim: '#fecdd3', accent: '#fbbf24' },
  { primary: '#ddd6fe', roof: '#7c3aed', trim: '#F9FAFB', accent: '#7DE2DF' },
  { primary: '#fed7aa', roof: '#ea580c', trim: '#fff7ed', accent: '#35ACBE' },
  { primary: '#ccfbf1', roof: '#0d9488', trim: '#7DE2DF', accent: '#fbbf24' },
];

function pickPlaceKind(stage: PlaceStage, preferred: PlaceKind[], seed: number): PlaceKind {
  void preferred;
  void seed;
  return districtBuildingType(stage);
}

function getDistrictPlotsForRepo(stage: PlaceStage, seed: number): CityPlot30[] {
  const plots = [...DISTRICT_PLOTS[stage]];
  const rand = mulberry32(seed ^ hashString(stage));
  for (let i = plots.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [plots[i], plots[j]] = [plots[j], plots[i]];
  }
  return plots;
}

function findStageStatus(run: PipelineRunStatus, index: number, aliases: string[]): {
  status: StageStatus;
  error: string | null;
} {
  const matched =
    run.stages.find((s) => aliases.includes(s.name)) ?? run.stages[index];
  return {
    status: matched?.status ?? 'pending',
    error: matched?.error ?? null,
  };
}

/**
 * Build the 5-district deterministic city (30 plots = 5 districts x 6 plots) from real pipeline data.
 * - Real items populate plots inside their matching district.
 * - Never invents fake buildings; unbuilt/failed downstream generations appear as "not-constructed" foundations.
 * - >6 items in a stage group inside the 6th place's inspector payload.
 */
export function buildCityFromRun(run: PipelineRunStatus | null, difficultyLevels: Record<string, { level: string }> = {}): BuiltCitySummary {
  const repoUrl = run?.repo_url ?? '';
  const repoName = repoUrl ? extractRepoName(repoUrl) : 'CodeLenz';
  const seed = hashString(repoUrl || 'codelenz-default');
  const terrain = getTerrainTheme(run?.analysis ?? null);

  if (!run) {
    return {
      places: [],
      districtSummaries: DISTRICT_SPECS.map((d) => ({
        stage: d.stage,
        stageNumber: d.stageNumber,
        label: d.label,
        accent: d.accent,
        center: d.center,
        size: d.size,
        built: 0,
        notConstructed: 0,
        validationFailed: 0,
        stageStatus: 'pending',
      })),
      builtCount: 0,
      notConstructedCount: 0,
      maxPlaces: 30,
      progressPct: 0,
      isFullCity: false,
      classification: 'Town',
      terrain,
      repoName,
      seed,
    };
  }

  const s1State = findStageStatus(run, 0, ['repo_analysis', 'analysis']);
  const s2State = findStageStatus(run, 1, ['task_generation', 'tasks']);
  const s3State = findStageStatus(run, 2, ['solution_generation', 'solutions']);
  const s4State = findStageStatus(run, 3, ['test_generation', 'tests']);
  const s5State = findStageStatus(run, 4, ['validation']);

  const analysisPlots = getDistrictPlotsForRepo('analysis', seed);
  const taskPlots = getDistrictPlotsForRepo('tasks', seed);
  const solPlots = getDistrictPlotsForRepo('solutions', seed);
  const testPlots = getDistrictPlotsForRepo('tests', seed);
  const valPlots = getDistrictPlotsForRepo('validation', seed);

  const places: CityPlace[] = [];

  // ---------------- DISTRICT 1: Repository Analysis (up to 6 places) ----------------
  const analysis = run.analysis;
  if (analysis) {
    let idx = 0;
    const topLanguages = [...analysis.languages].sort((a, b) => b.percent - a.percent).slice(0, 2);
    topLanguages.forEach((language) => {
      const s = hashString(`${repoUrl}:s1:language:${language.name}`);
      const plotIndex = idx++;
      const color = languageColor(language.name);
      places.push({
        id: `s1-language-${language.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        stage: 'analysis',
        stageNumber: 1,
        title: `${language.name} Observatory`,
        subtitle: `${language.percent.toFixed(1)}% of detected code`,
        placeKind: pickPlaceKind('analysis', ['observatory', 'library', 'museum'], s),
        palette: { primary: color, roof: color, trim: '#F9FAFB', accent: color },
        plot: stablePlot(repoUrl, 'analysis', `language:${language.name}`, analysisPlots, plotIndex),
        status: s1State.status === 'running' ? 'constructing' : 'built',
        footprintScale: 0.65 + (language.percent / 100) * 0.9,
        heightScale: 0.45 + (language.percent / 100) * 1.8,
        payload: { kind: 'analysis-languages', analysis, languageName: language.name, languagePercent: language.percent },
      });
    });
    if (analysis.frameworks.length > 0) {
      const s = hashString(`${repoUrl}:s1:frameworks`);
      places.push({
        id: 's1-frameworks',
        stage: 'analysis',
        stageNumber: 1,
        title: 'Frameworks Plaza',
        subtitle: analysis.frameworks.slice(0, 2).join(', '),
        placeKind: pickPlaceKind('analysis', ['market', 'museum', 'stadium'], s),
        palette: VIBRANT_PALETTES[s % VIBRANT_PALETTES.length],
        plot: stablePlot(repoUrl, 'analysis', 'frameworks', analysisPlots, idx++),
        status: s1State.status === 'running' ? 'constructing' : 'built',
        payload: { kind: 'analysis-frameworks', analysis },
      });
    }
    if (analysis.dependencies.length > 0) {
      const s = hashString(`${repoUrl}:s1:deps`);
      places.push({
        id: 's1-dependencies',
        stage: 'analysis',
        stageNumber: 1,
        title: 'Dependencies Harbour',
        subtitle: `${analysis.dependencies.length} package(s)`,
        placeKind: pickPlaceKind('analysis', ['harbour', 'market'], s),
        palette: VIBRANT_PALETTES[s % VIBRANT_PALETTES.length],
        plot: stablePlot(repoUrl, 'analysis', 'dependencies', analysisPlots, idx++),
        status: s1State.status === 'running' ? 'constructing' : 'built',
        payload: { kind: 'analysis-dependencies', analysis },
      });
    }
    if (analysis.structure_summary.trim() || (analysis.folder_tree?.length ?? 0) > 0) {
      const s = hashString(`${repoUrl}:s1:structure`);
      places.push({
        id: 's1-structure',
        stage: 'analysis',
        stageNumber: 1,
        title: 'Architecture Park',
        subtitle: `${analysis.stats?.folders ?? analysis.folder_tree?.length ?? 0} folders mapped`,
        placeKind: pickPlaceKind('analysis', ['park', 'garden'], s),
        palette: VIBRANT_PALETTES[s % VIBRANT_PALETTES.length],
        plot: stablePlot(repoUrl, 'analysis', 'structure', analysisPlots, idx++),
        status: s1State.status === 'running' ? 'constructing' : 'built',
        payload: {
          kind: 'analysis-structure',
          analysis,
          folderTree: analysis.folder_tree ?? [],
        },
      });
    }
    if ((analysis.quality_checks?.length ?? 0) > 0 || analysis.stats) {
      const s = hashString(`${repoUrl}:s1:quality`);
      places.push({
        id: 's1-quality',
        stage: 'analysis',
        stageNumber: 1,
        title: 'Quality & CI Lighthouse',
        subtitle: `${analysis.quality_checks?.filter((q) => q.status === 'pass').length ?? 0} checks passing`,
        placeKind: pickPlaceKind('analysis', ['lighthouse', 'observatory'], s),
        palette: VIBRANT_PALETTES[s % VIBRANT_PALETTES.length],
        plot: stablePlot(repoUrl, 'analysis', 'quality', analysisPlots, idx++),
        status: s1State.status === 'running' ? 'constructing' : 'built',
        payload: {
          kind: 'analysis-quality',
          analysis,
          checks: analysis.quality_checks ?? [],
          stats: analysis.stats,
        },
      });
    }
  } else if (s1State.status === 'failed' || run.status === 'failed') {
    places.push({
      id: 's1-not-constructed',
      stage: 'analysis',
      stageNumber: 1,
      title: 'Analysis Foundation (Not Constructed)',
      subtitle: 'Repository analysis failed',
      placeKind: 'observatory',
      palette: VIBRANT_PALETTES[0],
      plot: analysisPlots[0],
      status: 'not-constructed',
      payload: {
        kind: 'not-constructed',
        stageLabel: '1. Repository Analysis',
        reason: s1State.error || 'Repository analysis could not be completed.',
      },
    });
  }

  // ---------------- DISTRICT 2: Task Generation (up to 6 places) ----------------
  const tasks = run.tasks ?? [];
  const taskCap = Math.min(6, tasks.length);
  const taskLookup = new Map(tasks.map((t) => [t.id, t]));

  for (let i = 0; i < taskCap; i += 1) {
    const task = tasks[i];
    const extras = i === 5 && tasks.length > 6 ? tasks.slice(6) : [];
    const s = hashString(`${repoUrl}:s2:${task.id}:${task.title}`);
    places.push({
      id: `s2-${task.id}`,
      stage: 'tasks',
      stageNumber: 2,
      title: extras.length > 0 ? `${task.title} (+${extras.length})` : task.title,
      subtitle: `${difficultyLevels[task.id]?.level ?? task.difficulty} · ${task.language}`,
      placeKind: pickPlaceKind(
        'tasks',
        task.difficulty === 'easy'
          ? ['house', 'garden', 'park']
          : task.difficulty === 'medium'
          ? ['market', 'library', 'house']
          : ['museum', 'library', 'house'],
        s
      ),
      palette: difficultyPalette(task.difficulty, difficultyLevels[task.id]?.level),
      plot: stablePlot(repoUrl, 'tasks', task.id || task.title, taskPlots, i),
      status: s2State.status === 'running' ? 'constructing' : 'built',
      linkedTaskId: task.id,
      payload: { kind: 'task', task, extraTasks: extras },
    });
  }

  if (tasks.length === 0 && (s2State.status === 'failed' || (s2State.status === 'done' && analysis !== null))) {
    places.push({
      id: 's2-not-constructed-0',
      stage: 'tasks',
      stageNumber: 2,
      title: 'Task Plot (Not Constructed)',
      subtitle: 'No tasks generated',
      placeKind: 'house',
      palette: VIBRANT_PALETTES[1],
      plot: taskPlots[0],
      status: 'not-constructed',
      payload: {
        kind: 'not-constructed',
        stageLabel: '2. Task Generation',
        reason: s2State.error || 'Task generator returned zero tasks for this repository.',
      },
    });
  }

  // ---------------- DISTRICT 3: Solution Generation (up to 6 places + missing foundations) ----------------
  const solutions = run.solutions ?? [];
  const solutionByTaskId = new Map(solutions.map((sol) => [sol.task_id, sol]));
  const s3FinishedOrFailed =
    s3State.status === 'done' || s3State.status === 'failed' || run.status === 'done' || run.status === 'failed';

  const solSlotsCount = Math.min(6, Math.max(solutions.length, s3FinishedOrFailed ? taskCap : 0));
  for (let i = 0; i < solSlotsCount; i += 1) {
    const sol = solutions[i];
    if (sol) {
      const extras = i === 5 && solutions.length > 6 ? solutions.slice(6) : [];
      const linked = taskLookup.get(sol.task_id);
      const s = hashString(`${repoUrl}:s3:${sol.task_id}:${sol.language}`);
      places.push({
        id: `s3-${sol.task_id}`,
        stage: 'solutions',
        stageNumber: 3,
        title:
          extras.length > 0
            ? `${linked?.title ?? sol.task_id} Studio (+${extras.length})`
            : `${linked?.title ?? sol.task_id} Studio`,
        subtitle: `${sol.files.length} file(s) · ${sol.language}`,
        placeKind: pickPlaceKind('solutions', ['office', 'workshop', 'tower'], s),
        palette: { primary: '#F9FAFB', roof: difficultyPalette(linked?.difficulty ?? 'medium', difficultyLevels[linked?.id ?? '']?.level).accent, trim: '#F9FAFB', accent: difficultyPalette(linked?.difficulty ?? 'medium', difficultyLevels[linked?.id ?? '']?.level).accent },
        plot: stablePlot(repoUrl, 'solutions', sol.task_id || `slot-${i}`, solPlots, i),
        status: s3State.status === 'running' ? 'constructing' : 'built',
        linkedTaskId: sol.task_id,
        payload: { kind: 'solution', solution: sol, task: linked, extraSolutions: extras },
      });
    } else if (s3FinishedOrFailed && tasks[i] && !solutionByTaskId.has(tasks[i].id)) {
      const missingTask = tasks[i];
      places.push({
        id: `s3-missing-${missingTask.id}`,
        stage: 'solutions',
        stageNumber: 3,
        title: `${missingTask.title} (Not Constructed)`,
        subtitle: 'Solution not constructed',
        placeKind: 'office',
        palette: VIBRANT_PALETTES[3],
        plot: solPlots[i],
        status: 'not-constructed',
        linkedTaskId: missingTask.id,
        payload: {
          kind: 'not-constructed',
          stageLabel: '3. Solution Generation',
          taskTitle: missingTask.title,
          reason:
            s3State.error ||
            `No solution was generated for task "${missingTask.title}".`,
        },
      });
    }
  }

  // ---------------- DISTRICT 4: Test Generation (up to 6 places + missing foundations) ----------------
  const testSuites = run.test_suites ?? [];
  const testByTaskId = new Map(testSuites.map((ts) => [ts.task_id, ts]));
  const s4FinishedOrFailed =
    s4State.status === 'done' || s4State.status === 'failed' || run.status === 'done' || run.status === 'failed';

  const testSlotsCount = Math.min(6, Math.max(testSuites.length, s4FinishedOrFailed ? taskCap : 0));
  for (let i = 0; i < testSlotsCount; i += 1) {
    const testSuite = testSuites[i];
    if (testSuite) {
      const extras = i === 5 && testSuites.length > 6 ? testSuites.slice(6) : [];
      const linked = taskLookup.get(testSuite.task_id);
      const s = hashString(`${repoUrl}:s4:${testSuite.task_id}:${testSuite.framework}`);
      places.push({
        id: `s4-${testSuite.task_id}`,
        stage: 'tests',
        stageNumber: 4,
        title:
          extras.length > 0
            ? `${testSuite.task_id} Test Lab (+${extras.length})`
            : `${testSuite.task_id} Test Lab`,
        subtitle: `${testSuite.framework} · ${testSuite.files.length} suite(s)`,
        placeKind: pickPlaceKind('tests', ['lab', 'school', 'observatory'], s),
        palette: VIBRANT_PALETTES[s % VIBRANT_PALETTES.length],
        plot: stablePlot(repoUrl, 'tests', testSuite.task_id || `slot-${i}`, testPlots, i),
        status: s4State.status === 'running' ? 'constructing' : 'built',
        linkedTaskId: testSuite.task_id,
        payload: { kind: 'test', testSuite, task: linked, extraTestSuites: extras },
      });
    } else if (s4FinishedOrFailed && tasks[i] && !testByTaskId.has(tasks[i].id)) {
      const missingTask = tasks[i];
      places.push({
        id: `s4-missing-${missingTask.id}`,
        stage: 'tests',
        stageNumber: 4,
        title: `${missingTask.title} Tests (Not Constructed)`,
        subtitle: 'Test suite not constructed',
        placeKind: 'lab',
        palette: VIBRANT_PALETTES[5],
        plot: testPlots[i],
        status: 'not-constructed',
        linkedTaskId: missingTask.id,
        payload: {
          kind: 'not-constructed',
          stageLabel: '4. Test Generation',
          taskTitle: missingTask.title,
          reason:
            s4State.error ||
            `No test suite was generated for task "${missingTask.title}".`,
        },
      });
    }
  }

  // ---------------- DISTRICT 5: Sandbox Validation (up to 6 places + missing foundations) ----------------
  const validationResults = run.validation_results ?? [];
  const valByTaskId = new Map(validationResults.map((vr) => [vr.task_id, vr]));
  const s5FinishedOrFailed =
    s5State.status === 'done' || s5State.status === 'failed' || run.status === 'done' || run.status === 'failed';

  const valSlotsCount = Math.min(6, Math.max(validationResults.length, s5FinishedOrFailed ? taskCap : 0));
  for (let i = 0; i < valSlotsCount; i += 1) {
    const result = validationResults[i];
    if (result) {
      const extras = i === 5 && validationResults.length > 6 ? validationResults.slice(6) : [];
      const linked = taskLookup.get(result.task_id);
      const s = hashString(`${repoUrl}:s5:${result.task_id}:${result.passed}`);
      places.push({
        id: `s5-${result.task_id}`,
        stage: 'validation',
        stageNumber: 5,
        title:
          extras.length > 0
            ? `${result.task_id} Arena (+${extras.length})`
            : `${result.task_id} Verification`,
        subtitle: `${result.tests_passed}/${result.tests_total} tests · ${result.runtime_ms}ms`,
        placeKind: result.passed
          ? pickPlaceKind('validation', ['stadium', 'monument', 'lighthouse', 'museum'], s)
          : pickPlaceKind('validation', ['workshop', 'lighthouse', 'tower'], s),
        palette: VIBRANT_PALETTES[s % VIBRANT_PALETTES.length],
      plot: stablePlot(repoUrl, 'validation', result.task_id || `slot-${i}`, valPlots, i),
        status: s5State.status === 'running' ? 'constructing' : result.passed ? 'passed' : 'failed',
        linkedTaskId: result.task_id,
        badgeText: `${result.tests_passed}/${result.tests_total}`,
        payload: { kind: 'validation', result, task: linked, extraResults: extras },
      });
    } else if (s5FinishedOrFailed && tasks[i] && !valByTaskId.has(tasks[i].id)) {
      const missingTask = tasks[i];
      const hasSol = solutionByTaskId.has(missingTask.id);
      const hasTest = testByTaskId.has(missingTask.id);
      const missingParts = [!hasSol && 'solution', !hasTest && 'test suite'].filter(Boolean).join(' & ');
      places.push({
        id: `s5-missing-${missingTask.id}`,
        stage: 'validation',
        stageNumber: 5,
        title: `${missingTask.title} Validation (Not Constructed)`,
        subtitle: 'Validation did not run',
        placeKind: 'stadium',
        palette: VIBRANT_PALETTES[0],
        plot: valPlots[i],
        status: 'not-constructed',
        linkedTaskId: missingTask.id,
        payload: {
          kind: 'not-constructed',
          stageLabel: '5. Sandbox Validation',
          taskTitle: missingTask.title,
          reason:
            s5State.error ||
            (missingParts
              ? `Validation was skipped because the ${missingParts} for "${missingTask.title}" was not generated.`
              : `No validation result was returned for "${missingTask.title}".`),
        },
      });
    }
  }

  const stageStateByStage: Record<PlaceStage, StageStatus> = {
    analysis: s1State.status,
    tasks: s2State.status,
    solutions: s3State.status,
    tests: s4State.status,
    validation: s5State.status,
  };

  const districtSummaries: DistrictSummary[] = DISTRICT_SPECS.map((d) => {
    const inDistrict = places.filter((p) => p.stage === d.stage);
    const built = inDistrict.filter((p) => p.status !== 'not-constructed').length;
    const notConstructed = inDistrict.filter((p) => p.status === 'not-constructed').length;
    const validationFailed = inDistrict.filter((p) => p.status === 'failed').length;
    return {
      stage: d.stage,
      stageNumber: d.stageNumber,
      label: d.label,
      accent: d.accent,
      center: d.center,
      size: d.size,
      built,
      notConstructed,
      validationFailed,
      stageStatus: stageStateByStage[d.stage],
    };
  });

  const builtCount = places.filter((p) => p.status !== 'not-constructed').length;
  const notConstructedCount = places.filter((p) => p.status === 'not-constructed').length;
  const progressPct = Math.round((builtCount / 30) * 100);
  const isFullCity = builtCount >= 30;

  return {
    places,
    districtSummaries,
    builtCount,
    notConstructedCount,
    maxPlaces: 30,
    progressPct,
    isFullCity,
    classification: isFullCity ? 'City' : 'Town',
    terrain,
    repoName,
    seed,
  };
}
