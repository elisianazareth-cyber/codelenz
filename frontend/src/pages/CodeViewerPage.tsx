import React from 'react';
import { Code2, FlaskConical, ShieldAlert } from 'lucide-react';
import type { Solution, Task, TestSuite } from '../types/api';
import { CodeBlock } from '../components/CodeBlock';
import { StatusBadge } from '../components/StatusBadge';

interface CodeViewerPageProps {
  tasks: Task[];
  solutions: Solution[];
  testSuites: TestSuite[];
  selectedTaskId: string | null;
  onSelectTask: (taskId: string) => void;
}

export const CodeViewerPage: React.FC<CodeViewerPageProps> = ({
  tasks,
  solutions,
  testSuites,
  selectedTaskId,
  onSelectTask,
}) => {
  if (tasks.length === 0) {
    return (
      <div className="cl-card rounded-xl p-10 text-center">
        <Code2 className="mx-auto h-10 w-10 text-[var(--cl-accent-pink)]" />
        <h2 className="mt-3 font-mono text-lg font-semibold text-[var(--cl-text)]">
          No Solutions or Tests Available
        </h2>
        <p className="mt-1 text-sm text-[var(--cl-text-secondary)]">
          Run the pipeline first to inspect generated solutions and independent test suites.
        </p>
      </div>
    );
  }

  const activeTask = tasks.find((t) => t.id === selectedTaskId) || tasks[0];
  const solution = solutions.find((s) => s.task_id === activeTask.id);
  const testSuite = testSuites.find((ts) => ts.task_id === activeTask.id);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-mono text-xl font-bold text-[var(--cl-text)]">
            Solution &amp; Test Viewer
          </h1>
          <p className="text-sm text-[var(--cl-text-secondary)]">
            Tests are generated strictly from acceptance criteria, independent of the solution.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {tasks.map((task) => {
            const selected = task.id === activeTask.id;
            return (
              <button
                key={task.id}
                type="button"
                onClick={() => onSelectTask(task.id)}
                className={`rounded-lg border px-3 py-1.5 font-mono text-xs transition ${
                  selected
                    ? 'glow-btn border-transparent font-semibold'
                    : 'border-[var(--cl-border)] bg-[var(--cl-surface)] text-[var(--cl-text-secondary)] hover:border-[var(--cl-border-strong)] hover:text-[var(--cl-text)]'
                }`}
              >
                {task.id}: {task.title}
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected task summary banner */}
      <div className="cl-card flex flex-wrap items-center justify-between gap-3 rounded-xl px-5 py-3.5">
        <div className="flex items-center gap-3">
          <span className="font-mono text-sm font-semibold text-[var(--cl-text)]">
            {activeTask.title}
          </span>
          <StatusBadge status={activeTask.difficulty} />
        </div>
        <div className="flex items-center gap-2 font-mono text-xs text-[var(--cl-accent-pink)]">
          <ShieldAlert className="h-4 w-4" />
          <span>Independent Test Isolation Enabled</span>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        {/* Solution Column */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-mono text-sm font-semibold text-[var(--cl-text)]">
              <Code2 className="h-4 w-4 text-[var(--cl-accent)]" />
              <span>Generated Solution</span>
            </h2>
            {solution && (
              <span className="font-mono text-xs text-[var(--cl-text-muted)]">
                {solution.language}
              </span>
            )}
          </div>

          {solution ? (
            solution.files.map((file) => (
              <CodeBlock
                key={file.path}
                filename={file.path}
                language={solution.language}
                code={file.content}
              />
            ))
          ) : (
            <div className="cl-card rounded-xl p-6 text-sm text-[var(--cl-text-muted)]">
              Solution pending...
            </div>
          )}
        </section>

        {/* Independent Test Suite Column */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-mono text-sm font-semibold text-[var(--cl-text)]">
              <FlaskConical className="h-4 w-4 text-[var(--cl-accent-pink)]" />
              <span>Independent Test Suite</span>
            </h2>
            {testSuite && (
              <span className="font-mono text-xs text-[var(--cl-accent-pink)]">
                framework: {testSuite.framework}
              </span>
            )}
          </div>

          {testSuite ? (
            testSuite.files.map((file) => (
              <CodeBlock
                key={file.path}
                filename={file.path}
                language={testSuite.framework}
                code={file.content}
              />
            ))
          ) : (
            <div className="cl-card rounded-xl p-6 text-sm text-[var(--cl-text-muted)]">
              Test suite pending...
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
