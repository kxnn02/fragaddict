'use client';

import type { ReactNode } from 'react';

export type ChipRowProps = {
  children: ReactNode;
  ariaLabel?: string;
  className?: string;
};

/**
 * Wrapping Beli OS pill/chip collection (`flex-wrap: wrap`, `gap: 8px`).
 * Never clips filter chips in horizontal overflow.
 */
export function ChipRow({ children, ariaLabel, className }: ChipRowProps) {
  return (
    <div
      className={`beli-chip-row${className ? ` ${className}` : ''}`}
      role={ariaLabel ? 'group' : undefined}
      aria-label={ariaLabel}
    >
      {children}
    </div>
  );
}

export type FilterPillProps = {
  label: string;
  active?: boolean;
  count?: number;
  icon?: ReactNode;
  disabled?: boolean;
  onClick?: () => void;
  className?: string;
};

export function FilterPill({
  label,
  active = false,
  count,
  icon,
  disabled = false,
  onClick,
  className,
}: FilterPillProps) {
  return (
    <button
      type="button"
      className={`beli-chip${active ? ' is-active' : ''}${className ? ` ${className}` : ''}`}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
    >
      {icon ? (
        <span className="beli-chip-icon" aria-hidden="true">
          {icon}
        </span>
      ) : null}
      <span>{label}</span>
      {typeof count === 'number' ? (
        <span className="beli-chip-count mono-num">{count}</span>
      ) : null}
    </button>
  );
}
