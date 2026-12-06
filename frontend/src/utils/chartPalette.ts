/** Shared colors for every data visualization. These are the five colors in the product's 10-segment scale. */
export const CHART_ANCHORS = ['#FFD21F', '#FF9F43', '#FF4D6D', '#EC4899', '#A855F7'] as const;

const parseHex = (hex: string) => ({ r: parseInt(hex.slice(1, 3), 16), g: parseInt(hex.slice(3, 5), 16), b: parseInt(hex.slice(5, 7), 16) });
const toHex = ({ r, g, b }: { r: number; g: number; b: number }) => `#${[r, g, b].map((n) => Math.round(n).toString(16).padStart(2, '0')).join('')}`;

export function chartScale(steps = 10): string[] {
  if (steps <= 0) return [];
  if (steps === 1) return [CHART_ANCHORS[0]];
  return Array.from({ length: steps }, (_, index) => {
    const position = (index / (steps - 1)) * (CHART_ANCHORS.length - 1);
    const left = Math.floor(position);
    const right = Math.min(CHART_ANCHORS.length - 1, left + 1);
    const t = position - left;
    const a = parseHex(CHART_ANCHORS[left]);
    const b = parseHex(CHART_ANCHORS[right]);
    return toHex({ r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t });
  });
}

export function chartColor(value: number, steps = 10): string {
  const scale = chartScale(steps);
  const normalized = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  return scale[Math.round(normalized * (scale.length - 1))] ?? CHART_ANCHORS[0];
}

/** Stable distinct colors for multiple simultaneously visible series. */
export function chartSeriesPalette(count: number): string[] {
  return chartScale(Math.max(1, count));
}
