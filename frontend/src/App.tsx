import React, { useEffect, useRef, useState } from 'react';
import { getLatestPipelineRun, getPipelineRun, runPipeline } from './api/client';
import { BinaryBackdrop } from './components/BinaryBackdrop';
import { WorldMapView } from './components/city/WorldMapView';
import { Navbar, type PageId } from './components/Navbar';
import { useAuth } from './context/AuthContext';
import { AuthPage, type AuthMode } from './pages/AuthPage';
import { CodeViewerPage } from './pages/CodeViewerPage';
import { HomePage } from './pages/HomePage';
import { InsightsPage } from './pages/InsightsPage';
import { HealthPage } from './pages/HealthPage';
import { TimelinePage } from './pages/TimelinePage';
import { PracticePage } from './pages/PracticePage';
import { PRReviewPage } from './pages/PRReviewPage';
import { RepositoryPage } from './pages/RepositoryPage';
import { PipelinePage } from './pages/PipelinePage';
import { ReportPage } from './pages/ReportPage';
import { TasksPage } from './pages/TasksPage';
import { HistoryPage, RepositoriesPage, SettingsPage } from './pages/WorkspacePages';
import type { ExperienceLevel, PipelineRunStatus, Report, Task } from './types/api';
import type { RoadmapItem } from './types/insights';
import type { RepositoryTab } from './types/repository';
import { loadLatestRunFromStorage, loadRunHistoryFromStorage, saveRunToStorage } from './utils/runStorage';
import { loadFavoriteRepositories, toggleFavoriteRepository } from './utils/favorites';
import { saveCitySnapshot } from './utils/cityPersistence';
import { normalizeRepoKey } from './utils/worldStorage';
import {
  countRealBuiltPlacesFromRun,
  getWorldCounts,
  getWorldOwnerKey,
  loadWorldState,
  saveCompletedCityToWorld,
} from './utils/worldStorage';
import type { WorldCounts } from './utils/worldStorage';

const ACTIVE_PAGE_KEY = 'codelenz_active_page';
const LAST_REPOSITORY_KEY = 'codelenz_last_opened_repository';
const OLD_ROUTE_TABS: Record<string, RepositoryTab> = { '/pipeline': 'overview', '/reports': 'validation', '/report': 'validation', '/insights': 'insights', '/health': 'health', '/timeline': 'timeline', '/pr-review': 'pr-review', '/tasks': 'tasks', '/code': 'code', '/validation': 'validation', '/practice': 'practice' };

function repositoryPath(repoUrl: string, tab: RepositoryTab): string | null {
  try {
    const parts = new URL(repoUrl).pathname.split('/').filter(Boolean);
    if (parts.length < 2) return null;
    return `/repositories/${encodeURIComponent(parts[0])}/${encodeURIComponent(parts[1].replace(/\.git$/, ''))}/${tab}`;
  } catch { return null; }
}

function routeRepositoryParts(path: string): { owner: string; repo: string; tab: RepositoryTab } | null {
  const parts = path.split('/').filter(Boolean);
  if (parts[0] !== 'repositories' || parts.length < 3) return null;
  const allowed: RepositoryTab[] = ['overview', 'insights', 'health', 'timeline', 'pr-review', 'tasks', 'code', 'validation', 'practice'];
  try { return { owner: decodeURIComponent(parts[1]), repo: decodeURIComponent(parts[2]).replace(/\.git$/, ''), tab: allowed.includes(parts[3] as RepositoryTab) ? parts[3] as RepositoryTab : 'overview' }; }
  catch { return null; }
}

