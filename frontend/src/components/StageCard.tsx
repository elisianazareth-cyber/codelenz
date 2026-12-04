import React from 'react';
import type { StageState } from '../types/api';
import { StatusBadge } from './StatusBadge';

interface StageCardProps {
  index: number;
  stage: StageState;
  description: string;
}

export const StageCard: React.FC<StageCardProps> = ({ index, stage, description }) => {
  const isActive = stage.status === 'running';
  const isDone = stage.status === 'done';
  const isFailed = stage.status === 'failed';

  return (
    <div
      className={`cl-card relative flex flex-col justify-between rounded-xl p-4 transition ${
        isActive
          ? 'glow-stage-active'
          : isFailed
          ? 'border-rose-500/65'
          : isDone
          ? 'border-[#35ACBE]/60'
          : ''
      }`}
    >
      <div>
        <div className="mb-3 flex items-center justify-between gap-2">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[var(--cl-border)] bg-[var(--cl-surface-soft)] font-mono text-xs font-bold text-[var(--cl-accent-pink)]">
            0{index + 1}
          </span>
          <StatusBadge status={stage.status} />
        </div>
        <h3 className="font-mono text-sm font-semibold text-[var(--cl-text)]">{stage.label}</h3>
        <p className="mt-1.5 text-xs leading-relaxed text-[var(--cl-text-secondary)]">{description}</p>
      </div>

      {stage.error ? (
        <p className="mt-3 rounded-md border border-rose-500/45 bg-rose-500/10 p-2 font-mono text-[11px] text-[var(--cl-danger)]">
          {stage.error}
        </p>
      ) : (
        <div className="mt-3 flex items-center justify-between font-mono text-[11px] text-[var(--cl-text-muted)]">
          <span>{stage.name}</span>
          <span>{stage.finished_at ? 'completed' : stage.started_at ? 'in progress' : 'queued'}</span>
        </div>
      )}
    </div>
  );
};
