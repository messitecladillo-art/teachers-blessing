import React from 'react';

const GRID_COLS = 15;
const GRID_ROWS = 7;

function cellFade(col: number, row: number): number {
  const nx = (col - (GRID_COLS - 1) / 2) / (GRID_COLS / 2);
  const ny = (row - (GRID_ROWS - 1) / 2) / (GRID_ROWS / 2);
  const dist = Math.hypot(nx, ny);
  return Number(Math.min(1, Math.max(0, (1.04 - dist) / 0.56)).toFixed(3));
}

/**
 * Plain-DOM optical backdrop ("Give clear glass something to bend" — Liquid Glass UI layout guide).
 * Because WebGL2 dom-snapshot paints real DOM backgrounds, gradients, and hairline elements (not ::before/::after),
 * placing this subtle coordinate grid + ambient chromatic field behind interactive controls gives every
 * clear GlassLens, GlassButton, and GlassCard crisp rim refraction without visual clutter.
 */
export const OpticalBackdrop: React.FC<{ variant?: 'hero' | 'compact' }> = ({ variant = 'hero' }) => {
  const isCompact = variant === 'compact';
  return (
    <div
      aria-hidden="true"
      className={`hk-optical-backdrop no-print ${isCompact ? 'is-compact' : ''}`}
    >
      <span className="hk-optical-orb hk-optical-orb-a" />
      <span className="hk-optical-orb hk-optical-orb-b" />
      <span className="hk-optical-orb hk-optical-orb-c" />
      {!isCompact && (
        <div className="hk-optical-grid">
          {Array.from({ length: GRID_COLS * GRID_ROWS }, (_, idx) => {
            const col = idx % GRID_COLS;
            const row = Math.floor(idx / GRID_COLS);
            const op = cellFade(col, row);
            return (
              <span key={idx} className="hk-optical-cell" style={{ opacity: op }}>
                <span className="hk-optical-line-h" />
                <span className="hk-optical-line-v" />
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
};
