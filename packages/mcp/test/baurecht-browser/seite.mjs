/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// pruefung TS.V8: Testseite für pruefe_baurecht im Browser-Einstieg von @ifc-lite/mcp. Bündelt eintrag.mjs mit esbuild 0.28.1
// (aus diesem Checkout, keine neue Abhängigkeit, platform=browser: ein Node-Modul ist ein Fehler), legt Seite, WASM, Worker und
// Ontologie daneben und startet den Server von esbuild nur auf 127.0.0.1. Die IFC und der Kontext liegen unter probe/, nur damit
// die Automatik sie in die Datei-Auswahl legen kann; ein Nutzer wählt sie von seiner Platte.
// Aufruf (nach `pnpm exec tsc` in packages/mcp):
//   node test/baurecht-browser/seite.mjs [--kern=<index.ts>] [--ontologie=<ordner>] <aus-ordner> <ifc-datei> <kontext-datei> [port]
//   (VT.2: --kern/--ontologie statt env, damit der Aufruf ohne «cmd /c set …» geht; über cmd kamen Anführungszeichen um einen
//   Pfad mit Leerzeichen wörtlich an. Ohne Shell starten, z. B. launch.json mit runtimeExecutable node.)
//   env PRUEF_BAURECHT (Vorgabe C:/dev/worktrees/browser-ts/pakete/baurecht/src/index.ts), PRUEF_WERKZEUGE (C:/dev/werkzeuge),
//       PRUEF_ONTOLOGIE (Vorgabe: ontologie neben pakete/, wie cli/umgebung.mjs)
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { leseArgumente } from './argumente.mjs';

const HIER = import.meta.dirname;
const MCP = path.resolve(HIER, '../..');
const LITE = path.resolve(MCP, '../..');
const WZ = process.env.PRUEF_WERKZEUGE ?? 'C:/dev/werkzeuge';
const arg = leseArgumente(process.argv.slice(2), process.env);
if (!arg) { console.error('Aufruf: seite.mjs [--kern=<index.ts>] [--ontologie=<ordner>] <aus-ordner> <ifc-datei> <kontext-datei> [port]'); process.exit(2); }
const { aus, ifc, kontext, port, kern: KERN, ontologie: ONTO } = arg;

const esbuild = await import(pathToFileURL(path.join(LITE, 'node_modules/.pnpm/esbuild@0.28.1/node_modules/esbuild/lib/main.js')).href);
fs.mkdirSync(aus, { recursive: true });
const r = await esbuild.build({
  entryPoints: [path.join(HIER, 'eintrag.mjs')], bundle: true, format: 'esm', platform: 'browser', target: 'es2022',
  outfile: path.join(aus, 'mcp-baurecht.js'), minify: true, metafile: true, logLevel: 'silent', logLimit: 0,
  nodePaths: [path.join(WZ, 'shacl-npm/node_modules'), path.join(WZ, 'oxigraph-npm/node_modules')],
  alias: {
    'pruefung-kern': KERN,
    '@ifc-lite/mcp/browser': path.join(MCP, 'dist/browser.js'),
    // eine Instanz je ifc-lite-Paket für Seite und MCP
    ...Object.fromEntries(['parser', 'data', 'geometry', 'wasm'].map((p) => [`@ifc-lite/${p}`, path.join(LITE, 'packages', p)])),
    'traqula-algebra-cjs': path.join(WZ, 'shacl-npm/node_modules/@traqula/algebra-transformations-1-1/dist/cjs/lib/index.js'),
  },
  loader: { '.wasm': 'file' },
  external: ['laz-perf', 'laz-perf/*'],
}).catch((e) => ({ fehler: e.errors }));
if (r.fehler) {
  console.log(JSON.stringify({ fehler: r.fehler.length, stellen: r.fehler.slice(0, 20).map((f) => `${f.location?.file}:${f.location?.line} ${f.text}`) }, null, 1));
  process.exit(1);
}
const kopiere = (von, nach) => { fs.mkdirSync(path.dirname(path.join(aus, nach)), { recursive: true }); fs.copyFileSync(von, path.join(aus, nach)); };
kopiere(path.join(HIER, 'index.html'), 'index.html');
kopiere(path.join(WZ, 'oxigraph-npm/node_modules/oxigraph/web_bg.wasm'), 'web_bg.wasm');
kopiere(path.join(LITE, 'packages/wasm/pkg/ifc-lite_bg.wasm'), 'ifc-lite_bg.wasm');
kopiere(path.join(LITE, 'packages/geometry/dist/geometry.worker.js'), 'geometry.worker.js');
// dieselben Dateien wie die CLI (cli/umgebung.mjs ONTO_DATEIEN, mit kontext.ttl); die Seite liest die Liste aus onto/dateien.json
const { ONTO_DATEIEN } = await import(pathToFileURL(path.resolve(path.dirname(KERN), '..', 'cli', 'umgebung.mjs')).href);
for (const f of [...ONTO_DATEIEN, 'geo3d.ttl']) kopiere(path.join(ONTO, f), `onto/${f}`);
fs.writeFileSync(path.join(aus, 'onto', 'dateien.json'), JSON.stringify(ONTO_DATEIEN));
kopiere(ifc, `probe/${path.basename(ifc)}`);
kopiere(kontext, `probe/${path.basename(kontext)}`);
const groesse = Object.fromEntries(fs.readdirSync(aus).filter((n) => /\.(js|wasm)$/.test(n)).map((n) => [n, fs.statSync(path.join(aus, n)).size]));
const node = Object.keys(r.metafile.inputs).filter((f) => /^node:|^\(disabled\)/.test(f));
const ctx = await esbuild.context({});
const s = await ctx.serve({ servedir: aus, host: '127.0.0.1', port: Number(port) });
console.log(JSON.stringify({ seite: `http://127.0.0.1:${s.port}/`, ordner: aus, ontologie: ONTO, kern: KERN, dateien: groesse, node_eingebaut: node }));
