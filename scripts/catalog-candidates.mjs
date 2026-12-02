// File-only planning. No database, assets, network or application-startup caller.
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import {
  isCatalogEntry,
  subjectBrowseOrder,
} from '../packages/domain-types/src/catalog-v2.ts';

/** @typedef {import('../packages/domain-types/src/catalog-v2.ts').CatalogEntry} Entry */
/** @typedef {{alias_id:string,content_id:string,held:boolean}} Alias */
/** @param {unknown} value */
function requireThat(value) {
  if (!value) throw new Error('CANDIDATE_PACKAGE_INVALID');
}
/** No inference from titles or removal of meaningful query/fragment locators.
 * @param {unknown} input @param {unknown} historical @param {unknown} decisions
 */
export function candidatePlan(input, historical, decisions) {
  requireThat(Array.isArray(input) && input.length > 0 && input.length <= 500);
  requireThat(Array.isArray(historical) && Array.isArray(decisions));
  const baseline = /** @type {Record<string,any>[]} */ (historical);
  const reviews = /** @type {{id:string,decision:string}[]} */ (decisions);
  requireThat(baseline.length === 60 && reviews.length === baseline.length);
  requireThat(new Set(baseline.map((r) => r.id)).size === baseline.length);
  requireThat(new Set(baseline.map((r) => r.url)).size === baseline.length);
  requireThat(new Set(reviews.map((r) => r.id)).size === baseline.length);
  requireThat(
    baseline.every((r) =>
      reviews.some(
        (d) => d.id === r.id && ['approved', 'held'].includes(d.decision),
      ),
    ),
  );
  const ids = new Set(),
    urls = new Set();
  /** @type {Entry[]} */ const newEntries = [];
  /** @type {Alias[]} */ const aliases = [];
  for (const candidate of /** @type {Record<string,any>[]} */ (input)) {
    requireThat(
      candidate &&
        typeof candidate === 'object' &&
        !Array.isArray(candidate) &&
        Object.keys(candidate).length === 9,
    );
    requireThat(
      [
        'id',
        'title',
        'source',
        'publisher',
        'kind',
        'topic',
        'url',
        'description',
        'note',
      ].every((key) => Object.hasOwn(candidate, key)),
    );
    const entry = { ...candidate, secondary_subjects: [], cover: null };
    if (!isCatalogEntry(entry)) throw new Error('CANDIDATE_PACKAGE_INVALID');
    requireThat(
      !ids.has(entry.id) &&
        !urls.has(entry.url) &&
        !baseline.some((r) => r.id === entry.id),
    );
    ids.add(entry.id);
    urls.add(entry.url);
    const existing = baseline.find((r) => r.url === entry.url);
    if (existing) {
      aliases.push({
        alias_id: entry.id,
        content_id: existing.id,
        held: reviews.find((r) => r.id === existing.id)?.decision === 'held',
      });
    } else {
      // Supplied review notes refer to an absent evaluation CSV. Retain them in
      // the immutable input, never imply that missing evidence is in the app.
      newEntries.push({
        ...entry,
        note:
          entry.kind === 'Video'
            ? 'Video lesson · playback and accessibility options at the source'
            : `${entry.kind} · full work and access information at the source`,
      });
    }
  }
  return {
    input_count: /** @type {unknown[]} */ (input).length,
    new_entries: newEntries,
    aliases,
    held_overlap_ids: aliases.filter((a) => a.held).map((a) => a.content_id),
    subjects: subjectBrowseOrder.filter((s) =>
      newEntries.some((r) => r.topic === s),
    ),
    expected_public_count:
      reviews.filter((r) => r.decision === 'approved').length +
      newEntries.length,
  };
}

export async function readCandidatePlan() {
  const [bytes, baseline, reviews] = await Promise.all([
    readFile(new URL('../catalog/catalog_candidates.json', import.meta.url)),
    readFile(
      new URL('../assets/catalog_staging.json', import.meta.url),
      'utf8',
    ),
    readFile(
      new URL('../catalog/initial-review.json', import.meta.url),
      'utf8',
    ),
  ]);
  return {
    ...candidatePlan(
      JSON.parse(bytes.toString('utf8')),
      JSON.parse(baseline).items,
      JSON.parse(reviews).entries,
    ),
    package_sha256: createHash('sha256').update(bytes).digest('hex'),
  };
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  if (process.argv.slice(2).join(' ') !== '--plan') {
    console.error('Use --plan. This command never imports or publishes data.');
    process.exitCode = 1;
  } else {
    const plan = await readCandidatePlan();
    console.log(
      JSON.stringify({
        input: plan.input_count,
        new_entries: plan.new_entries.length,
        aliases: plan.aliases.length,
        held_unchanged: plan.held_overlap_ids,
        expected_public: plan.expected_public_count,
        subjects: plan.subjects.length,
        videos: plan.new_entries.filter((r) => r.kind === 'Video').length,
        poems: plan.new_entries.filter((r) => r.kind === 'Poem').length,
        package_sha256: plan.package_sha256,
        database_changed: false,
      }),
    );
  }
}
