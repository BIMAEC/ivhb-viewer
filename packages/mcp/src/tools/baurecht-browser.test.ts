/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * pruefung TS.V8: pruefe_baurecht und pruefpaket_lesen im Browser-Einstieg. Mit einem Ersatz-Kern (der echte Lauf im Browser
 * steht in test/baurecht-browser): gleiches Schema wie Node, Kontext als Objekt oder gewählte Datei, Antwort im Node-Format,
 * Fehlercodes, kein Netz, und der Einstieg zieht kein Node-Modul nach.
 */

import { createHash } from 'node:crypto';
import { crc32, deflateRawSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { baurechtBrowserTools, browserKontext, DATEI_HOECHSTENS, modellAusBytes, rufeWerkzeug } from '../browser.js';
import { baurechtTools } from './baurecht.js';
import { ToolErrorCode } from '../errors.js';

const IFC = `ISO-10303-21;
HEADER;
FILE_DESCRIPTION((''),'2;1');
FILE_NAME('m','2026',(''),(''),'','','');
FILE_SCHEMA(('IFC4'));
ENDSEC;
DATA;
#1= IFCPROJECT('0YvctVUKr0kugbFTf53O9L',$,'Proj',$,$,$,$,(#20),#30);
#20= IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-5,#21,$);
#21= IFCAXIS2PLACEMENT3D(#22,$,$);
#22= IFCCARTESIANPOINT((0.,0.,0.));
#30= IFCUNITASSIGNMENT((#31));
#31= IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);
ENDSEC;
END-ISO-10303-21;
`;

const PAKET = {
  kopf: { messgraph: 'ts' },
  urteile: [{ mass: 'grenzabstand', fokus: 'urn:a', verletzt: true }, { mass: 'gesamthoehe', fokus: 'urn:b', verletzt: false }],
  r3: [], hinweise: [{ text: 'h' }], zustaende: [{ z: 1 }, { z: 2 }],
  shacl: { conforms: false, meldungen: 1 }, schritte: { fakten: { ms: 1, tripel: 10 } }, offen: [],
};

class Parser { parse(t: string): unknown { if (t.includes('kaputt')) throw new Error('Turtle kaputt'); return []; } }

function umgebung(pruefe = vi.fn(async (_b: Uint8Array, _k: Record<string, unknown>, _w: unknown) => structuredClone(PAKET)), dateien: Record<string, string> = {}) {
  return {
    pruefe,
    tools: baurechtBrowserTools({
      kern: { pruefeImBrowser: pruefe }, werkzeuge: { n3: { Parser } }, ontologie: [{ name: 'ivhb.ttl', turtle: '' }],
      geo3dTtl: 'GEO3D', datei: (n: string) => dateien[n],
    }),
  };
}

async function mitModell() {
  const ctx = browserKontext();
  ctx.registry.add(await modellAusBytes(new TextEncoder().encode(IFC), 'Mein Modell.ifc'));
  return ctx;
}

describe('baurecht im Browser-Einstieg', () => {
  let fetchSpy: ReturnType<typeof vi.fn>;
  beforeEach(() => { fetchSpy = vi.fn(() => { throw new Error('kein Netz'); }); vi.stubGlobal('fetch', fetchSpy); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('has the same tools, descriptions and schemas as the Node server', () => {
    const { tools } = umgebung();
    const s = (l: typeof tools) => l.map((t) => ({ name: t.name, description: t.description, scope: t.scope, inputSchema: t.inputSchema }));
    expect(s(tools)).toEqual(s(baurechtTools));
  });

  it('checks with the kontext from a chosen file and answers like Node, without network', async () => {
    const { tools, pruefe } = umgebung(undefined, { 'k.json': JSON.stringify({ terrain: 'TIN Z EMPTY', zonen: 'ok', geodienste: { parzelle: ['POLYGON EMPTY'] } }) });
    const ctx = await mitModell();
    const r = await rufeWerkzeug(tools, 'pruefe_baurecht', { kontext_pfad: 'k.json' }, ctx);
    expect(r.isError).toBeFalsy();
    const [bytes, kontext] = pruefe.mock.calls[0];
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(new TextDecoder().decode(bytes)).toBe(IFC);
    expect(kontext).toMatchObject({ modell: 'Mein Modell', terrain: 'TIN Z EMPTY', zonen: 'ok', geodienste: { parzelle: [{ wkt: 'POLYGON EMPTY' }] }, geo3dTtl: 'GEO3D' });
    expect(r.structuredContent).toMatchObject({
      urteile: 2, verletzt: 1, r3: 0, hinweise: 1, zustaende: 2, offen: [],
      kopf: { model_id: 'mein_modell', modell: 'Mein Modell.ifc', geo3dSha256: createHash('sha256').update('GEO3D').digest('hex') },
      kontext: { terrain: true, geodienste: { parzelle: 1 }, zonen: 2, messwerte: 0, messen: 'ts', ungenutzt_bis_messen: false },
    });
    expect(r.content[0]).toMatchObject({ type: 'text' });
    expect((r.content[0] as { text: string }).text).toMatch(/^Baurecht 'Mein Modell.ifc': 2 Urteile \(1 verletzt\), R3 0, Hinweise 1, Fakten 10 Tripel, Messgraph ts, offen: -, /);
    const l = await rufeWerkzeug(tools, 'pruefpaket_lesen', { nur_verletzt: true }, ctx);
    expect(l.structuredContent).toMatchObject({ art: 'urteile', total: 1, eintraege: [{ mass: 'grenzabstand' }] });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('takes the kontext as object; with messwerte the kernel does not measure (messen: messwerte)', async () => {
    const { tools } = umgebung();
    const ctx = await mitModell();
    const r = await rufeWerkzeug(tools, 'pruefe_baurecht', { kontext: { messwerte: 'ok' } }, ctx);
    expect(r.structuredContent).toMatchObject({ kontext: { messen: 'messwerte', terrain: false } });
    expect((r.structuredContent as { kopf: Record<string, unknown> }).kopf.geo3dSha256).toBeUndefined();
  });

  it('reports input errors with the Node codes', async () => {
    const ctx = await mitModell();
    const code = async (args: Record<string, unknown>, u = umgebung()) =>
      ((await rufeWerkzeug(u.tools, 'pruefe_baurecht', args, ctx)).structuredContent as { code: string }).code;
    expect(await code({ kontext_pfad: 'fehlt.json' })).toBe(ToolErrorCode.INVALID_INPUT);
    expect(await code({ kontext_pfad: 'k.json' }, umgebung(undefined, { 'k.json': '{kein json' }))).toBe(ToolErrorCode.INVALID_INPUT);
    expect(await code({ kontext: { zonen: 'kaputt' } })).toBe(ToolErrorCode.INVALID_INPUT);
    expect(await code({ kontext: { geodienste: { fremd: [] } } })).toBe(ToolErrorCode.INVALID_INPUT);
    expect(await code({}, umgebung(vi.fn(async () => { throw new Error('keine ivhb:Bauzone'); })))).toBe(ToolErrorCode.INVALID_INPUT);
    expect(await code({}, umgebung(vi.fn(async () => { throw new Error('anders'); })))).toBe(ToolErrorCode.INTERNAL_ERROR);
    expect(await code({ model_id: 'nicht_da' })).toBe(ToolErrorCode.MODEL_NOT_FOUND);
  });

  it('limits chosen files and kontext objects to DATEI_HOECHSTENS like Node', async () => {
    const ctx = await mitModell();
    const gross = 'a'.repeat(DATEI_HOECHSTENS + 1);
    const ruf = async (args: Record<string, unknown>, u: ReturnType<typeof umgebung>) =>
      (await rufeWerkzeug(u.tools, 'pruefe_baurecht', args, ctx)).structuredContent as { code?: string; message?: string };
    const u1 = umgebung(undefined, { 'k.json': `"${gross}"`, 'm.ttl': gross });
    expect(await ruf({ kontext_pfad: 'k.json' }, u1)).toMatchObject({ code: ToolErrorCode.INVALID_INPUT, message: expect.stringMatching(/^kontext_pfad: Datei zu gross/) });
    expect(await ruf({ messwerte_pfad: 'm.ttl' }, u1)).toMatchObject({ code: ToolErrorCode.INVALID_INPUT, message: expect.stringMatching(/^messwerte_pfad: Datei zu gross/) });
    const u2 = umgebung();
    expect(await ruf({ kontext: { messwerte: gross } }, u2)).toMatchObject({ code: ToolErrorCode.INVALID_INPUT, message: expect.stringMatching(/^kontext: Datei zu gross/) });
    expect(u2.pruefe).not.toHaveBeenCalled();
    // knapp unter der Grenze geht (Mehrbyte-Zeichen zählen als UTF-8-Bytes)
    const u3 = umgebung();
    expect((await ruf({ kontext: { messwerte: 'ä'.repeat(DATEI_HOECHSTENS / 2 - 100) } }, u3)).code).toBeUndefined();
    expect((await ruf({ kontext: { messwerte: 'ä'.repeat(DATEI_HOECHSTENS / 2) } }, u3)).code).toBe(ToolErrorCode.INVALID_INPUT);
  });

  it('modellAusBytes limits the IFC before and after unzipping, and rejects zip bombs by their directory', async () => {
    const ifc = new TextEncoder().encode(IFC);
    await expect(modellAusBytes(ifc, 'a.ifc', undefined, ifc.byteLength - 1)).rejects.toMatchObject({ code: ToolErrorCode.INVALID_INPUT });
    expect((await modellAusBytes(ifc, 'a.ifc', undefined, ifc.byteLength)).id).toBe('a');
    const zip = zipMit('m.ifc', IFC);
    expect(zip.byteLength).toBeLessThan(ifc.byteLength);
    expect((await modellAusBytes(zip, 'm.ifczip', undefined, ifc.byteLength)).store.entityCount).toBeGreaterThan(0);
    // klein gepackt, entpackt über der Grenze: Abbruch vor dem Entpacken, laut zentralem Verzeichnis
    await expect(modellAusBytes(zip, 'm.ifczip', undefined, zip.byteLength + 1)).rejects.toMatchObject({
      code: ToolErrorCode.INVALID_INPUT, message: expect.stringMatching(/laut ZIP-Verzeichnis/) });
    // Verzeichnis gibt zu wenig an: die echte entpackte Grösse wird danach geprüft
    const gelogen = verzeichnisGroesse(zip, 10);
    await expect(modellAusBytes(gelogen, 'm.ifczip', undefined, zip.byteLength + 1)).rejects.toThrow();
    // ZIP64-Marke: gilt als zu gross
    await expect(modellAusBytes(verzeichnisGroesse(zip, 0xffffffff), 'm.ifczip')).rejects.toMatchObject({ code: ToolErrorCode.INVALID_INPUT });
  });

  it('pruefpaket_lesen without a check says so', async () => {
    const { tools } = umgebung();
    const r = await rufeWerkzeug(tools, 'pruefpaket_lesen', {}, await mitModell());
    expect(r.isError).toBe(true);
    expect((r.structuredContent as { code: string }).code).toBe(ToolErrorCode.INVALID_INPUT);
  });
});


/** Ein ZIP mit einem DEFLATE-Eintrag (ohne jszip, das hier keine Abhängigkeit ist). */
function zipMit(name: string, text: string): Uint8Array {
  const roh = new TextEncoder().encode(text), daten = deflateRawSync(roh), n = new TextEncoder().encode(name), crc = crc32(roh);
  const lokal = new Uint8Array(30 + n.length), zentral = new Uint8Array(46 + n.length), ende = new Uint8Array(22);
  const lv = new DataView(lokal.buffer), zv = new DataView(zentral.buffer), ev = new DataView(ende.buffer);
  lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(8, 8, true); lv.setUint32(14, crc, true);
  lv.setUint32(18, daten.length, true); lv.setUint32(22, roh.length, true); lv.setUint16(26, n.length, true); lokal.set(n, 30);
  zv.setUint32(0, 0x02014b50, true); zv.setUint16(4, 20, true); zv.setUint16(6, 20, true); zv.setUint16(10, 8, true);
  zv.setUint32(16, crc, true); zv.setUint32(20, daten.length, true); zv.setUint32(24, roh.length, true); zv.setUint16(28, n.length, true);
  zentral.set(n, 46);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, 1, true); ev.setUint16(10, 1, true); ev.setUint32(12, zentral.length, true);
  ev.setUint32(16, lokal.length + daten.length, true);
  const z = new Uint8Array(lokal.length + daten.length + zentral.length + ende.length);
  z.set(lokal, 0); z.set(daten, lokal.length); z.set(zentral, lokal.length + daten.length); z.set(ende, lokal.length + daten.length + zentral.length);
  return z;
}

/** Kopie des ZIP mit anderer angegebener entpackter Grösse im zentralen Verzeichnis. */
function verzeichnisGroesse(zip: Uint8Array, groesse: number): Uint8Array {
  const z = zip.slice(), v = new DataView(z.buffer);
  const start = v.getUint32(z.length - 22 + 16, true);
  v.setUint32(start + 24, groesse, true);
  return z;
}

describe('browser.ts imports', () => {
  it('pulls in no node: module and none of the Node-only files', () => {
    const NUR_NODE = ['loader.ts', 'viewer-manager.ts', 'safe-path.ts', 'transport/stdio.ts', 'transport/http.ts', 'tools/baurecht.ts'];
    const src = resolve(dirname(fileURLToPath(import.meta.url)), '..');
    const gesehen = new Set<string>(), fremd: string[] = [];
    const besuche = (datei: string): void => {
      if (gesehen.has(datei)) return;
      gesehen.add(datei);
      const text = readFileSync(join(src, datei), 'utf8');
      // import type / export type fallen beim Übersetzen weg
      for (const m of text.matchAll(/^(?:import|export)\s(?!type\s)[^'"]*?from\s+'([^']+)'/gm)) {
        const ziel = m[1];
        if (ziel.startsWith('node:')) fremd.push(`${datei} -> ${ziel}`);
        if (!ziel.startsWith('.')) continue;
        const rel = join(dirname(datei), ziel).replace(/\\/g, '/').replace(/\.js$/, '.ts');
        if (NUR_NODE.includes(rel)) fremd.push(`${datei} -> ${rel}`);
        besuche(rel);
      }
    };
    besuche('browser.ts');
    expect(fremd).toEqual([]);
    expect(gesehen.has('tools/baurecht-browser.ts')).toBe(true);
  });
});
