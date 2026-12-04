import React, { useEffect, useState } from 'react';
import { getLatestPipelineRun, getPipelineRun, runPipeline } from './api/client';
import { BinaryBackdrop } from './components/BinaryBackdrop';
import { WorldMapView } from './components/city/WorldMapView';
import { Navbar, type PageId } from './components/Navbar';
import { useAuth } from './context/AuthContext';
import { AuthPage, type AuthMode } from './pages/AuthPage';
import { CodeViewerPage } from './pages/CodeViewerPage';
import { HomePage } from './pages/HomePage';
import { PipelinePage } from './pages/PipelinePage';
import { ReportPage } from './pages/ReportPage';
import { TasksPage } from './pages/TasksPage';
import { HistoryPage, RepositoriesPage, ReportsPage, SettingsPage } from './pages/WorkspacePages';
import type { PipelineRunStatus, Report } from './types/api';
import { loadLatestRunFromStorage, loadRunHistoryFromStorage, saveRunToStorage } from './utils/runStorage';
import { loadFavoriteRepositories, toggleFavoriteRepository } from './utils/favorites';
import {
  countRealBuiltPlacesFromRun,
  getWorldOwnerKey,
  loadWorldState,
  saveCompletedCityToWorld,
} from './utils/worldStorage';

const ACTIVE_PAGE_KEY = 'codelenz_active_page';

function readStoredPage(): PageId {
  try {
    const raw = window.sessionStorage.getItem(ACTIVE_PAGE_KEY);
    if (raw === 'home' || raw === 'pipeline' || raw === 'tasks' || raw === 'viewer' || raw === 'report' || raw === 'repositories' || raw === 'reports' || raw === 'history' || raw === 'settings') {
      return raw;
    }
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
  const [historyLoading, setHistoryLoading] = useState(true);
  const [favorites, setFavorites] = useState<string[]>(() => loadFavoriteRepositories());
  const [hydratedRunId, setHydratedRunId] = useState<string | null>(() => loadLatestRunFromStorage()?.run_id ?? null);
  const [fallbackReport, setFallbackReport] = useState<Report | null>(() => loadLatestRunFromStorage()?.report ?? null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [worldOpen, setWorldOpen] = useState(false);
  const [worldQuality, setWorldQuality] = useState<'high' | 'low'>('high');

  const ownerKey = getWorldOwnerKey(user?.email || user?.name);
  const ownerDisplayName = user?.name || user?.email || 'Explorer';
  const [worldCityCount, setWorldCityCount] = useState<number>(
    () => loadWorldState(ownerKey).cities.length
  );

  useEffect(() => {
    try {
      window.sessionStorage.setItem(ACTIVE_PAGE_KEY, activePage);
    } catch {
      // Ignore storage errors
    }
  }, [activePage]);

  useEffect(() => {
    setWorldCityCount(loadWorldState(ownerKey).cities.length);
  }, [ownerKey]);

  useEffect(() => {
    if (run) {
      saveRunToStorage(run);
      setRunHistory(loadRunHistoryFromStorage());
      const built = countRealBuiltPlacesFromRun(run);
      if (built > 0 || run.status === 'done' || run.status === 'failed') {
        const nextWorld = saveCompletedCityToWorld(ownerKey, run, built);
        setWorldCityCount(nextWorld.cities.length);
      }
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

  const navigatePath = (nextPath: string) => {
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setPathname(nextPath);
  };

  useEffect(() => {
    if (!run || run.status === 'done' || run.status === 'failed') {
      return;
    }

    const timer = window.setInterval(async () => {
      try {
        const updated = await getPipelineRun(run.run_id);
        setRun(updated);
        if (updated.report) {
          setFallbackReport(updated.report);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Polling failed');
      }
    }, 350);

    return () => window.clearInterval(timer);
  }, [run?.run_id, run?.status]);

  const handleStartAnalysis = async (url: string, numTasks = 6) => {
    setIsSubmitting(true);
    setError(null);
    setRepoUrl(url);
    try {
      const initialRun = await runPipeline(url, numTasks);
      setHydratedRunId(null);
      setRun(initialRun);
      setSelectedTaskId(null);
      setActivePage('pipeline');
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
    setActivePage('viewer');
  };

  const handleSelectRun = (selected: PipelineRunStatus, destination: 'pipeline' | 'report' = 'pipeline') => {
    setRun(selected);
    setHydratedRunId(selected.run_id);
    setFallbackReport(selected.report);
    setWorldOpen(false);
    setActivePage(destination);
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
          onNavigate={(page) => {
            setWorldOpen(false);
            setActivePage(page);
          }}
          user={user}
          onOpenAuth={(mode) => navigatePath(mode === 'signup' ? '/signup' : '/login')}
          onLogout={() => {
            logout();
            setWorldOpen(false);
            setGuestAccess(false);
            navigatePath('/login');
          }}
          onOpenWorld={() => setWorldOpen(true)}
          onAnalyze={handleAnalyzeFocus}
          history={runHistory}
          favorites={favorites}
          onToggleFavorite={(url) => setFavorites(toggleFavoriteRepository(url))}
          onSelectRun={(selected) => handleSelectRun(selected)}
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
            onOpenCityRun={(city) => {
              setHydratedRunId(city.runId);
              setRun(city.run);
              if (city.run.report) setFallbackReport(city.run.report);
              setWorldOpen(false);
              setActivePage('pipeline');
            }}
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
            onOpenWorld={() => setWorldOpen(true)}
            worldCityCount={worldCityCount}
            history={runHistory}
            favorites={favorites}
            userName={user?.name || 'Developer'}
            onToggleFavorite={(url) => setFavorites(toggleFavoriteRepository(url))}
            onSelectRun={handleSelectRun}
            onNavigate={(page) => setActivePage(page)}
          />
        )}

        {activePage === 'pipeline' && (
          <PipelinePage
            run={run}
            hydratedRunId={hydratedRunId}
            onNavigate={setActivePage}
            onOpenWorld={() => setWorldOpen(true)}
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

        {activePage === 'repositories' && <RepositoriesPage history={runHistory} favorites={favorites} onToggleFavorite={(url) => setFavorites(toggleFavoriteRepository(url))} onSelectRun={handleSelectRun} />}
        {activePage === 'reports' && <ReportsPage history={runHistory} onSelectRun={handleSelectRun} />}
        {activePage === 'history' && <HistoryPage history={runHistory} onSelectRun={handleSelectRun} />}
        {activePage === 'settings' && <SettingsPage user={user} />}
          </>
        )}
        </main>
      </div>
    </div>
  );
};

export default App;
