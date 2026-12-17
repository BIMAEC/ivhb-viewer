/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// TS.V10: the Revit hand-over of the dev server (vite-plugins/revit-handoff.ts) serves only plain files from public/revit.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { revitDatei, revitHandoff } from '../../../vite-plugins/revit-handoff';

test('serves a plain file name directly in the folder, with query or encoded space', async () => {
  const wurzel = await mkdtemp(join(tmpdir(), 'revit-'));
  try {
    const ordner = join(wurzel, 'revit');
    await mkdir(ordner);
    await writeFile(join(ordner, 'modell.ifc'), 'ISO-10303-21;');
    await writeFile(join(ordner, 'Mein Haus.ifc'), 'x');
    assert.equal(revitDatei(ordner, '/modell.ifc'), join(ordner, 'modell.ifc'));
    assert.equal(revitDatei(ordner, '/modell.ifc?t=123'), join(ordner, 'modell.ifc'));
    assert.equal(revitDatei(ordner, '/Mein%20Haus.ifc'), join(ordner, 'Mein Haus.ifc'));
  } finally {
    await rm(wurzel, { recursive: true, force: true });
  }
});

test('refuses paths, .., absolute paths, folders, hidden and missing files, bad encoding', async () => {
  const wurzel = await mkdtemp(join(tmpdir(), 'revit-'));
  try {
    const ordner = join(wurzel, 'revit');
    await mkdir(join(ordner, 'unter'), { recursive: true });
    await writeFile(join(wurzel, 'geheim.txt'), 'nein');
    await writeFile(join(ordner, '.versteckt'), 'nein');
    await writeFile(join(ordner, 'unter', 'a.ifc'), 'nein');
    const schlecht = [
      undefined, '', '/', '/..', '/.', '/../geheim.txt', '/..%2Fgeheim.txt', '/%2e%2e%2fgeheim.txt', '/..%5Cgeheim.txt',
      '/unter/a.ifc', '/unter%2Fa.ifc', '/unter', '/.versteckt', '/fehlt.ifc', `/${encodeURIComponent(join(wurzel, 'geheim.txt'))}`,
      '/C:%5Cwindows%5Cwin.ini', '/%E0%A4%A', '/a%00.ifc',
    ];
    for (const url of schlecht) assert.equal(revitDatei(ordner, url), undefined, String(url));
  } finally {
    await rm(wurzel, { recursive: true, force: true });
  }
});

test('a link in the folder that points out of it is refused', async (t) => {
  const wurzel = await mkdtemp(join(tmpdir(), 'revit-'));
  try {
    const ordner = join(wurzel, 'revit');
    await mkdir(ordner);
    await writeFile(join(wurzel, 'geheim.ifc'), 'nein');
    try {
      await symlink(join(wurzel, 'geheim.ifc'), join(ordner, 'link.ifc'), 'file');
    } catch {
      t.skip('symlinks not allowed here (Windows without developer mode)');
      return;
    }
    assert.equal(revitDatei(ordner, '/link.ifc'), undefined);
  } finally {
    await rm(wurzel, { recursive: true, force: true });
  }
});

test('the plugin hooks only into the dev server', () => {
  const p = revitHandoff('x');
  assert.equal(typeof p.configureServer, 'function');
  assert.equal((p as { configurePreviewServer?: unknown }).configurePreviewServer, undefined);
  assert.equal((p as { apply?: unknown }).apply, undefined);
});
