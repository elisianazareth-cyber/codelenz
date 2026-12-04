import React, { useEffect, useId, useRef, useState } from 'react';
import { useTheme } from '../context/ThemeContext';

interface ChamferGlassCardProps {
  children: React.ReactNode;
  className?: string;
}

/**
 * Frosted-glass card with 28px rounded corners and one angled/chamfered
 * top-right corner, plus a crisp 1px translucent border following the exact contour.
 */
export const ChamferGlassCard: React.FC<ChamferGlassCardProps> = ({
  children,
  className = '',
}) => {
  const { isDark } = useTheme();
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 520, height: 600 });
  const clipId = useId().replace(/:/g, '');

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize({ width: Math.round(rect.width), height: Math.round(rect.height) });
      }
    };

    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const w = size.width;
  const h = size.height;
  const r = 28; // standard corner radius
  const cut = Math.min(130, Math.round(w * 0.27)); // chamfered top-right cut
  const cr = 16; // soft curve where chamfer meets edges

  // Path with rounded top-left, bottom-left, bottom-right, and chamfered top-right
  const d = [
    `M ${r},0`,
    `L ${w - cut - cr},0`,
    `Q ${w - cut},0 ${w - cut + cr * 0.72},${cr * 0.72}`,
    `L ${w - cr * 0.72},${cut - cr * 0.72}`,
    `Q ${w},${cut} ${w},${cut + cr}`,
    `L ${w},${h - r}`,
    `Q ${w},${h} ${w - r},${h}`,
    `L ${r},${h}`,
    `Q 0,${h} 0,${h - r}`,
    `L 0,${r}`,
    `Q 0,0 ${r},0`,
    'Z',
  ].join(' ');

  return (
    <div ref={containerRef} className={`relative w-full ${className}`}>
      <svg className="pointer-events-none absolute h-0 w-0" aria-hidden="true">
        <defs>
          <clipPath id={clipId} clipPathUnits="userSpaceOnUse">
            <path d={d} />
          </clipPath>
        </defs>
      </svg>

      {/* Clipped frosted-glass body */}
      <div
        className="relative px-6 py-6 sm:px-9 sm:py-7"
        style={{
          clipPath: `url(#${clipId})`,
          backdropFilter: 'blur(20px)',
          WebkitBackdropFilter: 'blur(20px)',
          boxShadow: isDark
            ? '0 24px 80px rgba(8, 10, 20, 0.72)'
            : '0 24px 60px rgba(26, 29, 46, 0.12)',
          background: isDark
            ? 'linear-gradient(160deg, rgba(125,226,223,0.12) 0%, rgba(53,172,190,0.08) 42%, rgba(26,29,46,0.88) 100%)'
            : 'linear-gradient(160deg, rgba(255,255,255,0.92) 0%, rgba(249,250,251,0.86) 55%, rgba(125,226,223,0.22) 100%)',
        }}
      >
        {children}
      </div>

      {/* Crisp 1px glass border overlay following the exact chamfered contour */}
      <svg
        className="pointer-events-none absolute inset-0 h-full w-full"
        viewBox={`0 0 ${w} ${h}`}
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`${clipId}-stroke`} x1="0" y1="0" x2={w} y2={h} gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={isDark ? 'rgba(125,226,223,0.42)' : 'rgba(53,172,190,0.36)'} />
            <stop offset="50%" stopColor={isDark ? 'rgba(53,172,190,0.24)' : 'rgba(26,29,46,0.14)'} />
            <stop offset="100%" stopColor={isDark ? 'rgba(249,250,251,0.14)' : 'rgba(125,226,223,0.40)'} />
          </linearGradient>
        </defs>
        <path
          d={d}
          stroke={`url(#${clipId}-stroke)`}
          strokeWidth="1.5"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </div>
  );
};
