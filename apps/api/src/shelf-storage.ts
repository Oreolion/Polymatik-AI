import {
  SHELF_MAX_ITEMS,
  isShelfDeleteResult,
  isShelfListSnapshot,
  isShelfSummary,
  shelfContentId,
  shelfCreateInput,
  shelfDeleteInput,
  shelfId,
  shelfItemAddInput,
  shelfItemRemoveInput,
  shelfRenameInput,
  type ShelfCreateInput,
  type ShelfDeleteInput,
  type ShelfDeleteResult,
  type ShelfItemAddInput,
  type ShelfItemRemoveInput,
  type ShelfItemSummary,
  type ShelfListSnapshot,
  type ShelfRenameInput,
  type ShelfSummary,
} from '@polymatik/domain-types/shelves';
import { libraryConnector, type LibraryConnection } from './library.ts';

export class ShelfError extends Error {
  code: 'shelf_conflict' | 'shelf_limit' | 'not_found' | 'item_not_saved';
  constructor(
    code: 'shelf_conflict' | 'shelf_limit' | 'not_found' | 'item_not_saved',
  ) {
    super(code);
    this.code = code;
  }
}

export type ShelfRepository = {
  list(subject: string): Promise<ShelfListSnapshot>;
  create(subject: string, input: ShelfCreateInput): Promise<ShelfSummary>;
  rename(
    subject: string,
    id: string,
    input: ShelfRenameInput,
  ): Promise<ShelfSummary>;
  remove(
    subject: string,
    id: string,
    input: ShelfDeleteInput,
  ): Promise<ShelfDeleteResult>;
  addItem(
    subject: string,
    id: string,
    input: ShelfItemAddInput,
  ): Promise<ShelfSummary>;
  removeItem(
    subject: string,
    id: string,
    contentId: string,
    input: ShelfItemRemoveInput,
  ): Promise<ShelfSummary>;
};

type Row = Record<string, unknown>;

