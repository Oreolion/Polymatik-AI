import type { PreviewResource } from '@polymatik/domain-types';
import { isCatalogResource } from '@polymatik/domain-types/catalog-resource';
import {
  catalogKinds,
  isCatalogEntry,
  subjectBrowseOrder,
  type CatalogEntry,
  type CatalogKind,
  type CatalogSubject,
} from '@polymatik/domain-types/catalog-v2';
import { resources } from '@polymatik/domain-types/discovery-preview';

export type MobileResource = PreviewResource | CatalogEntry;
export type MobileSubjectFilter = 'All subjects' | CatalogSubject;
export type MobileKindFilter = 'All types' | CatalogKind;

export const previewResources: readonly PreviewResource[] = resources;

const RESOURCE_ID_RE = /^[a-z][a-z0-9-]{0,47}$/;

export function isMobileResourceId(value: unknown): value is string {
  return typeof value === 'string' && RESOURCE_ID_RE.test(value);
}

export function isMobileResource(value: unknown): value is MobileResource {
  return isCatalogEntry(value) || isCatalogResource(value);
}

export function isSafeHttpsUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

export function mobileSubjectFilters(
  connected: boolean,
): readonly MobileSubjectFilter[] {
  if (connected) return ['All subjects', ...subjectBrowseOrder];
  return [
    'All subjects',
    ...subjectBrowseOrder.filter((subject) =>
      resources.some((item) => item.topic === subject),
    ),
  ];
}

export function mobileKindFilters(
  connected: boolean,
): readonly MobileKindFilter[] {
  if (connected) return ['All types', ...catalogKinds];
  return [
    'All types',
    ...catalogKinds.filter((kind) =>
      resources.some((item) => item.kind === kind),
    ),
  ];
}

export type MobileFilterInput = {
  topic?: MobileSubjectFilter;
  kind?: MobileKindFilter;
  query?: string;
  savedOnly?: boolean;
  saved?: readonly string[];
  dismissed?: readonly string[];
};

export function selectMobileResources(
  items: readonly MobileResource[],
  {
    topic = 'All subjects',
    kind = 'All types',
    query = '',
    savedOnly = false,
    saved = [],
    dismissed = [],
  }: MobileFilterInput,
): MobileResource[] {
  const term = query.trim().toLocaleLowerCase('en');
  return items.filter((item) => {
    const subjectMatch =
      topic === 'All subjects' ||
      item.topic === topic ||
      ('secondary_subjects' in item && item.secondary_subjects.includes(topic));
    if (!subjectMatch) return false;
    if (kind !== 'All types' && item.kind !== kind) return false;
    if (savedOnly ? !saved.includes(item.id) : dismissed.includes(item.id)) {
      return false;
    }
    if (!term) return true;
    const secondary =
      'secondary_subjects' in item ? item.secondary_subjects.join(' ') : '';
    return `${item.title} ${item.source} ${item.publisher} ${item.description} ${item.topic} ${secondary} ${item.kind} ${item.note}`
      .toLocaleLowerCase('en')
      .includes(term);
  });
}
