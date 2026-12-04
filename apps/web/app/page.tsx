import DiscoverClient from './discover-client';
import { env } from 'cloudflare:workers';
import { Suspense } from 'react';
import { loadResourceCatalog } from '../src/catalog';
import { configuredProductApi } from '../src/product-api';
import { learningPreviewEnabled } from '../src/learning-path';
import {
  collectionFilterInput,
  readFilterLocation,
  emptyCollectionContext,
  type CollectionFilters,
} from '../src/collection-context';

export const dynamic = 'force-dynamic';

export default async function Home({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const initialFeedMode = params?.feed === 'for-you' ? 'for-you' : 'all';
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params ?? {}))
    for (const item of Array.isArray(value)
      ? value
      : value === undefined
        ? []
        : [value])
      query.append(key, item);
  const initialFilters =
    readFilterLocation(query) ?? emptyCollectionContext().discover;
  const expandedCatalog = configuredProductApi(env).catalogVersion === 'v2';
  return (
    <Suspense
      fallback={
        <DiscoverClient
          catalog={{ status: 'loading' }}
          expandedCatalog={expandedCatalog}
          learningPreview={learningPreviewEnabled(env)}
          initialFilters={initialFilters}
          initialFeedMode={initialFeedMode}
        />
      }
    >
      <CatalogPage
        initialFilters={initialFilters}
        initialFeedMode={initialFeedMode}
      />
    </Suspense>
  );
}

async function CatalogPage({
  initialFilters,
  initialFeedMode,
}: {
  initialFilters: CollectionFilters;
  initialFeedMode: 'all' | 'for-you';
}) {
  const options = configuredProductApi(env);
  const catalog = await loadResourceCatalog(
    options,
    undefined,
    collectionFilterInput(initialFilters),
  );
  return (
    <DiscoverClient
      catalog={catalog}
      expandedCatalog={options.catalogVersion === 'v2'}
      learningPreview={learningPreviewEnabled(env)}
      initialFeedMode={initialFeedMode}
      initialFilters={initialFilters}
    />
  );
}
