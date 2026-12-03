import React from 'react';
import { Activity, BarChart3, Code2, Home, ListChecks, LogOut, User } from 'lucide-react';
import type { AuthUser } from '../context/AuthContext';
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
  return (
    <header className="sticky top-0 z-30 shrink-0 border-b border-white/10 bg-[#0a013e]/85 backdrop-blur-md">
      <div className="flex w-full items-center justify-between gap-4 px-5 py-3 sm:px-8 lg:px-12">
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="flex items-center gap-3 text-left focus:outline-none"
        >
          <img
            src="/codelenz-logo.svg"
            alt="CodeLenz"
            className="h-9 w-9 rounded-lg border border-white/15 bg-[#120a52] p-1"
          />
          <div>
            <span className="font-mono text-lg font-bold tracking-tight">
              <span className="text-white">Code</span>
              <span className="text-[#00ff9c]">Lenz</span>
            </span>
            <p className="hidden text-[11px] text-[#e6e8ff]/60 sm:block">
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
                    ? 'border-white/25 bg-white/10 text-white'
                    : 'border-transparent text-[#e6e8ff]/70 hover:border-white/10 hover:bg-white/[0.05] hover:text-white'
                }`}
              >
                <Icon className={`h-4 w-4 ${isActive ? 'text-[#00ff9c]' : ''}`} />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2.5">
          {pipelineStatus && (
            <div className="hidden lg:block">
              <StatusBadge status={pipelineStatus} label={pipelineStatus} />
            </div>
          )}

          {user ? (
            <div className="flex items-center gap-2">
              <span className="hidden items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.05] px-3 py-1.5 font-mono text-xs text-white/90 sm:inline-flex">
                <User className="h-3.5 w-3.5 text-[#00ff9c]" />
                <span>{user.provider === 'github' ? `@${user.name}` : user.name}</span>
              </span>
              {onLogout && (
                <button
                  type="button"
                  onClick={onLogout}
                  title="Sign out"
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-1.5 font-mono text-xs text-white/80 transition hover:border-white/30 hover:text-white"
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
                  className="rounded-lg border border-white/15 bg-white/[0.04] px-3 py-1.5 font-mono text-xs font-medium text-white/85 transition hover:border-white/30 hover:bg-white/[0.08]"
                >
                  Log in
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth('signup')}
                  className="rounded-lg bg-[#1668ff] px-3 py-1.5 font-mono text-xs font-semibold text-white transition hover:bg-[#2575ff]"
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
