#!/usr/bin/env node
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * DL.1 (David 19.12.2026): CLI und MCP-Prüfwerkzeug als fertige Dateien zum Herunterladen, ohne git clone.
 *   public/cli/ivhb-check-cli.mjs  aus pakete/baurecht/cli/pruefe.mjs   (alles drin: Prüfkern, IFC-Leser von ifc-lite mit WASM,
 *                                                                        Oxigraph mit WASM, Comunica, SHACL; Ontologie und Zonen nicht)
 *   public/cli/ivhb-check-mcp.mjs  aus pakete/baurecht/cli/mcp.mjs      (MCP-SDK drin; startet ivhb-check-cli.mjs im selben Ordner)
 *
 * Werkzeug: esbuild (kommt über vite schon im Viewer). Die Quelldateien der CLI bleiben unverändert: ein Plugin ersetzt beim Bündeln
 * nur die dynamischen Importe mit Pfaden (imp(...)) durch eingebettete Module und `node:fs` durch eine Hülle, die die WASM-Datei liefert
 * und die Ontologie. DL.2 (David 19.12.2026): Ontologie und Zonen sind nicht eingebettet, die CLI lädt sie beim Start aus dem Netz, von
 * derselben Quelle wie der gehostete Viewer (ONTOLOGIE_STANDARD in src/lib/rdf/ontologieOnline.ts, https://w3id.org/ivhb); die Zonenliste
 * kommt aus zonen/index.jsonld der Quelle ({"zonen":["Embrach-W3", …]}); fehlt der Index, gilt als Rückfall ZONEN_DATEIEN derselben Datei
 * (mit einer Hinweiszeile). Neue Zonen brauchen also nur einen Eintrag im Index, keinen Neubau. Nur module.json (die Ladeliste) ist eingebettet.
 * Mit --ontologie-url <basis> beim Aufruf lässt sich die Quelle überschreiben.
 * Passt ein Muster nicht mehr, bricht der Bau ab.
 *
 * Aufruf (im Ordner apps/viewer):
 *   node scripts/baue-cli.mjs [--kern <pakete/baurecht>] [--deps <ordner mit node_modules>] [--ontologie <ordner>] [--lite <ifc-lite>] [--aus <ordner>]
 *   --kern      Prüfpaket (Vorgabe ../../../../pakete/baurecht, wenn der Viewer im Repo unter core/ifc-lite liegt)
 *   --deps      Ordner mit node_modules des Prüfpakets (npm ci mit dessen package-lock.json; Vorgabe <kern>)
 *   --ontologie Ordner ontologie, nur für module.json (Vorgabe <kern>/../../ontologie)
 *   --lite      Viewer-Checkout mit gebauten Paketen (Vorgabe ../..)
 *   --aus       Zielordner (Vorgabe public/cli)
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const HIER = import.meta.dirname;
const VIEWER = path.resolve(HIER, '..');
const A = Object.fromEntries(process.argv.slice(2).flatMap((x, i, l) => (x.startsWith('--') ? [[x.slice(2), l[i + 1]]] : [])));
const KERN = path.resolve(A.kern ?? path.join(VIEWER, '../../../../pakete/baurecht'));
const DEPS = path.resolve(A.deps ?? KERN);
const ONTO = path.resolve(A.ontologie ?? path.join(KERN, '../../ontologie'));
const LITE = path.resolve(A.lite ?? path.join(VIEWER, '../..'));
const AUS = path.resolve(A.aus ?? path.join(VIEWER, 'public/cli'));
const slash = (p) => p.replace(/\\/g, '/');
const nm = (p) => slash(path.join(DEPS, 'node_modules', p));

function findeEsbuild() {
  try { return createRequire(import.meta.url)('esbuild'); } catch { /* nicht direkt auflösbar (pnpm): im Speicher suchen */ }
  const pnpm = path.join(LITE, 'node_modules/.pnpm');
  const d = fs.readdirSync(pnpm).filter((x) => /^esbuild@\d/.test(x)).sort().pop();
  if (!d) throw new Error('esbuild nicht gefunden (pnpm install im Viewer)');
  return createRequire(path.join(pnpm, d, 'node_modules/esbuild/'))(path.join(pnpm, d, 'node_modules/esbuild'));
}
const esbuild = findeEsbuild();

for (const [name, p] of [['Prüfpaket', path.join(KERN, 'cli/pruefe.mjs')], ['Prüfpaket-Bibliotheken', nm('n3')], ['Ontologie', path.join(ONTO, 'module.json')],
  ['ifc-lite (gebaut)', path.join(LITE, 'packages/parser/dist/index.js')]]) {
  if (!fs.existsSync(p)) throw new Error(`${name} nicht gefunden: ${p}`);
}

/** ersetzt Muster im Text; fehlt eines, bricht der Bau ab (die Quelle hat sich geändert) */
function ersetze(datei, text, paare) {
  for (const [a, b] of paare) {
    if (!text.includes(a)) throw new Error(`${datei}: Muster nicht gefunden: ${a}`);
    text = text.split(a).join(b);
  }
  return text;
}

// ---- Quelle der Ontologie: dieselbe wie im gehosteten Viewer
const QUELLE = fs.readFileSync(path.join(VIEWER, 'src/lib/rdf/ontologieOnline.ts'), 'utf8');
const BASIS = /ONTOLOGIE_STANDARD = '([^']+)'/.exec(QUELLE)?.[1];
const ZONEN = /ZONEN_DATEIEN = \[([^\]]+)\]/.exec(QUELLE)?.[1].match(/'([^']+)'/g)?.map((s) => s.slice(1, -1));
if (!BASIS || !ZONEN?.length) throw new Error('ontologieOnline.ts: ONTOLOGIE_STANDARD oder ZONEN_DATEIEN nicht gefunden');
const MODULJSON = JSON.parse(fs.readFileSync(path.join(ONTO, 'module.json'), 'utf8'));
// Datei im Repo (relativ zu ontologie/) -> Adresse unter der Basis (Gliederung von w3id: modul/<name>, zonen/<name>)
const DATEIEN = [
  ...Object.values(MODULJSON.dateien).map((p) => [p, 'modul/' + path.basename(p, '.ttl')]),
];

