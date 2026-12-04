import React from 'react';

export const GRAPH_PALETTE = [
  '#FACC15', // Warm Gold
  '#FB923C', // Bright Orange
  '#F43F5E', // Coral Red
  '#EC4899', // Rose Pink
  '#A855F7', // Orchid Violet
  '#35ACBE', // Laguna
  '#7DE2DF', // Cold Blue
];

interface SegmentedBarProps {
  percent: number;
  color: string;
  segments?: number;
  heightClass?: string;
  glow?: string;
}

/**
 * Horizontal segmented block bar chart inspired by discrete grid-cell bars.
 */
export const SegmentedBar: React.FC<SegmentedBarProps> = ({
  percent,
  color,
  segments = 10,
  heightClass = 'h-4',
  glow,
}) => {
  const clamped = Math.max(0, Math.min(100, percent));
  const exactFilled = (clamped / 100) * segments;

  return (
    <div
      className="grid w-full gap-1 rounded-md p-1"
      style={{
        gridTemplateColumns: `repeat(${segments}, minmax(0, 1fr))`,
        backgroundColor: 'var(--cl-track)',
      }}
      role="progressbar"
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      {Array.from({ length: segments }, (_, idx) => {
        const fillFraction = Math.max(0, Math.min(1, exactFilled - idx));
        const isActive = fillFraction > 0;
        return (
          <div
            key={idx}
            className={`${heightClass} relative overflow-hidden rounded-[3px] transition-all duration-500`}
            style={{
              backgroundColor: 'var(--cl-surface-strong)',
            }}
          >
            {isActive && (
              <div
                className="h-full transition-all duration-700 ease-out"
                style={{
                  width: `${Math.round(fillFraction * 100)}%`,
                  backgroundColor: color,
                  boxShadow: glow && fillFraction >= 0.5 ? glow : 'none',
                }}
              />
            )}
          </div>
        );
      })}
    </div>
  );
};

export interface TrendBarItem {
  label: string;
  value: number; // 0..100
  color: string;
  meta?: string;
}

interface VerticalTrendBarChartProps {
  items: TrendBarItem[];
  height?: number;
}

/**
 * Vertical bar chart with a connected dot-and-line trend overlay across bar tops.
 */
export const VerticalTrendBarChart: React.FC<VerticalTrendBarChartProps> = ({
  items,
  height = 176,
}) => {
  if (items.length === 0) return null;

  const count = items.length;
  const svgW = Math.max(240, count * 90);
  const svgH = height;
  const topPad = 18;
  const bottomPad = 8;
  const plotH = svgH - topPad - bottomPad;

  const points = items.map((item, idx) => {
    const pct = Math.max(0, Math.min(100, item.value));
    const cx = ((idx + 0.5) / count) * svgW;
    const cy = topPad + plotH * (1 - pct / 100);
    return { cx, cy, pct, item };
  });

  const polylinePoints = points.map((p) => `${p.cx},${p.cy}`).join(' ');

  return (
    <div className="space-y-2">
      <div className="relative w-full" style={{ height: `${svgH}px` }}>
        {/* Horizontal dashed reference gridlines */}
        <div className="pointer-events-none absolute inset-0 flex flex-col justify-between py-2">
          {[100, 50, 0].map((tick) => (
            <div key={tick} className="flex items-center gap-2">
              <span className="w-7 text-right font-mono text-[10px] text-[var(--cl-text-muted)]">
                {tick}%
              </span>
              <div className="h-px flex-1 border-t border-dashed border-[var(--cl-border)]" />
            </div>
          ))}
        </div>

        {/* Bars + connected trend line overlay */}
        <div className="relative ml-9 h-full">
          <div
            className="grid h-full items-end gap-4 px-2 pb-2 pt-4"
            style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}
          >
            {points.map(({ pct, item }, idx) => (
              <div key={idx} className="flex h-full flex-col items-center justify-end">
                <div
                  className="w-full max-w-[54px] rounded-t-md transition-all duration-700 ease-out"
                  style={{
                    height: `${Math.max(4, pct)}%`,
                    background: `linear-gradient(180deg, ${item.color} 0%, ${item.color}cc 100%)`,
                    boxShadow: `0 6px 18px ${item.color}33`,
                  }}
                  title={`${item.label}: ${pct.toFixed(0)}%`}
                />
              </div>
            ))}
          </div>

          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full"
            aria-hidden="true"
          >
            <polyline
              fill="none"
              stroke="var(--cl-text)"
              strokeOpacity="0.45"
              strokeWidth="2"
              points={polylinePoints}
            />
            {points.map((p, idx) => (
              <g key={idx}>
                <circle
                  cx={p.cx}
                  cy={p.cy}
                  r="4.5"
                  fill="var(--cl-surface-strong)"
                  stroke={p.item.color}
                  strokeWidth="2.5"
                />
              </g>
            ))}
          </svg>
        </div>
      </div>

      {/* Labels row */}
      <div
        className="ml-9 grid gap-4 px-2 text-center font-mono text-[11px]"
        style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}
      >
        {items.map((item, idx) => (
          <div key={idx} className="truncate">
            <div className="font-semibold text-[var(--cl-text)]">{item.label}</div>
            <div className="text-[10px] text-[var(--cl-text-muted)]">
              {item.meta ?? `${Math.round(item.value)}%`}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
