import React, { useState } from 'react';
import { ArrowRight, GitBranch, ShieldCheck, Sparkles, Terminal } from 'lucide-react';

interface HomePageProps {
  initialRepoUrl: string;
  isSubmitting: boolean;
  error: string | null;
  onStartAnalysis: (repoUrl: string, numTasks: number) => void;
}

const SAMPLE_REPOS = [
  'https://github.com/tiangolo/fastapi',
  'https://github.com/pallets/flask',
  'https://github.com/vitejs/vite',
];

const TASK_COUNTS = [3, 5, 8];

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
  const [activeCard, setActiveCard] = useState<string>('stack');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!repoUrl.trim() || isSubmitting) return;
    onStartAnalysis(repoUrl.trim(), numTasks);
  };

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col justify-between gap-4">
      {/* Hero section stretching full width & remaining height inside window */}
      <section className="relative flex min-h-0 flex-1 items-center overflow-hidden rounded-2xl border border-white/15 shadow-2xl">
        <div
          className="absolute inset-0 bg-cover bg-center bg-no-repeat"
          style={{ backgroundImage: "url('/codelenz-logo-bg.png')" }}
        />
        <div
          className="absolute inset-0"
          style={{ backgroundColor: 'rgba(10, 1, 62, 0.55)' }}
        />

        <div className="relative z-10 mx-auto w-full max-w-5xl px-6 py-6 text-center sm:px-10 sm:py-8">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/20 bg-[#0a013e]/80 px-4 py-1 font-mono text-xs text-white/90 backdrop-blur-sm">
            <Sparkles className="h-3.5 w-3.5 text-[#00ff9c]" />
            <span>Autonomous Repo Benchmark &amp; Validation Pipeline</span>
          </div>

          <h1 className="font-sans text-3xl font-bold tracking-tight text-white sm:text-5xl lg:text-[52px] lg:leading-[1.08]">
            Inspect any codebase with{' '}
            <span className="font-mono">
              <span className="text-white">Code</span>
              <span className="text-[#00ff9c]">Lenz</span>
            </span>
          </h1>
          <p className="mx-auto mt-3 max-w-3xl text-sm leading-relaxed text-[#e6e8ff]/90 sm:text-base lg:text-lg">
            Analyze GitHub repositories, synthesize coding tasks, generate solutions and
            independent tests, and verify everything in an isolated sandbox.
          </p>

          <form
            onSubmit={handleSubmit}
            className="mx-auto mt-5 flex max-w-3xl flex-col gap-2.5 rounded-xl border border-white/15 bg-[#0a013e]/85 p-2.5 backdrop-blur-md sm:flex-row"
          >
            <div className="relative flex-1">
              <GitBranch className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#00ff9c]" />
              <input
                type="url"
                required
                value={repoUrl}
                onChange={(e) => setRepoUrl(e.target.value)}
                placeholder="https://github.com/owner/repository"
                aria-label="GitHub Repository URL"
                className="glow-input w-full rounded-lg border border-white/15 bg-[#120a52]/90 py-3 pl-10 pr-4 font-mono text-sm text-white placeholder:text-white/40 sm:text-base"
              />
            </div>

            <div className="flex items-center justify-between gap-2 sm:justify-start">
              <div
                className="flex items-center rounded-lg border border-white/15 bg-[#120a52]/90 p-1 font-mono text-xs sm:text-sm"
                title="Number of benchmark tasks to generate"
              >
                {TASK_COUNTS.map((count) => (
                  <button
                    key={count}
                    type="button"
                    onClick={() => setNumTasks(count)}
                    className={`rounded-md px-2.5 py-2 transition ${
                      numTasks === count
                        ? 'bg-white/15 font-semibold text-white'
                        : 'text-white/55 hover:text-white'
                    }`}
                  >
                    {count}t
                  </button>
                ))}
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="glow-btn inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#1668ff] px-6 py-3 font-mono text-sm font-semibold text-white hover:bg-[#2575ff] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60 sm:flex-none sm:text-base"
              >
                <span>{isSubmitting ? 'Starting...' : 'Analyze with CodeLenz'}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </form>

          {error && (
            <p className="mx-auto mt-2.5 max-w-3xl rounded-lg border border-[#ff4d5e]/50 bg-[#ff4d5e]/15 px-4 py-2 font-mono text-xs text-[#ff4d5e]">
              {error}
            </p>
          )}

          <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2 text-xs text-white/75 sm:text-sm">
            <span className="font-mono">Try:</span>
            {SAMPLE_REPOS.map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => setRepoUrl(sample)}
                className={`rounded-md border px-3 py-1 font-mono text-xs transition ${
                  repoUrl === sample
                    ? 'border-white/40 bg-white/15 text-white'
                    : 'border-white/15 bg-[#120a52]/75 text-white/80 hover:border-white/35 hover:text-white'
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
              className={`rounded-xl border p-4 text-left transition duration-200 hover:-translate-y-0.5 ${
                selected
                  ? 'border-[#3b82f6]/70 bg-[#120a52] shadow-[0_12px_32px_rgba(22,104,255,0.16)]'
                  : 'border-white/10 bg-[#120a52]/70 hover:border-white/25'
              }`}
            >
              <div className="flex items-center justify-between">
                <Icon className="h-5 w-5 text-[#00ff9c]" />
                {selected && (
                  <span className="font-mono text-[11px] uppercase tracking-wider text-[#00ff9c]">
                    ● Active
                  </span>
                )}
              </div>
              <h2 className="mt-2 font-mono text-base font-semibold text-white sm:text-lg">
                {title}
              </h2>
              <p className="mt-1 text-xs leading-snug text-[#e6e8ff]/75 sm:text-sm">
                {description}
              </p>
              <p className="mt-2 border-t border-white/10 pt-2 font-mono text-xs text-[#93c5fd]">
                &gt; {preview}
              </p>
            </button>
          );
        })}
      </section>
    </div>
  );
};
