'use client';

import { Toast } from '@base-ui/react/toast';
import { Check, Plus } from '@phosphor-icons/react';

export type QuickShelfToggleProps = {
  saved: boolean;
  label: string;
  onToggle: () => void | Promise<void>;
  /** Optional toast title announced immediately when toggled (if not handled by a sheet). */
  toastTitle?: string;
  toastDescription?: string;
  disabled?: boolean;
  size?: 'md' | 'lg';
  className?: string;
  dataAttributes?: Record<string, string>;
};

/**
 * Beli OS 1-tap circular `+ / ✓` Shelf Entry toggle (40px–44px touch target).
 * Uses `@phosphor-icons/react` `weight="light"`, instant `:active` scale press
 * feedback, and optional Base UI Toast confirmation.
 */
export function QuickShelfToggle({
  saved,
  label,
  onToggle,
  toastTitle,
  toastDescription,
  disabled = false,
  size = 'md',
  className,
  dataAttributes,
}: QuickShelfToggleProps) {
  const toastManager = Toast.useToastManager();

  async function handleClick() {
    if (disabled) return;
    await onToggle();
    if (toastTitle) {
      toastManager.add({
        title: toastTitle,
        description: toastDescription,
      });
    }
  }

  return (
    <button
      type="button"
      className={`beli-shelf-toggle is-${size}${saved ? ' is-saved' : ''}${className ? ` ${className}` : ''}`}
      aria-label={label}
      aria-pressed={saved}
      title={label}
      disabled={disabled}
      onClick={handleClick}
      {...dataAttributes}
    >
      {saved ? (
        <Check size={16} weight="light" aria-hidden="true" />
      ) : (
        <Plus size={16} weight="light" aria-hidden="true" />
      )}
    </button>
  );
}