const VIRT = '/__ivhb_ontologie__';
const WASM_LITE = slash(path.join(LITE, 'packages/wasm/pkg/ifc-lite_bg.wasm'));

const VFS = `
import realFs from 'node:fs';
import path from 'node:path';
import WASM from ${JSON.stringify(WASM_LITE)};
const DATEIEN = ${JSON.stringify(DATEIEN)};
const ZONEN_ORDNER = ${JSON.stringify(MODULJSON.zonen)};
const ZONEN_RUECKFALL = ${JSON.stringify(ZONEN)};
const argUrl = process.argv.indexOf('--ontologie-url');
const BASIS = (argUrl >= 0 ? process.argv[argUrl + 1] : ${JSON.stringify(BASIS)}).replace(/\\/+$/, '');
/** Zonen: zuerst zonen/index.jsonld der Quelle ({"zonen":["Embrach-W3", …]}), ohne Index die feste Liste des Baus */
async function zonenListe() {
  try {
    const a = await fetch(BASIS + '/zonen/index.jsonld');
    if (a.ok) { const l = (await a.json())?.zonen; if (Array.isArray(l) && l.length && l.every((x) => typeof x === 'string')) return l; }
  } catch { /* Rückfall */ }
  console.error('Hinweis: kein Zonenindex unter ' + BASIS + '/zonen/index.jsonld, feste Liste der Zonen (' + ZONEN_RUECKFALL.length + ').');
  return ZONEN_RUECKFALL;
}
async function holeAlle() {
  const aus = {};
  const alle = [...DATEIEN, ...(await zonenListe()).map((z) => [ZONEN_ORDNER + '/' + z + '.ttl', 'zonen/' + z])];
  await Promise.all(alle.map(async ([name, pfad]) => {
    const url = BASIS + '/' + pfad + '.ttl';
    let antwort;
    try { antwort = await fetch(url); } catch (e) { throw new Error('Ontologie konnte nicht geladen werden: ' + url + ' (' + (e?.cause?.code ?? e?.message ?? e) + ')'); }
    if (!antwort.ok) throw new Error('Ontologie konnte nicht geladen werden: ' + url + ' (HTTP ' + antwort.status + ')');
    aus[name] = await antwort.text();
  }));
  return aus;
}
let TEXTE;
try { TEXTE = await holeAlle(); } catch (e) { console.error(e.message); process.exit(4); }
const WURZEL = path.resolve(${JSON.stringify(VIRT)});
const rel = (p) => { try { const r = path.relative(WURZEL, path.resolve(String(p))); return r.startsWith('..') || path.isAbsolute(r) ? null : r.split(path.sep).join('/'); } catch { return null; } };
const keinEintrag = (p) => Object.assign(new Error('ENOENT: no such file or directory, open ' + p), { code: 'ENOENT' });
const istWasm = (p) => slash(String(p)).endsWith('packages/wasm/pkg/ifc-lite_bg.wasm');
const slash = (s) => s.replace(/\\\\/g, '/');
const fs = {
  ...realFs,
  readFileSync(p, ...r) {
    if (istWasm(p)) return Buffer.from(WASM);
    const v = rel(p);
    if (v !== null) { if (v in TEXTE) return TEXTE[v]; throw keinEintrag(p); }
    return realFs.readFileSync(p, ...r);
  },
  existsSync(p) {
    const v = rel(p);
    if (v === null) return realFs.existsSync(p);
    return v === '' || v in TEXTE || Object.keys(TEXTE).some((k) => k.startsWith(v + '/'));
  },
  readdirSync(p, ...r) {
    const v = rel(p);
    if (v === null) return realFs.readdirSync(p, ...r);
    const vor = v === '' ? '' : v + '/';
    return [...new Set(Object.keys(TEXTE).filter((k) => k.startsWith(vor)).map((k) => k.slice(vor.length).split('/')[0]))].sort();
  },
};
export default fs;
export const readFileSync = fs.readFileSync;
`;

