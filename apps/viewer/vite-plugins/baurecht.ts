/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// UPD.2: everything the Baurecht fork needs from Vite, as plugins, so that vite.config.ts of LTplus carries one import and one line.
// The `config` hook is merged over vite.config.ts (aliases in front, lists appended, defines replaced).
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';
import { atlasIvhbRelayRoute } from './atlas-ivhb-relay';
import { revitHandoff } from './revit-handoff';

const VIEWER = path.resolve(__dirname, '..');
// TS.V: Prüfkern @pruefung/baurecht (pakete/baurecht/src im Repo pruefung) per Alias, nicht als Workspace-Paket (Orchestrator 26.11., V1).
// PRUEF_BAURECHT_SRC zeigt auf den Ordner src; ohne Variable die Lage als Submodul core/ifc-lite/apps/viewer in pruefung (vier Ebenen hoch).
const BAURECHT_SRC = path.resolve(process.env.PRUEF_BAURECHT_SRC ?? path.resolve(VIEWER, '../../../../pakete/baurecht/src'));
// TS.V2: Ontologie-Ordner derselben Kasse wie der Kern (geo3d.ttl für das Messen, als ?raw), wie die CLI (cli/umgebung.mjs ONTO_VORGABE)
const ONTOLOGIE_ZIELBILD = path.resolve(BAURECHT_SRC, '../../../ontologie');
// TS.B51: Prüfen B nach der Checkliste (Prompt-Serie B_SERIE in atlasCheckliste.ts) liest Checkliste, Testfälle (Nachfrage-Listen) und Teile-Zuordnung aus dem Repo
// pruefung, nicht als Kopie: Alias @pruefung/root, freigegeben nur diese Ordner
const PRUEFUNG_ROOT = path.resolve(BAURECHT_SRC, '../../..');
// IDS.2: dazu die aus der Ontologie erzeugte IDS (Knopf «IDS für diese Prüfung»), dieselbe Datei wie die CLI
const PRUEFUNG_DATEN = ['pakete/baurecht/daten', 'docs/ids/erzeugt'].map((p) => path.join(PRUEFUNG_ROOT, p));
// TS.V2: Comunica lädt @traqula/algebra-transformations-1-1 per require (CJS-Build); ein import bekäme den ESM-Build, eine zweite
// Instanz, und die Angleichung teilabfragenEigeneVariablen des Kerns träfe nicht die Instanz von Comunica. Darum eine Instanz: der CJS-Build.
function traqulaCjs(): string {
  const p = path.join(VIEWER, 'node_modules/@traqula/algebra-transformations-1-1/dist/cjs/lib/index.js');
  try { return fs.realpathSync(p); } catch { return p; }
}
/** Commit of the fork («+dirty» with uncommitted changes), stored with every prompt in the comparison export. */
function forkCommit(): string {
  try {
    const lies = (befehl: string) => execSync(befehl, { cwd: VIEWER }).toString().trim();
    return lies('git rev-parse HEAD') + (lies('git status --porcelain') !== '' ? '+dirty' : '');
  } catch {
    return 'unbekannt';
  }
}

/**
 * HOST.1: under a base path (GitHub Pages) LTplus's root-absolute links in these files must point below the base. Rewritten at build
 * time, so the files stay as they are; with base / (dev server, Vercel) nothing changes.
 */
function basisPfad(): Plugin {
  let base = '/';
  return {
    name: 'baurecht-basis',
    enforce: 'pre',
    configResolved: (c) => { base = c.base; },
    transform(code, id) {
      if (base === '/' || !/\/src\/components\/(mcp\/Mcp|sources\/Registry|viewer\/Welcome)[^/]*\.tsx$/.test(id.split('?')[0].replace(/\\/g, '/'))) return null;
      return code.replace(/\b(href|src)="\/([^"/][^"]*)?"/g, (_m, a, p) => `${a}=${JSON.stringify(base + (p ?? ''))}`)
        .replace(/\bhref: '\/([^'/][^']*)?'/g, (_m, p) => `href: ${JSON.stringify(base + (p ?? ''))}`);
    },
  };
}

