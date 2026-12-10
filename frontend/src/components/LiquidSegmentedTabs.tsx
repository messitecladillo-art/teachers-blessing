import React, { useRef } from 'react';
import { GlassLens } from './liquid-glass';

export interface LiquidTabItem<T extends string> {
  value: T;
  label: React.ReactNode;
  icon?: React.ReactNode;
  badge?: React.ReactNode;
  testId?: string;
  title?: string;
  disabled?: boolean;
}

export interface LiquidSegmentedTabsProps<T extends string> {
  options: readonly LiquidTabItem<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  roleType?: 'tablist' | 'radiogroup';
  size?: 'sm' | 'md' | 'lg';
  testId?: string;
  className?: string;
  style?: React.CSSProperties;
}

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'h-7 px-3 text-xs gap-1.5',
  md: 'h-8 px-3.5 text-[13px] gap-1.5',
  lg: 'h-9 px-4 text-[13.5px] gap-2',
};

/**
 * Accessible segmented control powered by Liquid Glass's WebGL2 travelling magnifying lens (`GlassLens`).
 * Preserves full custom `data-testid`, keyboard roving/arrow navigation, and reduced-motion CSS fallback.
 */
export function LiquidSegmentedTabs<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  roleType = 'tablist',
  size = 'md',
  testId,
  className = '',
  style,
}: LiquidSegmentedTabsProps<T>) {
  const btnRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const itemRole = roleType === 'tablist' ? 'tab' : 'radio';

  const moveFocus = (fromIdx: number, delta: number) => {
    const enabledIndices = options
      .map((opt, idx) => (opt.disabled ? -1 : idx))
      .filter((idx) => idx >= 0);
    if (enabledIndices.length === 0) return;
    const pos = Math.max(0, enabledIndices.indexOf(fromIdx));
    const nextIdx = enabledIndices[(pos + delta + enabledIndices.length) % enabledIndices.length];
    const nextOpt = options[nextIdx];
    if (nextOpt && !nextOpt.disabled) {
      onChange(nextOpt.value);
      btnRefs.current[nextIdx]?.focus();
    }
  };

  return (
    <div
      role={roleType}
      aria-label={ariaLabel}
      data-testid={testId}
      data-glass-host=""
      style={style}
      className={`hk-liquid-tabs relative isolate inline-flex items-center gap-1 rounded-full p-1 ${className}`}
    >
      <GlassLens value={value} />
      {options.map((opt, idx) => {
        const selected = opt.value === value;
        return (
          <button
            key={opt.value}
            ref={(el) => {
              btnRefs.current[idx] = el;
            }}
            type="button"
            role={itemRole}
            aria-selected={roleType === 'tablist' ? selected : undefined}
            aria-checked={roleType === 'radiogroup' ? selected : undefined}
            tabIndex={selected ? 0 : -1}
            disabled={opt.disabled}
            title={opt.title}
            data-testid={opt.testId}
            onClick={() => {
              if (!opt.disabled && opt.value !== value) {
                onChange(opt.value);
              }
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
                e.preventDefault();
                moveFocus(idx, 1);
              } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
                e.preventDefault();
                moveFocus(idx, -1);
              } else if (e.key === 'Home') {
                e.preventDefault();
                const first = options.findIndex((x) => !x.disabled);
                if (first >= 0) {
                  onChange(options[first].value);
                  btnRefs.current[first]?.focus();
                }
              } else if (e.key === 'End') {
                e.preventDefault();
                for (let i = options.length - 1; i >= 0; i -= 1) {
                  if (!options[i].disabled) {
                    onChange(options[i].value);
                    btnRefs.current[i]?.focus();
                    break;
                  }
                }
              }
            }}
            className={`hk-liquid-tab-btn relative inline-flex cursor-pointer items-center justify-center rounded-full font-semibold whitespace-nowrap transition-colors duration-200 outline-none [[data-glass-moving]_&]:transition-none select-none disabled:cursor-not-allowed disabled:opacity-40 ${SIZE_CLASSES[size]} ${
              selected
                ? 'is-selected text-neutral-900 dark:text-white [[data-glass-traveling]_&]:text-neutral-500 dark:[[data-glass-traveling]_&]:text-neutral-400'
                : 'text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white'
            }`}
          >
            {selected && (
              <span
                aria-hidden="true"
                data-glass-highlight=""
                className="hk-liquid-tab-pill absolute inset-0 rounded-full bg-white dark:bg-neutral-700 [[data-glass-moving]_&]:opacity-0"
              />
            )}
            {opt.icon && <span className="relative z-20 inline-flex shrink-0 items-center">{opt.icon}</span>}
            <span className="relative z-20">{opt.label}</span>
            {opt.badge && <span className="relative z-20 inline-flex shrink-0 items-center">{opt.badge}</span>}
          </button>
        );
      })}
    </div>
  );
}
