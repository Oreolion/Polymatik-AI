import {
  ACCOUNT_EXPORT_SCHEMA_VERSION,
  isAccountExportArchive,
  isAccountPurgeResult,
  type AccountExportArchive,
  type AccountPurgeResult,
} from '@polymatik/domain-types/privacy';
import { libraryConnector, type LibraryConnection } from './library.ts';

export type PrivacyRepository = {
  exportAccount(subject: string): Promise<AccountExportArchive>;
  purgeAccount(subject: string): Promise<AccountPurgeResult>;
};

type Row = Record<string, unknown>;

const ISO_EXPR = (col: string) =>
  `to_char(${col} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

const savedSql = `SELECT s.content_id AS id, ${ISO_EXPR('s.saved_at')} AS saved_at
  FROM polymatik.saved_items s
  JOIN polymatik.users u ON u.id = s.user_id
  WHERE u.auth_subject = $1 AND u.deleted_at IS NULL
  ORDER BY s.saved_at DESC, s.content_id ASC
  LIMIT 500`;

const interestsSql = `SELECT i.status, i.subjects
  FROM polymatik.user_interests i
  JOIN polymatik.users u ON u.id = i.user_id
  WHERE u.auth_subject = $1 AND u.deleted_at IS NULL
  LIMIT 2`;

const dismissalsSql = `SELECT d.content_id AS id, ${ISO_EXPR('d.created_at')} AS dismissed_at
  FROM polymatik.feed_dismissals d
  JOIN polymatik.users u ON u.id = d.user_id
  WHERE u.auth_subject = $1 AND u.deleted_at IS NULL
  ORDER BY d.created_at DESC, d.content_id ASC
  LIMIT 500`;

const queueSql = `SELECT q.content_id AS id
  FROM polymatik.video_queue_items q
  JOIN polymatik.users u ON u.id = q.user_id
  WHERE u.auth_subject = $1 AND u.deleted_at IS NULL
  ORDER BY q.position ASC
  LIMIT 20`;

const notesSql = `SELECT n.content_id AS id, n.note_text, n.manual_seconds, n.watched, n.practiced,
    ${ISO_EXPR('n.updated_at')} AS updated_at
  FROM polymatik.video_notes n
  JOIN polymatik.users u ON u.id = n.user_id
  WHERE u.auth_subject = $1 AND u.deleted_at IS NULL AND n.note_text IS NOT NULL
  ORDER BY n.updated_at DESC, n.content_id ASC
  LIMIT 200`;

const learnSql = `SELECT l.path_id, ${ISO_EXPR('l.updated_at')} AS updated_at, l.record
  FROM polymatik.learning_path_records l
  JOIN polymatik.users u ON u.id = l.user_id
  WHERE u.auth_subject = $1 AND u.deleted_at IS NULL AND l.record IS NOT NULL
  ORDER BY l.updated_at DESC, l.path_id ASC
  LIMIT 50`;

const memSettingsSql = `SELECT s.memory_enabled
  FROM polymatik.user_memory_settings s
  JOIN polymatik.users u ON u.id = s.user_id
  WHERE u.auth_subject = $1 AND u.deleted_at IS NULL
  LIMIT 2`;

const memItemsSql = `SELECT
    m.memory_id::text,
    m.kind,
    m.value,
    m.origin,
    m.confidence,
    m.confirmed,
    m.source_ref,
    m.consent_scope,
    ${ISO_EXPR('m.observed_at')} AS observed_at,
    CASE WHEN m.expires_at IS NULL THEN NULL ELSE ${ISO_EXPR('m.expires_at')} END AS expires_at,
    m.revision::text
  FROM polymatik.user_memories m
  JOIN polymatik.users u ON u.id = m.user_id
  WHERE u.auth_subject = $1 AND u.deleted_at IS NULL AND m.deleted_at IS NULL
  ORDER BY m.confirmed DESC, m.observed_at DESC, m.memory_id ASC
  LIMIT 100`;

/** Owner-scoped read-only account export and atomic zero-arg purge under verified RLS subject. */
export function postgresPrivacyStorage(
  connect: () => Promise<LibraryConnection>,
): PrivacyRepository {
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
      await c.query(
        write
          ? "SET LOCAL statement_timeout='10s'"
          : "SET LOCAL statement_timeout='5s'",
      );
      await c.query(
        write ? "SET LOCAL lock_timeout='2s'" : "SET LOCAL lock_timeout='1s'",
      );
      await c.query("SELECT set_config('polymatik.auth_subject',$1,true)", [
        subject,
      ]);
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
    exportAccount(subject) {
      return run(subject, false, async (c) => {
        const savedRows = (await c.query(savedSql, [subject])).rows as Row[];
        const interestRows = (await c.query(interestsSql, [subject]))
          .rows as Row[];
        const dismissalRows = (await c.query(dismissalsSql, [subject]))
          .rows as Row[];
        const queueRows = (await c.query(queueSql, [subject])).rows as Row[];
        const noteRows = (await c.query(notesSql, [subject])).rows as Row[];
        const learnRows = (await c.query(learnSql, [subject])).rows as Row[];
        const memSettingsRows = (await c.query(memSettingsSql, [subject]))
          .rows as Row[];
        const memItemRows = (await c.query(memItemsSql, [subject]))
          .rows as Row[];

        const interestRow = interestRows[0];
        const memSettingsRow = memSettingsRows[0];
        const archive = {
          schema_version: ACCOUNT_EXPORT_SCHEMA_VERSION,
          exported_at: new Date().toISOString(),
          saved_items: savedRows.map((row) => ({
            id: row.id,
            saved_at: row.saved_at,
          })),
          interests: interestRow
            ? { status: interestRow.status, subjects: interestRow.subjects }
            : { status: 'not_started', subjects: [] },
          feed_dismissals: dismissalRows.map((row) => ({
            id: row.id,
            dismissed_at: row.dismissed_at,
          })),
          video_queue: queueRows.map((row) => row.id),
          video_notes: noteRows.map((row) => ({
            id: row.id,
            note_text: row.note_text,
            manual_seconds:
              row.manual_seconds === null || row.manual_seconds === undefined
                ? null
                : Number(row.manual_seconds),
            watched: Boolean(row.watched),
            practiced: Boolean(row.practiced),
            updated_at: row.updated_at,
          })),
          learning_paths: learnRows.map((row) => ({
            path_id: row.path_id,
            updated_at: row.updated_at,
            record: row.record,
          })),
          memory: {
            memory_enabled: memSettingsRow
              ? Boolean(memSettingsRow.memory_enabled)
              : true,
            items: memItemRows.map((row) => ({
              memory_id: row.memory_id,
              kind: row.kind,
              value: row.value,
              origin: row.origin,
              confidence: Number(row.confidence),
              confirmed: Boolean(row.confirmed),
              source_ref: row.source_ref ?? null,
              consent_scope: row.consent_scope,
              observed_at: row.observed_at,
              expires_at: row.expires_at ?? null,
              revision: row.revision,
            })),
          },
        };
        if (!isAccountExportArchive(archive)) {
          throw new TypeError('Invalid account export archive.');
        }
        return archive;
      });
    },

    purgeAccount(subject) {
      return run(subject, true, async (c) => {
        const res = await c.query(
          'SELECT polymatik.purge_own_account() AS result',
        );
        const value = (res.rows[0] as Row | undefined)?.result;
        if (!isAccountPurgeResult(value)) {
          throw new TypeError('Invalid account purge result.');
        }
        return value;
      });
    },
  };
}

export function workerPrivacyStorage(
  env: object,
  ctx: { waitUntil(p: Promise<unknown>): void },
) {
  return Reflect.get(env, 'CATALOG_BACKEND') === 'postgres'
    ? postgresPrivacyStorage(libraryConnector(env, ctx))
    : undefined;
}