function mergeReanalysisRun(next: PipelineRunStatus, previous: PipelineRunStatus | null): PipelineRunStatus {
  if (!previous || normalizeRepoKey(previous.repo_url) !== normalizeRepoKey(next.repo_url)) return next;
  const active = (index: number) => ['pending', 'running'].includes(next.stages[index]?.status ?? 'pending');
  const mergeBy = <T,>(oldItems: T[], currentItems: T[], keyOf: (item: T, index: number) => string): T[] => {
    const items = new Map(oldItems.map((item, index) => [keyOf(item, index), item]));
    currentItems.forEach((item, index) => items.set(keyOf(item, index), item));
    return [...items.values()];
  };
  return {
    ...next,
    analysis: active(0) ? next.analysis ?? previous.analysis : next.analysis,
    tasks: active(1) ? mergeBy(previous.tasks, next.tasks, (item) => item.id || item.title.toLowerCase()) : next.tasks,
    solutions: active(2) ? mergeBy(previous.solutions, next.solutions, (item, index) => item.task_id || `slot-${index}`) : next.solutions,
    test_suites: active(3) ? mergeBy(previous.test_suites, next.test_suites, (item, index) => item.task_id || `slot-${index}`) : next.test_suites,
    validation_results: active(4) ? mergeBy(previous.validation_results, next.validation_results, (item, index) => item.task_id || `slot-${index}`) : next.validation_results,
    report: active(4) ? next.report ?? previous.report : next.report,
  };
}

function readStoredPage(): PageId {
  try {
    const raw = window.sessionStorage.getItem(ACTIVE_PAGE_KEY);
    if (raw === 'home' || raw === 'repositories' || raw === 'history' || raw === 'settings' || raw === 'repository') {
      return raw;
    }
    if (raw === 'tasks' || raw === 'viewer' || raw === 'report' || raw === 'insights' || raw === 'health' || raw === 'timeline' || raw === 'practice' || raw === 'pr_review') return 'repositories';
  } catch {
    // Ignore storage errors
  }
  return 'home';
}

function getPathMode(pathname: string): AuthMode | null {
  if (pathname === '/login') return 'login';
  if (pathname === '/signup') return 'signup';
  return null;
}

