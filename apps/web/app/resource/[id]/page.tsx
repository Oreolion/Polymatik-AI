import { env } from 'cloudflare:workers';
import { notFound } from 'next/navigation';
import DiscoverClient from '../../discover-client';
import { requestResourceDetail } from '../../../src/resource-request';
import { returnView } from '../../../src/resource-navigation';
import { configuredProductApi } from '../../../src/product-api';
import { learningPreviewEnabled } from '../../../src/learning-path';
import {
  readFilterLocation,
  emptyCollectionContext,
  collectionFilterInput,
} from '../../../src/collection-context';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const result = await requestResourceDetail((await params).id);
  return {
    title: `${result.status === 'ready' ? result.resource.title : 'Resource'} — Polymatik AI`,
  };
}

export default async function ResourcePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const search = await searchParams;
  const from = returnView(search.from);
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(search))
    for (const item of Array.isArray(value)
      ? value
      : value === undefined
        ? []
        : [value])
      query.append(key, item);
  const initialFilters =
    readFilterLocation(query) ?? emptyCollectionContext().discover;
  const initialFeedMode = search.feed === 'for-you' ? 'for-you' : 'all';
  const retry = new URLSearchParams({ from });
  for (const [key, value] of Object.entries(
    collectionFilterInput(initialFilters),
  ))
    retry.set(key, String(value));
  if (initialFeedMode === 'for-you') retry.set('feed', initialFeedMode);
  const options = configuredProductApi(env);
  const result = await requestResourceDetail(id);
  if (result.status === 'not-found') notFound();
  if (result.status === 'unavailable')
    return (
      <DiscoverClient
        resourceState={{
          status: 'unavailable',
          retryHref: `/resource/${encodeURIComponent(id)}?${retry}`,
        }}
        learningPreview={learningPreviewEnabled(env)}
        returnTo={from}
        initialFilters={initialFilters}
        initialFeedMode={initialFeedMode}
      />
    );
  return (
    <DiscoverClient
      resource={result.resource}
      learningPreview={learningPreviewEnabled(env)}
      returnTo={from}
      initialFilters={initialFilters}
      initialFeedMode={initialFeedMode}
      expandedCatalog={options.catalogVersion === 'v2'}
    />
  );
}