// ---- Tabelle der eingebetteten Module (Endung des Pfads -> Modul); ersetzt import(pathToFileURL(p)) der Hüllen
const MODULE = `
import * as KERN from ${JSON.stringify(slash(path.join(KERN, 'src/index.ts')))};
import * as PARSER from ${JSON.stringify(slash(path.join(LITE, 'packages/parser/dist/index.js')))};
import * as DATA from ${JSON.stringify(slash(path.join(LITE, 'packages/data/dist/index.js')))};
import * as GEOMETRY from ${JSON.stringify(slash(path.join(LITE, 'packages/geometry/dist/index.js')))};
import * as IFCWASM from ${JSON.stringify(slash(path.join(LITE, 'packages/wasm/pkg/ifc-lite.js')))};
import proj4 from ${JSON.stringify(slash(path.join(LITE, 'apps/viewer/node_modules/proj4/dist/proj4-src.js')))};
import * as GEOTIFF from ${JSON.stringify(slash(path.join(LITE, 'apps/viewer/node_modules/geotiff/dist-module/geotiff.js')))};
import * as N3 from ${JSON.stringify(nm('n3/lib/index.js'))};
import * as OXIGRAPH from ${JSON.stringify(nm('oxigraph/web.js'))};
import OXIGRAPH_WASM from ${JSON.stringify(nm('oxigraph/web_bg.wasm'))};
import { Validator } from ${JSON.stringify(nm('shacl-engine/index.js'))};
import * as sparql from ${JSON.stringify(nm('shacl-engine/sparql.js'))};
import rdf from ${JSON.stringify(nm('rdf-ext/index.js'))};
import ParserN3 from ${JSON.stringify(nm('@rdfjs/parser-n3/index.js'))};
import * as C_ENGINE from ${JSON.stringify(nm('@comunica/query-sparql-rdfjs-lite/lib/index.js'))};
import * as C_AUSWERTER from ${JSON.stringify(nm('@comunica/utils-expression-evaluator/lib/index.js'))};
import * as C_TRAQULA from ${JSON.stringify(nm('@traqula/algebra-transformations-1-1/dist/cjs/lib/index.js'))};
import * as C_PUSHDOWN from ${JSON.stringify(nm('@comunica/actor-optimize-query-operation-filter-pushdown/lib/index.js'))};
import * as C_INTERNAL from ${JSON.stringify(nm('@comunica/actor-expression-evaluator-factory-default/lib/InternalEvaluator.js'))};
import * as C_ALGEBRA from ${JSON.stringify(nm('@comunica/utils-algebra/lib/index.js'))};
import * as C_GRUPPE from ${JSON.stringify(nm('@comunica/actor-query-operation-group/lib/index.js'))};
import * as C_BINDINGS from ${JSON.stringify(nm('@comunica/utils-bindings-factory/lib/bindingsToString.js'))};
import * as C_FEHLER from ${JSON.stringify(nm('@comunica/utils-expression-evaluator/lib/util/Errors.js'))};

let oxigraph;
const ox = () => { if (!oxigraph) { OXIGRAPH.initSync({ module: OXIGRAPH_WASM }); const { initSync, default: _i, ...rest } = OXIGRAPH; oxigraph = { ...rest, default: { ...rest } }; } return oxigraph; };
const TABELLE = [
  ['src/index.ts', () => KERN],
  ['packages/parser/dist/index.js', () => PARSER],
  ['packages/data/dist/index.js', () => DATA],
  ['packages/geometry/dist/index.js', () => GEOMETRY],
  ['packages/wasm/pkg/ifc-lite.js', () => IFCWASM],
  ['proj4/dist/proj4-src.js', () => ({ default: proj4 })],
  ['geotiff/dist-module/geotiff.js', () => GEOTIFF],
  ['n3/lib/index.js', () => N3],
  ['oxigraph/node.js', ox],
  ['shacl-npm/lade.mjs', () => ({ Validator, sparql, rdf, ParserN3 })],
  ['@comunica/query-sparql-rdfjs-lite/lib/index.js', () => C_ENGINE],
  ['@comunica/utils-expression-evaluator/lib/index.js', () => C_AUSWERTER],
  ['@traqula/algebra-transformations-1-1/dist/cjs/lib/index.js', () => C_TRAQULA],
  ['@comunica/actor-optimize-query-operation-filter-pushdown/lib/index.js', () => C_PUSHDOWN],
  ['@comunica/actor-expression-evaluator-factory-default/lib/InternalEvaluator.js', () => C_INTERNAL],
  ['@comunica/utils-algebra/lib/index.js', () => C_ALGEBRA],
  ['@comunica/actor-query-operation-group/lib/index.js', () => C_GRUPPE],
  ['@comunica/utils-bindings-factory/lib/bindingsToString.js', () => C_BINDINGS],
  ['@comunica/utils-expression-evaluator/lib/util/Errors.js', () => C_FEHLER],
];
globalThis.__ivhbModul = async (p) => {
  const s = String(p).replace(/\\\\/g, '/');
  const t = TABELLE.find(([ende]) => s.endsWith(ende));
  if (!t) throw new Error('Modul nicht eingebettet: ' + s);
  return t[1]();
};
`;