export const App: React.FC = () => {
  const { user, logout } = useAuth();
  const [pathname, setPathname] = useState<string>(() => window.location.pathname);
  const [guestAccess, setGuestAccess] = useState(false);
  const [activePage, setActivePage] = useState<PageId>(() => readStoredPage());
  const [repoUrl, setRepoUrl] = useState(() => loadLatestRunFromStorage()?.repo_url || 'https://github.com/tiangolo/fastapi');
  const [run, setRun] = useState<PipelineRunStatus | null>(() => loadLatestRunFromStorage());
  const [runHistory, setRunHistory] = useState<PipelineRunStatus[]>(() => loadRunHistoryFromStorage());
  const [selectedRepositoryRun, setSelectedRepositoryRun] = useState<PipelineRunStatus | null>(null);
  const [repositoryTab, setRepositoryTab] = useState<RepositoryTab>('overview');
  const [chooseRepositoryMessage, setChooseRepositoryMessage] = useState('');
  const [historyLoading, setHistoryLoading] = useState(true);
  const [favorites, setFavorites] = useState<string[]>(() => loadFavoriteRepositories());
  const [hydratedRunId, setHydratedRunId] = useState<string | null>(() => loadLatestRunFromStorage()?.run_id ?? null);
  const [fallbackReport, setFallbackReport] = useState<Report | null>(() => loadLatestRunFromStorage()?.report ?? null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const previousRepoRun = useRef<PipelineRunStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [worldOpen, setWorldOpen] = useState(() => new URLSearchParams(window.location.search).get('world') === '1');
  const [worldTargetRepoUrl, setWorldTargetRepoUrl] = useState<string | null>(() => { const place = new URLSearchParams(window.location.search).get('place'); return place ? `https://github.com/${place}` : null; });
  const [worldQuality, setWorldQuality] = useState<'high' | 'low'>('high');

  const ownerKey = getWorldOwnerKey(user?.email || user?.name);
  const ownerDisplayName = user?.name || user?.email || 'Explorer';
  const [worldCounts, setWorldCounts] = useState<WorldCounts>(() => getWorldCounts(loadWorldState(ownerKey).cities));

  useEffect(() => {
    try {
      window.sessionStorage.setItem(ACTIVE_PAGE_KEY, activePage);
    } catch {
      // Ignore storage errors
    }
  }, [activePage]);

  useEffect(() => {
    setWorldCounts(getWorldCounts(loadWorldState(ownerKey).cities));
  }, [ownerKey]);

  useEffect(() => {
    if (run) {
      saveRunToStorage(run);
      setRunHistory(loadRunHistoryFromStorage());
      const built = countRealBuiltPlacesFromRun(run);
      const nextWorld = saveCompletedCityToWorld(ownerKey, run, built);
      setWorldCounts(getWorldCounts(nextWorld.cities));
      if (run.status === 'done' || run.status === 'failed') saveCitySnapshot(run);
    }
  }, [run, ownerKey]);

  useEffect(() => {
    let cancelled = false;
    const syncLatestRun = async () => {
      try {
        const latest = await getLatestPipelineRun();
        if (cancelled) return;
        const stored = loadLatestRunFromStorage();
        if (!stored || stored.run_id === latest.run_id) {
          setHydratedRunId(latest.run_id);
          setRun(latest);
          if (latest.report) setFallbackReport(latest.report);
        }
      } catch {
        // Backend may have no runs yet or be offline; keep localStorage snapshot
      } finally {
        if (!cancelled) setHistoryLoading(false);
      }
    };
    void syncLatestRun();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (worldOpen) return;
    const url = new URL(window.location.href);
    ['world', 'level', 'address', 'place'].forEach((key) => url.searchParams.delete(key));
    window.history.replaceState(window.history.state, '', url);
  }, [worldOpen]);

  const navigatePath = (nextPath: string) => {
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setPathname(nextPath);
  };

  const openRepository = (selected: PipelineRunStatus, tab: RepositoryTab = 'overview') => {
    setSelectedRepositoryRun(selected);
    setRepositoryTab(tab);
    setChooseRepositoryMessage('');
    setActivePage('repository');
    try { window.localStorage.setItem(LAST_REPOSITORY_KEY, selected.repo_url); } catch { /* Ignore storage errors */ }
    const path = repositoryPath(selected.repo_url, tab);
    if (path) navigatePath(path);
  };

  const navigateMainPage = (page: PageId) => {
    if (page === 'repository') {
      if (selectedRepositoryRun) openRepository(selectedRepositoryRun, repositoryTab);
      else { setChooseRepositoryMessage('Choose a repository to open its workspace tabs.'); setActivePage('repositories'); navigatePath('/repositories'); }
      return;
    }
    setWorldOpen(false);
    setActivePage(page);
    const path = page === 'repositories' ? '/repositories' : page === 'pipeline' ? '/pipeline' : page === 'home' ? '/' : `/${page}`;
    navigatePath(path);
    if (page === 'repositories') setChooseRepositoryMessage('');
  };

  const navigateToRepositoryTab = (page: PageId) => {
    const tabs: Partial<Record<PageId, RepositoryTab>> = { pipeline: 'overview', tasks: 'tasks', viewer: 'code', report: 'validation', reports: 'validation', insights: 'insights', health: 'health', timeline: 'timeline', practice: 'practice', pr_review: 'pr-review' };
    const tab = tabs[page];
    if (tab && (selectedRepositoryRun ?? run)) openRepository((selectedRepositoryRun ?? run)!, tab);
    else if (tab) { setChooseRepositoryMessage('Choose a repository to open its workspace tabs.'); setActivePage('repositories'); navigatePath('/repositories'); }
    else navigateMainPage(page);
  };

  useEffect(() => {
    const route = routeRepositoryParts(pathname);
    if (route) {
      const repoKey = normalizeRepoKey(`https://github.com/${route.owner}/${route.repo}`);
      const match = runHistory.find((item) => normalizeRepoKey(item.repo_url) === repoKey)
        ?? (selectedRepositoryRun && normalizeRepoKey(selectedRepositoryRun.repo_url) === repoKey ? selectedRepositoryRun : null)
        ?? (run && normalizeRepoKey(run.repo_url) === repoKey ? run : null);
      if (match) {
        setSelectedRepositoryRun(match);
        setRepositoryTab(route.tab);
        setActivePage('repository');
        setChooseRepositoryMessage('');
        try { window.localStorage.setItem(LAST_REPOSITORY_KEY, match.repo_url); } catch { /* Ignore storage errors */ }
      } else if (!historyLoading) {
        setActivePage('repositories');
        setChooseRepositoryMessage('Choose a repository to open its workspace tabs.');
        navigatePath('/repositories');
      }
      return;
    }

    const oldTab = OLD_ROUTE_TABS[pathname];
    if (!oldTab) return;
    if (historyLoading && runHistory.length === 0) return;
    let lastUrl = '';
    try { lastUrl = window.localStorage.getItem(LAST_REPOSITORY_KEY) || ''; } catch { /* Ignore storage errors */ }
    const lastKey = lastUrl ? normalizeRepoKey(lastUrl) : '';
    const match = (lastKey ? runHistory.find((item) => normalizeRepoKey(item.repo_url) === lastKey) : null)
      ?? (lastKey && run && normalizeRepoKey(run.repo_url) === lastKey ? run : null)
      ?? runHistory[0]
      ?? run;
    if (match) {
      setSelectedRepositoryRun(match);
      setRepositoryTab(oldTab);
      setActivePage('repository');
      const path = repositoryPath(match.repo_url, oldTab);
      if (path) navigatePath(path);
    } else {
      setActivePage('repositories');
      setChooseRepositoryMessage('Choose a repository to open this section.');
      navigatePath('/repositories');
    }
  }, [pathname, runHistory, run, historyLoading]);

  useEffect(() => {
    if (!run || run.status === 'done' || run.status === 'failed') {
      return;
    }

    const timer = window.setInterval(async () => {
      try {
        const updated = await getPipelineRun(run.run_id);
        setRun(mergeReanalysisRun(updated, previousRepoRun.current));
        if (updated.report) {
          setFallbackReport(updated.report);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Polling failed');
      }
    }, 350);

    return () => window.clearInterval(timer);
  }, [run?.run_id, run?.status]);

  const handleStartAnalysis = async (
    url: string,
    numTasks = 6,
    experienceLevel: ExperienceLevel = 'intermediate'
  ) => {
    setIsSubmitting(true);
    setError(null);
    setRepoUrl(url);
    previousRepoRun.current = loadRunHistoryFromStorage().find((item) => normalizeRepoKey(item.repo_url) === normalizeRepoKey(url)) ?? null;
    try {
      const initialRun = await runPipeline(url, numTasks, experienceLevel);
      setHydratedRunId(null);
      setRun(mergeReanalysisRun(initialRun, previousRepoRun.current));
      setSelectedTaskId(null);
      setSelectedRepositoryRun(initialRun);
      setRepositoryTab('overview');
      setActivePage('repository');
      const path = repositoryPath(initialRun.repo_url, 'overview');
      if (path) navigatePath(path);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not reach backend API. Ensure FastAPI is running on port 8000.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleInspectTask = (taskId: string) => {
    setSelectedTaskId(taskId);
    if (run) openRepository(run, 'code');
    else setActivePage('viewer');
  };

  const handleTurnRoadmapIntoTask = (item: RoadmapItem) => {
    if (!run) return;
    const effort = item.effort.toLowerCase();
    const difficulty: Task['difficulty'] = effort.includes('large') ? 'hard' : effort.includes('small') ? 'easy' : 'medium';
    const task: Task = {
      id: `insight-${Date.now().toString(36)}`,
      title: item.title,
      problem_statement: item.why,
      requirements: [`Address the linked repository finding: ${item.why}`],
      acceptance_criteria: [item.impact || 'Complete the roadmap item and verify the linked finding is addressed.'],
      difficulty,
      language: run.analysis?.languages[0]?.name || 'Unknown',
      priority: 'medium',
      estimated_time_minutes: 0,
      learning_objectives: [],
      dependencies: [],
      category: 'feature',
    };
    const updated = { ...run, tasks: [...run.tasks, task] };
    setRun(updated);
    saveRunToStorage(updated);
    setRunHistory(loadRunHistoryFromStorage());
    setSelectedTaskId(task.id);
    setActivePage('tasks');
  };

  const handleSelectRun = (selected: PipelineRunStatus, destination: 'pipeline' | 'report' = 'pipeline') => {
    setRun(selected);
    setHydratedRunId(selected.run_id);
    setFallbackReport(selected.report);
    setWorldOpen(false);
    openRepository(selected, destination === 'report' ? 'validation' : 'overview');
  };

  const handleAnalyzeFocus = () => {
    setWorldOpen(false);
    setActivePage('home');
    window.setTimeout(() => document.getElementById('quick-analyze-url')?.focus(), 0);
  };

  const immersiveCity = activePage === 'pipeline' && Boolean(run && hydratedRunId !== run.run_id) && !worldOpen;

  const explicitAuthMode = getPathMode(pathname);
  const shouldShowAuth = explicitAuthMode !== null || (!user && !guestAccess);

  if (shouldShowAuth) {
    const mode: AuthMode = explicitAuthMode ?? 'signup';
    return (
      <AuthPage
        mode={mode}
        onSwitchMode={(next) => navigatePath(next === 'signup' ? '/signup' : '/login')}
        onAuthSuccess={() => {
          setGuestAccess(false);
          navigatePath('/');
        }}
        onBackHome={() => {
          setGuestAccess(true);
          navigatePath('/');
        }}
      />
    );
  }

  return (
    <div
      className={`relative flex min-h-screen flex-col overflow-x-hidden text-[var(--cl-text)] transition-colors lg:flex-row ${immersiveCity ? 'immersive-city' : ''}`}
      style={{ background: 'var(--cl-bg-gradient)', backgroundAttachment: 'fixed' }}
    >
      {/* Interactive 010101 binary matrix across the outer page background */}
      <BinaryBackdrop density={34} baseOpacity={0.14} className={`fixed inset-0 z-0 ${activePage === 'home' && !worldOpen ? 'hidden' : ''}`} />

      <div className={`relative z-10 flex min-h-0 flex-1 flex-col lg:flex-row ${immersiveCity ? 'h-screen' : ''}`}>
        <Navbar
          activePage={activePage}
          onNavigate={navigateMainPage}
          user={user}
          onOpenAuth={(mode) => navigatePath(mode === 'signup' ? '/signup' : '/login')}
          onLogout={() => {
            logout();
            setWorldOpen(false);
            setGuestAccess(false);
            navigatePath('/login');
          }}
          onOpenWorld={() => { setWorldTargetRepoUrl(null); setWorldOpen(true); }}
          onAnalyze={handleAnalyzeFocus}
          history={runHistory}
          favorites={favorites}
          onToggleFavorite={(url) => setFavorites(toggleFavoriteRepository(url))}
          onSelectRun={(selected) => openRepository(selected)}
          pipelineRunning={Boolean(run && !['done', 'failed'].includes(run.status))}
          immersive={immersiveCity}
        />

        <main className={`mx-auto flex min-h-0 w-full max-w-[1600px] flex-1 flex-col px-4 py-5 sm:px-7 lg:px-8 ${immersiveCity ? 'h-screen px-0 py-0' : ''}`}>
        {worldOpen ? (
          <WorldMapView
            ownerKey={ownerKey}
            ownerDisplayName={ownerDisplayName}
            quality={worldQuality}
            onChangeQuality={setWorldQuality}
            reducedMotion={
              typeof window !== 'undefined' &&
              Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
            }
            isTabVisible={
              typeof document === 'undefined' ? true : document.visibilityState !== 'hidden'
            }
            onBack={() => setWorldOpen(false)}
            initialRepoUrl={worldTargetRepoUrl}
            onOpenCityRun={(city) => { setWorldOpen(false); openRepository(city.run); }}
          />
        ) : (
          <>
        {activePage === 'home' && (
          <HomePage
            initialRepoUrl={repoUrl}
            isSubmitting={isSubmitting}
            isLoading={historyLoading}
            error={error}
            onStartAnalysis={handleStartAnalysis}
            onOpenWorld={() => { setWorldTargetRepoUrl(null); setWorldOpen(true); }}
            worldCounts={worldCounts}
            history={runHistory}
            favorites={favorites}
            userName={user?.name || 'Developer'}
            onToggleFavorite={(url) => setFavorites(toggleFavoriteRepository(url))}
            onSelectRun={(selected) => openRepository(selected)}
            onNavigate={(page) => setActivePage(page)}
          />
        )}

        {activePage === 'pipeline' && (
          <PipelinePage
            run={run}
            hydratedRunId={hydratedRunId}
            onNavigate={navigateToRepositoryTab}
            onOpenWorld={() => setWorldOpen(true)}
            onViewInWorld={(url) => { setWorldTargetRepoUrl(url); setWorldOpen(true); }}
          />
        )}

        {activePage === 'tasks' && (
          <TasksPage tasks={run?.tasks ?? []} onInspectTask={handleInspectTask} />
        )}

        {activePage === 'viewer' && (
          <CodeViewerPage
            tasks={run?.tasks ?? []}
            solutions={run?.solutions ?? []}
            testSuites={run?.test_suites ?? []}
            selectedTaskId={selectedTaskId}
            onSelectTask={setSelectedTaskId}
          />
        )}

        {activePage === 'report' && (
          <ReportPage
            report={run?.report ?? fallbackReport}
            onReportLoaded={setFallbackReport}
          />
        )}

        {activePage === 'repositories' && <><RepositoriesPage history={runHistory} favorites={favorites} onToggleFavorite={(url) => setFavorites(toggleFavoriteRepository(url))} onSelectRun={(selected) => openRepository(selected)} />{chooseRepositoryMessage && <p role="status" className="mt-3 rounded-lg border border-[var(--cl-border)] bg-[var(--cl-surface)] p-3 text-sm text-[var(--cl-text-secondary)]">{chooseRepositoryMessage}</p>}</>}
        {activePage === 'history' && <HistoryPage history={runHistory} onSelectRun={handleSelectRun} />}
        {activePage === 'insights' && <InsightsPage repoUrl={run?.repo_url || repoUrl} repoSummary={run?.analysis?.purpose_summary || run?.analysis?.structure_summary || ''} onTurnIntoTask={handleTurnRoadmapIntoTask} />}
        {activePage === 'health' && <HealthPage history={runHistory} repoUrl={run?.repo_url || repoUrl} />}
        {activePage === 'timeline' && <TimelinePage history={runHistory} repoUrl={run?.repo_url || repoUrl} onOpenRun={(selected) => handleSelectRun(selected, 'pipeline')} />}
        {activePage === 'practice' && <PracticePage run={run} userId={user?.email || null} />}
        {activePage === 'pr_review' && <PRReviewPage />}
        {activePage === 'settings' && <SettingsPage user={user} />}
        {activePage === 'repository' && (selectedRepositoryRun ? <RepositoryPage run={run?.run_id === selectedRepositoryRun.run_id ? run : selectedRepositoryRun} history={runHistory} tab={repositoryTab} onTabChange={(tab) => { if (selectedRepositoryRun) openRepository(selectedRepositoryRun, tab); }} onOpenRun={(selected) => { setSelectedRepositoryRun(selected); setRun(selected); setHydratedRunId(selected.run_id); setFallbackReport(selected.report); }} onReanalyze={(url) => void handleStartAnalysis(url)} onViewInWorld={(url) => { setWorldTargetRepoUrl(url); setWorldOpen(true); }} userId={user?.email || null} selectedTaskId={selectedTaskId} onSelectTask={setSelectedTaskId} favorite={favorites.includes(normalizeRepoKey(selectedRepositoryRun.repo_url))} onToggleFavorite={(url) => setFavorites(toggleFavoriteRepository(url))} /> : <p className="rounded-xl border border-[var(--cl-border)] bg-[var(--cl-surface)] p-6 text-sm">Choose a repository first.</p>)}
          </>
        )}
        </main>
      </div>
    </div>
  );
};

export default App;
