import React, { useState } from 'react';
import { ArrowRight, GitBranch, ShieldCheck, Sparkles, Terminal } from 'lucide-react';
import type { ExperienceLevel } from '../types/api';

interface HomePageProps {
  initialRepoUrl: string;
  isSubmitting: boolean;
  error: string | null;
  onStartAnalysis: (
    repoUrl: string,
    numTasks: number,
    experienceLevel: ExperienceLevel
  ) => void;
}

const SAMPLE_REPOS = [
  'https://github.com/tiangolo/fastapi',
  'https://github.com/pallets/flask',
  'https://github.com/vitejs/vite',
];

const TASK_COUNTS = [3, 5, 8];

const EXPERIENCE_LEVELS: Array<{ id: ExperienceLevel; label: string }> = [
  { id: 'beginner', label: 'Beginner' },
  { id: 'intermediate', label: 'Intermediate' },
  { id: 'advanced', label: 'Advanced' },
];

const HIGHLIGHTS = [
  {
    id: 'stack',
    icon: Terminal,
    title: '1. Repo Stack Detection',
    description:
      'Maps languages, frameworks, and dependency manifests into a shared RepoAnalysis contract.',
    preview: 'Auto-detects Python, TypeScript, frameworks & dependencies.',
  },
  {
    id: 'tests',
    icon: Sparkles,
    title: '2. Independent Test Synthesis',
    description:
      'Solutions and test suites are generated separately from acceptance criteria to avoid leakage.',
    preview: 'generate_tests(task) never sees candidate Solution files.',
  },
  {
    id: 'sandbox',
    icon: ShieldCheck,
    title: '3. Sandbox Verification',
    description:
      'Runs each solution against its tests with timeouts and outputs reliability and diversity scores.',
    preview: 'Isolated runner with per-task pass/fail telemetry.',
  },
];

