import React from 'react';
import { ArrowRight, Layers, Package } from 'lucide-react';
import type { PipelineRunStatus, StageState } from '../types/api';
import type { PageId } from '../components/Navbar';
import { StageCard } from '../components/StageCard';
import { StatusBadge } from '../components/StatusBadge';

interface PipelinePageProps {
  run: PipelineRunStatus | null;
  onNavigate: (page: PageId) => void;
}

const DEFAULT_STAGES: StageState[] = [
  { name: 'repo_analysis', label: 'Repository Analysis', status: 'pending', started_at: null, finished_at: null, error: null },
  { name: 'task_generation', label: 'Task Generation', status: 'pending', started_at: null, finished_at: null, error: null },
  { name: 'solution_generation', label: 'Solution Generation', status: 'pending', started_at: null, finished_at: null, error: null },
  { name: 'test_generation', label: 'Test Generation', status: 'pending', started_at: null, finished_at: null, error: null },
  { name: 'validation', label: 'Validation & Report', status: 'pending', started_at: null, finished_at: null, error: null },
];

const STAGE_DESCRIPTIONS: Record<string, string> = {
  repo_analysis: 'Inspects repository tree, languages, frameworks, and purpose.',
  task_generation: 'Synthesizes diverse coding tasks grounded in the repo.',
  solution_generation: 'Produces candidate implementation files per task.',
  test_generation: 'Builds tests solely from task acceptance criteria.',
  validation: 'Runs isolated checks and aggregates reliability metrics.',
};

export const PipelinePage: React.FC<PipelinePageProps> = ({ run, onNavigate }) => {
  const stages = run?.stages?.length ? run.stages : DEFAULT_STAGES;
  const doneCount = stages.filter((s) => s.status === 'done').length;
  const progressPct = Math.round((doneCount / stages.length) * 100);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#1f1a6b] bg-[#120a52] p-5">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="font-mono text-xl font-bold text-[#e6e8ff]">
              Pipeline Progress
            </h1>
            {run && <StatusBadge status={run.status} />}
          </div>
          <p className="mt-1 font-mono text-xs text-[#e6e8ff]/70">
            {run ? `Run ${run.run_id} · ${run.repo_url}` : 'Start an analysis from the Home page to watch live stages.'}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-right font-mono text-xs">
            <div className="text-[#00ff9c]">{progressPct}% complete</div>
            <div className="text-[#e6e8ff]/60">
              {doneCount}/{stages.length} stages
            </div>
          </div>
          {run?.status === 'done' && (
            <button
              type="button"
              onClick={() => onNavigate('report')}
              className="glow-btn inline-flex items-center gap-1.5 rounded-lg bg-[#1668ff] px-4 py-2 font-mono text-xs font-semibold text-white hover:bg-[#2575ff]"
            >
              <span>View Report</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Progress bar */}
      <div className="h-2 w-full overflow-hidden rounded-full border border-[#1f1a6b] bg-[#120a52]">
        <div
          className="h-full bg-[#00ff9c] transition-all duration-300"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* 5-Stage Stepper */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {stages.map((stage, index) => (
          <StageCard
            key={stage.name}
            index={index}
            stage={stage}
            description={STAGE_DESCRIPTIONS[stage.name] || ''}
          />
        ))}
      </div>

      {/* RepoAnalysis card once Stage 1 finishes */}
      {run?.analysis && (
        <div className="rounded-xl border border-[#1f1a6b] bg-[#120a52] p-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-mono text-base font-semibold text-[#00ff9c]">
              Stage 1 Output · Repository Analysis
            </h2>
            <span className="font-mono text-xs text-[#e6e8ff]/60">
              {run.analysis.repo_url}
            </span>
          </div>

          <p className="text-sm leading-relaxed text-[#e6e8ff]/85">
            {run.analysis.purpose_summary}
          </p>
          <p className="mt-2 text-xs text-[#e6e8ff]/65">
            {run.analysis.structure_summary}
          </p>

          <div className="mt-6 grid gap-6 md:grid-cols-2">
            <div>
              <h3 className="mb-2.5 flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-wider text-[#e6e8ff]/80">
                <Layers className="h-4 w-4 text-[#00ff9c]" />
                Languages
              </h3>
              <div className="space-y-2.5">
                {run.analysis.languages.map((lang) => (
                  <div key={lang.name}>
                    <div className="mb-1 flex justify-between font-mono text-xs">
                      <span>{lang.name}</span>
                      <span className="text-[#00ff9c]">{lang.percent.toFixed(1)}%</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-[#0a013e]">
                      <div
                        className="h-full rounded-full bg-[#00ff9c]"
                        style={{ width: `${Math.min(100, lang.percent)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <h3 className="mb-2 flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-wider text-[#e6e8ff]/80">
                  <Package className="h-4 w-4 text-[#00ff9c]" />
                  Frameworks &amp; Dependencies
                </h3>
                <div className="flex flex-wrap gap-2">
                  {run.analysis.frameworks.map((fw) => (
                    <span
                      key={fw}
                      className="rounded-md border border-[#00ff9c]/40 bg-[#00ff9c]/10 px-2.5 py-1 font-mono text-xs text-[#00ff9c]"
                    >
                      {fw}
                    </span>
                  ))}
                  {run.analysis.dependencies.map((dep) => (
                    <span
                      key={dep}
                      className="rounded-md border border-[#1f1a6b] bg-[#0a013e] px-2.5 py-1 font-mono text-xs text-[#e6e8ff]/80"
                    >
                      {dep}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