const BANNER = `import { createRequire as __ivhbRequire } from 'node:module';
import { fileURLToPath as __ivhbUrl } from 'node:url';
import { dirname as __ivhbDir } from 'node:path';
const require = __ivhbRequire(import.meta.url);
const __filename = __ivhbUrl(import.meta.url);
const __dirname = __ivhbDir(__filename);
`;

function plugin(mit) {
  return {
    name: 'ivhb-cli',
    setup(b) {
      b.onResolve({ filter: /^ivhb-(vfs|module)\.mjs$/ }, (a) => ({ path: a.path, namespace: 'ivhb' }));
      b.onLoad({ filter: /.*/, namespace: 'ivhb' }, (a) => {
        if (a.path === 'ivhb-vfs.mjs') return { contents: VFS, loader: 'js', resolveDir: KERN };
        if (a.path === 'ivhb-module.mjs') return { contents: MODULE, loader: 'js', resolveDir: KERN };
        return null;
      });
      // die Quellen der CLI bleiben unverändert; hier nur die Stellen, die Pfade auf die Umgebung laden
      b.onLoad({ filter: /[\\/]cli[\\/]pruefe\.mjs$/ }, (a) => ({ loader: 'js', resolveDir: path.dirname(a.path), contents: ersetze('pruefe.mjs', fs.readFileSync(a.path, 'utf8'), [
        ["import fs from 'node:fs';", "import fs from 'ivhb-vfs.mjs';"],
        ['const imp = (p) => import(pathToFileURL(p).href);', 'const imp = (p) => globalThis.__ivhbModul(p);'],
      ]) }));
      b.onLoad({ filter: /[\\/]cli[\\/]umgebung\.mjs$/ }, (a) => ({ loader: 'js', resolveDir: path.dirname(a.path), contents: ersetze('umgebung.mjs', fs.readFileSync(a.path, 'utf8'), [
        ["import fs from 'node:fs';", "import fs from 'ivhb-vfs.mjs';"],
        ['const imp = (p) => import(pathToFileURL(p).href);', 'const imp = (p) => globalThis.__ivhbModul(p);'],
        ["path.resolve(import.meta.dirname, '..', '..', '..', 'ontologie')", `path.resolve(${JSON.stringify(VIRT)})`],
      ]) }));
      b.onLoad({ filter: /[\\/]cli[\\/]mcp\.mjs$/ }, (a) => ({ loader: 'js', resolveDir: path.dirname(a.path), contents: ersetze('mcp.mjs', fs.readFileSync(a.path, 'utf8'), [
        ["path.join(import.meta.dirname, 'pruefe.mjs')", "path.join(import.meta.dirname, 'ivhb-check-cli.mjs')"],
      ]) }));
      // ifc-lite liest seine WASM-Datei im Node aus dem installierten Paket; im Bündel ist sie eingebettet
      b.onLoad({ filter: /geometry[\\/]dist[\\/]node-wasm-bytes\.js$/ }, () => ({ loader: 'js', resolveDir: KERN,
        contents: `import W from ${JSON.stringify(WASM_LITE)};\nexport async function readNodeWasmBytes() { return Buffer.from(W); }\n` }));
      void mit;
    },
  };
}

