import React from 'react';
import { CheckCircle2, Clock, Loader2, XCircle } from 'lucide-react';
import type { DifficultyLevel, StageStatus } from '../types/api';

type BadgeVariant = StageStatus | DifficultyLevel | 'passed' | 'error';

interface StatusBadgeProps {
  status: BadgeVariant;
  label?: string;
}

const STYLE_MAP: Record<BadgeVariant, string> = {
  pending: 'border-[#1f1a6b] bg-[#120a52] text-[#e6e8ff]/75',
  running: 'border-[#00ff9c]/70 bg-[#00ff9c]/10 text-[#00ff9c] shadow-neon',
  done: 'border-[#00ff9c]/60 bg-[#00ff9c]/15 text-[#00ff9c]',
  passed: 'border-[#00ff9c]/60 bg-[#00ff9c]/15 text-[#00ff9c]',
  failed: 'border-[#ff4d5e]/70 bg-[#ff4d5e]/15 text-[#ff4d5e]',
  error: 'border-[#ff4d5e]/70 bg-[#ff4d5e]/15 text-[#ff4d5e]',
  easy: 'border-[#00ff9c]/50 bg-[#00ff9c]/10 text-[#00ff9c]',
  medium: 'border-amber-400/50 bg-amber-400/10 text-amber-300',
  hard: 'border-[#ff4d5e]/60 bg-[#ff4d5e]/15 text-[#ff4d5e]',
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, label }) => {
  const renderIcon = () => {
    switch (status) {
      case 'running':
        return <Loader2 className="h-3.5 w-3.5 animate-spin" />;
      case 'done':
      case 'passed':
        return <CheckCircle2 className="h-3.5 w-3.5" />;
      case 'failed':
      case 'error':
        return <XCircle className="h-3.5 w-3.5" />;
      case 'pending':
        return <Clock className="h-3.5 w-3.5" />;
      default:
        return null;
    }
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-xs font-medium uppercase tracking-wide ${STYLE_MAP[status]}`}
    >
      {renderIcon()}
      <span>{label || status}</span>
    </span>
  );
};
