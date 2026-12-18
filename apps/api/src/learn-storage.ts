import {
  isLearnPathSnapshot,
  learnPathId,
  learnPathInput,
  type LearnPathSnapshot,
  type LearnPathUpdate,
} from '@polymatik/domain-types/learn-account';
import { libraryConnector, type LibraryConnection } from './library.ts';

export class LearnError extends Error {
  code: 'learn_conflict' | 'learn_limit';
  constructor(code: 'learn_conflict' | 'learn_limit') {
    super(code);
    this.code = code;
  }
}

export type LearnRepository = {
  path(
    subject: string,
    pathId: string,
    update?: LearnPathUpdate,
  ): Promise<LearnPathSnapshot>;
};

type Row = Record<string, unknown>;

const pathSql = `SELECT l.revision::text, l.record
  FROM polymatik.learning_path_records l
  JOIN polymatik.users u ON u.id = l.user_id
  WHERE u.auth_subject = $1 AND u.deleted_at IS NULL AND l.path_id = $2`;

function pathResult(rows: unknown[]): LearnPathSnapshot {
  if (rows.length > 1) throw new TypeError('Invalid learn result.');
  const row = rows[0] as Row | undefined;
  const value = row
    ? {
        revision: row.revision,
        record: row.record ?? null,
      }
    : { revision: null, record: null };
  if (!isLearnPathSnapshot(value)) throw new TypeError('Invalid learn result.');
  return value;
}

/** Private account learning-path persistence with transaction-local RLS and revision CAS. */
export function postgresLearnStorage(
  connect: () => Promise<LibraryConnection>,
): LearnRepository {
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
          "SELECT pg_advisory_xact_lock(hashtextextended('learn-path:' || $1,0))",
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
    path(subject, id, update) {
      if (!learnPathId(id)) {
        return Promise.reject(new TypeError('Invalid learning path identity.'));
      }
      if (update !== undefined) learnPathInput(update);
      return run(subject, update !== undefined, async (c) => {
        const current = pathResult(
          (await c.query(pathSql, [subject, id])).rows,
        );
        if (update === undefined) return current;
        if (current.revision !== update.expected_revision) {
          throw new LearnError('learn_conflict');
        }
        // Deleting an absent record is a no-op; an existing record keeps its tombstone.
        if (current.revision === null && update.record === null) return current;

        let slot: unknown = null;
        if (current.record === null && update.record !== null) {
          const slots = await c.query(
            `SELECT s AS slot FROM generate_series(0,49) s
             WHERE NOT EXISTS (
               SELECT 1 FROM polymatik.learning_path_records l
               JOIN polymatik.users u ON u.id = l.user_id
               WHERE u.auth_subject = $1 AND l.slot = s
             )
             ORDER BY s LIMIT 1`,
            [subject],
          );
          slot = (slots.rows[0] as Row | undefined)?.slot;
          if (!Number.isInteger(slot)) throw new LearnError('learn_limit');
        }

        const serialized =
          update.record === null ? null : JSON.stringify(update.record);
        if (current.revision === null) {
          await c.query(
            `INSERT INTO polymatik.learning_path_records(user_id,path_id,slot,record)
             SELECT id,$2,$3,$4::jsonb FROM polymatik.users WHERE auth_subject=$1 AND deleted_at IS NULL`,
            [subject, id, slot, serialized],
          );
        } else {
          await c.query(
            `UPDATE polymatik.learning_path_records l
             SET slot = CASE WHEN $3::jsonb IS NULL THEN NULL ELSE coalesce($4::smallint, l.slot) END,
                 record = $3::jsonb,
                 revision = gen_random_uuid(),
                 updated_at = now()
             FROM polymatik.users u
             WHERE l.user_id = u.id AND u.auth_subject = $1 AND u.deleted_at IS NULL AND l.path_id = $2`,
            [subject, id, serialized, slot],
          );
        }
        return pathResult((await c.query(pathSql, [subject, id])).rows);
      });
    },
  };
}

export function workerLearnStorage(
  env: object,
  ctx: { waitUntil(p: Promise<unknown>): void },
) {
  return Reflect.get(env, 'CATALOG_BACKEND') === 'postgres'
    ? postgresLearnStorage(libraryConnector(env, ctx))
    : undefined;
}
