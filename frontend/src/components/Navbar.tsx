import React from 'react';
import { Activity, BarChart3, Code2, Home, ListChecks, LogOut, Moon, Sun, User } from 'lucide-react';
import type { AuthUser } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import type { AuthMode } from '../pages/AuthPage';
import type { StageStatus } from '../types/api';
import { StatusBadge } from './StatusBadge';

export type PageId = 'home' | 'pipeline' | 'tasks' | 'viewer' | 'report';

interface NavbarProps {
  activePage: PageId;
  onNavigate: (page: PageId) => void;
  pipelineStatus?: StageStatus | null;
  user?: AuthUser | null;
  onOpenAuth?: (mode: AuthMode) => void;
  onLogout?: () => void;
}

const NAV_ITEMS: Array<{ id: PageId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'pipeline', label: 'Pipeline', icon: Activity },
  { id: 'tasks', label: 'Tasks', icon: ListChecks },
  { id: 'viewer', label: 'Code & Tests', icon: Code2 },
  { id: 'report', label: 'Report', icon: BarChart3 },
];

export const Navbar: React.FC<NavbarProps> = ({
  activePage,
  onNavigate,
  pipelineStatus,
  user,
  onOpenAuth,
  onLogout,
}) => {
  const { isDark, toggleTheme } = useTheme();

  return (
    <header
      className="sticky top-0 z-30 shrink-0 border-b backdrop-blur-md transition-colors"
      style={{
        backgroundColor: 'var(--cl-nav-bg)',
        borderColor: 'var(--cl-border)',
      }}
    >
      <div className="flex w-full items-center justify-between gap-4 px-5 py-3 sm:px-8 lg:px-12">
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="flex items-center gap-3 text-left focus:outline-none"
        >
          <img
            src="/codelenz-logo.svg"
            alt="CodeLenz"
            className="h-9 w-9 rounded-lg object-contain"
          />
          <div>
            <span className="font-mono text-lg font-bold tracking-tight">
              <span className="text-[var(--cl-text)]">Code</span>
              <span className="text-[var(--cl-accent-pink)]">Lenz</span>
            </span>
            <p className="hidden text-[11px] text-[var(--cl-text-muted)] sm:block">
              Repo Intelligence &amp; Validation
            </p>
          </div>
        </button>

        <nav className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const isActive = activePage === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onNavigate(id)}
                className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition sm:text-sm ${
                  isActive
                    ? 'border-[var(--cl-border-strong)] bg-[var(--cl-surface-soft)] text-[var(--cl-text)] shadow-sm'
                    : 'border-transparent text-[var(--cl-text-secondary)] hover:border-[var(--cl-border)] hover:bg-[var(--cl-surface-soft)] hover:text-[var(--cl-text)]'
                }`}
              >
                <Icon
                  className={`h-4 w-4 ${
                    isActive ? 'text-[var(--cl-accent-pink)]' : ''
                  }`}
                />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          {pipelineStatus && (
            <div className="hidden lg:block">
              <StatusBadge status={pipelineStatus} label={pipelineStatus} />
            </div>
          )}

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--cl-border)] bg-[var(--cl-surface-soft)] px-2.5 py-1.5 font-mono text-xs font-medium text-[var(--cl-text)] transition hover:border-[var(--cl-border-strong)]"
          >
            {isDark ? (
              <>
                <Sun className="h-3.5 w-3.5 text-[#7DE2DF]" />
                <span className="hidden md:inline">Light</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5 text-[#1A1D2E]" />
                <span className="hidden md:inline">Dark</span>
              </>
            )}
          </button>

          {user ? (
            <div className="flex items-center gap-2">
              <span className="hidden items-center gap-1.5 rounded-lg border border-[var(--cl-border)] bg-[var(--cl-surface-soft)] px-3 py-1.5 font-mono text-xs text-[var(--cl-text)] sm:inline-flex">
                <User className="h-3.5 w-3.5 text-[var(--cl-accent-pink)]" />
                <span>{user.provider === 'github' ? `@${user.name}` : user.name}</span>
              </span>
              {onLogout && (
                <button
                  type="button"
                  onClick={onLogout}
                  title="Sign out"
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--cl-border)] bg-[var(--cl-surface-soft)] px-2.5 py-1.5 font-mono text-xs text-[var(--cl-text-secondary)] transition hover:border-[var(--cl-border-strong)] hover:text-[var(--cl-text)]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Sign out</span>
                </button>
              )}
            </div>
          ) : (
            onOpenAuth && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="rounded-lg border border-[var(--cl-border)] bg-[var(--cl-surface-soft)] px-3 py-1.5 font-mono text-xs font-medium text-[var(--cl-text)] transition hover:border-[var(--cl-border-strong)]"
                >
                  Log in
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth('signup')}
                  className="glow-btn rounded-lg px-3 py-1.5 font-mono text-xs font-semibold"
                >
                  Sign up
                </button>
              </div>
            )
          )}
        </div>
      </div>
    </header>
  );
};