export const HomePage: React.FC<HomePageProps> = ({
  initialRepoUrl,
  isSubmitting,
  error,
  onStartAnalysis,
}) => {
  const [repoUrl, setRepoUrl] = useState(initialRepoUrl);
  const [numTasks, setNumTasks] = useState<number>(3);
  const [experienceLevel, setExperienceLevel] = useState<ExperienceLevel>('intermediate');
  const [activeCard, setActiveCard] = useState<string>('stack');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!repoUrl.trim() || isSubmitting) return;
    onStartAnalysis(repoUrl.trim(), numTasks, experienceLevel);
  };

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col justify-between gap-4">
      {/* Hero section stretching full width & remaining height inside window */}
      <section className="cl-card relative flex min-h-0 flex-1 items-center overflow-hidden rounded-2xl">
        {/* Cold Blue + Laguna ambient gradient backdrop */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(700px circle at 20% 25%, rgba(125,226,223,0.22), transparent 60%), radial-gradient(650px circle at 80% 75%, rgba(53,172,190,0.24), transparent 60%)',
          }}
        />
        <div
          className="absolute inset-0"
          style={{ background: 'var(--cl-hero-overlay)' }}
        />

        <div className="relative z-10 mx-auto w-full max-w-5xl px-6 py-6 text-center sm:px-10 sm:py-8">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[var(--cl-border)] bg-[var(--cl-surface-strong)] px-4 py-1 font-mono text-xs text-[var(--cl-text)] backdrop-blur-sm">
            <Sparkles className="h-3.5 w-3.5 text-[var(--cl-accent-pink)]" />
            <span>Autonomous Repo Benchmark &amp; Validation Pipeline</span>
          </div>

          <h1 className="font-sans text-3xl font-bold tracking-tight text-[var(--cl-text)] sm:text-5xl lg:text-[52px] lg:leading-[1.08]">
            Inspect any codebase with{' '}
            <span className="font-mono">
              <span className="text-[var(--cl-text)]">Code</span>
              <span className="text-[var(--cl-accent-pink)]">Lenz</span>
            </span>
          </h1>
          <p className="mx-auto mt-3 max-w-3xl text-sm leading-relaxed text-[var(--cl-text-secondary)] sm:text-base lg:text-lg">
            Analyze GitHub repositories, synthesize coding tasks, generate solutions and
            independent tests, and verify everything in an isolated sandbox.
          </p>

          <form
            onSubmit={handleSubmit}
            className="cl-card-strong mx-auto mt-5 flex max-w-3xl flex-col gap-2.5 rounded-xl p-2.5 sm:flex-row"
          >
            <div className="relative flex-1">
              <GitBranch className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--cl-accent-pink)]" />
              <input
                type="url"
                required
                value={repoUrl}
                onChange={(e) => setRepoUrl(e.target.value)}
                placeholder="https://github.com/owner/repository"
                aria-label="GitHub Repository URL"
                className="glow-input w-full rounded-lg border border-[var(--cl-border)] bg-[var(--cl-surface-soft)] py-3 pl-10 pr-4 font-mono text-sm text-[var(--cl-text)] placeholder:text-[var(--cl-text-muted)] sm:text-base"
              />
            </div>

            <div className="flex items-center justify-between gap-2 sm:justify-start">
              <div
                className="flex items-center rounded-lg border border-[var(--cl-border)] bg-[var(--cl-surface-soft)] p-1 font-mono text-xs sm:text-sm"
                title="Number of benchmark tasks to generate"
              >
                {TASK_COUNTS.map((count) => (
                  <button
                    key={count}
                    type="button"
                    onClick={() => setNumTasks(count)}
                    className={`rounded-md px-2.5 py-2 transition ${
                      numTasks === count
                        ? 'bg-[var(--cl-accent)] font-semibold text-white'
                        : 'text-[var(--cl-text-muted)] hover:text-[var(--cl-text)]'
                    }`}
                  >
                    {count}t
                  </button>
                ))}
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="glow-btn inline-flex flex-1 items-center justify-center gap-2 rounded-lg px-6 py-3 font-mono text-sm font-semibold active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60 sm:flex-none sm:text-base"
              >
                <span>{isSubmitting ? 'Starting...' : 'Analyze with CodeLenz'}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </form>

          <div className="mx-auto mt-3 flex max-w-3xl flex-wrap items-center justify-center gap-2 text-xs">
            <span className="font-mono text-[var(--cl-text-secondary)]">Skill Level:</span>
            <div
              className="inline-flex items-center rounded-lg border border-[var(--cl-border)] bg-[var(--cl-surface-soft)] p-1 font-mono"
              role="group"
              aria-label="Developer Experience Level"
            >
              {EXPERIENCE_LEVELS.map((lvl) => (
                <button
                  key={lvl.id}
                  type="button"
                  onClick={() => setExperienceLevel(lvl.id)}
                  className={`rounded-md px-3 py-1 text-xs transition ${
                    experienceLevel === lvl.id
                      ? 'bg-[var(--cl-accent)] font-semibold text-white'
                      : 'text-[var(--cl-text-muted)] hover:text-[var(--cl-text)]'
                  }`}
                >
                  {lvl.label}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <p className="mx-auto mt-2.5 max-w-3xl rounded-lg border border-rose-500/50 bg-rose-500/15 px-4 py-2 font-mono text-xs text-[var(--cl-danger)]">
              {error}
            </p>
          )}

          <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2 text-xs text-[var(--cl-text-secondary)] sm:text-sm">
            <span className="font-mono">Try:</span>
            {SAMPLE_REPOS.map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => setRepoUrl(sample)}
                className={`rounded-md border px-3 py-1 font-mono text-xs transition ${
                  repoUrl === sample
                    ? 'border-[var(--cl-border-strong)] bg-[var(--cl-surface-strong)] font-semibold text-[var(--cl-text)]'
                    : 'border-[var(--cl-border)] bg-[var(--cl-surface-soft)] text-[var(--cl-text-secondary)] hover:border-[var(--cl-border-strong)] hover:text-[var(--cl-text)]'
                }`}
              >
                {sample.replace('https://github.com/', '')}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Interactive Architecture Highlights (compact height so they never clip off bottom) */}
      <section className="grid shrink-0 gap-4 md:grid-cols-3">
        {HIGHLIGHTS.map(({ id, icon: Icon, title, description, preview }) => {
          const selected = activeCard === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveCard(id)}
              className={`cl-card rounded-xl p-4 text-left transition duration-200 hover:-translate-y-0.5 ${
                selected ? 'glow-stage-active' : 'hover:border-[var(--cl-border-strong)]'
              }`}
            >
              <div className="flex items-center justify-between">
                <Icon className="h-5 w-5 text-[var(--cl-accent-pink)]" />
                {selected && (
                  <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--cl-accent-pink)]">
                    ● Active
                  </span>
                )}
              </div>
              <h2 className="mt-2 font-mono text-base font-semibold text-[var(--cl-text)] sm:text-lg">
                {title}
              </h2>
              <p className="mt-1 text-xs leading-snug text-[var(--cl-text-secondary)] sm:text-sm">
                {description}
              </p>
              <p className="mt-2 border-t border-[var(--cl-border)] pt-2 font-mono text-xs text-[var(--cl-accent)]">
                &gt; {preview}
              </p>
            </button>
          );
        })}
      </section>
    </div>
  );
};
