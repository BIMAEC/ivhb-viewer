/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * pruefe_baurecht / pruefpaket_lesen mit einem Stub-Kern (PRUEF_BAURECHT auf eine Datei im Temp-Ordner): Laden, Kontext-Prüfung,
 * Fehlercodes, Begrenzung von limit und das Paket eines neu geladenen Modells gleicher ID. Der echte Kern wird in
 * pakete/baurecht/test/kette gegen Python verglichen, nicht hier.
 */

import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ToolContext } from '../context.js';
import { DEFAULT_CONFIG, InMemoryModelRegistry, NOOP_PROGRESS, SILENT_LOGGER } from '../context.js';
import { fullScope } from '../auth/scope.js';
import { loadIfcModel } from '../loader.js';
import { ToolErrorCode } from '../errors.js';
import { baurechtTools, kontextPruefen } from './baurecht.js';

const SAMPLE = `ISO-10303-21;
HEADER;
FILE_DESCRIPTION((''),'2;1');
FILE_NAME('m','2026',(''),(''),'','','');
FILE_SCHEMA(('IFC4'));
ENDSEC;
DATA;
#1= IFCPROJECT('0aBcDeFgHiJkLmNoPqRsT0',$,'Proj',$,$,$,$,$,#30);
#30= IFCUNITASSIGNMENT((#31));
#31= IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);
ENDSEC;
END-ISO-10303-21;
`;

const KERN = `
export async function pruefeStore(store, kontext) {
  if (kontext.modell === 'fehler') throw new Error('absichtlich');
  globalThis.__baurechtKontext = kontext;
  if (kontext.modell === 'netze') globalThis.__baurechtNetze = [...await Promise.all([kontext.messen.netze(), kontext.messen.netze()]), await kontext.messen.netze()];
  if (kontext.modell === 'langsam') { console.log('fortschritt'); console.info('wasm-fortschritt'); await new Promise((r) => setTimeout(r, 30)); }
  if (kontext.modell === 'langsam-fehler') { await new Promise((r) => setTimeout(r, 10)); throw new Error('absichtlich'); }
  const urteile = Array.from({ length: 600 }, (_, i) => ({ mass: i % 2 ? 'grenzabstand' : 'gesamthoehe', fokus: 'urn:f:' + i, verletzt: i % 3 === 0 }));
  return { kopf: { paket: '@pruefung/baurecht', messgraph: kontext.messwerte ? 'python' : 'keiner' }, urteile, r3: [], hinweise: [{ mass: 'x' }],
    zustaende: [], shacl: { conforms: false, meldungen: 1 }, schritte: { fakten: { ms: 1, tripel: 3 } }, offen: ['messen'] };
}
`;
const UMGEBUNG = `
export async function ladeWerkzeuge(kern, ordner) { return { n3: { DataFactory: { stub: true }, Store: class {} }, ordner }; }
export function leseOntologie(ordner) { return [{ name: 'ivhb.ttl', turtle: '' }]; }
export async function ladeMessen(kern, ordner, onto) { globalThis.__baurechtMessenGeladen = (globalThis.__baurechtMessenGeladen ?? 0) + 1;
  if (globalThis.__baurechtMessenFehler) throw new Error('Comunica fehlt');
  return { engine: { stub: 'comunica' }, ox: { stub: 'oxigraph' }, geo3dTtl: 'geo3d' }; }
`;

let tmp: string;
let n = 0;
const tool = (name: string) => {
  const t = baurechtTools.find((x) => x.name === name);
  if (!t) throw new Error(name);
  return t;
};

function ctx(): ToolContext {
  return {
    registry: new InMemoryModelRegistry(),
    scope: fullScope(),
    progress: NOOP_PROGRESS,
    log: SILENT_LOGGER,
    signal: new AbortController().signal,
    config: { ...DEFAULT_CONFIG },
  };
}
async function laden(context: ToolContext, id: string) {
  const p = join(tmp, `m${n++}.ifc`);
  await writeFile(p, SAMPLE, 'utf-8');
  context.registry.add(await loadIfcModel(p, { modelId: id }));
}

