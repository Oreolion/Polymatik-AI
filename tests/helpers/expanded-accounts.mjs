import { createServer } from 'node:http';
import { createApi } from '../../apps/api/src/index.ts';
import {
  catalogSubjects,
  catalogKinds,
  encodeCatalogCursor,
} from '../../packages/domain-types/src/catalog-v2.ts';
import { encodeLibraryCursor } from '../../packages/domain-types/src/account-v2.ts';
import { feedBatchFixture } from './feed-batches.mjs';
import { StudyError } from '../../apps/api/src/study.ts';
import { MemoryError } from '../../apps/api/src/memory-storage.ts';
import { ShelfError } from '../../apps/api/src/shelf-storage.ts';

/** Deterministic account/catalog doubles, never provider access or a production auth bypass. */
export function expandedAccountFixture(origin = 'https://app.test') {
  /** @type {import('../../packages/domain-types/src/catalog-v2.ts').CatalogEntry[]} */
  const resources = Array.from({ length: 12 }, (_, i) => ({
    id: `fixture-${i}`,
    title: `Fixture learning resource ${i}`,
    source: 'Local acceptance fixture',
    publisher: 'Test publisher',
    kind: catalogKinds[i % 6] ?? 'Article',
    topic: catalogSubjects[i % 7] ?? 'Physics',
    url: `https://example.org/fixture-${i}`,
    description: `Synthetic resource ${i}.`,
    note: 'Not a published catalog resource',
    secondary_subjects: [],
    cover: {
      key: `resource-covers/fixture-${i}/cover-v1.webp`,
      version: 1,
      alt: `Synthetic concept illustration ${i}.`,
      width: 1200,
      height: 800,
      media_type: 'image/webp',
    },
  }));
  const hidden = new Set(['fixture-6']);
  const active = new Set(['alice', 'bob']);
  /** @type {Map<string,Map<string,string>>} */
  const saves = new Map([
    [
      'alice',
      new Map(
        resources
          .slice(0, 7)
          .map((r, i) => [
            r.id,
            `2026-11-15T12:00:${String(59 - i).padStart(2, '0')}.000001Z`,
          ]),
      ),
    ],
    ['bob', new Map([['fixture-8', '2026-11-15T12:00:59.000001Z']])],
  ]);
  /** @type {Map<string,import('../../packages/domain-types/src/account-v2.ts').InterestsV2>} */
  const interests = new Map();
  /** @type {Map<string,import('../../packages/domain-types/src/study.ts').StudySnapshot>} */
  const studyNotes = new Map();
  /** @type {Map<string,import('../../packages/domain-types/src/study.ts').QueueSnapshot>} */
  const studyQueues = new Map();
  /** @type {Map<string, import('../../packages/domain-types/src/memory.ts').MemoryListSnapshot>} */
  const memoryStore = new Map();
  /** @type {Map<string, Map<string, import('../../packages/domain-types/src/shelves.ts').ShelfSummary>>} */
  const shelfStore = new Map();
  /** @param {string} subject */
  const ownMemory = (subject) => {
    let entry = memoryStore.get(subject);
    if (!entry) {
      entry = {
        memory_enabled: true,
        settings_revision: null,
        items: [],
      };
      memoryStore.set(subject, entry);
    }
    return entry;
  };
  const feedBatches = feedBatchFixture((id) => get(id));
  let calls = 0;
  /** @param {Headers} headers */
  function identity(headers) {
    const id =
      /(?:^|;\s*)(?:__Secure-)?neon-auth\.session_token=(alice|bob)(?:-rotated)?(?:;|$)/.exec(
        headers.get('cookie') ?? '',
      )?.[1];
    return id && active.has(id) ? id : null;
  }
  /** @param {string} id */
  const get = (id) =>
    resources.find(
      (item) =>
        item.id === (id === 'fixture-alias' ? 'fixture-5' : id) &&
        !hidden.has(item.id),
    );
  const api = createApi({
    allowedOrigins: [origin],
    study: {
      async note(subject, id, update) {
        const key = `${subject}:${id}`,
          prior = studyNotes.get(key) ?? { revision: null, note: null };
        if (!update) return prior;
        if (prior.revision !== update.expected_revision)
          throw new StudyError('study_conflict');
        if (update.note && get(id)?.kind !== 'Video')
          throw new StudyError('not_found');
        const value = { revision: crypto.randomUUID(), note: update.note };
        studyNotes.set(key, value);
        return value;
      },
      async queue(subject, update) {
        const prior = studyQueues.get(subject) ?? { revision: null, ids: [] };
        if (!update) return prior;
        if (prior.revision !== update.expected_revision)
          throw new StudyError('study_conflict');
        if (
          update.ids.some(
            (id) => !prior.ids.includes(id) && get(id)?.kind !== 'Video',
          )
        )
          throw new StudyError('not_found');
        const value = { revision: crypto.randomUUID(), ids: update.ids };
        studyQueues.set(subject, value);
        return value;
      },
    },
    log: () => {},
    verifySession: async (headers) => {
      const id = identity(headers);
      return id
        ? {
            userId: id,
            scopes: [
              'profile:read',
              'library:read',
              'library:write',
              'interests:read',
              'interests:write',
              'research:read',
            ],
          }
        : null;
    },
    catalogV2: {
      get: async (id) => get(id),
      page: async (query) => {
        const filtered = resources
          .map((resource, index) => ({ resource, index }))
          .filter(
            ({ resource, index }) =>
              !hidden.has(resource.id) &&
              (!query.after || index > query.after.sort_order) &&
              (!query.subject || resource.topic === query.subject) &&
              (!query.kind || resource.kind === query.kind) &&
              (!query.q ||
                `${resource.title} ${resource.description}`
                  .toLowerCase()
                  .includes(query.q.toLowerCase())),
          );
        const rows = filtered.slice(0, query.limit);
        const last = rows.at(-1);
        return {
          items: rows.map((row) => row.resource),
          next_cursor:
            filtered.length > query.limit && last
              ? encodeCatalogCursor(
                  { id: last.resource.id, sort_order: last.index },
                  query,
                )
              : null,
        };
      },
    },
    libraryV2: {
      page: async (subject, query) => {
        calls++;
        const rows = [...(saves.get(subject) ?? new Map()).entries()]
          .map(([id, saved_at]) => ({ id, saved_at }))
          .sort(
            (a, b) =>
              b.saved_at.localeCompare(a.saved_at) || a.id.localeCompare(b.id),
          )
          .filter(
            (row) =>
              !query.after ||
              row.saved_at < query.after.saved_at ||
              (row.saved_at === query.after.saved_at &&
                row.id > query.after.id),
          );
        const selected = rows.slice(0, query.limit);
        const last = selected.at(-1);
        return {
          items: selected.map((row) => ({
            id: row.id,
            resource: get(row.id) ?? null,
          })),
          next_cursor:
            rows.length > query.limit && last
              ? encodeLibraryCursor(last)
              : null,
        };
      },
      setSaved: async (subject, id, saved) => {
        calls++;
        const resource = saved ? get(id) : undefined;
        if (saved && !resource) return undefined;
        const canonical = resource?.id ?? id;
        const own = saves.get(subject) ?? new Map();
        saves.set(subject, own);
        if (saved) {
          if (!own.has(canonical))
            own.set(canonical, '2026-11-15T13:00:00.000001Z');
        } else own.delete(canonical);
        return { id: canonical, saved };
      },
    },
    interestsV2: {
      read: async (subject) => {
        calls++;
        return (
          interests.get(subject) ?? { status: 'not_started', subjects: [] }
        );
      },
      write: async (subject, value) => {
        calls++;
        interests.set(subject, value);
        return value;
      },
      reset: async (subject) => {
        calls++;
        interests.delete(subject);
        return { status: 'not_started', subjects: [] };
      },
    },
    feedCandidates: async (input) => ({
      items: resources.filter(
        (r) =>
          !hidden.has(r.id) &&
          (!input.subject ||
            r.topic === input.subject ||
            r.secondary_subjects.includes(input.subject)) &&
          (!input.kind || r.kind === input.kind) &&
          (!input.q ||
            [r.title, r.source, r.publisher, r.description]
              .join(' ')
              .toLowerCase()
              .includes(input.q.toLowerCase())),
      ),
      limited: false,
    }),
    feedStorage: feedBatches.storage,
    feedDismissals: feedBatches.storage,
    memory: {
      async list(subject) {
        return structuredClone(ownMemory(subject));
      },
      async updateSettings(subject, update) {
        const entry = ownMemory(subject);
        if (entry.settings_revision !== update.expected_revision) {
          throw new MemoryError('memory_conflict');
        }
        entry.memory_enabled = update.memory_enabled;
        entry.settings_revision = crypto.randomUUID();
        return {
          memory_enabled: entry.memory_enabled,
          settings_revision: entry.settings_revision,
        };
      },
      async create(subject, input) {
        const entry = ownMemory(subject);
        const now = new Date().toISOString();
        const origin = input.origin ?? 'user_selected';
        /** @type {import('../../packages/domain-types/src/memory.ts').MemoryItem} */
        const item = {
          memory_id: crypto.randomUUID(),
          kind: input.kind,
          value: input.value,
          origin,
          confidence: input.confidence ?? (origin === 'inferred' ? 0.8 : 1),
          confirmed: origin !== 'inferred',
          source_ref: input.source_ref ?? null,
          consent_scope: input.consent_scope ?? 'agent_context',
          observed_at: now,
          expires_at: input.expires_at ?? null,
          revision: crypto.randomUUID(),
        };
        entry.items = [...entry.items, item];
        return structuredClone(item);
      },
      async patch(subject, id, input) {
        const entry = ownMemory(subject);
        const idx = entry.items.findIndex((i) => i.memory_id === id);
        if (idx < 0) throw new MemoryError('not_found');
        const current = entry.items[idx];
        if (!current || current.revision !== input.expected_revision) {
          throw new MemoryError('memory_conflict');
        }
        const updated = {
          ...current,
          ...(input.value !== undefined
            ? {
                value: input.value,
                origin: /** @type {const} */ ('user_corrected'),
                confirmed: true,
              }
            : {}),
          ...(input.confirmed !== undefined
            ? { confirmed: input.confirmed }
            : {}),
          ...(input.consent_scope !== undefined
            ? { consent_scope: input.consent_scope }
            : {}),
          revision: crypto.randomUUID(),
        };
        entry.items = [
          ...entry.items.slice(0, idx),
          updated,
          ...entry.items.slice(idx + 1),
        ];
        return structuredClone(updated);
      },
      async remove(subject, id, input) {
        const entry = ownMemory(subject);
        const idx = entry.items.findIndex((i) => i.memory_id === id);
        if (idx < 0) throw new MemoryError('not_found');
        const current = entry.items[idx];
        if (!current || current.revision !== input.expected_revision) {
          throw new MemoryError('memory_conflict');
        }
        entry.items = [
          ...entry.items.slice(0, idx),
          ...entry.items.slice(idx + 1),
        ];
        return {
          memory_id: id,
          deleted: true,
          revision: crypto.randomUUID(),
        };
      },
    },
    shelves: {
      async list(subject) {
        return {
          shelves: [...(shelfStore.get(subject)?.values() ?? [])].map((s) =>
            structuredClone(s),
          ),
        };
      },
      async create(subject, input) {
        let own = shelfStore.get(subject);
        if (!own) {
          own = new Map();
          shelfStore.set(subject, own);
        }
        if (own.size >= 50) throw new ShelfError('shelf_limit');
        const now = new Date().toISOString();
        /** @type {import('../../packages/domain-types/src/shelves.ts').ShelfSummary} */
        const shelf = {
          shelf_id: crypto.randomUUID(),
          name: input.name,
          revision: crypto.randomUUID(),
          created_at: now,
          updated_at: now,
          item_count: 0,
          items: [],
        };
        own.set(shelf.shelf_id, shelf);
        return structuredClone(shelf);
      },
      async rename(subject, id, input) {
        const own = shelfStore.get(subject);
        const shelf = own?.get(id);
        if (!shelf) throw new ShelfError('not_found');
        if (shelf.revision !== input.expected_revision) {
          throw new ShelfError('shelf_conflict');
        }
        const updated = {
          ...shelf,
          name: input.name,
          revision: crypto.randomUUID(),
          updated_at: new Date().toISOString(),
        };
        own?.set(id, updated);
        return structuredClone(updated);
      },
      async remove(subject, id, input) {
        const own = shelfStore.get(subject);
        const shelf = own?.get(id);
        if (!shelf) throw new ShelfError('not_found');
        if (shelf.revision !== input.expected_revision) {
          throw new ShelfError('shelf_conflict');
        }
        own?.delete(id);
        return {
          shelf_id: id,
          deleted: true,
          revision: crypto.randomUUID(),
        };
      },
      async addItem(subject, id, input) {
        const own = shelfStore.get(subject);
        const shelf = own?.get(id);
        if (!shelf) throw new ShelfError('not_found');
        if (shelf.revision !== input.expected_revision) {
          throw new ShelfError('shelf_conflict');
        }
        if (!saves.get(subject)?.has(input.content_id)) {
          throw new ShelfError('item_not_saved');
        }
        if (shelf.items.some((i) => i.content_id === input.content_id)) {
          return structuredClone(shelf);
        }
        if (shelf.items.length >= 100) throw new ShelfError('shelf_limit');
        const now = new Date().toISOString();
        const updated = {
          ...shelf,
          revision: crypto.randomUUID(),
          updated_at: now,
          item_count: shelf.items.length + 1,
          items: [
            ...shelf.items,
            {
              content_id: input.content_id,
              position: shelf.items.length,
              added_at: now,
            },
          ],
        };
        own?.set(id, updated);
        return structuredClone(updated);
      },
      async removeItem(subject, id, contentId, input) {
        const own = shelfStore.get(subject);
        const shelf = own?.get(id);
        if (!shelf) throw new ShelfError('not_found');
        if (shelf.revision !== input.expected_revision) {
          throw new ShelfError('shelf_conflict');
        }
        const remaining = shelf.items.filter((i) => i.content_id !== contentId);
        const updated = {
          ...shelf,
          revision: crypto.randomUUID(),
          updated_at: new Date().toISOString(),
          item_count: remaining.length,
          items: remaining,
        };
        own?.set(id, updated);
        return structuredClone(updated);
      },
    },
  });
  return {
    api,
    resources,
    hidden,
    saves,
    interests,
    memoryStore,
    shelfStore,
    active,
    feedBatches,
    identity,
    calls: () => calls,
  };
}

export async function startExpandedAccounts(origin = 'https://app.test') {
  const fixture = expandedAccountFixture(origin);
  const server = createServer(async (incoming, outgoing) => {
    const chunks = [];
    let size = 0;
    for await (const chunk of incoming) {
      size += chunk.length;
      if (size > 1024) {
        outgoing.writeHead(413);
        outgoing.end();
        return;
      }
      chunks.push(chunk);
    }
    const response = await fixture.api.fetch(
      new Request(`http://127.0.0.1${incoming.url}`, {
        method: incoming.method ?? 'GET',
        headers: /** @type {Record<string,string>} */ (incoming.headers),
        ...(size ? { body: Buffer.concat(chunks) } : {}),
      }),
    );
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    outgoing.end(await response.text());
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(undefined));
  });
  const address = server.address();
  if (!address || typeof address === 'string')
    throw new Error('No fixture port.');
  return {
    ...fixture,
    origin: `http://127.0.0.1:${address.port}`,
    stop: () =>
      new Promise((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve(undefined))),
      ),
  };
}
