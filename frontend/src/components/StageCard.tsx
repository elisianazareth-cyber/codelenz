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
      className={`relative flex flex-col justify-between rounded-xl border bg-[#120a52] p-4 transition ${
        isActive
          ? 'glow-stage-active border-[#00ff9c]'
          : isFailed
          ? 'border-[#ff4d5e]/80'
          : isDone
          ? 'border-[#00ff9c]/45'
          : 'border-[#1f1a6b]'
      }`}
    >
      <div>
        <div className="mb-3 flex items-center justify-between gap-2">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#1f1a6b] bg-[#0a013e] font-mono text-xs font-bold text-[#00ff9c]">
            0{index + 1}
          </span>
          <StatusBadge status={stage.status} />
        </div>
        <h3 className="font-mono text-sm font-semibold text-[#e6e8ff]">{stage.label}</h3>
        <p className="mt-1.5 text-xs leading-relaxed text-[#e6e8ff]/70">{description}</p>
      </div>

      {stage.error ? (
        <p className="mt-3 rounded-md border border-[#ff4d5e]/40 bg-[#ff4d5e]/10 p-2 font-mono text-[11px] text-[#ff4d5e]">
          {stage.error}
        </p>
      ) : (
        <div className="mt-3 flex items-center justify-between font-mono text-[11px] text-[#e6e8ff]/50">
          <span>{stage.name}</span>
          <span>{stage.finished_at ? 'completed' : stage.started_at ? 'in progress' : 'queued'}</span>
        </div>
      )}
    </div>
  );
};
