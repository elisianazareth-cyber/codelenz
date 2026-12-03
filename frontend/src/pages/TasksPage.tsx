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
      <div className="rounded-xl border border-white/15 bg-[#120a52]/80 p-10 text-center">
        <ListChecks className="mx-auto h-10 w-10 text-[#00ff9c]/80" />
        <h2 className="mt-3 font-mono text-lg font-semibold text-white">
          No Tasks Generated Yet
        </h2>
        <p className="mt-1 text-sm text-[#e6e8ff]/65">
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
          <h1 className="font-mono text-xl font-bold text-white">
            Generated Coding Tasks
          </h1>
          <p className="text-sm text-[#e6e8ff]/70">
            {tasks.length} benchmark tasks synthesized from the repository profile.
          </p>
        </div>

        <div className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#120a52] p-1 font-mono text-xs">
          {FILTERS.map((level) => (
            <button
              key={level}
              type="button"
              onClick={() => setFilter(level)}
              className={`rounded-md px-3 py-1 uppercase transition ${
                filter === level
                  ? 'bg-[#1668ff] font-semibold text-white'
                  : 'text-white/60 hover:text-white'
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
            className="flex flex-col justify-between rounded-xl border border-white/15 bg-[#120a52]/85 p-5 transition duration-200 hover:-translate-y-0.5 hover:border-[#3b82f6]/70"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs text-[#e6e8ff]/60">{task.id}</span>
                <div className="flex items-center gap-2">
                  <span className="rounded border border-white/15 bg-[#0a013e] px-2 py-0.5 font-mono text-[11px] text-[#e6e8ff]/85">
                    {task.language}
                  </span>
                  <StatusBadge status={task.difficulty} />
                </div>
              </div>

              <h2 className="mt-3 font-mono text-base font-semibold text-white">
                {task.title}
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-[#e6e8ff]/80">
                {task.problem_statement}
              </p>

              <div className="mt-4">
                <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-white/75">
                  Requirements
                </h3>
                <ul className="mt-1.5 space-y-1 text-xs text-[#e6e8ff]/75">
                  {task.requirements.map((req, idx) => (
                    <li key={idx} className="flex gap-2">
                      <span className="text-[#00ff9c]">•</span>
                      <span>{req}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-4">
                <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-white/75">
                  Acceptance Criteria
                </h3>
                <ul className="mt-1.5 space-y-1 text-xs text-[#e6e8ff]/75">
                  {task.acceptance_criteria.map((ac, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <CheckSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#00ff9c]" />
                      <span>{ac}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onInspectTask(task.id)}
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-white/20 bg-white/[0.05] px-4 py-2 font-mono text-xs font-semibold text-white transition hover:border-[#1668ff] hover:bg-[#1668ff]"
            >
              <Code2 className="h-4 w-4 text-[#00ff9c]" />
              <span>Inspect Solution &amp; Tests</span>
            </button>
          </article>
        ))}
      </div>
    </div>
  );
};
