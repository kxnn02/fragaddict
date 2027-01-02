'use client';

import { Select } from '@base-ui/react/select';
import { CaretDown, Check } from '@phosphor-icons/react';
import { CONCENTRATIONS, HOUSE_ORIGIN_TIERS } from '@/domain/catalog';
import { formatDupeFilterLabel } from '@/domain/catalog-search';

export const CATALOG_ORIGIN_OPTIONS = [
  { value: 'All', label: 'All Houses' },
  ...HOUSE_ORIGIN_TIERS.map((tier) => ({ value: tier, label: tier })),
  { value: 'Global', label: 'All Global' },
] as const;

export const CATALOG_PRICE_OPTIONS = [
  { value: 'All', label: 'All Tiers' },
  { value: '₱', label: '₱ (< ₱1k)' },
  { value: '₱₱', label: '₱₱ (₱1k–₱3k)' },
  { value: '₱₱₱', label: '₱₱₱ (₱3k–₱8k)' },
  { value: '₱₱₱₱', label: '₱₱₱₱ (₱8k+)' },
] as const;

export const CATALOG_DUPE_OPTIONS = [
  { value: 'All', label: 'All matches' },
  { value: 'has-dupes', label: formatDupeFilterLabel('has-dupes') },
  { value: 'is-dupe', label: formatDupeFilterLabel('is-dupe') },
  { value: 'any', label: formatDupeFilterLabel('any') },
] as const;

export const CATALOG_CONCENTRATION_OPTIONS = [
  { value: 'All', label: 'All Concentrations' },
  ...CONCENTRATIONS.map((c) => ({ value: c, label: c })),
] as const;

function findOptionLabel(
  options: readonly { value: string; label: string }[],
  value: string,
): string {
  return options.find((opt) => opt.value === value)?.label ?? options[0].label;
}

type CatalogFacetSelectProps = {
  ariaLabel: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (nextValue: string) => void;
};

export function CatalogFacetSelect({
  ariaLabel,
  value,
  options,
  onChange,
}: CatalogFacetSelectProps) {
  return (
    <Select.Root
      value={value}
      onValueChange={(nextValue) => {
        if (typeof nextValue === 'string') {
          onChange(nextValue);
        }
      }}
    >
      <Select.Trigger className="facet-select-trigger" aria-label={ariaLabel}>
        <Select.Value>{() => findOptionLabel(options, value)}</Select.Value>
        <Select.Icon aria-hidden="true">
          <CaretDown size={12} weight="light" />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner className="facet-select-positioner" sideOffset={4} align="start">
          <Select.Popup className="facet-select-popup">
            <Select.List>
              {options.map((opt) => (
                <Select.Item
                  key={opt.value}
                  value={opt.value}
                  className="facet-select-item"
                >
                  <Select.ItemText>{opt.label}</Select.ItemText>
                  <Select.ItemIndicator>
                    <Check size={13} weight="light" />
                  </Select.ItemIndicator>
                </Select.Item>
              ))}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  );
}
