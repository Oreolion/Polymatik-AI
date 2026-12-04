'use client';

import type { RefObject } from 'react';
import type { CatalogKind } from '@polymatik/domain-types/catalog-v2';
import type { Topic } from '../src/discover';
import type { CollectionFilters } from '../src/collection-context';

const formats: readonly [CatalogKind, string][] = [
  ['Video', 'Videos'],
  ['Article', 'Articles'],
  ['Book', 'Books'],
  ['Course', 'Courses'],
  ['Interactive', 'Interactive'],
  ['Chapter', 'Chapters'],
  ['Poem', 'Poems'],
];

export default function CollectionFilterBar({
  filters,
  subjects,
  onChange,
  onClear,
  searchRef,
  disabled = false,
  scope,
  maxQuery = 100,
}: {
  filters: CollectionFilters;
  subjects: readonly Topic[];
  onChange: (filters: CollectionFilters) => void;
  onClear: () => void;
  searchRef: RefObject<HTMLInputElement | null>;
  disabled?: boolean;
  scope: 'selection' | 'collection' | 'browser';
  maxQuery?: number;
}) {
  const active =
    filters.topic !== 'All subjects' || !!filters.kind || !!filters.query;
  const change = (patch: Partial<CollectionFilters>) =>
    onChange({ ...filters, ...patch });
  return (
    <section
      className="collection-filters"
      aria-label="Find your next resource"
    >
      <form
        className="search-form"
        role="search"
        onSubmit={(event) => event.preventDefault()}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          aria-hidden="true"
        >
          <circle cx="10.5" cy="10.5" r="6.5" />
          <path d="m16 16 5 5" />
        </svg>
        <label className="sr-only" htmlFor="resource-search">
          {scope === 'browser'
            ? 'Search your device Library'
            : scope === 'selection'
              ? 'Search your For you selection'
              : 'Search the collection'}
        </label>
        <input
          id="resource-search"
          ref={searchRef}
          type="search"
          name="query"
          autoComplete="off"
          maxLength={maxQuery}
          disabled={disabled}
          placeholder="Search titles, ideas and sources…"
          value={filters.query}
          onChange={(event) => change({ query: event.target.value })}
        />
        {filters.query && (
          <button
            type="button"
            className="clear-search"
            aria-label="Clear search"
            onClick={() => {
              change({ query: '' });
              searchRef.current?.focus();
            }}
          >
            ×
          </button>
        )}
      </form>
      <div className="filter-fields">
        <label className="filter-field" htmlFor="resource-subject">
          <span>Subject</span>
          <select
            id="resource-subject"
            aria-label="Filter by subject"
            aria-describedby="filter-scope"
            value={filters.topic}
            disabled={disabled}
            onChange={(event) => change({ topic: event.target.value as Topic })}
          >
            {subjects.map((subject) => (
              <option key={subject} value={subject}>
                {subject}
              </option>
            ))}
          </select>
        </label>
        <label className="filter-field" htmlFor="resource-format">
          <span>Content type</span>
          <select
            id="resource-format"
            aria-label="Filter by content type"
            aria-describedby="filter-scope"
            value={filters.kind ?? ''}
            disabled={disabled}
            onChange={(event) => {
              const rest = { topic: filters.topic, query: filters.query };
              onChange(
                event.target.value
                  ? { ...rest, kind: event.target.value as CatalogKind }
                  : rest,
              );
            }}
          >
            <option value="">All formats</option>
            {formats.map(([kind, label]) => (
              <option key={kind} value={kind}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="filter-context">
        <p id="filter-scope">
          {scope === 'selection'
            ? 'Within your ranked selection. Explore all searches the full collection.'
            : scope === 'browser'
              ? 'Only resources saved in this browser.'
              : 'Find a different way into an idea. Subjects and content types work together.'}
        </p>
        {active && (
          <button type="button" className="filter-reset" onClick={onClear}>
            Clear filters
          </button>
        )}
      </div>
      {filters.query.length > maxQuery && (
        <p className="catalog-help" role="alert">
          Use {maxQuery} characters or fewer to search this collection.
        </p>
      )}
    </section>
  );
}
