import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';

/** Evaluate the actual bundle without Node globals, stopping at its DOM entry.
 * This checks module startup, not DOM rendering or browser interaction.
 * @param {string} source
 */
export function preflightBrowserBundle(source) {
  const entry = new Error('DOM entry reached');
  assert.throws(
    () =>
      runInNewContext(
        source,
        {
          document: {
            /** @param {string} id */ getElementById(id) {
              assert.equal(id, 'root');
              throw entry;
            },
          },
        },
        { timeout: 2000 },
      ),
    (error) => error === entry,
    'Browser bundle must reach its DOM entry without Node globals.',
  );
}