beforeAll(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'ifc-lite-baurecht-'));
  await mkdir(join(tmp, 'src'));
  await mkdir(join(tmp, 'cli'));
  await writeFile(join(tmp, 'src', 'index.mjs'), KERN, 'utf-8');
  await writeFile(join(tmp, 'cli', 'umgebung.mjs'), UMGEBUNG, 'utf-8');
  await mkdir(join(tmp, 'ohne'));
  await writeFile(join(tmp, 'ohne', 'index.mjs'), 'export const fakten = () => ({});', 'utf-8');
});
afterAll(async () => {
  delete process.env.PRUEF_BAURECHT;
  await rm(tmp, { recursive: true, force: true });
});

describe('kontextPruefen', () => {
  it('macht aus WKT-Texten {wkt} und aus terrain eine Funktion', async () => {
    const k = kontextPruefen({ terrain: 'TIN Z EMPTY', geodienste: { parzelle: ['POLYGON EMPTY', { wkt: 'POINT (1 2)', merkmale: { label: 'a' } }] } });
    expect(k.geodienste).toEqual({ parzelle: [{ wkt: 'POLYGON EMPTY' }, { wkt: 'POINT (1 2)', merkmale: { label: 'a' } }] });
    expect(await (k.terrain as (u: string[]) => Promise<string>)([])).toBe('TIN Z EMPTY');
  });
  it('weist Falsches mit INVALID_INPUT ab', () => {
    for (const roh of [[], 'x', { zonen: 3 }, { ohneWaldabstandslinie: 'ja' }, { geodienste: { see: [] } }, { geodienste: { parzelle: [1] } }]) {
      expect(() => kontextPruefen(roh)).toThrow(expect.objectContaining({ code: ToolErrorCode.INVALID_INPUT }));
    }
  });
});

