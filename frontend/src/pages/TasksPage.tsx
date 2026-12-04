import React, { useState } from 'react';
import { CheckSquare, Code2, ListChecks } from 'lucide-react';
import type { DifficultyLevel, Task } from '../types/api';
import { StatusBadge } from '../components/StatusBadge';

interface TasksPageProps {
  tasks: Task[];
  onInspectTask: (taskId: string) => void;
}

const FILTERS: Array<'all' | DifficultyLevel> = ['all', 'easy', 'medium', 'hard'];

export const TasksPage: React.FC<TasksPageProps> = ({ tasks, onInspectTask }) => {
  const [filter, setFilter] = useState<'all' | DifficultyLevel>('all');

  if (tasks.length === 0) {
    return (
      <div className="cl-card rounded-xl p-10 text-center">
        <ListChecks className="mx-auto h-10 w-10 text-[var(--cl-accent-pink)]" />
        <h2 className="mt-3 font-mono text-lg font-semibold text-[var(--cl-text)]">
          No Tasks Generated Yet
        </h2>
        <p className="mt-1 text-sm text-[var(--cl-text-secondary)]">
          Run the pipeline from Home to generate coding tasks for a repository.
        </p>
      </div>
    );
  }

  const visibleTasks =
    filter === 'all' ? tasks : tasks.filter((t) => t.difficulty === filter);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-mono text-xl font-bold text-[var(--cl-text)]">
            Generated Coding Tasks
          </h1>
          <p className="text-sm text-[var(--cl-text-secondary)]">
            {tasks.length} benchmark tasks synthesized from the repository profile.
          </p>
        </div>

        <div className="cl-card flex items-center gap-1.5 rounded-lg p-1 font-mono text-xs">
          {FILTERS.map((level) => (
            <button
              key={level}
              type="button"
              onClick={() => setFilter(level)}
              className={`rounded-md px-3 py-1 uppercase transition ${
                filter === level
                  ? 'glow-btn font-semibold'
                  : 'text-[var(--cl-text-muted)] hover:text-[var(--cl-text)]'
              }`}
            >
              {level}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        {visibleTasks.map((task) => (
          <article
            key={task.id}
            className="cl-card flex flex-col justify-between rounded-xl p-5 transition duration-200 hover:-translate-y-0.5 hover:border-[var(--cl-border-strong)]"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs text-[var(--cl-text-muted)]">{task.id}</span>
                <div className="flex items-center gap-2">
                  <span className="rounded border border-[var(--cl-border)] bg-[var(--cl-surface-soft)] px-2 py-0.5 font-mono text-[11px] text-[var(--cl-text)]">
                    {task.language}
                  </span>
                  <StatusBadge status={task.difficulty} />
                </div>
              </div>

              <h2 className="mt-3 font-mono text-base font-semibold text-[var(--cl-text)]">
                {task.title}
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-[var(--cl-text-secondary)]">
                {task.problem_statement}
              </p>

              <div className="mt-4">
                <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--cl-text-muted)]">
                  Requirements
                </h3>
                <ul className="mt-1.5 space-y-1 text-xs text-[var(--cl-text-secondary)]">
                  {task.requirements.map((req, idx) => (
                    <li key={idx} className="flex gap-2">
                      <span className="text-[var(--cl-accent-pink)]">•</span>
                      <span>{req}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-4">
                <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--cl-text-muted)]">
                  Acceptance Criteria
                </h3>
                <ul className="mt-1.5 space-y-1 text-xs text-[var(--cl-text-secondary)]">
                  {task.acceptance_criteria.map((ac, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <CheckSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--cl-accent)]" />
                      <span>{ac}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onInspectTask(task.id)}
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[var(--cl-border)] bg-[var(--cl-surface-soft)] px-4 py-2 font-mono text-xs font-semibold text-[var(--cl-text)] transition hover:border-[var(--cl-border-strong)] hover:bg-[var(--cl-accent)] hover:text-white"
            >
              <Code2 className="h-4 w-4 text-[var(--cl-accent-pink)]" />
              <span>Inspect Solution &amp; Tests</span>
            </button>
          </article>
        ))}
      </div>
    </div>
  );
};
