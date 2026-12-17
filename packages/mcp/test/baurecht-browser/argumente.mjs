/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// pruefung VT.2: Argumente von seite.mjs. Kern und Ontologie gehen auch als Option (--kern=, --ontologie=), damit die Seite ohne
// «cmd /c set …&&» startet: über cmd kamen Anführungszeichen um einen Pfad mit Leerzeichen wörtlich an. Pfade bleiben, wie sie kommen.
import path from 'node:path';

/** argv ohne node und Skript; env wie process.env. Gibt null, wenn ein Pflichtargument fehlt. */
export function leseArgumente(argv, env) {
  const opt = Object.fromEntries(argv.filter((a) => /^--[a-z]+=/.test(a)).map((a) => [a.slice(2, a.indexOf('=')), a.slice(a.indexOf('=') + 1)]));
  const [aus, ifc, kontext, port = '8793'] = argv.filter((a) => !/^--[a-z]+=/.test(a));
  if (!aus || !ifc || !kontext) return null;
  const kern = opt.kern ?? env.PRUEF_BAURECHT ?? 'C:/dev/worktrees/browser-ts/pakete/baurecht/src/index.ts';
  const ontologie = opt.ontologie ?? env.PRUEF_ONTOLOGIE ?? path.resolve(path.dirname(kern), '..', '..', '..', 'ontologie');
  return { aus, ifc, kontext, port, kern, ontologie };
}