describe('pruefe_baurecht und pruefpaket_lesen', () => {
  it('ohne PRUEF_BAURECHT: UNSUPPORTED_OPERATION', async () => {
    delete process.env.PRUEF_BAURECHT;
    const c = ctx();
    await laden(c, 'a');
    await expect(tool('pruefe_baurecht').handler({}, c)).rejects.toMatchObject({ code: ToolErrorCode.UNSUPPORTED_OPERATION });
  });

  it('Ladefehler und Kern ohne pruefeStore: UNSUPPORTED_OPERATION, danach neuer Versuch', async () => {
    const c = ctx();
    await laden(c, 'a');
    for (const p of [join(tmp, 'fehlt', 'index.mjs'), join(tmp, 'ohne', 'index.mjs')]) {
      process.env.PRUEF_BAURECHT = p;
      await expect(tool('pruefe_baurecht').handler({}, c)).rejects.toMatchObject({ code: ToolErrorCode.UNSUPPORTED_OPERATION });
    }
  });

  it('kontext_pfad wird gelesen; messwerte doppelt (Kontext und Pfad) ist INVALID_INPUT', async () => {
    process.env.PRUEF_BAURECHT = join(tmp, 'src', 'index.mjs');
    const c = ctx();
    await laden(c, 'a');
    const kp = join(tmp, 'kontext.json');
    await writeFile(kp, JSON.stringify({ zonen: '', messwerte: 'x', modell: 'aus-datei' }), 'utf-8');
    await writeFile(join(tmp, 'mess.ttl'), '', 'utf-8');
    await tool('pruefe_baurecht').handler({ kontext_pfad: kp }, c);
    expect((globalThis as unknown as { __baurechtKontext: Record<string, unknown> }).__baurechtKontext.modell).toBe('aus-datei');
    await expect(tool('pruefe_baurecht').handler({ kontext_pfad: kp, messwerte_pfad: join(tmp, 'mess.ttl') }, c))
      .rejects.toMatchObject({ code: ToolErrorCode.INVALID_INPUT });
  });

  it('prüft, übergibt Werkzeuge und Ontologie, liest gefiltert und begrenzt limit', async () => {
    process.env.PRUEF_BAURECHT = join(tmp, 'src', 'index.mjs');
    const c = ctx();
    await laden(c, 'a');
    const r = await tool('pruefe_baurecht').handler({ kontext: { zonen: '', messwerte: '' } }, c);
    expect(r.isError).toBeFalsy();
    expect(r.structuredContent).toMatchObject({ urteile: 600, verletzt: 200, hinweise: 1, offen: ['messen'], shacl: { meldungen: 1 } });
    const k = (globalThis as unknown as { __baurechtKontext: Record<string, unknown> }).__baurechtKontext;
    expect(k.ontologie).toEqual([{ name: 'ivhb.ttl', turtle: '' }]);
    expect((k.rdf as { fabrik: unknown }).fabrik).toEqual({ stub: true });
    expect(typeof (k.ifclite as { IfcParser?: unknown }).IfcParser).toBe('function');

    const l = await tool('pruefpaket_lesen').handler({ limit: 10000 }, c);
    expect(l.structuredContent).toMatchObject({ total: 600, truncated: true });
    expect((l.structuredContent as { eintraege: unknown[] }).eintraege).toHaveLength(500);
    const v = await tool('pruefpaket_lesen').handler({ mass: 'grenzabstand', nur_verletzt: true }, c);
    expect((v.structuredContent as { total: number }).total).toBe(100);
    await expect(Promise.resolve().then(() => tool('pruefpaket_lesen').handler({ art: 'messwerte' }, c)))
      .rejects.toMatchObject({ code: ToolErrorCode.INVALID_INPUT });
  });

  it('Modellname an den Kern: Dateiname ohne genau die Endung .ifc (TS.V8-Auslagerung, wie a1434aa18)', async () => {
    process.env.PRUEF_BAURECHT = join(tmp, 'src', 'index.mjs');
    const faelle: Array<[string, string]> = [['Haus.ifc', 'Haus'], ['HAUS.IFC', 'HAUS'], ['a_ifc.ifc', 'a_ifc'], ['xifc', 'xifc'],
      ['Haus', 'Haus'], ['Haus.ifc.ifc', 'Haus.ifc'], ['Haus-ifc', 'Haus-ifc']];
    for (const [datei, erwartet] of faelle) {
      const ordner = join(tmp, `name${n++}`);
      await mkdir(ordner);
      const p = join(ordner, datei);
      await writeFile(p, SAMPLE, 'utf-8');
      const c = ctx();
      c.registry.add(await loadIfcModel(p, { modelId: 'a' }));
      await tool('pruefe_baurecht').handler({ kontext: { zonen: '', messwerte: '' } }, c);   // mit Messwerten: die Messwerkzeuge bleiben ungeladen
      expect([datei, (globalThis as unknown as { __baurechtKontext: Record<string, unknown> }).__baurechtKontext.modell]).toEqual([datei, erwartet]);
    }
  });

  it('Laden der Messwerkzeuge scheitert: UNSUPPORTED_OPERATION, beim nächsten Aufruf neuer Versuch', async () => {
    process.env.PRUEF_BAURECHT = join(tmp, 'src', 'index.mjs');
    const c = ctx();
    await laden(c, 'a');
    const g = globalThis as unknown as { __baurechtMessenFehler?: boolean; __baurechtMessenGeladen?: number };
    g.__baurechtMessenFehler = true;
    await expect(tool('pruefe_baurecht').handler({ kontext: { zonen: '' } }, c)).rejects.toMatchObject({ code: ToolErrorCode.UNSUPPORTED_OPERATION });
    const nach = g.__baurechtMessenGeladen ?? 0;
    delete g.__baurechtMessenFehler;
    await tool('pruefe_baurecht').handler({ kontext: { zonen: '' } }, c);
    expect(g.__baurechtMessenGeladen).toBe(nach + 1);
  });

  it('console.log und console.info gehen während der Prüfung nach stderr und ist danach zurück, auch bei Fehler und gleichzeitig', async () => {
    process.env.PRUEF_BAURECHT = join(tmp, 'src', 'index.mjs');
    const c = ctx();
    await laden(c, 'a');
    const original = console.log;
    const infoOriginal = console.info;
    const stdout: unknown[] = [];
    const stderr: unknown[] = [];
    const errOriginal = console.error;
    console.log = (...a: unknown[]) => { stdout.push(a); };
    console.info = (...a: unknown[]) => { stdout.push(a); };
    console.error = (...a: unknown[]) => { stderr.push(a); };
    const vorher = console.log;
    const infoVorher = console.info;
    try {
      // zwei gleichzeitig, die kürzere endet mit Fehler zuerst
      const r = await Promise.allSettled([
        tool('pruefe_baurecht').handler({ kontext: { zonen: '', messwerte: '', modell: 'langsam' } }, c),
        tool('pruefe_baurecht').handler({ kontext: { zonen: '', messwerte: '', modell: 'langsam-fehler' } }, c),
      ]);
      expect(r.map((x) => x.status)).toEqual(['fulfilled', 'rejected']);
      expect(console.log).toBe(vorher);
      expect(console.info).toBe(infoVorher);
      expect(stdout).toEqual([]);
      expect(stderr).toContainEqual(['fortschritt']);
      expect(stderr).toContainEqual(['wasm-fortschritt']);
    } finally {
      console.log = original;
      console.info = infoOriginal;
      console.error = errOriginal;
    }
  });

  it('ohne Messgraph misst der Kern: messen mit Comunica, oxigraph, geo3d.ttl, Netzen und WASM; sha256 im kopf', async () => {
    process.env.PRUEF_BAURECHT = join(tmp, 'src', 'index.mjs');
    const c = ctx();
    await laden(c, 'a');
    const g = globalThis as unknown as { __baurechtKontext: Record<string, unknown>; __baurechtNetze: unknown[]; __baurechtMessenGeladen: number };
    const r = await tool('pruefe_baurecht').handler({ kontext: { zonen: '', modell: 'netze' } }, c);
    const k = g.__baurechtKontext;
    const messen = k.messen as { engine: unknown; ox: unknown; geo3dTtl: string; netze: unknown };
    expect(messen).toMatchObject({ engine: { stub: 'comunica' }, ox: { stub: 'oxigraph' }, geo3dTtl: 'geo3d' });
    expect(typeof (k.wasm as { Contours2D?: unknown }).Contours2D).toBe('function');
    expect(typeof (k.wasm as { union2d?: unknown }).union2d).toBe('function');
    // Netze je Modell einmal, auch bei gleichzeitigen Aufrufen: alle Aufrufe geben dasselbe Objekt
    expect(g.__baurechtNetze[0]).toHaveProperty('netze');
    expect(g.__baurechtNetze[1]).toBe(g.__baurechtNetze[0]);
    expect(g.__baurechtNetze[2]).toBe(g.__baurechtNetze[0]);
    const ersteNetze = g.__baurechtNetze[0];
    const sc = r.structuredContent as { kopf: Record<string, unknown>; kontext: Record<string, unknown> };
    expect(sc.kopf.geo3dSha256).toBe(createHash('sha256').update('geo3d').digest('hex'));
    expect(sc.kontext.messen).toBe('ts');
    // zweite Prüfung: Messwerkzeuge nicht neu geladen
    const vorher = g.__baurechtMessenGeladen;
    await tool('pruefe_baurecht').handler({ kontext: { zonen: '' } }, c);
    expect(g.__baurechtMessenGeladen).toBe(vorher);
    // neu geladenes Modell gleicher ID: neue Netze
    c.registry.remove('a');
    await laden(c, 'a');
    await tool('pruefe_baurecht').handler({ kontext: { zonen: '', modell: 'netze' } }, c);
    expect(g.__baurechtNetze[0]).not.toBe(ersteNetze);
  });

  it('mit Messgraph: kein messen, kein wasm', async () => {
    process.env.PRUEF_BAURECHT = join(tmp, 'src', 'index.mjs');
    const c = ctx();
    await laden(c, 'a');
    const r = await tool('pruefe_baurecht').handler({ kontext: { zonen: '', messwerte: '' } }, c);
    const k = (globalThis as unknown as { __baurechtKontext: Record<string, unknown> }).__baurechtKontext;
    expect(k.messen).toBeUndefined();
    expect(k.wasm).toBeUndefined();
    const sc = r.structuredContent as { kopf: Record<string, unknown>; kontext: Record<string, unknown> };
    expect(sc.kopf.geo3dSha256).toBeUndefined();
    expect(sc.kontext.messen).toBe('messwerte');
  });

  it('Fehler im Kern: INTERNAL_ERROR', async () => {
    process.env.PRUEF_BAURECHT = join(tmp, 'src', 'index.mjs');
    const c = ctx();
    await laden(c, 'a');
    await expect(tool('pruefe_baurecht').handler({ kontext: { modell: 'fehler' } }, c))
      .rejects.toMatchObject({ code: ToolErrorCode.INTERNAL_ERROR });
  });

  it('neu geladenes Modell gleicher ID zeigt nicht das alte Paket', async () => {
    process.env.PRUEF_BAURECHT = join(tmp, 'src', 'index.mjs');
    const c = ctx();
    await laden(c, 'b');
    await tool('pruefe_baurecht').handler({}, c);
    c.registry.remove('b');
    await laden(c, 'b');
    await expect(Promise.resolve().then(() => tool('pruefpaket_lesen').handler({}, c)))
      .rejects.toMatchObject({ code: ToolErrorCode.INVALID_INPUT });
  });
});
