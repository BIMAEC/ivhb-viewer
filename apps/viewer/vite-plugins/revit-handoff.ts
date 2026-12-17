/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Hand-over from the Revit add-in (Liane): `/revit/<datei>` is read from `public/revit` on every request, because Vite does
 * not know files in `public` that appear after the start and would serve the start page instead of the IFC file.
 * Dev server only (`configureServer`; `vite build` and `vite preview` do not have it). Only a plain file name directly in
 * that folder: no path, no `..`, no absolute path, no hidden file, no folder, no link out of the folder.
 */

import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';

const ERLAUBT = /^[A-Za-z0-9._ ()-]{1,160}$/;

/**
 * The file for the rest of the URL after `/revit` (e.g. `/modell.ifc?t=1`), or `undefined`: anything else than a plain name
 * of an existing file directly in `ordner` is refused, not repaired.
 */
export function revitDatei(ordner: string, url: string | undefined): string | undefined {
  let name: string;
  try {
    name = decodeURIComponent((url ?? '').split('?')[0].split('#')[0]).replace(/^\/+/, '');
  } catch {
    return undefined;
  }
  if (!ERLAUBT.test(name) || name.startsWith('.') || name.includes('..') || path.isAbsolute(name)) return undefined;
  const basis = path.resolve(ordner);
  const datei = path.resolve(basis, name);
  if (path.dirname(datei) !== basis) return undefined;
  try {
    if (!fs.statSync(datei).isFile()) return undefined;
    // a link inside the folder must not lead out of it
    const echt = fs.realpathSync(datei);
    if (path.dirname(echt) !== fs.realpathSync(basis)) return undefined;
  } catch {
    return undefined;
  }
  return datei;
}

export function revitHandoff(ordner: string): Plugin {
  return {
    name: 'revit-handoff',
    configureServer(server) {
      server.middlewares.use('/revit', (req, res, next) => {
        const datei = revitDatei(ordner, req.url);
        if (!datei) return next();
        res.setHeader('Content-Type', 'application/octet-stream');
        res.setHeader('Cache-Control', 'no-store');
        const s = fs.createReadStream(datei);
        s.on('error', () => { if (!res.headersSent) res.statusCode = 500; res.end(); });
        s.pipe(res);
      });
    },
  };
}