async function baue(name, eintritt) {
  const aus = path.join(AUS, name);
  fs.mkdirSync(AUS, { recursive: true });
  const r = await esbuild.build({
    stdin: { contents: eintritt, resolveDir: KERN, sourcefile: `${name}.eintritt.mjs`, loader: 'js' },
    bundle: true, platform: 'node', format: 'esm', target: 'node22', outfile: aus, banner: { js: BANNER }, legalComments: 'none',
    nodePaths: [path.join(DEPS, 'node_modules')], loader: { '.wasm': 'binary', '.node': 'file' },
    alias: { '@traqula/algebra-transformations-1-1': nm('@traqula/algebra-transformations-1-1/dist/cjs/lib/index.js') },
    plugins: [plugin()], logLevel: 'warning', metafile: false, minifyWhitespace: true, minifySyntax: true,
  });
  if (r.errors.length) throw new Error(`${name}: ${r.errors.length} Fehler`);
  const mb = (fs.statSync(aus).size / 1048576).toFixed(1);
  console.log(`${name}: ${mb} MB`);
}

await baue('ivhb-check-cli.mjs', `import 'ivhb-module.mjs';\nimport ${JSON.stringify(slash(path.join(KERN, 'cli/pruefe.mjs')))};\n`);
await baue('ivhb-check-mcp.mjs', `import ${JSON.stringify(slash(path.join(KERN, 'cli/mcp.mjs')))};\n`);
console.log(`geschrieben nach ${AUS}`);
void pathToFileURL;
