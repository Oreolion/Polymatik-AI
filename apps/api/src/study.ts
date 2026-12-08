import {
  isStudySnapshot,
  isQueueSnapshot,
  studyInput,
  studyId,
  type NoteUpdate,
  type QueueUpdate,
  type StudySnapshot,
  type QueueSnapshot,
} from '@polymatik/domain-types/study';
import { libraryConnector, type LibraryConnection } from './library.ts';
export class StudyError extends Error {
  code: 'study_conflict' | 'study_limit' | 'not_found';
  constructor(code: 'study_conflict' | 'study_limit' | 'not_found') {
    super(code);
    this.code = code;
  }
}
export type StudyRepository = {
  note(
    subject: string,
    id: string,
    update?: NoteUpdate,
  ): Promise<StudySnapshot>;
  queue(subject: string, update?: QueueUpdate): Promise<QueueSnapshot>;
};
type Row = Record<string, unknown>;
const noteSql = `SELECT n.revision::text,n.note_text,n.manual_seconds,n.watched,n.practiced FROM polymatik.video_notes n JOIN polymatik.users u ON u.id=n.user_id WHERE u.auth_subject=$1 AND u.deleted_at IS NULL AND n.content_id=$2`;
const queueSql = `SELECT q.revision::text,coalesce((SELECT jsonb_agg(i.content_id ORDER BY i.position) FROM polymatik.video_queue_items i WHERE i.user_id=q.user_id),'[]'::jsonb) AS ids FROM polymatik.video_queues q JOIN polymatik.users u ON u.id=q.user_id WHERE u.auth_subject=$1 AND u.deleted_at IS NULL`;
function noteResult(rows: unknown[]): StudySnapshot {
  if (rows.length > 1) throw new TypeError('Invalid study result.');
  const r = rows[0] as Row | undefined;
  const value = r
    ? {
        revision: r.revision,
        note:
          r.note_text === null
            ? null
            : {
                text: r.note_text,
                seconds: r.manual_seconds,
                watched: r.watched,
                practiced: r.practiced,
              },
      }
    : { revision: null, note: null };
  if (!isStudySnapshot(value)) throw new TypeError('Invalid study result.');
  return value;
}
function queueResult(rows: unknown[]): QueueSnapshot {
  if (rows.length > 1) throw new TypeError('Invalid queue result.');
  const value = rows.length ? rows[0] : { revision: null, ids: [] };
  if (!isQueueSnapshot(value)) throw new TypeError('Invalid queue result.');
  return value;
}
export function postgresStudy(
  connect: () => Promise<LibraryConnection>,
): StudyRepository {
  async function run<T>(
    subject: string,
    write: boolean,
    fn: (c: LibraryConnection) => Promise<T>,
  ) {
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(subject))
      throw new TypeError('Invalid subject.');
    const c = await connect();
    try {
      await c.query(write ? 'BEGIN' : 'BEGIN READ ONLY');
      await c.query("SET LOCAL statement_timeout='5s'");
      await c.query("SET LOCAL lock_timeout='1s'");
      await c.query("SELECT set_config('polymatik.auth_subject',$1,true)", [
        subject,
      ]);
      if (write) {
        // Also serialize absent-row creation. No elevated users UPDATE grant needed.
        await c.query(
          "SELECT pg_advisory_xact_lock(hashtextextended('video-study:' || $1,0))",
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
    note(subject, id, update) {
      if (!studyId(id)) return Promise.reject(new TypeError('Invalid lesson.'));
      if (update !== undefined) studyInput(update, 'note');
      return run(subject, update !== undefined, async (c) => {
        const current = noteResult(
          (await c.query(noteSql, [subject, id])).rows,
        );
        if (update === undefined) return current;
        if (current.revision !== update.expected_revision)
          throw new StudyError('study_conflict');
        if (update.note !== null) {
          const eligible = await c.query(
            "SELECT id FROM polymatik.content_items WHERE id=$1 AND kind='Video' AND visibility='public' AND quality_status='reviewed'",
            [id],
          );
          if (eligible.rows.length !== 1) throw new StudyError('not_found');
        }
        // Deleting an absent record is a no-op; an existing record keeps its tombstone.
        if (current.revision === null && update.note === null) return current;
        let slot: unknown = null;
        if (current.note === null && update.note !== null) {
          const slots = await c.query(
            `SELECT s AS slot FROM generate_series(0,199) s WHERE NOT EXISTS (SELECT 1 FROM polymatik.video_notes n JOIN polymatik.users u ON u.id=n.user_id WHERE u.auth_subject=$1 AND n.slot=s) ORDER BY s LIMIT 1`,
            [subject],
          );
          slot = (slots.rows[0] as Row | undefined)?.slot;
          if (!Number.isInteger(slot)) throw new StudyError('study_limit');
        }
        if (current.revision === null) {
          await c.query(
            `INSERT INTO polymatik.video_notes(user_id,content_id,slot,note_text,manual_seconds,watched,practiced) SELECT id,$2,$3,$4,$5,$6,$7 FROM polymatik.users WHERE auth_subject=$1 AND deleted_at IS NULL`,
            [
              subject,
              id,
              slot,
              update.note?.text,
              update.note?.seconds,
              update.note?.watched,
              update.note?.practiced,
            ],
          );
        } else
          await c.query(
            `UPDATE polymatik.video_notes n SET slot=CASE WHEN $3::text IS NULL THEN NULL ELSE coalesce($7::smallint,n.slot) END,note_text=$3,manual_seconds=$4,watched=$5,practiced=$6,revision=gen_random_uuid(),updated_at=now() FROM polymatik.users u WHERE n.user_id=u.id AND u.auth_subject=$1 AND u.deleted_at IS NULL AND n.content_id=$2`,
            [
              subject,
              id,
              update.note?.text ?? null,
              update.note?.seconds ?? null,
              update.note?.watched ?? false,
              update.note?.practiced ?? false,
              slot,
            ],
          );
        return noteResult((await c.query(noteSql, [subject, id])).rows);
      });
    },
    queue(subject, update) {
      if (update !== undefined) studyInput(update, 'queue');
      return run(subject, update !== undefined, async (c) => {
        const current = queueResult((await c.query(queueSql, [subject])).rows);
        if (update === undefined) return current;
        if (current.revision !== update.expected_revision)
          throw new StudyError('study_conflict');
        const added = update.ids.filter((id) => !current.ids.includes(id));
        if (added.length) {
          const publicIds = await c.query(
            "SELECT id FROM polymatik.content_items WHERE id=ANY($1::text[]) AND kind='Video' AND visibility='public' AND quality_status='reviewed'",
            [added],
          );
          if (publicIds.rows.length !== added.length)
            throw new StudyError('not_found');
        }
        await c.query(
          `INSERT INTO polymatik.video_queues(user_id) SELECT id FROM polymatik.users WHERE auth_subject=$1 AND deleted_at IS NULL ON CONFLICT(user_id) DO UPDATE SET revision=gen_random_uuid(),updated_at=now()`,
          [subject],
        );
        await c.query(
          'DELETE FROM polymatik.video_queue_items WHERE user_id IN (SELECT id FROM polymatik.users WHERE auth_subject=$1 AND deleted_at IS NULL)',
          [subject],
        );
        for (const [position, id] of update.ids.entries())
          await c.query(
            'INSERT INTO polymatik.video_queue_items(user_id,position,content_id) SELECT id,$2,$3 FROM polymatik.users WHERE auth_subject=$1 AND deleted_at IS NULL',
            [subject, position, id],
          );
        return queueResult((await c.query(queueSql, [subject])).rows);
      });
    },
  };
}
export function workerStudy(
  env: object,
  ctx: { waitUntil(p: Promise<unknown>): void },
) {
  return Reflect.get(env, 'CATALOG_BACKEND') === 'postgres'
    ? postgresStudy(libraryConnector(env, ctx))
    : undefined;
}
