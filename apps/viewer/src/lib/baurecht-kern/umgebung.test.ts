/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * TS.V4: Geodienste wie kontext_py (umgebung.ts) mit einem WFS-Stub, ohne Netz: Kasten, Ebenen, Richtung der Linien,
 * Strassengebiet ab 50 %, Ringe wie messwerte_sparql.py, avGebaeude aus den Nachbarn des Laufs, Fehler je Ebene.
 */

import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { anteilStrasse, EBENEN, innererPunkt, umgebungHolen, wfsAbfrage, type Ebene, type WfsFeature } from './umgebung';

const C = '<http://www.opengis.net/def/crs/EPSG/0/2056> ';
type R = Array<[number, number]>;
const quadrat = (x: number, y: number, a: number): R => [[x, y], [x + a, y], [x + a, y + a], [x, y + a], [x, y]];
const flaeche = (ring: R, properties: Record<string, unknown>): WfsFeature => ({ geometry: { type: 'Polygon', coordinates: [ring] }, properties });
const linie = (pts: number[][], properties: Record<string, unknown>): WfsFeature => ({ geometry: { type: 'LineString', coordinates: pts }, properties });

let netz = 0;
const echtesFetch = globalThis.fetch;
beforeEach(() => { netz = 0; globalThis.fetch = (async () => { netz++; throw new Error('kein Netz im Test'); }) as typeof fetch; });
afterEach(() => { globalThis.fetch = echtesFetch; });

const parzelle = quadrat(0, 0, 10);
const daten: Partial<Record<Ebene, WfsFeature[] | Error>> = {
  liegenschaften: [
    flaeche(parzelle, { egris_egrid: 'E0' }),
    flaeche(quadrat(20, 0, 10), { egris_egrid: 'E2' }),          // ganz Strasse: Strassengebiet
    flaeche(quadrat(0, 20, 10), { egris_egrid: 'E3' }),          // 40 % Strasse: nicht
  ],
  bodenbedeckung: [
    flaeche([[19, -1], [31, -1], [31, 11], [19, 11], [19, -1]], { art: 'Strasse, Weg', artzh: 'Strasse, Weg' }),
    flaeche([[-1, 20], [4, 20], [4, 31], [-1, 31], [-1, 20]], { art: 'Trottoir', artzh: 'Trottoir' }),
    flaeche(quadrat(-1, -1, 12), { art: 'Strasse, Weg', artzh: 'Strasse, Weg' }),   // über der eigenen: zählt nicht
    flaeche(quadrat(40, 40, 2), { art: 'Gartenanlage', artzh: null }),
  ],
  strassenachsen: [
    linie([[25, -5], [25, 15]], { art_txt: 'Strasse', text: 'Gutrainstrasse' }),
    linie([[25, 5], [26, 5]], { art_txt: 'Strasse', text: 'Gutrainstrasse' }),
    linie([[100, 100], [110, 100]], { art_txt: 'Weg', text: 'Fernweg' }),
  ],
  verkehrsbaulinien: [
    linie([[0, 12, 480], [10, 12, 480]], { typ_txt: 'Baulinie.Verkehr', wirksamkeit: 'rechts' }),
    linie([[0, 14], [10, 14]], { typ_txt: 'Baulinie.Verkehr', wirksamkeit: 'links' }),
    linie([[0, 16], [10, 16]], { typ_txt: 'Baulinie.Verkehr', wirksamkeit: 'beidseitig' }),
    linie([[0, 18], [10, 18]], { typ_txt: 'Baulinie.Wald', wirksamkeit: 'links' }),
    { geometry: { type: 'MultiLineString', coordinates: [[[1, 1], [2, 2]], [[3, 3]]] }, properties: { typ_txt: 'Baulinie.Verkehr', wirksamkeit: 'links' } },
  ],
  waldabstandslinien: [],
  gewaesserabstandslinien: new Error('HTTP 503'),
  waldgrenzen: [linie([[5, 50, 400], [6, 51, 401]], {})],
};

function stub(d = daten) {
  const aufrufe: Array<[Ebene, readonly number[]]> = [];
  const wfs = async (e: Ebene, k: readonly [number, number, number, number]) => {
    aufrufe.push([e, k]);
    const x = d[e];
    if (x instanceof Error) throw x;
    return x ?? [];
  };
  return { aufrufe, wfs };
}

