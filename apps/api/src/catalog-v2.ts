import {
  isCatalogEntry,
  encodeCatalogCursor,
  type CatalogEntry,
  type CatalogPage,
  type CatalogQuery,
} from '@polymatik/domain-types/catalog-v2';
import type { CatalogQuery as SqlQuery } from './catalog';
import { FEED_POOL_LIMIT } from '@polymatik/domain-types/feed';

export type CatalogV2Repository = {
  page(query: CatalogQuery): Promise<CatalogPage>;
  get(id: string): Promise<CatalogEntry | undefined>;
};
const columns = `i.id,i.title,i.source,i.publisher,i.kind,i.topic,i.canonical_url AS url,i.description,i.note,i.secondary_subjects,
  CASE WHEN c.content_id IS NULL THEN NULL ELSE jsonb_build_object(
    'key',c.storage_key,'version',c.version,'alt',c.alt,'width',c.width,'height',c.height,'media_type',c.media_type) END AS cover`;
const from = `FROM polymatik.content_items i LEFT JOIN polymatik.published_resource_covers c ON c.content_id=i.id`;
const published = "i.visibility='public' AND i.quality_status='reviewed'";
const position = (value: unknown): value is number =>
  typeof value === 'number' &&
  Number.isInteger(value) &&
  value >= 0 &&
  value <= 2147483647;
const tupleAfter = (
  order: number,
  id: string,
  prior: { sort_order: number; id: string },
) => order > prior.sort_order || (order === prior.sort_order && id > prior.id);

/** Internal bounded selection; public catalog pagination remains capped at five. */
export function postgresFeedCandidates(query: SqlQuery) {
  return async (input: {
    subject?: CatalogQuery['subject'];
    kind?: CatalogQuery['kind'];
    q?: string;
  }) => {
    // Balance the bounded pool by primary subject before the unchanged ranker.
    // Otherwise appending a larger collection starves its later disciplines.
    const result = await query(
      `WITH eligible AS (
      SELECT ${columns},i.sort_order,
        row_number() OVER (PARTITION BY i.topic ORDER BY i.sort_order,i.id) AS subject_position
      ${from} WHERE ${published}
      AND ($1::text IS NULL OR i.topic=$1 OR $1=ANY(i.secondary_subjects))
      AND ($2::text IS NULL OR i.kind=$2)
      AND ($3::text IS NULL OR concat_ws(' ',i.title,i.source,i.publisher,i.description) ILIKE $3 ESCAPE '\\')
    ) SELECT * FROM eligible ORDER BY subject_position,sort_order,id LIMIT $4`,
      [
        input.subject ?? null,
        input.kind ?? null,
        input.q ? `%${input.q.replace(/[\\%_]/g, '\\$&')}%` : null,
        FEED_POOL_LIMIT + 1,
      ],
    );
    if (result.rows.length > FEED_POOL_LIMIT + 1)
      throw new Error('Invalid feed pool.');
    const seen = new Set<string>();
    const rows = result.rows.map((value) => {
      if (!value || typeof value !== 'object' || Array.isArray(value))
        throw new Error('Invalid feed row.');
      const { sort_order, subject_position, ...resource } = value as Record<
        string,
        unknown
      >;
      if (
        !position(sort_order) ||
        !isCatalogEntry(resource) ||
        seen.has(resource.id) ||
        !Number.isSafeInteger(Number(subject_position)) ||
        !/^[1-9][0-9]*$/.test(String(subject_position))
      )
        throw new Error('Invalid feed row.');
      seen.add(resource.id);
      return {
        resource,
        sort_order,
        subject_position: Number(subject_position),
      };
    });
    for (let i = 1; i < rows.length; i++) {
      const previous = rows[i - 1]!,
        current = rows[i]!;
      if (
        current.subject_position < previous.subject_position ||
        (current.subject_position === previous.subject_position &&
          !tupleAfter(current.sort_order, current.resource.id, {
            sort_order: previous.sort_order,
            id: previous.resource.id,
          }))
      )
        throw new Error('Invalid feed order.');
    }
    return {
      items: rows
        .slice(0, FEED_POOL_LIMIT)
        .sort(
          (a, b) =>
            a.sort_order - b.sort_order ||
            a.resource.id.localeCompare(b.resource.id),
        )
        .map((r) => r.resource),
      limited: rows.length > FEED_POOL_LIMIT,
    };
  };
}

export function postgresCatalogV2(query: SqlQuery): CatalogV2Repository {
  return {
    async page(input) {
      const result = await query(
        `SELECT ${columns},i.sort_order ${from} WHERE ${published}
        AND ($1::text IS NULL OR i.topic=$1 OR $1=ANY(i.secondary_subjects))
        AND ($2::text IS NULL OR i.kind=$2)
        AND ($3::text IS NULL OR concat_ws(' ',i.title,i.source,i.publisher,i.description) ILIKE $3 ESCAPE '\\')
        AND ($4::integer IS NULL OR (i.sort_order,i.id)>($4,$5::text))
        ORDER BY i.sort_order,i.id LIMIT $6`,
        [
          input.subject,
          input.kind,
          input.q === null ? null : `%${input.q.replace(/[\\%_]/g, '\\$&')}%`,
          input.after?.sort_order ?? null,
          input.after?.id ?? null,
          input.limit + 1,
        ],
      );
      if (result.rows.length > input.limit + 1)
        throw new Error('Invalid catalog page.');
      const items: CatalogEntry[] = [];
      let previous = input.after;
      for (const row of result.rows) {
        if (!row || typeof row !== 'object' || Array.isArray(row))
          throw new Error('Invalid catalog row.');
        const { sort_order, ...resource } = row as Record<string, unknown>;
        if (
          !position(sort_order) ||
          !isCatalogEntry(resource) ||
          (previous && !tupleAfter(sort_order, resource.id, previous)) ||
          items.some((item) => item.id === resource.id)
        )
          throw new Error('Invalid catalog row.');
        previous = { sort_order, id: resource.id };
        items.push(resource);
      }
      const next = items.length > input.limit;
      if (next) items.pop();
      const last = result.rows[items.length - 1] as
        | Record<string, unknown>
        | undefined;
      return {
        items,
        next_cursor:
          next &&
          last &&
          position(last.sort_order) &&
          typeof last.id === 'string'
            ? encodeCatalogCursor(
                { sort_order: last.sort_order, id: last.id },
                input,
              )
            : null,
      };
    },
    async get(id) {
      const result = await query(
        `SELECT ${columns} ${from} WHERE ${published} AND
        (i.id=$1 OR i.id=(SELECT a.content_id FROM polymatik.published_resource_aliases a WHERE a.alias_id=$1)) LIMIT 2`,
        [id],
      );
      if (result.rows.length > 1) throw new Error('Invalid resource identity.');
      const row = result.rows[0];
      if (row === undefined) return undefined;
      if (!isCatalogEntry(row)) throw new Error('Invalid resource.');
      return row;
    },
  };
}
