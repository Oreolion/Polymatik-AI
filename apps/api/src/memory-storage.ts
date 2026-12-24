import {
  isMemoryDeleteResult,
  isMemoryItem,
  isMemoryListSnapshot,
  isMemorySettingsSnapshot,
  memoryCreateInput,
  memoryDeleteInput,
  memoryId,
  memoryPatchInput,
  memorySettingsInput,
  type MemoryCreateInput,
  type MemoryDeleteInput,
  type MemoryDeleteResult,
  type MemoryItem,
  type MemoryListSnapshot,
  type MemoryPatchInput,
  type MemorySettingsSnapshot,
  type MemorySettingsUpdate,
} from '@polymatik/domain-types/memory';
import { libraryConnector, type LibraryConnection } from './library.ts';

export class MemoryError extends Error {
  code: 'memory_conflict' | 'memory_limit' | 'not_found';
  constructor(code: 'memory_conflict' | 'memory_limit' | 'not_found') {
    super(code);
    this.code = code;
  }
}

export type MemoryRepository = {
  list(subject: string): Promise<MemoryListSnapshot>;
  updateSettings(
    subject: string,
    update: MemorySettingsUpdate,
  ): Promise<MemorySettingsSnapshot>;
  create(subject: string, input: MemoryCreateInput): Promise<MemoryItem>;
  patch(
    subject: string,
    id: string,
    input: MemoryPatchInput,
  ): Promise<MemoryItem>;
  remove(
    subject: string,
    id: string,
    input: MemoryDeleteInput,
  ): Promise<MemoryDeleteResult>;
};

type Row = Record<string, unknown>;

const settingsSql = `SELECT s.memory_enabled, s.revision::text AS settings_revision
  FROM polymatik.user_memory_settings s
  JOIN polymatik.users u ON u.id = s.user_id
  WHERE u.auth_subject = $1 AND u.deleted_at IS NULL`;

const listItemsSql = `SELECT
    m.memory_id::text,
    m.kind,
    m.value,
    m.origin,
    m.confidence,
    m.confirmed,
    m.source_ref,
    m.consent_scope,
    to_char(m.observed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS observed_at,
    CASE WHEN m.expires_at IS NULL THEN NULL
      ELSE to_char(m.expires_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
    END AS expires_at,
    m.revision::text
  FROM polymatik.user_memories m
  JOIN polymatik.users u ON u.id = m.user_id
  WHERE u.auth_subject = $1 AND u.deleted_at IS NULL AND m.deleted_at IS NULL
  ORDER BY m.confirmed DESC, m.observed_at DESC, m.memory_id ASC`;

const singleItemSql = `SELECT
    m.memory_id::text,
    m.kind,
    m.value,
    m.origin,
    m.confidence,
    m.confirmed,
    m.source_ref,
    m.consent_scope,
    to_char(m.observed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS observed_at,
    CASE WHEN m.expires_at IS NULL THEN NULL
      ELSE to_char(m.expires_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
    END AS expires_at,
    m.revision::text,
    m.deleted_at
  FROM polymatik.user_memories m
  JOIN polymatik.users u ON u.id = m.user_id
  WHERE u.auth_subject = $1 AND u.deleted_at IS NULL AND m.memory_id = $2::uuid`;

function toMemoryItem(row: Row): MemoryItem {
  const item = {
    memory_id: row.memory_id,
    kind: row.kind,
    value: row.value,
    origin: row.origin,
    confidence: Number(row.confidence),
    confirmed: row.confirmed,
    source_ref: row.source_ref ?? null,
    consent_scope: row.consent_scope,
    observed_at: row.observed_at,
    expires_at: row.expires_at ?? null,
    revision: row.revision,
  };
  if (!isMemoryItem(item)) throw new TypeError('Invalid memory row.');
  return item;
}