describe('umgebungHolen (wie kontext_py)', () => {
  it('Kasten: eigene Liegenschaft ± 60 m, alle sieben Ebenen nacheinander, kein Netz', async () => {
    const { aufrufe, wfs } = stub();
    const u = await umgebungHolen(parzelle, [], wfs);
    assert.equal(netz, 0);
    assert.deepEqual(aufrufe[0], ['liegenschaften', [0, 0, 10, 10]]);
    assert.deepEqual(u.kasten, [-60, -60, 70, 70]);
    // API.1: die Gewässerabstandslinien (HTTP 503 im Stub) werden einmal wiederholt
    assert.deepEqual(aufrufe.slice(1).map((a) => a[0]), Object.keys(EBENEN).flatMap((e) => (e === 'gewaesserabstandslinien' ? [e, e] : [e])));
    assert.equal(u.leer?.gewaesserabstandslinien, 'nicht prüfbar (Quelle Gewässerabstandslinien, maps.zh.ch, nicht erreichbar: HTTP 503)');
    assert.ok(aufrufe.slice(1).every((a) => a[1].join() === '-60,-60,70,70'));
  });

  it('Strassengebiet: nicht die eigene, ab 50 % Strasse/Trottoir, Strassennamen der Achsen in der Liegenschaft', async () => {
    const { geodienste: g } = await umgebungHolen(parzelle, [], stub().wfs);
    assert.deepEqual(g.strassengebiet, [{
      wkt: `${C}MULTIPOLYGON (((20 0, 30 0, 30 10, 20 10, 20 0, 20 0)))`,
      merkmale: { strassenname: 'Strasse: Gutrainstrasse', egrid: 'E2' },   // GEO.1: EGRID der Liegenschaft (feste Kennung urn:egrid:)
    }]);
  });

  it('Bodenflächen: Text «art artzh», Ring mit angehängtem ersten Punkt (messwerte_sparql.py), Quelle', async () => {
    const { geodienste: g } = await umgebungHolen(parzelle, [], stub().wfs);
    assert.equal(g.bodenflaechen?.length, 4);
    assert.equal(g.bodenflaechen?.[0].merkmale?.bodenArt, 'Strasse, Weg Strasse, Weg');
    assert.equal(g.bodenflaechen?.[3].merkmale?.bodenArt, 'Gartenanlage');
    assert.equal(g.bodenflaechen?.[3].wkt, `${C}MULTIPOLYGON (((40 40, 42 40, 42 42, 40 42, 40 40, 40 40)))`);
    assert.equal(g.bodenflaechen?.[0].merkmale?.quelle, 'AV-Bodenbedeckung (WFS GIS-ZH, Bestand)');
  });

  it('Verkehrsbaulinien: nur «Baulinie.Verkehr» links/rechts, «rechts» umgedreht, 2D, jeder Teil mit 2 Punkten', async () => {
    const { geodienste: g } = await umgebungHolen(parzelle, [], stub().wfs);
    assert.deepEqual(g.verkehrsbaulinien?.map((l) => l.wkt), [
      `${C}LINESTRING (10 12, 0 12)`, `${C}LINESTRING (0 14, 10 14)`, `${C}LINESTRING (1 1, 2 2)`,
    ]);
    assert.deepEqual(g.verkehrsbaulinien?.[0].merkmale, { quelle: 'WFS GIS-ZH' });
  });

  it('Wald und Gewässer: leere Ebene → ohne…linie; Fehler einer Ebene → gemeldet, Schlüssel und Flag fehlen; Waldgrenze 2D', async () => {
    const u = await umgebungHolen(parzelle, [], stub().wfs);
    assert.deepEqual(u.geodienste.waldabstandslinien, []);
    assert.equal(u.ohneWaldabstandslinie, true);
    assert.equal(u.geodienste.gewaesserabstandslinien, undefined);
    assert.equal(u.ohneGewaesserabstandslinie, undefined);
    assert.match(u.fehler.join('|'), /gewaesserabstandslinien: Error: HTTP 503/);
    assert.deepEqual(u.geodienste.waldgrenzen, [{ wkt: `${C}LINESTRING (5 50, 6 51)` }]);
  });

  it('avGebaeude aus den Nachbarn des Laufs: Ring geschlossen, label nur mit Bezeichnung, weniger als 3 Punkte weg', async () => {
    const { geodienste: g } = await umgebungHolen(parzelle, [
      { bezeichnung: 'Gebäude Wohnen', umriss: [[12, 0], [14, 0], [14, 2]] },
      { bezeichnung: '', umriss: [[15, 0], [16, 0], [16, 1], [15, 0]] },
      { bezeichnung: 'Strich', umriss: [[1, 1], [2, 2]] },
    ], stub().wfs);
    assert.deepEqual(g.avGebaeude, [
      { wkt: `${C}POLYGON ((12 0, 14 0, 14 2, 12 0))`, merkmale: { label: 'Gebäude Wohnen' } },
      { wkt: `${C}POLYGON ((15 0, 16 0, 16 1, 15 0))` },
    ]);
    assert.equal(g.parzelle?.[0].wkt, `${C}POLYGON ((0 0, 10 0, 10 10, 0 10, 0 0))`);
  });

  it('ohne Nachbarn: kein avGebaeude und keine Meldung (K1b: der Kern fragt mit den Umrissen); ohne eigene Liegenschaft: nur Parzelle, gemeldet', async () => {
    const u = await umgebungHolen(parzelle, undefined, stub().wfs);
    assert.equal(u.geodienste.avGebaeude, undefined);
    assert.ok(!u.fehler.some((f) => /avGebaeude/.test(f)), u.fehler.join('|'));
    const { aufrufe, wfs } = stub({ liegenschaften: [flaeche(quadrat(50, 50, 5), { egris_egrid: 'X' })] });
    const v = await umgebungHolen(parzelle, [], wfs);
    assert.equal(aufrufe.length, 1);
    assert.deepEqual(Object.keys(v.geodienste), ['parzelle', 'avGebaeude']);
    assert.match(v.fehler.join('|'), /keine Liegenschaft enthält die Parzelle/);
  });

  it('L-förmige Parzelle: der Mittelwert der Ecken liegt ausserhalb, innererPunkt findet die eigene Liegenschaft', async () => {
    const L: R = [[0, 0], [10, 0], [10, 1], [1, 1], [1, 10], [0, 10], [0, 0]];
    const p = innererPunkt(L);
    assert.ok(p[0] > 0 && p[0] < 1 && p[1] > 1 && p[1] < 10, `innen: ${p}`);
    const { aufrufe, wfs } = stub({ ...daten, liegenschaften: [flaeche(quadrat(2, 2, 5), { egris_egrid: 'X' }), flaeche(L, { egris_egrid: 'L' })] });
    const u = await umgebungHolen(L, [], wfs);
    assert.deepEqual(u.kasten, [-60, -60, 70, 70]);
    assert.equal(aufrufe.length, 1 + Object.keys(EBENEN).length + 1);   // API.1: + Wiederholung der Gewässerabstandslinien (HTTP 503)
  });

  it('Liegenschaften ohne EGRID: nur die eigene fällt weg (gleiche Geometrie), nicht alle', async () => {
    const ohne = (daten.liegenschaften as WfsFeature[]).map((f) => ({ ...f, properties: {} }));
    const { geodienste: g } = await umgebungHolen(parzelle, [], stub({ ...daten, liegenschaften: ohne }).wfs);
    assert.equal(g.strassengebiet?.length, 1);
  });

  it('Gewässerabstandslinien: rechtsstatus null zählt nicht (wie Python), fehlend zählt', async () => {
    const gl = [linie([[0, 1], [1, 1]], { wirksamkeit: 'links', rechtsstatus: null }), linie([[0, 2], [1, 2]], { wirksamkeit: 'links' })];
    const { geodienste: g } = await umgebungHolen(parzelle, [], stub({ ...daten, gewaesserabstandslinien: gl }).wfs);
    assert.deepEqual(g.gewaesserabstandslinien?.map((x) => x.wkt), [`${C}LINESTRING (0 2, 1 2)`]);
  });

  it('anteilStrasse: Rasterpunkte 0.5 m, auf 3 Stellen; ohne Punkt null', () => {
    assert.equal(anteilStrasse([[quadrat(0, 0, 10)]], [[quadrat(0, 0, 5).map(([x, y]) => [x * 2, y] as [number, number])]]), 0.5);
    assert.equal(anteilStrasse([[[[0, 0], [0.1, 0], [0.1, 0.1], [0, 0]]]], []), null);
  });

  it('wfsAbfrage: nur maps.zh.ch OGDZHWFS, GetFeature mit Ebene und Kasten in LV95', async () => {
    let url = '';
    globalThis.fetch = (async (u: string) => { url = u; return new Response(JSON.stringify({ features: [] })); }) as unknown as typeof fetch;
    assert.deepEqual(await wfsAbfrage('verkehrsbaulinien', [1, 2, 3, 4]), []);
    const p = new URL(url);
    assert.equal(p.origin + p.pathname, 'https://maps.zh.ch/wfs/OGDZHWFS');
    assert.equal(p.searchParams.get('TYPENAMES'), 'ms:ogd-0158_arv_basis_abstandslinie_baulinie_l');
    assert.equal(p.searchParams.get('BBOX'), '1,2,3,4,urn:ogc:def:crs:EPSG::2056');
    globalThis.fetch = (async () => new Response('x', { status: 503 })) as unknown as typeof fetch;
    await assert.rejects(wfsAbfrage('bodenbedeckung', [1, 2, 3, 4]), /HTTP 503/);
  });
});
