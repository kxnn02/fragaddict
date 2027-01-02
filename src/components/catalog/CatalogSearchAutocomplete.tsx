'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Autocomplete } from '@base-ui/react/autocomplete';
import { ArrowRight, MagnifyingGlass, X } from '@phosphor-icons/react';
import type { CatalogAutocompleteItem } from '@/db/queries/catalog';
import {
  CATALOG_SEARCH_PLACEHOLDER,
  normalizeSearchQuery,
} from '@/domain/catalog-search';

type CatalogSearchAutocompleteProps = {
  initialQuery: string;
  placeholder?: string;
  ariaLabel?: string;
  onSubmitQuery: (query: string) => void;
  onClearQuery?: () => void;
};

type SearchApiResponse = {
  query: string;
  items: CatalogAutocompleteItem[];
};

const DEBOUNCE_MS = 140;

export function CatalogSearchAutocomplete({
  initialQuery,
  placeholder = CATALOG_SEARCH_PLACEHOLDER,
  ariaLabel = 'Search catalog',
  onSubmitQuery,
  onClearQuery,
}: CatalogSearchAutocompleteProps) {
  const router = useRouter();
  const [value, setValue] = useState(initialQuery);
  const [prevInitialQuery, setPrevInitialQuery] = useState(initialQuery);
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<CatalogAutocompleteItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [hasFetched, setHasFetched] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef(0);

  if (initialQuery !== prevInitialQuery) {
    setPrevInitialQuery(initialQuery);
    setValue(initialQuery);
  }

  function cancelPending() {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    requestSeqRef.current += 1;
  }

  useEffect(() => {
    return () => {
      cancelPending();
    };
  }, []);

  function scheduleSearch(rawInput: string) {
    cancelPending();
    const trimmed = normalizeSearchQuery(rawInput);

    if (!trimmed) {
      setResults([]);
      setIsLoading(false);
      setHasFetched(false);
      setOpen(false);
      return;
    }

    setOpen(true);
    setIsLoading(true);
    const seq = requestSeqRef.current;

    debounceRef.current = setTimeout(async () => {
      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const res = await fetch(
          `/api/catalog/search?q=${encodeURIComponent(trimmed)}&limit=7`,
          { signal: controller.signal },
        );
        if (!res.ok) {
          throw new Error(`Search request failed (${res.status})`);
        }
        const data = (await res.json()) as SearchApiResponse;
        if (seq !== requestSeqRef.current) return;
        setResults(Array.isArray(data.items) ? data.items : []);
        setHasFetched(true);
      } catch (err) {
        if ((err as { name?: string }).name === 'AbortError') return;
        if (seq !== requestSeqRef.current) return;
        setResults([]);
        setHasFetched(true);
      } finally {
        if (seq === requestSeqRef.current) {
          setIsLoading(false);
        }
      }
    }, DEBOUNCE_MS);
  }

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    cancelPending();
    setIsLoading(false);
    setOpen(false);
    onSubmitQuery(normalizeSearchQuery(value));
  }

  function handleClear() {
    cancelPending();
    setValue('');
    setResults([]);
    setIsLoading(false);
    setHasFetched(false);
    setOpen(false);
    onClearQuery?.();
    inputRef.current?.focus();
  }

  function handleSelectItem(item: CatalogAutocompleteItem) {
    cancelPending();
    setIsLoading(false);
    setOpen(false);
    router.push(`/fragrances/${item.slug}`);
  }

  function handleSeeAllClick() {
    const trimmed = normalizeSearchQuery(value);
    cancelPending();
    setIsLoading(false);
    setOpen(false);
    onSubmitQuery(trimmed);
  }

  const trimmedValue = normalizeSearchQuery(value);
  const statusMessage = isLoading
    ? 'Searching catalog…'
    : hasFetched
      ? results.length === 0
        ? `No matching fragrances for ${trimmedValue}.`
        : `${results.length} matching ${results.length === 1 ? 'fragrance' : 'fragrances'}.`
      : '';

  return (
    <form className="search-wrap" role="search" onSubmit={handleFormSubmit}>
      <span className="search-icon" aria-hidden="true">
        <MagnifyingGlass size={16} weight="light" />
      </span>

      <Autocomplete.Root
        items={results}
        value={value}
        open={open && trimmedValue.length > 0}
        onOpenChange={(nextOpen) => setOpen(nextOpen)}
        onValueChange={(nextValue, eventDetails) => {
          if (eventDetails.reason === 'item-press') return;
          setValue(nextValue);
          scheduleSearch(nextValue);
        }}
        filter={null}
        autoHighlight={false}
        itemToStringValue={(item: CatalogAutocompleteItem) =>
          `${item.houseName} ${item.name}`
        }
      >
        <Autocomplete.Input
          ref={inputRef}
          className="search-input"
          aria-label={ariaLabel}
          placeholder={placeholder}
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="search"
        />

        <Autocomplete.Portal>
          <Autocomplete.Positioner sideOffset={6} align="start" className="autocomplete-positioner">
            <Autocomplete.Popup className="autocomplete-popup">
              <Autocomplete.Status className="sr-only">
                {statusMessage}
              </Autocomplete.Status>

              {results.length > 0 ? (
                <Autocomplete.List className="autocomplete-list">
                  {(item: CatalogAutocompleteItem) => {
                    const isTypographic = !item.imageUrl || item.imageFraming === 'typographic';
                    const imgClass = [
                      item.imageFraming === 'cover' ? 'is-cover' : '',
                      item.imageFraming === 'png' ? 'is-png' : '',
                    ]
                      .filter(Boolean)
                      .join(' ');

                    return (
                      <Autocomplete.Item
                        key={item.id}
                        value={item}
                        className="autocomplete-item"
                        onClick={() => handleSelectItem(item)}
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
                      </Autocomplete.Item>
                    );
                  }}
                </Autocomplete.List>
              ) : isLoading ? (
                <div className="autocomplete-empty">Searching catalog…</div>
              ) : hasFetched ? (
                <div className="autocomplete-empty">
                  No fragrances matching “{trimmedValue}”.
                </div>
              ) : null}

              {trimmedValue.length > 0 ? (
                <div className="autocomplete-footer">
                  <button
                    type="button"
                    className="autocomplete-footer-btn"
                    onClick={handleSeeAllClick}
                  >
                    <span>See all results for “{trimmedValue}” in Catalog</span>
                    <ArrowRight size={14} weight="light" aria-hidden="true" />
                  </button>
                </div>
              ) : null}
            </Autocomplete.Popup>
          </Autocomplete.Positioner>
        </Autocomplete.Portal>
      </Autocomplete.Root>

      {value ? (
        <button
          type="button"
          className="search-clear"
          aria-label="Clear search"
          onClick={handleClear}
        >
          <X size={14} weight="light" />
        </button>
      ) : null}
    </form>
  );
}
