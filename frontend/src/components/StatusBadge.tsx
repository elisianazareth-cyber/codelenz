import React from 'react';
import { CheckCircle2, Clock, Loader2, XCircle } from 'lucide-react';
import type { DifficultyLevel, StageStatus } from '../types/api';

type BadgeVariant = StageStatus | DifficultyLevel | 'passed' | 'error';

interface StatusBadgeProps {
  status: BadgeVariant;
  label?: string;
}

const STYLE_MAP: Record<BadgeVariant, string> = {
  pending:
    'border-[#1A1D2E]/20 bg-[#1A1D2E]/5 text-[#1A1D2E]/75 dark:border-[#7DE2DF]/25 dark:bg-[#1A1D2E]/80 dark:text-[#F9FAFB]/75',
  running:
    'border-[#35ACBE] bg-[#7DE2DF]/25 text-[#1A1D2E] shadow-neon dark:border-[#7DE2DF]/80 dark:bg-[#7DE2DF]/15 dark:text-[#7DE2DF]',
  done:
    'border-[#35ACBE]/60 bg-[#7DE2DF]/25 text-[#0E5E6F] dark:border-[#7DE2DF]/60 dark:bg-[#7DE2DF]/15 dark:text-[#7DE2DF]',
  passed:
    'border-[#35ACBE]/60 bg-[#7DE2DF]/25 text-[#0E5E6F] dark:border-[#7DE2DF]/60 dark:bg-[#7DE2DF]/15 dark:text-[#7DE2DF]',
  failed:
    'border-rose-500/50 bg-rose-500/15 text-rose-700 dark:border-rose-400/60 dark:bg-rose-500/15 dark:text-rose-300',
  error:
    'border-rose-500/50 bg-rose-500/15 text-rose-700 dark:border-rose-400/60 dark:bg-rose-500/15 dark:text-rose-300',
  easy:
    'border-[#FACC15]/70 bg-[#FACC15]/20 text-amber-800 dark:border-[#FACC15]/70 dark:bg-[#FACC15]/15 dark:text-[#FACC15]',
  medium:
    'border-[#FB923C]/70 bg-[#FB923C]/20 text-orange-800 dark:border-[#FB923C]/70 dark:bg-[#FB923C]/15 dark:text-[#FB923C]',
  hard:
    'border-[#F43F5E]/70 bg-[#F43F5E]/20 text-rose-800 dark:border-[#F43F5E]/70 dark:bg-[#F43F5E]/15 dark:text-[#F43F5E]',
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
