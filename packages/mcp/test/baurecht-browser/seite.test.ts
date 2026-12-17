/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// GEO.3 «Sollte» aus dem Review viewer-ontologie-sync: der MCP-Browsertest lädt dieselben Ontologie-Dateien wie die CLI.
// seite.mjs nimmt die Liste aus cli/umgebung.mjs (ONTO_DATEIEN) und schreibt sie nach onto/dateien.json; index.html liest nur diese
// Liste und nennt keine Datei der Ontologie fest (ausser geo3d.ttl, das nicht zur Prüf-Ontologie gehört).
// Ohne Netz und ohne Kern: nur der Text der zwei Dateien. Mit PRUEF_BAURECHT_SRC dazu die Liste selbst.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';

const ORDNER = import.meta.dirname;
const seite = fs.readFileSync(path.join(ORDNER, 'seite.mjs'), 'utf8');
const html = fs.readFileSync(path.join(ORDNER, 'index.html'), 'utf8');

describe('MCP-Browsertest: Ontologie-Dateien wie die CLI', () => {
  it('seite.mjs nimmt ONTO_DATEIEN aus cli/umgebung.mjs und schreibt onto/dateien.json daraus', () => {
    expect(seite).toMatch(/const \{ ONTO_DATEIEN \} = await import\([^\n]*'cli', 'umgebung\.mjs'\)/);
    expect(seite).toMatch(/for \(const f of \[\.\.\.ONTO_DATEIEN, 'geo3d\.ttl'\]\)/);
    expect(seite).toMatch(/'dateien\.json'\), JSON\.stringify\(ONTO_DATEIEN\)\)/);
  });

  it('index.html liest die Liste aus onto/dateien.json und nennt keine Ontologie-Datei fest', () => {
    expect(html).toContain("JSON.parse(await text('onto/dateien.json'))");
    const fest = [...html.matchAll(/['"`/]([\w-]+\.ttl)['"`]/g)].map((m) => m[1]).filter((n) => n !== 'geo3d.ttl');
    expect(fest).toEqual([]);
  });

  it.skipIf(!process.env.PRUEF_BAURECHT_SRC)('die Liste der CLI enthält kontext.ttl (mit PRUEF_BAURECHT_SRC)', async () => {
    const cli = path.resolve(process.env.PRUEF_BAURECHT_SRC!, '..', 'cli', 'umgebung.mjs');
    const { ONTO_DATEIEN } = await import(pathToFileURL(cli).href) as { ONTO_DATEIEN: string[] };
    expect(ONTO_DATEIEN).toContain('kontext.ttl');
    expect(ONTO_DATEIEN.length).toBeGreaterThanOrEqual(6);
  });

  // VT.2: Pfade mit Leerzeichen (SharePoint) und Kern als Option statt env, damit seite.mjs ohne cmd startet
  it('seite.mjs: Pfade mit Leerzeichen bleiben ganz, --kern und --ontologie gehen vor env', async () => {
    const { leseArgumente } = await import(pathToFileURL(path.join(ORDNER, 'argumente.mjs')).href);
    const ifc = 'C:/Users/x/FHNW/P-Masterarbeit_DMLK_M365 - General/06_Design_Science/it2/EFH_M0_bassersdorf.ifc';
    expect(leseArgumente(['C:/aus', ifc, 'C:/k.json'], {})).toMatchObject({ aus: 'C:/aus', ifc, kontext: 'C:/k.json', port: '8793' });
    const a = leseArgumente(['--kern=C:/p q/pakete/baurecht/src/index.ts', 'C:/aus', ifc, 'C:/k.json', '9000'], { PRUEF_BAURECHT: 'C:/env/index.ts' });
    expect(a).toMatchObject({ kern: 'C:/p q/pakete/baurecht/src/index.ts', port: '9000', ontologie: path.resolve('C:/p q/ontologie') });
    expect(leseArgumente(['C:/aus', ifc], {})).toBeNull();
    expect(seite).toContain("import { leseArgumente } from './argumente.mjs';");
    // ohne Shell gestartet kommt der Pfad als ein Argument an (so startet launch.json mit runtimeExecutable node)
    const { execFileSync } = await import('node:child_process');
    const code = `const { leseArgumente } = await import(${JSON.stringify(pathToFileURL(path.join(ORDNER, 'argumente.mjs')).href)}); console.log(JSON.stringify(leseArgumente(process.argv.slice(1), {})))`;
    const aus = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', code, 'C:/aus', ifc, 'C:/k.json'], { encoding: 'utf8' }));
    expect(aus.ifc).toBe(ifc);
  });

  // VT.2: was eine gebaute Seite wirklich ausliefert. SEITE_AUS = <aus-ordner> eines Laufs von seite.mjs (mit demselben Kern).
  it.skipIf(!process.env.SEITE_AUS || !process.env.PRUEF_BAURECHT_SRC)('die gebaute Seite liefert genau die Liste und die Dateien der CLI aus (mit SEITE_AUS)', async () => {
    const src = process.env.PRUEF_BAURECHT_SRC!;
    const { ONTO_DATEIEN } = await import(pathToFileURL(path.resolve(src, '..', 'cli', 'umgebung.mjs')).href) as { ONTO_DATEIEN: string[] };
    const onto = path.join(process.env.SEITE_AUS!, 'onto');
    expect(JSON.parse(fs.readFileSync(path.join(onto, 'dateien.json'), 'utf8'))).toEqual(ONTO_DATEIEN);
    const quelle = process.env.PRUEF_ONTOLOGIE ?? path.resolve(src, '..', '..', '..', 'ontologie');
    const anders = [...ONTO_DATEIEN, 'geo3d.ttl'].filter((f) => !fs.readFileSync(path.join(onto, f)).equals(fs.readFileSync(path.join(quelle, f))));
    expect(anders).toEqual([]);
  });
});
