import React from 'react';
import type { StageState } from '../types/api';
import { StatusBadge } from './StatusBadge';
import { STAGE_TEXT_COLOR, stageColor, stageStateStyle } from '../utils/stageColors';

interface StageCardProps {
  index: number;
  stage: StageState;
  description: string;
  selected?: boolean;
  onClick?: () => void;
}

export const StageCard: React.FC<StageCardProps> = ({ index, stage, description, selected = false, onClick }) => {
  const isActive = stage.status === 'running';
  const isDone = stage.status === 'done';
  const isFailed = stage.status === 'failed';
  const color = stageColor(stage.name);
  const stateStyle = stageStateStyle(stage.name, stage.status);

  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`cl-card relative flex w-full flex-col justify-between rounded-xl border p-4 text-left transition ${selected ? 'ring-2 ring-[var(--cl-accent)]' : ''} ${isFailed ? 'border-rose-500/65' : ''} ${isActive ? 'shadow-[0_0_18px_var(--stage-glow)]' : ''}`}
      style={{ borderColor: isFailed ? undefined : stateStyle.borderColor, backgroundColor: isActive ? stateStyle.backgroundColor : isDone ? stateStyle.backgroundColor : undefined, ['--stage-glow' as string]: `${color}55` }}
    >
      <div>
        <div className="mb-3 flex items-center justify-between gap-2">
          <span className="relative inline-flex h-7 w-7 items-center justify-center rounded-md border font-mono text-xs font-bold" style={{ borderColor: stateStyle.borderColor, backgroundColor: isActive ? color : isDone ? `${color}26` : 'transparent', color: isActive ? STAGE_TEXT_COLOR : isDone ? color : 'var(--cl-text-muted)' }}>
            {isDone ? '✓' : `0${index + 1}`}
            {stage.status === 'pending' && <i className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full border border-[var(--cl-surface)]" style={{ backgroundColor: color }} />}
          </span>
          <StatusBadge status={stage.status} />
        </div>
        <h3 className="font-mono text-sm font-semibold" style={{ color: isActive ? STAGE_TEXT_COLOR : stage.status === 'pending' ? 'var(--cl-text-muted)' : color }}>{stage.label}</h3>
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
    </button>
  );
};
