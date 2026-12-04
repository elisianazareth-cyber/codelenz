import React, { useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';

interface TerminalLine {
  prefix: '>' | '✓';
  text: string;
  isSuccess?: boolean;
}

interface RepoPreset {
  id: string;
  label: string;
  url: string;
  reliability: string;
  lines: TerminalLine[];
}

const REPO_PRESETS: RepoPreset[] = [
  {
    id: 'fastapi',
    label: 'fastapi',
    url: 'https://github.com/tiangolo/fastapi',
    reliability: '97.0%',
    lines: [
      { prefix: '>', text: 'analyzing repo...' },
      { prefix: '>', text: 'languages: Python 78%, TypeScript 22%' },
      { prefix: '>', text: 'generating 5 tasks...' },
      { prefix: '>', text: 'running tests...' },
      { prefix: '✓', text: 'report ready  reliability 97%', isSuccess: true },
    ],
  },
  {
    id: 'vite',
    label: 'vite',
    url: 'https://github.com/vitejs/vite',
    reliability: '94.5%',
    lines: [
      { prefix: '>', text: 'analyzing repo...' },
      { prefix: '>', text: 'languages: TypeScript 89%, JavaScript 11%' },
      { prefix: '>', text: 'generating 5 tasks...' },
      { prefix: '>', text: 'running tests...' },
      { prefix: '✓', text: 'report ready  reliability 94.5%', isSuccess: true },
    ],
  },
  {
    id: 'flask',
    label: 'flask',
    url: 'https://github.com/pallets/flask',
    reliability: '98.2%',
    lines: [
      { prefix: '>', text: 'analyzing repo...' },
      { prefix: '>', text: 'languages: Python 96%, Shell 4%' },
      { prefix: '>', text: 'generating 5 tasks...' },
      { prefix: '>', text: 'running tests...' },
      { prefix: '✓', text: 'report ready  reliability 98.2%', isSuccess: true },
    ],
  },
];

export const PipelineTerminal: React.FC = () => {
  const [presetIndex, setPresetIndex] = useState(0);
  const [lineIndex, setLineIndex] = useState(0);
  const [charIndex, setCharIndex] = useState(0);
  const [pauseTick, setPauseTick] = useState(false);

  const activePreset = REPO_PRESETS[presetIndex];
  const lines = activePreset.lines;

  const restartAnimation = (nextPresetIndex = presetIndex) => {
    setPresetIndex(nextPresetIndex);
    setLineIndex(0);
    setCharIndex(0);
    setPauseTick(false);
  };

  useEffect(() => {
    if (pauseTick) {
      const resetTimer = window.setTimeout(() => {
        setLineIndex(0);
        setCharIndex(0);
        setPauseTick(false);
      }, 2400);
      return () => window.clearTimeout(resetTimer);
    }

    const currentLine = lines[lineIndex];
    const fullLength = currentLine.text.length;

    if (charIndex < fullLength) {
      const charTimer = window.setTimeout(() => {
        setCharIndex((c) => c + 1);
      }, 26);
      return () => window.clearTimeout(charTimer);
    }

    const nextTimer = window.setTimeout(() => {
      if (lineIndex + 1 < lines.length) {
        setLineIndex((l) => l + 1);
        setCharIndex(0);
      } else {
        setPauseTick(true);
      }
    }, 420);

    return () => window.clearTimeout(nextTimer);
  }, [lineIndex, charIndex, pauseTick, lines]);

  return (
    <div className="cl-card group relative h-full min-h-[380px] w-full overflow-hidden rounded-[28px] transition duration-300 hover:border-[var(--cl-border-strong)] lg:min-h-[480px]">
      {/* Dark Knight + Laguna + Cold Blue terminal surface */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(480px circle at 85% 15%, rgba(125,226,223,0.12), transparent 60%), linear-gradient(160deg, #1A1D2E 0%, #141827 55%, #122431 100%)',
        }}
        aria-hidden="true"
      />

      <div className="relative z-10 flex h-full flex-col">
        {/* Interactive terminal header bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#7DE2DF]/20 px-5 py-3.5 sm:px-6">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-[#F9FAFB]/35" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#35ACBE]/75" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#7DE2DF]" />
            <span className="ml-2 font-mono text-[11px] uppercase tracking-[0.16em] text-[#F9FAFB]/55">
              codelenz · cli
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {REPO_PRESETS.map((preset, idx) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => restartAnimation(idx)}
                className={`rounded-md border px-2 py-0.5 font-mono text-[10px] transition ${
                  idx === presetIndex
                    ? 'border-[#7DE2DF]/65 bg-[#35ACBE]/25 text-[#F9FAFB]'
                    : 'border-[#7DE2DF]/20 bg-[#1A1D2E]/60 text-[#7DE2DF]/75 hover:border-[#7DE2DF]/50 hover:text-[#F9FAFB]'
                }`}
              >
                {preset.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => restartAnimation(presetIndex)}
              title="Replay pipeline animation"
              className="ml-1 rounded-md border border-[#7DE2DF]/20 bg-[#1A1D2E]/60 p-1 text-[#7DE2DF]/75 transition hover:border-[#7DE2DF]/50 hover:text-[#F9FAFB]"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          </div>
        </div>

        {/* Animated pipeline stdout */}
        <div className="flex flex-1 flex-col justify-between p-6 sm:p-8">
          <div className="space-y-4 font-mono text-xs leading-relaxed sm:text-sm">
            <div className="text-[#7DE2DF]/70">
              $ codelenz run {activePreset.url}
            </div>

            {lines.slice(0, lineIndex + 1).map((item, idx) => {
              const isCurrent = idx === lineIndex;
              const visibleText = isCurrent ? item.text.slice(0, charIndex) : item.text;

              return (
                <div
                  key={`${activePreset.id}-${item.text}`}
                  onClick={() => {
                    setLineIndex(idx);
                    setCharIndex(item.text.length);
                  }}
                  className="flex cursor-pointer items-start gap-2.5 rounded-md px-1.5 py-0.5 tracking-tight transition hover:bg-white/[0.04]"
                >
                  <span
                    className={`shrink-0 font-bold ${
                      item.isSuccess ? 'text-[#7DE2DF]' : 'text-[#35ACBE]'
                    }`}
                  >
                    {item.prefix}
                  </span>
                  <span
                    className={
                      item.isSuccess
                        ? 'font-medium text-[#7DE2DF]'
                        : 'text-[#F9FAFB]/90'
                    }
                  >
                    {visibleText}
                    {isCurrent && (
                      <span className="ml-1 inline-block h-4 w-2 animate-pulse bg-[#7DE2DF] align-middle" />
                    )}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Subtle pipeline telemetry footer */}
          <div className="mt-8 grid grid-cols-3 gap-3 border-t border-[#7DE2DF]/20 pt-5 font-mono text-[11px]">
            <div>
              <div className="text-[#7DE2DF]/60">SANDBOX</div>
              <div className="mt-0.5 text-[#F9FAFB]/90">Isolated</div>
            </div>
            <div>
              <div className="text-[#7DE2DF]/60">TESTS</div>
              <div className="mt-0.5 text-[#F9FAFB]/90">Criteria-Only</div>
            </div>
            <div>
              <div className="text-[#7DE2DF]/60">RELIABILITY</div>
              <div className="mt-0.5 text-[#7DE2DF]">{activePreset.reliability}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