const ISO_EXPR = (col: string) =>
  `to_char(${col} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

const listShelvesSql = `SELECT
    s.shelf_id::text,
    s.name,
    s.revision::text,
    ${ISO_EXPR('s.created_at')} AS created_at,
    ${ISO_EXPR('s.updated_at')} AS updated_at
  FROM polymatik.user_shelves s
  JOIN polymatik.users u ON u.id = s.user_id
  WHERE u.auth_subject = $1 AND u.deleted_at IS NULL AND s.deleted_at IS NULL
  ORDER BY s.updated_at DESC, s.shelf_id ASC
  LIMIT 50`;

const listItemsForOwnerSql = `SELECT
    i.shelf_id::text,
    i.content_id,
    i.position,
    ${ISO_EXPR('i.added_at')} AS added_at
  FROM polymatik.user_shelf_items i
  JOIN polymatik.user_shelves s ON s.shelf_id = i.shelf_id AND s.user_id = i.user_id
  JOIN polymatik.users u ON u.id = i.user_id
  WHERE u.auth_subject = $1 AND u.deleted_at IS NULL AND s.deleted_at IS NULL
  ORDER BY i.shelf_id ASC, i.position ASC, i.added_at ASC`;

const singleShelfSql = `SELECT
    s.shelf_id::text,
    s.user_id::text,
    s.name,
    s.revision::text,
    ${ISO_EXPR('s.created_at')} AS created_at,
    ${ISO_EXPR('s.updated_at')} AS updated_at
  FROM polymatik.user_shelves s
  JOIN polymatik.users u ON u.id = s.user_id
  WHERE u.auth_subject = $1
    AND u.deleted_at IS NULL
    AND s.shelf_id = $2::uuid
    AND s.deleted_at IS NULL`;

const singleShelfItemsSql = `SELECT
    i.content_id,
    i.position,
    ${ISO_EXPR('i.added_at')} AS added_at
  FROM polymatik.user_shelf_items i
  JOIN polymatik.users u ON u.id = i.user_id
  WHERE u.auth_subject = $1 AND u.deleted_at IS NULL AND i.shelf_id = $2::uuid
  ORDER BY i.position ASC, i.added_at ASC`;

function buildShelf(row: Row, items: ShelfItemSummary[]): ShelfSummary {
  const summary: ShelfSummary = {
    shelf_id: String(row.shelf_id),
    name: String(row.name),
    revision: String(row.revision),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
    item_count: items.length,
    items,
  };
  if (!isShelfSummary(summary)) throw new TypeError('Invalid shelf row.');
  return summary;
}

function mapItemRow(row: Row): ShelfItemSummary {
  return {
    content_id: String(row.content_id),
    position: Number(row.position),
    added_at: String(row.added_at),
  };
}

/** Private named bookshelves storage with transaction-local RLS, same-owner saved-item checks, and revision CAS. */
export function postgresShelfStorage(
  connect: () => Promise<LibraryConnection>,
): ShelfRepository {
  async function run<T>(
    subject: string,
    write: boolean,
    fn: (c: LibraryConnection) => Promise<T>,
  ) {
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(subject)) {
      throw new TypeError('Invalid subject.');
    }
    const c = await connect();
    try {
      await c.query(write ? 'BEGIN' : 'BEGIN READ ONLY');
      await c.query("SET LOCAL statement_timeout='5s'");
      await c.query("SET LOCAL lock_timeout='1s'");
      await c.query("SELECT set_config('polymatik.auth_subject',$1,true)", [
        subject,
      ]);
      if (write) {
        await c.query(
          "SELECT pg_advisory_xact_lock(hashtextextended('shelves:' || $1,0))",
          [subject],
        );
        await c.query(
          'INSERT INTO polymatik.users(auth_subject) VALUES($1) ON CONFLICT(auth_subject) DO NOTHING',
          [subject],
        );
        const user = await c.query(
          'SELECT id FROM polymatik.users WHERE auth_subject=$1 AND deleted_at IS NULL',
          [subject],
        );
        if (user.rows.length !== 1) throw new TypeError('Account unavailable.');
      }
      const value = await fn(c);
      await c.query('COMMIT');
      return value;
    } catch (error) {
      await c.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      await c.end();
    }
  }

  return {
    list(subject) {
      return run(subject, false, async (c) => {
        const shelfRows = (await c.query(listShelvesSql, [subject]))
          .rows as Row[];
        if (shelfRows.length === 0) return { shelves: [] };
        const itemRows = (await c.query(listItemsForOwnerSql, [subject]))
          .rows as Row[];
        const byShelf = new Map<string, ShelfItemSummary[]>();
        for (const row of itemRows) {
          const sid = String(row.shelf_id);
          const list = byShelf.get(sid) ?? [];
          list.push(mapItemRow(row));
          byShelf.set(sid, list);
        }
        const snapshot: ShelfListSnapshot = {
          shelves: shelfRows.map((row) =>
            buildShelf(row, byShelf.get(String(row.shelf_id)) ?? []),
          ),
        };
        if (!isShelfListSnapshot(snapshot)) {
          throw new TypeError('Invalid shelves snapshot.');
        }
        return snapshot;
      });
    },

    create(subject, input) {
      const parsed = shelfCreateInput(input);
      return run(subject, true, async (c) => {
        const slots = await c.query(
          `SELECT s AS slot FROM generate_series(0,49) s
           WHERE NOT EXISTS (
             SELECT 1 FROM polymatik.user_shelves sh
             JOIN polymatik.users u ON u.id = sh.user_id
             WHERE u.auth_subject = $1 AND sh.slot = s
           )
           ORDER BY s LIMIT 1`,
          [subject],
        );
        const slot = (slots.rows[0] as Row | undefined)?.slot;
        if (!Number.isInteger(slot)) throw new ShelfError('shelf_limit');

        const inserted = await c.query(
          `INSERT INTO polymatik.user_shelves(user_id, slot, name)
           SELECT id, $2, $3
             FROM polymatik.users
            WHERE auth_subject = $1 AND deleted_at IS NULL
           RETURNING shelf_id::text, name, revision::text,
             ${ISO_EXPR('created_at')} AS created_at,
             ${ISO_EXPR('updated_at')} AS updated_at`,
          [subject, slot, parsed.name],
        );
        const row = inserted.rows[0] as Row | undefined;
        if (!row) throw new TypeError('Account unavailable.');
        return buildShelf(row, []);
      });
    },

    rename(subject, id, input) {
      if (!shelfId(id)) return Promise.reject(new TypeError('Invalid shelf.'));
      const parsed = shelfRenameInput(input);
      return run(subject, true, async (c) => {
        const shelfRows = (await c.query(singleShelfSql, [subject, id]))
          .rows as Row[];
        const shelf = shelfRows[0];
        if (!shelf) throw new ShelfError('not_found');
        if (String(shelf.revision) !== parsed.expected_revision) {
          throw new ShelfError('shelf_conflict');
        }
        const updated = await c.query(
          `UPDATE polymatik.user_shelves sh
              SET name = $3,
                  revision = gen_random_uuid(),
                  updated_at = now()
             FROM polymatik.users u
            WHERE sh.user_id = u.id
              AND u.auth_subject = $1
              AND u.deleted_at IS NULL
              AND sh.shelf_id = $2::uuid
              AND sh.deleted_at IS NULL
           RETURNING sh.shelf_id::text, sh.name, sh.revision::text,
             ${ISO_EXPR('sh.created_at')} AS created_at,
             ${ISO_EXPR('sh.updated_at')} AS updated_at`,
          [subject, id, parsed.name],
        );
        const updatedRow = updated.rows[0] as Row | undefined;
        if (!updatedRow) throw new ShelfError('not_found');
        const items = (
          (await c.query(singleShelfItemsSql, [subject, id])).rows as Row[]
        ).map(mapItemRow);
        return buildShelf(updatedRow, items);
      });
    },

    remove(subject, id, input) {
      if (!shelfId(id)) return Promise.reject(new TypeError('Invalid shelf.'));
      const parsed = shelfDeleteInput(input);
      return run(subject, true, async (c) => {
        const shelfRows = (await c.query(singleShelfSql, [subject, id]))
          .rows as Row[];
        const shelf = shelfRows[0];
        if (!shelf) throw new ShelfError('not_found');
        if (String(shelf.revision) !== parsed.expected_revision) {
          throw new ShelfError('shelf_conflict');
        }
        // Remove only this shelf's memberships; saved_items and other shelves stay intact.
        await c.query(
          `DELETE FROM polymatik.user_shelf_items i
            USING polymatik.users u
            WHERE i.user_id = u.id
              AND u.auth_subject = $1
              AND u.deleted_at IS NULL
              AND i.shelf_id = $2::uuid`,
          [subject, id],
        );
        const tombstoned = await c.query(
          `UPDATE polymatik.user_shelves sh
              SET deleted_at = now(),
                  slot = NULL,
                  revision = gen_random_uuid(),
                  updated_at = now()
             FROM polymatik.users u
            WHERE sh.user_id = u.id
              AND u.auth_subject = $1
              AND u.deleted_at IS NULL
              AND sh.shelf_id = $2::uuid
              AND sh.deleted_at IS NULL
           RETURNING sh.shelf_id::text, sh.revision::text`,
          [subject, id],
        );
        const row = tombstoned.rows[0] as Row | undefined;
        if (!row) throw new ShelfError('not_found');
        const result: ShelfDeleteResult = {
          shelf_id: String(row.shelf_id),
          deleted: true,
          revision: String(row.revision),
        };
        if (!isShelfDeleteResult(result)) {
          throw new TypeError('Invalid shelf delete result.');
        }
        return result;
      });
    },

    addItem(subject, id, input) {
      if (!shelfId(id)) return Promise.reject(new TypeError('Invalid shelf.'));
      const parsed = shelfItemAddInput(input);
      return run(subject, true, async (c) => {
        const shelfRows = (await c.query(singleShelfSql, [subject, id]))
          .rows as Row[];
        const shelf = shelfRows[0];
        if (!shelf) throw new ShelfError('not_found');
        if (String(shelf.revision) !== parsed.expected_revision) {
          throw new ShelfError('shelf_conflict');
        }
        const saved = await c.query(
          `SELECT 1 FROM polymatik.saved_items si
           JOIN polymatik.users u ON u.id = si.user_id
           WHERE u.auth_subject = $1 AND u.deleted_at IS NULL AND si.content_id = $2`,
          [subject, parsed.content_id],
        );
        if (saved.rows.length !== 1) throw new ShelfError('item_not_saved');

        const currentItems = (
          (await c.query(singleShelfItemsSql, [subject, id])).rows as Row[]
        ).map(mapItemRow);
        // Duplicate add is idempotent and keeps counts stable.
        if (
          currentItems.some((item) => item.content_id === parsed.content_id)
        ) {
          return buildShelf(shelf, currentItems);
        }
        if (currentItems.length >= SHELF_MAX_ITEMS) {
          throw new ShelfError('shelf_limit');
        }
        const nextPosition =
          currentItems.length === 0
            ? 0
            : Math.max(...currentItems.map((i) => i.position)) + 1;

        await c.query(
          `INSERT INTO polymatik.user_shelf_items(shelf_id, user_id, content_id, position)
           SELECT $2::uuid, id, $3, $4
             FROM polymatik.users
            WHERE auth_subject = $1 AND deleted_at IS NULL
           ON CONFLICT (shelf_id, content_id) DO NOTHING`,
          [subject, id, parsed.content_id, nextPosition],
        );
        const bumped = await c.query(
          `UPDATE polymatik.user_shelves sh
              SET revision = gen_random_uuid(),
                  updated_at = now()
             FROM polymatik.users u
            WHERE sh.user_id = u.id
              AND u.auth_subject = $1
              AND u.deleted_at IS NULL
              AND sh.shelf_id = $2::uuid
              AND sh.deleted_at IS NULL
           RETURNING sh.shelf_id::text, sh.name, sh.revision::text,
             ${ISO_EXPR('sh.created_at')} AS created_at,
             ${ISO_EXPR('sh.updated_at')} AS updated_at`,
          [subject, id],
        );
        const updatedRow = bumped.rows[0] as Row | undefined;
        if (!updatedRow) throw new ShelfError('not_found');
        const nextItems = (
          (await c.query(singleShelfItemsSql, [subject, id])).rows as Row[]
        ).map(mapItemRow);
        return buildShelf(updatedRow, nextItems);
      });
    },

    removeItem(subject, id, contentId, input) {
      if (!shelfId(id) || !shelfContentId(contentId)) {
        return Promise.reject(new TypeError('Invalid shelf item.'));
      }
      const parsed = shelfItemRemoveInput(input);
      return run(subject, true, async (c) => {
        const shelfRows = (await c.query(singleShelfSql, [subject, id]))
          .rows as Row[];
        const shelf = shelfRows[0];
        if (!shelf) throw new ShelfError('not_found');
        if (String(shelf.revision) !== parsed.expected_revision) {
          throw new ShelfError('shelf_conflict');
        }
        await c.query(
          `DELETE FROM polymatik.user_shelf_items i
            USING polymatik.users u
            WHERE i.user_id = u.id
              AND u.auth_subject = $1
              AND u.deleted_at IS NULL
              AND i.shelf_id = $2::uuid
              AND i.content_id = $3`,
          [subject, id, contentId],
        );
        const bumped = await c.query(
          `UPDATE polymatik.user_shelves sh
              SET revision = gen_random_uuid(),
                  updated_at = now()
             FROM polymatik.users u
            WHERE sh.user_id = u.id
              AND u.auth_subject = $1
              AND u.deleted_at IS NULL
              AND sh.shelf_id = $2::uuid
              AND sh.deleted_at IS NULL
           RETURNING sh.shelf_id::text, sh.name, sh.revision::text,
             ${ISO_EXPR('sh.created_at')} AS created_at,
             ${ISO_EXPR('sh.updated_at')} AS updated_at`,
          [subject, id],
        );
        const updatedRow = bumped.rows[0] as Row | undefined;
        if (!updatedRow) throw new ShelfError('not_found');
        const nextItems = (
          (await c.query(singleShelfItemsSql, [subject, id])).rows as Row[]
        ).map(mapItemRow);
        return buildShelf(updatedRow, nextItems);
      });
    },
  };
}

export function workerShelfStorage(
  env: object,
  ctx: { waitUntil(promise: Promise<unknown>): void },
): ShelfRepository | undefined {
  const connect = libraryConnector(env, ctx);
  return connect ? postgresShelfStorage(connect) : undefined;
}
