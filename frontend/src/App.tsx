import React, { useEffect, useState } from 'react';
import { getPipelineRun, runPipeline } from './api/client';
import { BinaryBackdrop } from './components/BinaryBackdrop';
import { Navbar, type PageId } from './components/Navbar';
import { useAuth } from './context/AuthContext';
import { AuthPage, type AuthMode } from './pages/AuthPage';
import { CodeViewerPage } from './pages/CodeViewerPage';
import { HomePage } from './pages/HomePage';
import { PipelinePage } from './pages/PipelinePage';
import { ReportPage } from './pages/ReportPage';
import { TasksPage } from './pages/TasksPage';
import type { ExperienceLevel, PipelineRunStatus, Report } from './types/api';

function getPathMode(pathname: string): AuthMode | null {
  if (pathname === '/login') return 'login';
  if (pathname === '/signup') return 'signup';
  return null;
}

export const App: React.FC = () => {
  const { user, logout } = useAuth();
  const [pathname, setPathname] = useState<string>(() => window.location.pathname);
  const [guestAccess, setGuestAccess] = useState(false);
  const [activePage, setActivePage] = useState<PageId>('home');
  const [repoUrl, setRepoUrl] = useState('https://github.com/tiangolo/fastapi');
  const [run, setRun] = useState<PipelineRunStatus | null>(null);
  const [fallbackReport, setFallbackReport] = useState<Report | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  const handleStartAnalysis = async (
    url: string,
    numTasks = 3,
    experienceLevel: ExperienceLevel = 'intermediate'
  ) => {
    setIsSubmitting(true);
    setError(null);
    setRepoUrl(url);
    try {
      const initialRun = await runPipeline(url, numTasks, experienceLevel);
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

  const isHome = activePage === 'home';

  return (
    <div
      className={`relative flex flex-col overflow-x-hidden text-[var(--cl-text)] transition-colors ${
        isHome ? 'min-h-screen lg:h-screen lg:overflow-hidden' : 'min-h-screen'
      }`}
      style={{ background: 'var(--cl-bg-gradient)', backgroundAttachment: 'fixed' }}
    >
      {/* Interactive 010101 binary matrix across the outer page background */}
      <BinaryBackdrop density={34} baseOpacity={0.14} className="fixed inset-0 z-0" />

      <div className="relative z-10 flex min-h-0 flex-1 flex-col">
        <Navbar
          activePage={activePage}
          onNavigate={setActivePage}
          pipelineStatus={run?.status ?? null}
          user={user}
          onOpenAuth={(mode) => navigatePath(mode === 'signup' ? '/signup' : '/login')}
          onLogout={() => {
            logout();
            setGuestAccess(false);
            navigatePath('/login');
          }}
        />

        <main className="mx-auto flex min-h-0 w-full max-w-7xl flex-1 flex-col px-5 py-4 sm:px-8">
        {activePage === 'home' && (
          <HomePage
            initialRepoUrl={repoUrl}
            isSubmitting={isSubmitting}
            error={error}
            onStartAnalysis={handleStartAnalysis}
          />
        )}

        {activePage === 'pipeline' && (
          <PipelinePage run={run} onNavigate={setActivePage} />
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
        </main>
      </div>
    </div>
  );
};

export default App;
