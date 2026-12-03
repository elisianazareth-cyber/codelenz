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
      <div className="rounded-xl border border-[#1f1a6b] bg-[#120a52] p-10 text-center">
        <Code2 className="mx-auto h-10 w-10 text-[#00ff9c]/70" />
        <h2 className="mt-3 font-mono text-lg font-semibold text-[#e6e8ff]">
          No Solutions or Tests Available
        </h2>
        <p className="mt-1 text-sm text-[#e6e8ff]/65">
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
          <h1 className="font-mono text-xl font-bold text-[#e6e8ff]">
            Solution &amp; Test Viewer
          </h1>
          <p className="text-sm text-[#e6e8ff]/70">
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
                    ? 'border-[#3b82f6] bg-[#1668ff] font-semibold text-white shadow-[0_6px_18px_rgba(22,104,255,0.3)]'
                    : 'border-white/15 bg-[#120a52] text-[#e6e8ff]/80 hover:border-white/35 hover:text-white'
                }`}
              >
                {task.id}: {task.title}
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected task summary banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#1f1a6b] bg-[#120a52] px-5 py-3.5">
        <div className="flex items-center gap-3">
          <span className="font-mono text-sm font-semibold text-[#e6e8ff]">
            {activeTask.title}
          </span>
          <StatusBadge status={activeTask.difficulty} />
        </div>
        <div className="flex items-center gap-2 font-mono text-xs text-[#00ff9c]">
          <ShieldAlert className="h-4 w-4" />
          <span>Independent Test Isolation Enabled</span>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        {/* Solution Column */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-mono text-sm font-semibold text-[#e6e8ff]">
              <Code2 className="h-4 w-4 text-[#00ff9c]" />
              <span>Generated Solution</span>
            </h2>
            {solution && (
              <span className="font-mono text-xs text-[#e6e8ff]/65">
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
            <div className="rounded-xl border border-[#1f1a6b] bg-[#120a52] p-6 text-sm text-[#e6e8ff]/60">
              Solution pending...
            </div>
          )}
        </section>

        {/* Independent Test Suite Column */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-mono text-sm font-semibold text-[#e6e8ff]">
              <FlaskConical className="h-4 w-4 text-[#00ff9c]" />
              <span>Independent Test Suite</span>
            </h2>
            {testSuite && (
              <span className="font-mono text-xs text-[#00ff9c]">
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
            <div className="rounded-xl border border-[#1f1a6b] bg-[#120a52] p-6 text-sm text-[#e6e8ff]/60">
              Test suite pending...
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
