/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// VT.1 (pruefung): the Atlas answers in src/lib/rdf/fixtures/atlas-*.json are real answers of the Atlas service, local only and never
// committed (.gitignore, pruefung D-009). Where they are missing (a fresh checkout, CI), a test that reads one is skipped with this
// reason instead of failing with ENOENT; where they are present, the test runs unchanged.
import { existsSync, readFileSync } from 'node:fs';

export const ATLAS_FIXTUREN_GRUND = 'Atlas answer not present: src/lib/rdf/fixtures/atlas-*.json are local only, never in git (pruefung D-009)';

export class AtlasFixturFehlt extends Error {
  constructor(name: string) {
    super(`${ATLAS_FIXTUREN_GRUND}: ${name}.json`);
  }
}

/** The text of the Atlas answer `name` (e.g. `atlas-v6-p03`); throws AtlasFixturFehlt when it is not on disk. */
export function atlasFixtur(name: string): string {
  const url = new URL(`../lib/rdf/fixtures/${name}.json`, import.meta.url);
  if (!existsSync(url)) throw new AtlasFixturFehlt(name);
  return readFileSync(url, 'utf8');
}

/** Wraps `test` or `it` of node:test: a test whose Atlas answer is missing is reported as skipped, every other error stays an error. */
export function mitAtlasFixturen<T extends (...args: any[]) => any>(testFn: T): T {
  return ((name: string, ...rest: any[]) => {
    const i = rest.findIndex((r) => typeof r === 'function');
    if (i >= 0) {
      const fn = rest[i];
      rest[i] = async function (this: unknown, ctx: { skip: (grund: string) => void }) {
        try {
          return await fn.call(this, ctx);
        } catch (e) {
          if (e instanceof AtlasFixturFehlt) { ctx.skip(e.message); return; }
          throw e;
        }
      };
    }
    return testFn(name, ...rest);
  }) as T;
}
