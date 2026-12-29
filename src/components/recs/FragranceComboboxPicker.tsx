'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Combobox } from '@base-ui/react/combobox';
import { Check, MagnifyingGlass, X } from '@phosphor-icons/react';
import type { CatalogAutocompleteItem } from '@/db/queries/catalog';
import { normalizeSearchQuery } from '@/domain/catalog-search';
import { REC_REPLY_MAX_FRAGRANCES } from '@/domain/recs';

type SearchApiResponse = {
  query: string;
  items: CatalogAutocompleteItem[];
};

const DEBOUNCE_MS = 140;

type FragranceComboboxPickerProps = {
  defaultOptions: CatalogAutocompleteItem[];
  selected: CatalogAutocompleteItem[];
  onChange: (next: CatalogAutocompleteItem[]) => void;
  disabled?: boolean;
};

/**
 * Multi-select catalog Fragrance tagger built on Base UI `Combobox` (`ComboboxChips`)
 * per ADR-0006. Queries `/api/catalog/search` (publishedFragrancesWhere() enforced)
 * and constrains selections strictly to 1–3 published Fragrances.
 */
export function FragranceComboboxPicker({
  defaultOptions,
  selected,
  onChange,
  disabled = false,
}: FragranceComboboxPickerProps) {
  const rawId = useId();
  const inputId = `rec-combobox-input-${rawId.replace(/:/g, '')}`;
  const chipsAnchorRef = useRef<HTMLDivElement | null>(null);

  const [inputValue, setInputValue] = useState('');
  const [searchResults, setSearchResults] = useState<CatalogAutocompleteItem[] | null>(
    null,
  );
  const [isLoading, setIsLoading] = useState(false);

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const seqRef = useRef(0);

  function cancelPending() {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    seqRef.current += 1;
  }

  useEffect(() => {
    return () => cancelPending();
  }, []);

  function scheduleSearch(rawQuery: string) {
    cancelPending();
    const trimmed = normalizeSearchQuery(rawQuery);
    if (!trimmed) {
      setSearchResults(null);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    const seq = seqRef.current;

    debounceRef.current = setTimeout(async () => {
      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const res = await fetch(
          `/api/catalog/search?q=${encodeURIComponent(trimmed)}&limit=8`,
          { signal: controller.signal },
        );
        if (!res.ok) {
          throw new Error(`Search failed (${res.status})`);
        }
        const data = (await res.json()) as SearchApiResponse;
        if (seq !== seqRef.current) return;
        setSearchResults(Array.isArray(data.items) ? data.items : []);
      } catch (err) {
        if ((err as { name?: string }).name === 'AbortError') return;
        if (seq !== seqRef.current) return;
        setSearchResults([]);
      } finally {
        if (seq === seqRef.current) {
          setIsLoading(false);
        }
      }
    }, DEBOUNCE_MS);
  }

  const trimmedQuery = normalizeSearchQuery(inputValue);
  const visibleOptions = useMemo(() => {
    const base = trimmedQuery ? (searchResults ?? []) : defaultOptions;
    const seen = new Set<string>();
    const deduped: CatalogAutocompleteItem[] = [];
    for (const item of base) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      deduped.push(item);
    }
    return deduped;
  }, [defaultOptions, searchResults, trimmedQuery]);

  const selectedIds = useMemo(
    () => new Set(selected.map((item) => item.id)),
    [selected],
  );
  const atLimit = selected.length >= REC_REPLY_MAX_FRAGRANCES;

  const statusMessage = isLoading
    ? 'Searching published Fragrances…'
    : visibleOptions.length === 0
      ? `No published Fragrances matching ${trimmedQuery}.`
      : `${visibleOptions.length} published ${visibleOptions.length === 1 ? 'Fragrance' : 'Fragrances'} available.`;

  return (
    <div className="rec-combobox-field" data-rec-combobox="true">
      <div className="rsheet-label-row">
        <label htmlFor={inputId} className="rsheet-label">
          Tag 1–3 published Fragrances
        </label>
        <span className="rsheet-hint tabular" data-combobox-count={selected.length}>
          {selected.length}/{REC_REPLY_MAX_FRAGRANCES} tagged
        </span>
      </div>

      <Combobox.Root<CatalogAutocompleteItem, true>
        multiple
        items={visibleOptions}
        value={selected}
        onValueChange={(nextValues) => {
          cancelPending();
          setIsLoading(false);
          const capped = nextValues.slice(0, REC_REPLY_MAX_FRAGRANCES);
          onChange(capped);
          setInputValue('');
          setSearchResults(null);
        }}
        inputValue={inputValue}
        onInputValueChange={(nextInput, eventDetails) => {
          if (eventDetails.reason === 'item-press') return;
          setInputValue(nextInput);
          scheduleSearch(nextInput);
        }}
        filter={null}
        isItemEqualToValue={(item, value) => item.id === value.id}
        itemToStringLabel={(item) => `${item.houseName} ${item.name}`}
        itemToStringValue={(item) => item.id}
        disabled={disabled}
      >
        <Combobox.Chips
          ref={chipsAnchorRef}
          className="rec-combobox-chips"
          data-combobox-chips="true"
        >
          <Combobox.Value>
            {(values: CatalogAutocompleteItem[]) => (
              <>
                {values.map((item) => (
                  <Combobox.Chip
                    key={item.id}
                    className="rec-combobox-chip"
                    data-tagged-chip={item.slug}
                  >
                    <span className="rec-combobox-chip-text">
                      <span className="rec-combobox-chip-house">{item.houseName}</span>
                      {' · '}
                      <span className="rec-combobox-chip-name">{item.name}</span>
                    </span>
                    <Combobox.ChipRemove
                      className="rec-combobox-chip-remove"
                      aria-label={`Remove ${item.name}`}
                    >
                      <X size={12} weight="light" aria-hidden="true" />
                    </Combobox.ChipRemove>
                  </Combobox.Chip>
                ))}
                <div className="rec-combobox-input-wrap">
                  <span className="rec-combobox-search-icon" aria-hidden="true">
                    <MagnifyingGlass size={15} weight="light" />
                  </span>
                  <Combobox.Input
                    id={inputId}
                    className="rec-combobox-input"
                    aria-label="Search and tag 1 to 3 published Fragrances"
                    placeholder={
                      values.length === 0
                        ? 'Search House, Fragrance, or alias…'
                        : atLimit
                          ? 'Maximum 3 Fragrances tagged'
                          : 'Tag another Fragrance…'
                    }
                    autoComplete="off"
                    spellCheck={false}
                    disabled={disabled}
                  />
                </div>
              </>
            )}
          </Combobox.Value>
        </Combobox.Chips>

        <Combobox.Portal>
          <Combobox.Positioner
            anchor={chipsAnchorRef}
            sideOffset={6}
            align="start"
            className="rec-combobox-positioner"
          >
            <Combobox.Popup className="rec-combobox-popup">
              <Combobox.Status className="sr-only">{statusMessage}</Combobox.Status>

              {isLoading ? (
                <div className="autocomplete-empty">Searching published catalog…</div>
              ) : visibleOptions.length > 0 ? (
                <Combobox.List className="autocomplete-list">
                  {(item: CatalogAutocompleteItem) => {
                    const isSelected = selectedIds.has(item.id);
                    const isDisabledOption = atLimit && !isSelected;
                    const isTypographic =
                      !item.imageUrl || item.imageFraming === 'typographic';
                    const imgClass = [
                      item.imageFraming === 'cover' ? 'is-cover' : '',
                      item.imageFraming === 'png' ? 'is-png' : '',
                    ]
                      .filter(Boolean)
                      .join(' ');

                    return (
                      <Combobox.Item
                        key={item.id}
                        value={item}
                        disabled={isDisabledOption}
                        className="autocomplete-item rec-combobox-item"
                        data-combobox-option={item.slug}
                      >
                        <div
                          className={`autocomplete-thumb ${item.imageFraming === 'cover' ? 'is-cover' : ''} ${isTypographic ? 'is-typographic' : ''}`}
                        >
                          {isTypographic ? (
                            <span className="autocomplete-thumb-typo" aria-hidden="true">
                              {item.name.slice(0, 2)}
                            </span>
                          ) : (
                            <img
                              src={item.imageUrl ?? undefined}
                              alt=""
                              className={imgClass || undefined}
                            />
                          )}
                        </div>

                        <div className="autocomplete-item-body">
                          <span className="autocomplete-item-house">{item.houseName}</span>
                          <span className="autocomplete-item-name">{item.name}</span>
                          {item.matchedAlias ? (
                            <span className="autocomplete-item-alias">
                              aka {item.matchedAlias}
                            </span>
                          ) : null}
                        </div>

                        <span className="autocomplete-item-specs tabular">
                          {item.concentration}
                          {item.priceTier ? ` · ${item.priceTier}` : ''}
                        </span>

                        <span className="rec-combobox-check" aria-hidden="true">
                          <Combobox.ItemIndicator>
                            <Check size={14} weight="light" />
                          </Combobox.ItemIndicator>
                        </span>
                      </Combobox.Item>
                    );
                  }}
                </Combobox.List>
              ) : (
                <Combobox.Empty className="autocomplete-empty">
                  {trimmedQuery
                    ? `No published Fragrances matching “${trimmedQuery}”.`
                    : 'No published Fragrances available.'}
                </Combobox.Empty>
              )}
            </Combobox.Popup>
          </Combobox.Positioner>
        </Combobox.Portal>
      </Combobox.Root>

      <p className="rec-combobox-helper">
        Only verified published catalog Fragrances can be tagged so every pick links
        directly to its dossier and 1-click Wishlist.
      </p>
    </div>
  );
}