/**
 * The 3D Modellierungsrichtlinie (static, public/richtlinie/3d) offers the same IDS as the viewer: the one generated from the ontology
 * (pruefung docs/ids/erzeugt), never a copy. Served at richtlinie/ivhb-pruefung-erzeugt.ids by the dev server and written there on build.
 */
function richtlinieIds(): Plugin {
  const datei = path.join(PRUEFUNG_ROOT, 'docs/ids/erzeugt/ivhb-pruefung-erzeugt.ids');
  const ziel = 'richtlinie/ivhb-pruefung-erzeugt.ids';
  return {
    name: 'baurecht-richtlinie-ids',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url?.split('?')[0] !== `/${ziel}`) return next();
        res.setHeader('Content-Type', 'application/xml; charset=utf-8');
        res.end(fs.readFileSync(datei));
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: ziel, source: fs.readFileSync(datei) });
    },
  };
}

export function baurecht(): Plugin[] {
  return [
    basisPfad(),
    richtlinieIds(),
    // Übergabe aus dem Revit-Add-in: /revit/<datei> wird bei jeder Anfrage direkt von der Platte gelesen (public/revit), nur im Dev-Server.
    revitHandoff(path.join(VIEWER, 'public', 'revit')),
    // Atlas IVHB API (Soll-Graph per address). Same handler as `api/atlas-ivhb.ts`; the key stays server-side.
    atlasIvhbRelayRoute(),
    {
      name: 'baurecht',
      config: (c) => ({
        define: {
          __FORK_COMMIT__: JSON.stringify(forkCommit()),
          // ALT.1b (HOST.1): Cesium follows the base (`--base /IVHB-IFC-Checker/` on GitHub Pages); dev (base /) stays /cesium.
          CESIUM_BASE_URL: JSON.stringify(`${(c.base ?? '/').replace(/\/$/, '')}/cesium`),
        },
        resolve: {
          alias: {
            // TS.H3: nur das Terrain des Kerns (kontext/terrain.ts, ohne Importe), für lib/geo; vor dem Hauptalias
            '@pruefung/baurecht/terrain': path.join(BAURECHT_SRC, 'kontext', 'terrain.ts'),
            '@pruefung/baurecht': path.join(BAURECHT_SRC, 'index.ts'),
            '@pruefung/ontologie': ONTOLOGIE_ZIELBILD,
            '@pruefung/root': PRUEFUNG_ROOT,
            '@traqula/algebra-transformations-1-1': traqulaCjs(),
          },
        },
        server: { fs: { allow: [BAURECHT_SRC, ONTOLOGIE_ZIELBILD, ...PRUEFUNG_DATEN] } },
        optimizeDeps: {
          // TS.V11: Comunica lädt erst der Baurecht-Worker (lib/baurecht-kern/comunicaMessen.ts). Ohne Vorbündeln fand Vite die Module erst
          // beim ersten Prüfen und lud die Seite neu (Modell weg). Die Liste muss die Specifier genau so nennen wie die Imports dort.
          include: [
            '@traqula/algebra-transformations-1-1',
            '@zazuko/env/web.js',
            'shacl-engine',
            'shacl-engine/sparql.js',
            'n3',
            'geotiff',
            '@comunica/query-sparql-rdfjs-lite',
            '@comunica/utils-expression-evaluator',
            '@comunica/actor-optimize-query-operation-filter-pushdown/lib/index.js',
            '@comunica/actor-expression-evaluator-factory-default/lib/InternalEvaluator.js',
            '@comunica/utils-algebra/lib/index.js',
            '@comunica/actor-query-operation-group/lib/index.js',
            '@comunica/utils-bindings-factory/lib/bindingsToString.js',
            '@comunica/utils-expression-evaluator/lib/util/Errors.js',
          ],
          // TS.V: oxigraph lädt seine WASM per new URL neben web.js; vorgebündelt fände es sie nicht (pakete/baurecht/test/regeln/browser)
          exclude: ['oxigraph'],
        },
      }),
    },
  ];
}
