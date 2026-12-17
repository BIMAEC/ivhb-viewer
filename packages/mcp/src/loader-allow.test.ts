/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** pruefung TS.V7: --allow in loadIfcModel with the platform separator (Windows `\`), as in safe-path.ts. */

import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadIfcModel } from './loader.js';

describe('loadIfcModel with allowedPaths', () => {
  let ordner: string;
  beforeEach(async () => { ordner = await realpath(await mkdtemp(join(tmpdir(), 'mcp-loader-allow-'))); });
  afterEach(async () => { await rm(ordner, { recursive: true, force: true }); });

  it('lets a file in the allowed folder through the root check (on Windows too)', async () => {
    const datei = join(ordner, 'kein.ifc');
    await writeFile(datei, 'kein STEP');
    // past the root check, the signature check refuses the file: so the error is not «outside the allowed roots»
    await expect(loadIfcModel(datei, { allowedPaths: [ordner] })).rejects.toThrow(/not a valid IFC/);
  });

  it('refuses a file outside the allowed folder', async () => {
    const datei = join(ordner, 'kein.ifc');
    await writeFile(datei, 'kein STEP');
    await expect(loadIfcModel(datei, { allowedPaths: [join(ordner, 'unter')] })).rejects.toThrow(/outside the allowed roots/);
  });
});
