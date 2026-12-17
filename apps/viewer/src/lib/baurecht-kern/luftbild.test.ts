/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** UMG.5: Luftbild (SWISSIMAGE) auf dem Gelände: Abfrage, Textur, UV aus der LV95-Lage, Schalter; Gelände undurchsichtig und schattiert. */

import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { MeshData } from '@ifc-lite/geometry';
import { feldVon, GELAENDE_FARBE, gelaendeInLv95, ladeLuftbild, luftbildAuf, luftbildFreigeben, luftbildNachDemZeichnen, luftbildSchalten, luftbildZeichnetMit, texturiert, useLuftbild, type Luftbild } from './luftbild';
import { normalenAus, terrainNetz, type Abbildung } from './umgebungAnzeige';

const netz = (en: number[]): MeshData => {
  const m: MeshData = { expressId: 1, positions: new Float32Array(en.length * 1.5), normals: new Float32Array(en.length * 1.5), indices: new Uint32Array([0, 1, 2]), color: [0.5, 0.5, 0.5, 1] };
  gelaendeInLv95(m, Float64Array.from(en));
  return m;
};
const bitmap = { close() {} } as unknown as ImageBitmap;
const BILD: Luftbild = { feld: [2690000, 1230000, 2690100, 1230100], textur: { bitmap, imageWidth: 100, imageHeight: 100 }, textureId: -7, quelle: 'SWISSIMAGE ©', raster: 1 };

const echt = { createImageBitmap: (globalThis as Record<string, unknown>).createImageBitmap, OffscreenCanvas: (globalThis as Record<string, unknown>).OffscreenCanvas };
let gezeichnet = 0;
beforeEach(() => {
  useLuftbild.setState({ an: false, laedt: false, bild: undefined, fehler: undefined });
  gezeichnet = 0;
  luftbildZeichnetMit(() => { gezeichnet++; });
  (globalThis as Record<string, unknown>).createImageBitmap = async () => bitmap;
  (globalThis as Record<string, unknown>).OffscreenCanvas = class { getContext() { return { fillRect() {}, drawImage() {}, fillStyle: '' }; } transferToImageBitmap() { return bitmap; } };
});
afterEach(() => { Object.assign(globalThis, echt); });