/** Private account explicit & inferred memory persistence with transaction-local RLS and revision CAS. */
export function postgresMemoryStorage(
  connect: () => Promise<LibraryConnection>,
): MemoryRepository {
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
          "SELECT pg_advisory_xact_lock(hashtextextended('memory:' || $1,0))",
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
        const settingsRows = (await c.query(settingsSql, [subject])).rows;
        if (settingsRows.length > 1)
          throw new TypeError('Invalid memory settings.');
        const settingsRow = settingsRows[0] as Row | undefined;
        const itemsRows = (await c.query(listItemsSql, [subject]))
          .rows as Row[];
        const snapshot = {
          memory_enabled: settingsRow
            ? Boolean(settingsRow.memory_enabled)
            : true,
          settings_revision: settingsRow
            ? String(settingsRow.settings_revision)
            : null,
          items: itemsRows.map(toMemoryItem),
        };
        if (!isMemoryListSnapshot(snapshot)) {
          throw new TypeError('Invalid memory snapshot.');
        }
        return snapshot;
      });
    },

    updateSettings(subject, rawUpdate) {
      const update = memorySettingsInput(rawUpdate);
      return run(subject, true, async (c) => {
        const currentRows = (await c.query(settingsSql, [subject]))
          .rows as Row[];
        if (currentRows.length > 1)
          throw new TypeError('Invalid memory settings.');
        const current = currentRows[0];
        const currentRev = current ? String(current.settings_revision) : null;
        if (currentRev !== update.expected_revision) {
          throw new MemoryError('memory_conflict');
        }
        if (currentRev === null) {
          await c.query(
            `INSERT INTO polymatik.user_memory_settings(user_id,memory_enabled)
             SELECT id,$2 FROM polymatik.users WHERE auth_subject=$1 AND deleted_at IS NULL`,
            [subject, update.memory_enabled],
          );
        } else {
          await c.query(
            `UPDATE polymatik.user_memory_settings s
             SET memory_enabled = $2, revision = gen_random_uuid(), updated_at = now()
             FROM polymatik.users u
             WHERE s.user_id = u.id AND u.auth_subject = $1 AND u.deleted_at IS NULL`,
            [subject, update.memory_enabled],
          );
        }
        const savedRows = (await c.query(settingsSql, [subject])).rows as Row[];
        const saved = savedRows[0];
        const result = {
          memory_enabled: Boolean(saved?.memory_enabled),
          settings_revision: saved?.settings_revision,
        };
        if (!isMemorySettingsSnapshot(result)) {
          throw new TypeError('Invalid memory settings result.');
        }
        return result;
      });
    },

    create(subject, rawInput) {
      const input = memoryCreateInput(rawInput);
      const origin = input.origin ?? 'user_selected';
      const confirmed = origin === 'user_selected';
      const confidence = confirmed ? 1 : (input.confidence ?? 0.6);
      const consentScope = input.consent_scope ?? 'agent_context';
      return run(subject, true, async (c) => {
        const slots = await c.query(
          `SELECT s AS slot FROM generate_series(0,99) s
           WHERE NOT EXISTS (
             SELECT 1 FROM polymatik.user_memories m
             JOIN polymatik.users u ON u.id = m.user_id
             WHERE u.auth_subject = $1 AND m.slot = s
           )
           ORDER BY s LIMIT 1`,
          [subject],
        );
        const slot = (slots.rows[0] as Row | undefined)?.slot;
        if (!Number.isInteger(slot)) throw new MemoryError('memory_limit');
        const inserted = await c.query(
          `INSERT INTO polymatik.user_memories(
             user_id,slot,kind,value,origin,confidence,confirmed,source_ref,consent_scope,expires_at
           )
           SELECT id,$2,$3,$4,$5,$6,$7,$8,$9,$10::timestamptz
           FROM polymatik.users WHERE auth_subject=$1 AND deleted_at IS NULL
           RETURNING memory_id::text`,
          [
            subject,
            slot,
            input.kind,
            input.value,
            origin,
            confidence,
            confirmed,
            input.source_ref ?? null,
            consentScope,
            input.expires_at ?? null,
          ],
        );
        const createdId = (inserted.rows[0] as Row | undefined)?.memory_id;
        if (!memoryId(createdId)) throw new TypeError('Memory create failed.');
        const rows = (await c.query(singleItemSql, [subject, createdId]))
          .rows as Row[];
        if (rows.length !== 1) throw new TypeError('Memory readback failed.');
        return toMemoryItem(rows[0]!);
      });
    },

    patch(subject, id, rawInput) {
      if (!memoryId(id)) {
        return Promise.reject(new TypeError('Invalid memory identity.'));
      }
      const input = memoryPatchInput(rawInput);
      return run(subject, true, async (c) => {
        const rows = (await c.query(singleItemSql, [subject, id]))
          .rows as Row[];
        if (rows.length !== 1) throw new MemoryError('not_found');
        const current = rows[0]!;
        if (current.deleted_at !== null && current.deleted_at !== undefined) {
          throw new MemoryError('memory_conflict');
        }
        if (String(current.revision) !== input.expected_revision) {
          throw new MemoryError('memory_conflict');
        }
        const valueChanged =
          input.value !== undefined && input.value !== String(current.value);
        const nextValue = input.value ?? String(current.value);
        const nextConfirmed =
          valueChanged || input.confirmed === true
            ? true
            : input.confirmed === false && current.origin === 'inferred'
              ? false
              : Boolean(current.confirmed);
        const nextOrigin = valueChanged
          ? 'user_corrected'
          : String(current.origin);
        const nextConfidence =
          valueChanged || (input.confirmed === true && !current.confirmed)
            ? 1
            : Number(current.confidence);
        const nextScope = input.consent_scope ?? String(current.consent_scope);

        await c.query(
          `UPDATE polymatik.user_memories m
           SET value = $3,
               origin = $4,
               confidence = $5,
               confirmed = $6,
               consent_scope = $7,
               revision = gen_random_uuid(),
               observed_at = CASE WHEN $8 THEN now() ELSE m.observed_at END
           FROM polymatik.users u
           WHERE m.user_id = u.id AND u.auth_subject = $1 AND u.deleted_at IS NULL AND m.memory_id = $2::uuid`,
          [
            subject,
            id,
            nextValue,
            nextOrigin,
            nextConfidence,
            nextConfirmed,
            nextScope,
            valueChanged,
          ],
        );
        const updated = (await c.query(singleItemSql, [subject, id]))
          .rows as Row[];
        if (updated.length !== 1)
          throw new TypeError('Memory readback failed.');
        return toMemoryItem(updated[0]!);
      });
    },

    remove(subject, id, rawInput) {
      if (!memoryId(id)) {
        return Promise.reject(new TypeError('Invalid memory identity.'));
      }
      const input = memoryDeleteInput(rawInput);
      return run(subject, true, async (c) => {
        const rows = (await c.query(singleItemSql, [subject, id]))
          .rows as Row[];
        if (rows.length !== 1) throw new MemoryError('not_found');
        const current = rows[0]!;
        if (current.deleted_at !== null && current.deleted_at !== undefined) {
          throw new MemoryError('memory_conflict');
        }
        if (String(current.revision) !== input.expected_revision) {
          throw new MemoryError('memory_conflict');
        }
        const updated = await c.query(
          `UPDATE polymatik.user_memories m
           SET slot = NULL,
               consent_scope = 'disabled',
               deleted_at = now(),
               revision = gen_random_uuid()
           FROM polymatik.users u
           WHERE m.user_id = u.id AND u.auth_subject = $1 AND u.deleted_at IS NULL AND m.memory_id = $2::uuid
           RETURNING m.memory_id::text, m.revision::text`,
          [subject, id],
        );
        const row = updated.rows[0] as Row | undefined;
        const result = {
          memory_id: row?.memory_id,
          deleted: true,
          revision: row?.revision,
        };
        if (!isMemoryDeleteResult(result)) {
          throw new TypeError('Invalid memory delete result.');
        }
        return result;
      });
    },
  };
}

export function workerMemoryStorage(
  env: object,
  ctx: { waitUntil(p: Promise<unknown>): void },
) {
  return Reflect.get(env, 'CATALOG_BACKEND') === 'postgres'
    ? postgresMemoryStorage(libraryConnector(env, ctx))
    : undefined;
}
