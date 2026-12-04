import React, { useEffect, useRef } from 'react';
import { useTheme } from '../context/ThemeContext';

interface BinaryBackdropProps {
  className?: string;
  density?: number;
  baseOpacity?: number;
}

/**
 * Subtle animated 010101 binary matrix canvas that drifts continuously and
 * responds interactively to pointer proximity without overpowering content.
 */
export const BinaryBackdrop: React.FC<BinaryBackdropProps> = ({
  className = '',
  density = 26,
  baseOpacity = 0.22,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { isDark } = useTheme();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let animationId = 0;
    let width = 0;
    let height = 0;
    const pointer = { x: -9999, y: -9999, active: false };

    interface Drop {
      x: number;
      y: number;
      speed: number;
      bits: string[];
    }

    let drops: Drop[] = [];
    const fontSize = 13;

    const initDrops = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = parent.clientWidth;
      height = parent.clientHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const cols = Math.max(8, Math.floor(width / density));
      drops = Array.from({ length: cols }, (_, idx) => {
        const streamLength = 10 + (idx % 7);
        return {
          x: idx * density + density * 0.35,
          y: ((idx * 53) % Math.max(120, height)) - height * 0.25,
          speed: 0.35 + (idx % 5) * 0.14,
          bits: Array.from({ length: streamLength }, (__, b) =>
            (idx + b) % 3 === 0 ? '1' : '0'
          ),
        };
      });
    };

    initDrops();

    const handleResize = () => initDrops();
    const handlePointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointer.x = e.clientX - rect.left;
      pointer.y = e.clientY - rect.top;
      pointer.active =
        pointer.x >= 0 &&
        pointer.y >= 0 &&
        pointer.x <= rect.width &&
        pointer.y <= rect.height;
    };
    const handlePointerLeave = () => {
      pointer.active = false;
    };

    window.addEventListener('resize', handleResize);
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    canvas.parentElement?.addEventListener('pointerleave', handlePointerLeave);

    let frameTick = 0;
    const render = () => {
      ctx.clearRect(0, 0, width, height);
      ctx.font = `500 ${fontSize}px "JetBrains Mono", monospace`;
      ctx.textBaseline = 'top';
      frameTick += 1;

      for (let d = 0; d < drops.length; d += 1) {
        const drop = drops[d];

        if (!prefersReduced) {
          drop.y += drop.speed;
          if (drop.y - drop.bits.length * 18 > height) {
            drop.y = -drop.bits.length * 16;
          }
          if (frameTick % 24 === d % 24) {
            const flipIdx = frameTick % drop.bits.length;
            drop.bits[flipIdx] = drop.bits[flipIdx] === '1' ? '0' : '1';
          }
        }

        for (let b = 0; b < drop.bits.length; b += 1) {
          const charY = drop.y + b * 18;
          if (charY < -20 || charY > height + 20) continue;

          const dx = pointer.active ? drop.x - pointer.x : 9999;
          const dy = pointer.active ? charY - pointer.y : 9999;
          const dist = Math.hypot(dx, dy);
          const nearPointer = dist < 135;
          const proximity = nearPointer ? 1 - dist / 135 : 0;

          const trailFade = 1 - b / drop.bits.length;
          const alpha = Math.min(0.9, baseOpacity * (0.45 + trailFade * 0.75) + proximity * 0.55);

          if (nearPointer) {
            ctx.fillStyle = isDark
              ? `rgba(125, 226, 223, ${alpha.toFixed(3)})`
              : `rgba(53, 172, 190, ${Math.min(0.88, alpha * 1.2).toFixed(3)})`;
          } else if (b === 0) {
            ctx.fillStyle = isDark
              ? `rgba(53, 172, 190, ${(alpha * 1.1).toFixed(3)})`
              : `rgba(26, 29, 46, ${(alpha * 0.72).toFixed(3)})`;
          } else {
            ctx.fillStyle = isDark
              ? `rgba(249, 250, 251, ${(alpha * 0.65).toFixed(3)})`
              : `rgba(53, 172, 190, ${(alpha * 0.65).toFixed(3)})`;
          }

          const shiftX = nearPointer ? (dx / (dist || 1)) * proximity * 4 : 0;
          ctx.fillText(drop.bits[b], drop.x + shiftX, charY);
        }
      }

      if (!prefersReduced) {
        animationId = window.requestAnimationFrame(render);
      }
    };

    render();

    return () => {
      window.cancelAnimationFrame(animationId);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('pointermove', handlePointerMove);
      canvas.parentElement?.removeEventListener('pointerleave', handlePointerLeave);
    };
  }, [density, baseOpacity, isDark]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 h-full w-full ${className}`}
    />
  );
};
