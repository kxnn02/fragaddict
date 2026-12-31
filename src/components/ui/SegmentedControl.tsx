'use client';

import type { ReactNode } from 'react';

export type SegmentedOption<T extends string> = {
  value: T;
  label: string;
  count?: number;
  icon?: ReactNode;
  disabled?: boolean;
};

export type SegmentedControlProps<T extends string> = {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  size?: 'sm' | 'md';
  fullWidth?: boolean;
  className?: string;
};

/**
 * Beli OS iOS-style segmented control (`#ECF2F2` pill track + `#FFFFFF` active segment).
 * Keeps consistent font-weight across active/inactive segments to prevent layout shift.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = 'md',
  fullWidth = false,
  className,
}: SegmentedControlProps<T>) {
  return (
    <div
      className={`beli-segmented is-${size}${fullWidth ? ' is-full' : ''}${className ? ` ${className}` : ''}`}
      role="radiogroup"
      aria-label={ariaLabel}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={option.disabled}
            className={`beli-segmented-item${selected ? ' is-active' : ''}`}
            onClick={() => {
              if (!option.disabled && option.value !== value) {
                onChange(option.value);
              }
            }}
          >
            {option.icon ? (
              <span className="beli-segmented-icon" aria-hidden="true">
                {option.icon}
              </span>
            ) : null}
            <span>{option.label}</span>
            {typeof option.count === 'number' ? (
              <span className="beli-segmented-count mono-num">{option.count}</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