describe('Luftbild (UMG.5)', () => {
  it('Feld aller Geländenetze; Netze ohne LV95-Lage zählen nicht', () => {
    const fremd: MeshData = { expressId: 2, positions: new Float32Array(9), normals: new Float32Array(9), indices: new Uint32Array([0, 1, 2]), color: [1, 1, 1, 1] };
    assert.deepEqual(feldVon([netz([2690010, 1230020, 2690050, 1230020, 2690050, 1230080]), fremd]), [2690010, 1230020, 2690050, 1230080]);
    assert.equal(feldVon([fremd]), undefined);
  });

  it('Textur: UV aus der Lage im Bild (unten links 0, oben rechts 1, mit Rand), Farbe weiss, eine Textur-Kennung', () => {
    const t = texturiert(netz([2690000, 1230000, 2690100, 1230000, 2690100, 1230100]), BILD)!;
    const rand = 1 / 102, nahe = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} statt ${b}`);
    [[rand, 1 - rand], [1 - rand, 1 - rand], [1 - rand, rand]].flat().forEach((v, i) => nahe(t.uvs![i], v));
    assert.deepEqual(t.color, [1, 1, 1, 1]);
    assert.equal(t.textureRef!.textureId, -7);
    assert.equal(t.textureBitmap, bitmap);
    assert.equal(texturiert({ ...t }, BILD), undefined);   // eine Kopie ohne gemerkte Lage ist kein Gelände
  });

  it('Schalter aus: die Netze bleiben, wie sie sind, und nichts wird geholt', () => {
    const m = [netz([2690000, 1230000, 2690010, 1230000, 2690010, 1230010])];
    assert.equal(luftbildAuf(m), m);
    assert.equal(useLuftbild.getState().laedt, false);
  });

  it('Schalter an mit Bild: Gelände texturiert, anderes unverändert; ausschalten zeichnet neu', () => {
    useLuftbild.setState({ an: true, bild: BILD });
    const linie: MeshData = { expressId: 3, positions: new Float32Array(9), normals: new Float32Array(9), indices: new Uint32Array([0, 1, 2]), color: [1, 0, 0, 1] };
    const [g, l] = luftbildAuf([netz([2690000, 1230000, 2690010, 1230000, 2690010, 1230010]), linie]);
    assert.ok(g.textureRef && g.uvs);
    assert.equal(l, linie);
    luftbildSchalten(false);
    assert.equal(gezeichnet, 1);
    assert.equal(useLuftbild.getState().an, false);
  });

  it('Abfrage: eine WMS-GetMap SWISSIMAGE in LV95 über das Feld, JPEG, 10 cm, nur geo.admin.ch; Quelle aus @ifc-lite/geodata-ch', async () => {
    const urls: string[] = [];
    const bild = await ladeLuftbild([2690000, 1230000, 2690150, 1230200], [0.5, 0.5, 0.5], async (u) => { urls.push(String(u)); return new Response(new Uint8Array([1]), { headers: { 'content-type': 'image/jpeg' } }); });
    assert.equal(urls.length, 1);
    const q = new URL(urls[0]);
    assert.equal(q.host, 'wms.geo.admin.ch');
    assert.deepEqual(['LAYERS', 'SRS', 'BBOX', 'WIDTH', 'HEIGHT', 'FORMAT'].map((k) => q.searchParams.get(k)),
      ['ch.swisstopo.swissimage', 'EPSG:2056', '2690000,1230000,2690150,1230200', '1500', '2000', 'image/jpeg']);
    assert.deepEqual([bild.feld, bild.raster, bild.textur.imageWidth], [[2690000, 1230000, 2690150, 1230200], 0.1, 1500]);
    assert.match(bild.quelle, /^SWISSIMAGE .*swisstopo/);
  });

  it('grosses Feld: gröberes Raster, höchstens 2048 Pixel je Seite; keine Bildantwort: Fehler mit Grund', async () => {
    let url = '';
    const bild = await ladeLuftbild([2690000, 1230000, 2690500, 1230300], [0.5, 0.5, 0.5], async (u) => { url = String(u); return new Response(new Uint8Array([1]), { headers: { 'content-type': 'image/jpeg' } }); });
    assert.equal(bild.raster, 0.25);
    assert.equal(new URL(url).searchParams.get('WIDTH'), '2000');
    await assert.rejects(ladeLuftbild([2690000, 1230000, 2690010, 1230010], [0, 0, 0], async () => new Response('<ServiceException/>', { headers: { 'content-type': 'text/xml' } })), /WMS ohne Bild \(text\/xml\)/);
  });

  it('Schalter an ohne Bild: lädt einmal, zeichnet danach neu mit Textur', async () => {
    const holen = globalThis.fetch;
    let abrufe = 0;
    globalThis.fetch = (async () => { abrufe++; return new Response(new Uint8Array([1]), { headers: { 'content-type': 'image/jpeg' } }); }) as typeof fetch;
    try {
      useLuftbild.setState({ an: true });
      const m = [netz([2690000, 1230000, 2690010, 1230000, 2690010, 1230010])];
      assert.equal(luftbildAuf(m)[0], m[0]);
      luftbildAuf(m);   // derselbe Lauf: keine zweite Abfrage
      for (let k = 0; k < 50 && !useLuftbild.getState().bild; k++) await new Promise((r) => { setTimeout(r, 10); });
      assert.equal(abrufe, 1);
      assert.equal(gezeichnet, 1);
      assert.ok(luftbildAuf(m)[0].textureRef);
    } finally { globalThis.fetch = holen; }
  });
});

describe('Luftbild freigeben (UMG.7)', () => {
  const zu = { n: 0 };
  const zaehlend = () => ({ close() { zu.n++; } }) as unknown as ImageBitmap;
  const takt = () => new Promise((r) => { setTimeout(r, 5); });
  const bildMit = (feld: Luftbild['feld']): Luftbild => ({ ...BILD, feld, textur: { bitmap: zaehlend(), imageWidth: 10, imageHeight: 10 } });
  beforeEach(() => { zu.n = 0; luftbildFreigeben(); });

  it('ausschalten: erst ohne Bild gezeichnet, dann geschlossen (nicht vorher)', () => {
    let beimZeichnenZu = -1;
    luftbildZeichnetMit(() => { gezeichnet++; beimZeichnenZu = zu.n; });
    useLuftbild.setState({ an: true, bild: bildMit(BILD.feld) });
    luftbildSchalten(false);
    assert.equal(beimZeichnenZu, 0, 'beim Neuzeichnen noch offen');
    assert.equal(useLuftbild.getState().bild, undefined);
    assert.equal(gezeichnet, 1);
    assert.equal(zu.n, 1);
  });

  it('aus und gleich wieder ein, während das Bild lädt: ein Abruf, das Bild wird genommen', async () => {
    const holen = globalThis.fetch;
    let abrufe = 0, antworten: ((r: Response) => void) | undefined;
    globalThis.fetch = (() => { abrufe++; return new Promise<Response>((r) => { antworten = r; }); }) as typeof fetch;
    try {
      const m = [netz([2690000, 1230000, 2690010, 1230000, 2690010, 1230010])];
      luftbildSchalten(true);
      luftbildAuf(m);
      for (let k = 0; k < 200 && !antworten; k++) await takt();
      luftbildSchalten(false);
      luftbildSchalten(true);
      luftbildAuf(m);   // zeichnet das Gelände wieder: kein zweiter Abruf
      await takt();
      antworten!(new Response(new Uint8Array([1]), { headers: { 'content-type': 'image/jpeg' } }));
      for (let k = 0; k < 50 && !useLuftbild.getState().bild; k++) await takt();
      assert.equal(abrufe, 1);
      assert.ok(useLuftbild.getState().bild);
      assert.equal(useLuftbild.getState().laedt, false);
    } finally { globalThis.fetch = holen; }
  });

  it('neues Gelände ausserhalb des Bildes: kein altes Bild darauf, das alte geschlossen, das neue geholt', async () => {
    const holen = globalThis.fetch;
    let abrufe = 0;
    globalThis.fetch = (async () => { abrufe++; return new Response(new Uint8Array([1]), { headers: { 'content-type': 'image/jpeg' } }); }) as typeof fetch;
    try {
      useLuftbild.setState({ an: true, bild: bildMit(BILD.feld) });
      const weit = [netz([2700000, 1230000, 2700010, 1230000, 2700010, 1230010])];
      const [g] = luftbildAuf(weit);
      assert.equal(g.textureRef, undefined);
      assert.equal(useLuftbild.getState().bild, undefined);
      await takt();
      assert.equal(zu.n, 0, 'erst wenn die Netze ohne das alte Bild beim Renderer sind');
      luftbildNachDemZeichnen();
      assert.equal(zu.n, 1);
      for (let k = 0; k < 50 && !useLuftbild.getState().bild; k++) await takt();
      assert.equal(abrufe, 1);
      assert.deepEqual(useLuftbild.getState().bild!.feld.map((x) => Math.round(x)), [2700000, 1230000, 2700010, 1230010]);
    } finally { globalThis.fetch = holen; }
  });

  it('Modell entfernt, während das Bild noch lädt: es kommt nicht mehr an und wird geschlossen', async () => {
    const holen = globalThis.fetch;
    let antworten: ((r: Response) => void) | undefined;
    globalThis.fetch = (() => new Promise<Response>((r) => { antworten = r; })) as typeof fetch;
    (globalThis as Record<string, unknown>).OffscreenCanvas = class { getContext() { return { fillRect() {}, drawImage() {}, fillStyle: '' }; } transferToImageBitmap() { return zaehlend(); } };
    try {
      useLuftbild.setState({ an: true });
      luftbildAuf([netz([2690000, 1230000, 2690010, 1230000, 2690010, 1230010])]);
      for (let k = 0; k < 200 && !antworten; k++) await takt();   // die Abfrage ist unterwegs
      assert.ok(antworten && useLuftbild.getState().laedt);
      luftbildFreigeben();
      antworten(new Response(new Uint8Array([1]), { headers: { 'content-type': 'image/jpeg' } }));
      for (let k = 0; k < 50 && zu.n === 0; k++) await takt();
      assert.equal(useLuftbild.getState().bild, undefined);
      assert.equal(zu.n, 1);
      assert.equal(gezeichnet, 0);
    } finally { globalThis.fetch = holen; }
  });
});

describe('Gelände undurchsichtig und schattiert (UMG.5)', () => {
  it('Normalen je Ecke aus den Dreiecken, nach oben; flach ergibt (0, 1, 0)', () => {
    const schief = normalenAus(new Float32Array([0, 0, 0, 1, 1, 0, 0, 0, 1]), [0, 1, 2]);
    const s = 1 / Math.sqrt(2);
    for (let i = 0; i < 9; i += 3) [-s, s, 0].forEach((v, k) => assert.ok(Math.abs(schief[i + k] - v) < 1e-6));
    assert.deepEqual([...normalenAus(new Float32Array([0, 0, 0, 0, 0, 1, 1, 0, 0]), [0, 1, 2])].slice(0, 3), [0, 1, 0]);
  });

  it('Mess-TIN: undurchsichtig, Normalen aus dem Hang, Lage in LV95 fürs Luftbild', async () => {
    const TIN = 'TIN Z (((2690000 1230000 500, 2690010 1230000 501, 2690010 1229990 502, 2690000 1230000 500)))';
    const ab: Abbildung = async (e, n, h) => ({ x: e - 2690000, y: (h ?? 0) - 500, z: 1230000 - n });
    const m = (await terrainNetz(TIN, ab))!;
    assert.deepEqual(m.color, GELAENDE_FARBE);
    assert.equal(m.color[3], 1);
    assert.ok(m.normals[1] > 0 && m.normals[1] < 1);
    assert.deepEqual(feldVon([m]), [2690000, 1229990, 2690010, 1230000]);
  });
});
