/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * UMG.1 (D63): nach der Prüfung (kernAufLauf, Stub-Worker statt Kern, kein Netz) sind Gelände, Parzellengrenzen (eigene, Nachbarn) und
 * Nachbargebäude gesetzt; fehlt etwas, fehlt nur diese Zeichnung, mit Grund; vor jedem Lauf ist alles leer.
 */

import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { useViewerStore } from '@/store';
import { kernAufLauf } from '@/components/viewer/KernPruefung';
import { selectPickedGlobalId, toggleGlobalIdInSelection } from '@/components/viewer/viewport-selection';
import { TERRAIN_OVERLAY_EXPRESS_ID } from '@/lib/geo/terrain-mesh';
import { useKernLauf } from './paket';
import type { Vorlauf } from './einKlick';
import { umgebung3dLeeren, umgebung3dSetzen, useUmgebung3d } from './overlay3d';
import { ausserhalbRechteck, baender, gelaende, imRing, ohneDoppelte, ohneKanten, projiziere, ringLinien, terrainNetz, umgebungLeeren, umgebungNachladen, UMGEBUNG_HEBEN_M, zeichneUmgebung, type Abbildung, type UmgebungDaten } from './umgebungAnzeige';
import { useUmgebungLegende } from './umgebungLegende';
import type { GeladeneUmgebung } from './umgebungLtplus';
import { ontologieAusDateien } from '@/lib/rdf/ontologieAusDateien.testhilfe';

await ontologieAusDateien();

const TIN = 'TIN Z (((2690000 1230000 500, 2690010 1230000 501, 2690010 1229990 502, 2690000 1230000 500)), '
  + '((2690000 1230000 500, 2690010 1229990 502, 2690000 1229990 503, 2690000 1230000 500)))';
const RING: Array<[number, number]> = [[2690000, 1230000], [2690020, 1230000], [2690020, 1230020], [2690000, 1230020]];
const NACHBAR: Array<[number, number]> = RING.map(([e, n]) => [e + 20, n]);
const wkt = (r: ReadonlyArray<readonly [number, number]>) => `<http://www.opengis.net/def/crs/EPSG/0/2056> POLYGON ((${[...r, r[0]].map((p) => p.join(' ')).join(', ')}))`;
const HAUS: Array<[number, number]> = [[2690005, 1230005], [2690010, 1230005], [2690010, 1230010], [2690005, 1230010]];
const NACHBARHAUS: Array<[number, number]> = [[2690025, 1230005], [2690030, 1230005], [2690030, 1230010], [2690025, 1230010]];

type Nachricht = { type: string; id: number; kontext?: { mitTerrain?: boolean; mitNachbarn?: boolean } };
let waehrend: unknown;
let prueffehler = false;

/** Der Worker fragt wie der Kern zuerst die Nachbarn, dann das Terrain, und antwortet mit einem leeren Paket. */
class StubWorker {
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: unknown = null;
  onmessageerror: unknown = null;
  auftrag = 0;
  mitTerrain = false;
  sende(data: unknown) { setTimeout(() => this.onmessage?.({ data }), 0); }
  ende() {
    this.sende(prueffehler ? { type: 'fehler', id: this.auftrag, fehler: 'Kern: Testfehler' }
      : { type: 'ergebnis', id: this.auftrag, paket: { kopf: {}, urteile: [], r3: [], hinweise: [], zustaende: [], schritte: {}, offen: [] }, zeiten: { laden_ms: 1, pruefe_ms: 1 } });
  }
  terrain() { if (this.mitTerrain) this.sende({ type: 'terrain', id: 2, auftrag: this.auftrag, umrisse: [wkt(HAUS)] }); else this.ende(); }
  postMessage(m: Nachricht) {
    if (m.type === 'pruefe') {
      waehrend = anzeige();
      this.auftrag = m.id;
      this.mitTerrain = !!m.kontext?.mitTerrain;
      if (m.kontext?.mitNachbarn) this.sende({ type: 'nachbarn', id: 1, auftrag: m.id, umrisse: [wkt(HAUS)] }); else this.terrain();
    } else if (m.type === 'nachbarn') this.terrain();
    else this.ende();
  }
  terminate() {}
}

const anzeige = () => {
  const s = useUmgebung3d.getState();
  return { eigene: s.eigene?.length ?? null, nachbarn: s.nachbarn?.length ?? null, terrain: s.gelaende?.indices.length ?? null };
};
const ALT = { eigene: 3, nachbarn: 3, terrain: 3 };   // Rest des Laufs davor
/** Koordinaten je Strecke (zwei Punkte zu drei Zahlen) */
const ZAHLEN = 6;

const KONTEXT_DATEI = (k: Record<string, unknown>) => ({ ausDatei: false, kontextDatei: { name: 'k.json', text: JSON.stringify({ modell: 'm', zonen: '', ...k }) } });
const VORLAUF: Vorlauf = {
  kontext: { zone: { gemeinde: 'Bassersdorf', code: 'W2L 1.5' }, katasterFlaeche: '400.00', ring: RING },
  parzelle: 'Parzelle 1', hinweise: [], nachbarParzellen: [NACHBAR],
};

const echt = { Worker: (globalThis as { Worker?: unknown }).Worker, fetch: globalThis.fetch };
let abrufe: string[] = [];
let mitGebaeude = true;

beforeEach(() => {
  (globalThis as { Worker?: unknown }).Worker = StubWorker;
  abrufe = [];
  mitGebaeude = true;
  prueffehler = false;
  globalThis.fetch = (async (u: string | URL | Request) => {
    const url = String(u);
    abrufe.push(url);
    if (!/maps\.zh\.ch/.test(url) || !mitGebaeude) throw new Error('kein Netz im Test');
    const features = /arv_basis_avzh_boden/i.test(url) ? [HAUS, NACHBARHAUS].map((r) => ({ type: 'Feature', properties: { art: 'Gebaeude', artzh: 'Gebäude' }, geometry: { type: 'Polygon', coordinates: [[...r, r[0]]] } })) : [];
    return new Response(JSON.stringify({ type: 'FeatureCollection', features }), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  const modell = {
    id: 'm1', name: 'test.ifc', loadedAt: 1,
    ifcDataStore: { source: new Uint8Array([1]), getEntitiesByType: () => [] },
    geometryResult: { meshes: [{ expressId: 1, ifcType: 'IfcWall', positions: new Float32Array(9), indices: new Uint32Array([0, 1, 2]), normals: new Float32Array(9), color: [1, 1, 1, 1] }], coordinateInfo: undefined },
  };
  useViewerStore.setState({
    models: new Map([['m1', modell]]) as never, activeModelId: 'm1',
    georefMutations: new Map([['m1', { projectedCRS: { name: 'EPSG:2056' }, mapConversion: { eastings: 2690000, northings: 1230000, orthogonalHeight: 500 } }]]) as never,
    cameraCallbacks: {} as never,
  });
  umgebung3dSetzen({ eigene: new Float32Array(3), nachbarn: new Float32Array(3), gelaende: { indices: new Uint32Array(3) } as never, weitere: null });
  useKernLauf.setState({ lauf: undefined });
});
afterEach(() => { (globalThis as { Worker?: unknown }).Worker = echt.Worker; globalThis.fetch = echt.fetch; });

const anzeigeHinweise = () => useKernLauf.getState().lauf!.hinweise.filter((h) => h.startsWith('Anzeige'));

describe('Umgebung nach der Prüfung (UMG.1)', () => {
  it('Kontext-Datei: Gelände, eigene Parzelle und Nachbargebäude gesetzt; ohne Nachbarparzellen mit Grund', async () => {
    assert.deepEqual(anzeige(), ALT);
    await kernAufLauf('A', undefined, 0, [], KONTEXT_DATEI({ terrain: TIN, geodienste: { parzelle: [{ wkt: wkt(RING) }], avGebaeude: [{ wkt: wkt(NACHBARHAUS) }] } }));
    assert.deepEqual(waehrend, { eigene: null, nachbarn: null, terrain: null });
    const a = anzeige();
    assert.equal(a.terrain, 6);
    assert.equal(a.eigene, 5 * ZAHLEN);   // UMG.3: eine Kante halb auf dem TIN, also zwei Stücke
    assert.equal(a.nachbarn, 4 * ZAHLEN); // UMG.4: nur der Grundriss
    assert.ok(anzeigeHinweise().some((h) => h.startsWith('Anzeige ohne Nachbarparzellen')));
    assert.ok(anzeigeHinweise().some((h) => h.includes('eigene Parzelle 10.0 von 80.0 m')), anzeigeHinweise().join('\n'));
    assert.ok(anzeigeHinweise().some((h) => h.startsWith('Anzeige: 1 von 1 Grundrissen liegen überwiegend ausserhalb des Geländes, dort flach auf ±0.00')), anzeigeHinweise().join('\n'));
    assert.ok(anzeigeHinweise().some((h) => h.startsWith('Anzeige: Nachbargebäude nur als Grundriss auf dem Gelände (die Vermessung kennt keine Höhen')));
    assert.ok(!anzeigeHinweise().some((h) => /angenommen/.test(h)));
    assert.equal(abrufe.length, 0);
  });

  it('Ein Klick: Parzelle und Nachbarparzellen aus dem Vorlauf, Nachbargebäude aus der Antwort an den Kern', async () => {
    await kernAufLauf('A', VORLAUF, 0, []);
    const a = anzeige();
    assert.equal(a.eigene, 4 * ZAHLEN);
    assert.equal(a.nachbarn, 3 * ZAHLEN + 4 * ZAHLEN);   // eine Nachbarparzelle ohne die gemeinsame Kante, ein Grundriss (das eigene Haus zählt nicht)
    // terrainStac hat im Test kein Netz: nur das Gelände fehlt, mit Grund
    assert.equal(a.terrain, null);
    assert.ok(anzeigeHinweise().includes('Anzeige: Linien flach auf ±0.00, nicht auf dem Gelände'));
    const hoehen = useUmgebung3d.getState().eigene!.filter((_, i) => i % 3 === 1);
    assert.equal(new Set(hoehen).size, 1);   // UMG.3: ohne TIN flach wie bisher
    assert.deepEqual(anzeigeHinweise().filter((h) => h.startsWith('Anzeige ohne')), ['Anzeige ohne Gelände: der Kern hat kein Terrain bekommen']);
  });

  it('Geodienste ohne Antwort: nur die Nachbargebäude fehlen', async () => {
    mitGebaeude = false;
    await kernAufLauf('A', VORLAUF, 0, []);
    assert.equal(anzeige().nachbarn, 3 * ZAHLEN);
    assert.ok(anzeigeHinweise().some((h) => h.startsWith('Anzeige ohne Nachbargebäude')));
  });

  it('UMG.4: Modellgelände (IfcSite) über dem Nachbarhaus: der Grundriss liegt im Bild darauf, kein Körper in die Höhe', async () => {
    const m = useViewerStore.getState().models.get('m1')!;
    m.geometryResult!.meshes.push({ expressId: 2, ifcType: 'IfcSite', positions: new Float32Array([-500, 3, -500, 500, 3, -500, 0, 3, 900]), indices: new Uint32Array([0, 1, 2]), normals: new Float32Array(9), color: [1, 1, 1, 1] });
    await kernAufLauf('A', undefined, 0, [], KONTEXT_DATEI({ terrain: TIN, geodienste: { parzelle: [{ wkt: wkt(RING) }], avGebaeude: [{ wkt: wkt(NACHBARHAUS) }] } }));
    const y = [...useUmgebung3d.getState().nachbarn!].filter((_, i) => i % 3 === 1).map((v) => Math.round(v * 100) / 100);
    assert.deepEqual([...new Set(y)], [3.05]);
    assert.ok(anzeigeHinweise().some((h) => /Linien auf dem TIN bis 3\.05 m höher gezeichnet/.test(h)), anzeigeHinweise().join('\n'));
  });

  it('ohne Georeferenz: nichts gezeichnet, Grund, das Ergebnis steht trotzdem', async () => {
    useViewerStore.setState({ georefMutations: new Map() as never });
    await kernAufLauf('A', undefined, 0, [], KONTEXT_DATEI({ terrain: TIN }));
    assert.deepEqual(anzeige(), { eigene: null, nachbarn: null, terrain: null });
    assert.deepEqual(anzeigeHinweise(), ['Anzeige ohne Umgebung: das Modell hat keine Georeferenz']);
  });

  it('Fehler des Kerns: die Zeichnung des Laufs davor ist weg', async () => {
    prueffehler = true;
    await assert.rejects(kernAufLauf('A', undefined, 0, [], KONTEXT_DATEI({ terrain: TIN, geodienste: { parzelle: [{ wkt: wkt(RING) }] } })));
    assert.deepEqual(anzeige(), { eigene: null, nachbarn: null, terrain: null });
  });
});

describe('Bausteine', () => {
  const ab: Abbildung = async (e, n, h) => ({ x: e - 2690000, y: (h ?? 0) - 500, z: 1230000 - n });

  it('terrainNetz: dieselben Dreiecke wie das TIN, Punkte nur einmal, Höhe aus dem TIN', async () => {
    const m = (await terrainNetz(TIN, ab))!;
    assert.deepEqual([...m.indices], [0, 1, 2, 0, 2, 3]);
    assert.deepEqual([...m.positions], [0, 0, 0, 10, 1, 0, 10, 2, 10, 0, 3, 10]);
  });

  it('terrainNetz: leer oder ein Punkt ohne Umrechnung → kein Netz', async () => {
    assert.equal(await terrainNetz('TIN Z EMPTY', ab), undefined);
    assert.equal(await terrainNetz(TIN, async (e, n, h) => (h === 503 ? null : ab(e, n, h))), undefined);
  });

  it('UMG.4 ohneDoppelte: die gemeinsame Grenze zweier Nachbarn einmal, auch in Gegenrichtung', async () => {
    const a = await ringLinien(RING, ab, 0), b = await ringLinien(NACHBAR, ab, 0);
    assert.equal(ohneDoppelte([...a, ...b]).length, 7 * ZAHLEN);
    assert.equal(ohneDoppelte([...a, ...a]).length, 4 * ZAHLEN);
  });

  it('UMG.4 imRing: innen, aussen, auf der Höhe einer Ecke', () => {
    assert.equal(imRing([2690010, 1230010], RING), true);
    assert.equal(imRing([2690030, 1230010], RING), false);
    assert.equal(imRing([2689990, 1230000.5], RING), false);
  });
});

describe('Projektion auf das TIN (UMG.3)', () => {
  // zwei Dreiecke über x 0–10, z 0–10: Höhe 0 in (0,0), 1 in (10,0), 2 in (10,10), 3 in (0,10); gemeinsame Kante ist die Diagonale
  const TIN3 = gelaende(Float64Array.from([0, 0, 0, 10, 1, 0, 10, 2, 10, 0, 0, 0, 10, 2, 10, 0, 3, 10]));
  const nahe = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} statt ${b}`);
  const strecken = (l: number[]) => Array.from({ length: l.length / 6 }, (_, i) => l.slice(i * 6, i * 6 + 6).map((x) => Math.round(x * 1e6) / 1e6 + 0));

  it('Viewer-Lage (y oben): geteilt an der Dreieckskante, auf beiden Dreiecken (die Projektion selbst prüft drape-lines.test.ts)', () => {
    const p = projiziere([0, 9, 5, 10, 9, 5], TIN3, undefined), h = UMGEBUNG_HEBEN_M;
    assert.deepEqual(strecken(p.linien), [[0, 1.5 + h, 5, 5, 1 + h, 5], [5, 1 + h, 5, 10, 1.5 + h, 5]]);
    nahe(p.aufTin, 10);
    assert.deepEqual(strecken(projiziere([-4, 9, 5, 14, 9, 5], TIN3, undefined, { weg: true }).linien).map((s) => [s[0], s[3]]), [[0, 5], [5, 10]]);
  });

  /** Fläche eines Dreiecks im Grundriss (LV95) */
  const flaeche = ([a, b, c]: ReadonlyArray<readonly number[]>) => Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
  const ebene = (e: number, n: number) => 100 + 2 * e + 3 * n;   // eine schiefe Ebene: die Höhe der neuen Ecken muss darauf liegen
  const ecke = (e: number, n: number) => [e, n, ebene(e, n)] as const;

  it('UMG.4 ausserhalbRechteck: Fläche ohne das Rechteck, keine Überlappung, Höhe auf der Ebene des Dreiecks', () => {
    const k = [4, 4, 6, 6] as const;
    for (const d of [[ecke(0, 0), ecke(10, 0), ecke(0, 10)], [ecke(10, 0), ecke(10, 10), ecke(0, 10)], [ecke(5, 3), ecke(7, 5), ecke(5, 7)]] as const) {
      const teile = ausserhalbRechteck(d, k);
      const drinnen = flaeche(d) - teile.reduce((s, t) => s + flaeche(t), 0);
      assert.ok(drinnen >= -1e-9 && drinnen <= 4 + 1e-9, String(drinnen));
      for (const t of teile) {
        for (const p of t) nahe(p[2], ebene(p[0], p[1]));
        const m = [0, 1].map((i) => (t[0][i] + t[1][i] + t[2][i]) / 3);
        assert.ok(!(m[0] > 4 && m[0] < 6 && m[1] > 4 && m[1] < 6), `Teil im Rechteck: ${m}`);
      }
    }
    // beide Dreiecke zusammen decken das Quadrat 10 × 10 ohne das Rechteck 2 × 2
    const beide = [[ecke(0, 0), ecke(10, 0), ecke(0, 10)], [ecke(10, 0), ecke(10, 10), ecke(0, 10)]] as const;
    nahe(beide.flatMap((d) => ausserhalbRechteck(d, k)).reduce((s, t) => s + flaeche(t), 0), 96);
    // ganz aussen: bleibt dasselbe Dreieck; ganz drin: entfällt
    const aussen = [ecke(20, 0), ecke(30, 0), ecke(20, 10)] as const;
    assert.deepEqual(ausserhalbRechteck(aussen, k), [[...aussen]]);
    assert.deepEqual(ausserhalbRechteck([ecke(4.5, 4.5), ecke(5.5, 4.5), ecke(5, 5.5)], k), []);
  });

  it('gemeinsame Kante: ohneKanten vor dem Teilen nimmt sie ganz weg, die eigene bleibt allein', async () => {
    const ab: Abbildung = async (e, n) => ({ x: e, y: 0, z: n });
    const eigen = await ringLinien([[0, 5], [10, 5], [10, 9], [0, 9]], ab, 0), nachbar = await ringLinien([[10, 5], [0, 5], [0, 1], [10, 1]], ab, 0);
    const rest = projiziere(ohneKanten(nachbar, eigen), TIN3, undefined);
    assert.ok(strecken(rest.linien).every((x) => !(x[2] === 5 && x[5] === 5)));
    nahe(rest.laenge, 18);
    nahe(projiziere(eigen, TIN3, undefined).laenge, 28);
  });

  it('Bänder: je Strecke zwei Dreiecke, Breite quer zur Linie', () => {
    const b = baender([0, 1, 0, 10, 1, 0], 0.4);
    assert.equal(b.length, 18);
    assert.deepEqual([...new Set([...b].filter((_, i) => i % 3 === 2).map((z) => Math.round(z * 10) / 10 + 0))].sort(), [-0.2, 0.2]);
  });
});

describe('Fuge am Rand des Mess-TIN (UMG.6, DAR.3 A6)', () => {
  it('feines Raster: ganz unter dem Mess-TIN weg, am Rand ganz, 3 cm tiefer; senkrechter Streifen an jeder Randkante', async () => {
    const { umgebungNachladen: nachladen } = await import('./umgebungAnzeige');
    const punkte: number[] = [], indices: number[] = [];
    const E = 2689990, N = 1229980, n = 30;
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) punkte.push(E + i, N + j, 510);
    const k = (i: number, j: number) => i * (n + 1) + j;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) indices.push(k(i, j), k(i + 1, j), k(i + 1, j + 1), k(i, j), k(i + 1, j + 1), k(i, j + 1));
    const daten: UmgebungDaten = { tin: TIN, parzelle: [{ wkt: wkt(RING) }] };
    await nachladen('m1', daten, async () => ({ gelaende: { punkte: Float64Array.from(punkte), indices: Uint32Array.from(indices) }, hinweise: [] }), async () => ({ hinweise: [] }));
    const g = useUmgebung3d.getState().weitere![0];
    const p = (i: number) => [g.positions[i * 3], g.positions[i * 3 + 1], g.positions[i * 3 + 2]];
    let eben = 0, senkrecht = 0, flaeche = 0;
    const ys = new Set<number>();
    for (let i = 0; i < g.indices.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((j) => p(g.indices[i + j]));
      const f = Math.abs((b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0])) / 2;
      if (f < 1e-6) senkrecht++; else { eben++; flaeche += f; [a, b, c].forEach((q) => ys.add(Math.round(q[1] * 100) / 100)); }
    }
    // weggelassen wird nur, was das Mess-TIN (10 × 10 m) deckt: mindestens die 8 × 8 Quadrate ganz innen, höchstens seine 10 × 10
    assert.ok(eben >= 2 * n * n - 2 * 10 * 10 && eben <= 2 * n * n - 2 * 8 * 8, String(eben));
    assert.ok(Math.abs(flaeche - eben / 2) < 0.01 && flaeche + 10 * 10 >= n * n - 0.01, String(flaeche));   // keine Lücke
    assert.deepEqual([...ys], [9.97]);   // 510 − 500 − 0.03
    assert.equal(senkrecht, 4 * 2);   // vier Randkanten des Mess-TIN, je zwei Dreiecke
  });
});

describe('grosses Gelände und Gebäude nachladen (UMG.3)', () => {
  const PARZELLE = [{ wkt: wkt(RING) }];
  const DATEN: UmgebungDaten = { tin: TIN, parzelle: PARZELLE, gebaeude: [{ wkt: wkt(NACHBARHAUS) }, { wkt: wkt(NACHBARHAUS.map(([e, n]) => [e + 60, n])) }],
    abstandslinien: { verkehrsbaulinien: [{ wkt: '<http://www.opengis.net/def/crs/EPSG/0/2056> LINESTRING (2689990 1230012, 2690400 1230012)' }] } };
  const haus = (x: number, y: number, name: string) => {
    const p = [[0, 0], [5, 0], [5, 5], [0, 5]].flatMap(([dx, dy]) => [x + dx, y + dy, 501]), o = p.map((v, i) => (i % 3 === 2 ? v + 7 : v));
    return { name, punkte: Float64Array.from([...p, ...o]), dach: new Uint32Array([4, 5, 6, 4, 6, 7]), wand: new Uint32Array([0, 1, 5, 0, 5, 4]) };
  };
  const GROSS: GeladeneUmgebung = {
    gelaende: { punkte: Float64Array.from([2689900, 1229900, 501, 2690200, 1229900, 501, 2690200, 1230200, 501, 2689900, 1230200, 501]), indices: new Uint32Array([0, 1, 2, 0, 2, 3]) },
    gebaeude: [haus(2690025, 1230005, 'Nachbar'), haus(2690005, 1230005, 'Bestand')], hinweise: ['Anzeige: Gelände gross'],
  };
  type Netz = { color: number[]; indices: Uint32Array; positions: Float32Array; expressId: number };
  const ohneLinien = async () => ({ hinweise: [] });
  const letzte = () => { const s = useUmgebung3d.getState(); return [s.gelaende!, ...s.weitere!] as unknown as Netz[]; };

  it('alles auf dem grossen Gelände; eigenes Gebäude weg, Nachbar mit Dach, der fehlende nur als Grundriss; Baulinie nur auf dem Gelände', async () => {
    const h = (await umgebungNachladen('m1', DATEN, async () => GROSS, ohneLinien))!;
    const netze = letzte();
    assert.ok(netze.every((m) => m.expressId === netze[0].expressId));
    assert.deepEqual(netze.map((m) => m.indices.length / 3), [2, netze[1].indices.length / 3, netze[2].indices.length / 3, netze[3].indices.length / 3, 2, 2]);   // David 16.12.: das vierte Netz ist die schattierte Seite der Baulinie   // Mess-TIN, grosses Gelände, Band, Dach, Wand
    // UMG.6 (A6): ein Dreieck, das nicht ganz unter dem Mess-TIN liegt, bleibt ganz (keine Lücke); hier sind es beide grossen
    const g = netze[1], p = (i: number) => [g.positions[i * 3], g.positions[i * 3 + 2]];
    let f = 0;
    for (let i = 0; i < g.indices.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((j) => p(g.indices[i + j]));
      f += Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
      const m = [0, 1].map((j) => (a[j] + b[j] + c[j]) / 3);
      }
    assert.ok(Math.abs(f - 300 * 300) < 0.01, String(f));
    assert.deepEqual([...new Set(g.color)], [...new Set(netze[0].color)]);   // gleiche Farbe wie das Mess-TIN
    assert.ok(h.some((x) => x.startsWith('Anzeige: 1 Nachbargebäude mit Höhe und Dach') && x.includes('damit 1 von 2 AV-Nachbarn')), h.join('\n'));
    assert.ok(h.some((x) => x.startsWith('Anzeige: 1 bestehende Gebäude auf der eigenen Parzelle ausgeblendet')));
    assert.ok(h.some((x) => x.startsWith('Anzeige: 1 von 2 Nachbargebäuden nur als Grundriss auf dem Gelände (in swissBUILDINGS3D nicht gefunden')), h.join('\n'));
    assert.ok(h.some((x) => x === 'Anzeige: Verkehrsbaulinie (1): 210.0 von 410.0 m auf dem Gelände'), h.join('\n'));
    assert.ok(h.some((x) => x.includes('eigene Parzelle 80.0 von 80.0 m')));
    assert.deepEqual(useUmgebungLegende.getState().eintraege.map((e) => e.text), ['Verkehrsbaulinie', 'Gelände und Gebäude: © swisstopo (nur Anzeige)']);
    umgebungLeeren();
    assert.deepEqual([anzeige().eigene, anzeige().nachbarn, useUmgebung3d.getState().weitere, useUmgebungLegende.getState().eintraege.length], [null, null, null, 0]);
  });

  it('Fehler: Hinweis, kleines Gelände und die Grundrisse bleiben', async () => {
    const h = (await umgebungNachladen('m1', DATEN, async () => { throw new Error('kein Netz'); }, async () => { throw new Error('WFS weg'); }))!;
    assert.deepEqual(h.slice(0, 2), ['Anzeige: nur kleines Gelände, kein Netz', 'Anzeige: Parzellen nur im Feld des Laufs (WFS weg)']);
    assert.equal(letzte()[0].indices.length, 6);
    assert.ok(h.some((x) => x.startsWith('Anzeige: 2 von 2 Nachbargebäuden nur als Grundriss auf dem Gelände (die Vermessung kennt keine Höhen')), h.join('\n'));
  });

  it('UMG.4: Parzellen und Abstandslinien im ganzen Feld des Geländes, die eigene nicht doppelt, nur auf dem Gelände', async () => {
    const WEIT: Array<[number, number]> = RING.map(([e, n]) => [e + 100, n + 100]), DRAUSSEN: Array<[number, number]> = RING.map(([e, n]) => [e + 400, n]);
    const linien = async () => ({ parzellen: [RING, NACHBAR, WEIT, DRAUSSEN], abstandslinien: { verkehrsbaulinien: [{ wkt: 'LINESTRING (2690100 1230050, 2690150 1230050)' }] }, hinweise: ['Anzeige: Feld'] });
    const h = (await umgebungNachladen('m1', DATEN, async () => GROSS, linien))!;
    assert.ok(h.includes('Anzeige: Feld'));
    assert.ok(h.includes('Anzeige: 3 Parzellen um die eigene aus dem ganzen Feld des Geländes, nur auf dem Gelände'), h.join('\n'));
    assert.ok(h.some((x) => x.startsWith('Anzeige: Verkehrsbaulinie (1, im ganzen Feld 1): 260.0 von 460.0 m')), h.join('\n'));
    const x = [...useUmgebung3d.getState().nachbarn!].filter((_, i) => i % 3 === 0);
    assert.ok(x.some((v) => v >= 100 && v <= 120));   // die Parzelle weit weg ist da
    assert.ok(x.every((v) => v <= 300));              // die ausserhalb des Geländes nicht
  });

  it('geleert, während es lädt (neuer Lauf, Prüfmodus, Modell entfernt): nichts wird gezeichnet', async () => {
    let signal: AbortSignal | undefined;
    assert.equal(await umgebungNachladen('m1', DATEN, async (_k, s) => { signal = s; umgebungLeeren(); return GROSS; }), undefined);
    assert.equal(signal!.aborted, true);
    assert.equal(anzeige().eigene, null);
    for (const leeren of [umgebung3dLeeren, () => useViewerStore.setState({ models: new Map() })]) {   // Prüfmodus, Modell entfernt
      umgebung3dSetzen({ eigene: new Float32Array(3) });
      assert.equal(await umgebungNachladen('m1', DATEN, async () => { leeren(); return GROSS; }), undefined);
      assert.equal(anzeige().eigene, null);
    }
  });

  it('geleert, während gezeichnet wird (nach dem Laden, vor dem Setzen): nichts wird gezeichnet, keine Legende', async () => {
    const gezeichnet = zeichneUmgebung('m1', DATEN, GROSS);
    umgebungLeeren();
    assert.deepEqual(await gezeichnet, []);
    assert.deepEqual([anzeige(), useUmgebung3d.getState().weitere, useUmgebungLegende.getState().eintraege.length], [{ eigene: null, nachbarn: null, terrain: null }, null, 0]);
  });

  it('Klick auf Gelände, Gebäude oder Linien wählt nichts; auf ein Bauteil schon', () => {
    for (const k of [0, 1, 2]) {
      selectPickedGlobalId(TERRAIN_OVERLAY_EXPRESS_ID + k);
      toggleGlobalIdInSelection(TERRAIN_OVERLAY_EXPRESS_ID + k);
      const s = useViewerStore.getState();
      assert.deepEqual([s.selectedEntityId, s.selectedEntityIds.size], [null, 0]);
    }
    selectPickedGlobalId(1);
    assert.equal(useViewerStore.getState().selectedEntityId, 1);
    selectPickedGlobalId(null);
  });

  it('zusätzliches oder anderes aktives Modell: die Umgebung bleibt; entferntes Modell: sie ist weg', async () => {
    const m1 = useViewerStore.getState().models.get('m1')!;
    useViewerStore.setState({ models: new Map([['m1', m1], ['m2', { ...m1, id: 'm2' }]]) as never });
    useViewerStore.setState({ activeModelId: 'm2' });
    assert.equal(anzeige().eigene, 3);
    useViewerStore.setState({ models: new Map([['m2', { ...m1, id: 'm2' }]]) as never });
    assert.deepEqual(anzeige(), { eigene: null, nachbarn: null, terrain: null });
  });

  it('nachgeladene Hinweise: ein neuer Lauf mit demselben Ergebnis, der alte bleibt, wie er war; ein anderer Lauf dazwischen bleibt unberührt', async () => {
    const warte = async (fertig: () => boolean) => { for (let k = 0; k < 400 && !fertig(); k++) await new Promise((r) => { setTimeout(r, 25); }); };
    await kernAufLauf('A', VORLAUF, 0, []);
    const erster = useKernLauf.getState().lauf!, vorher = [...erster.hinweise];
    await warte(() => useKernLauf.getState().lauf !== erster);
    const zweiter = useKernLauf.getState().lauf!;
    assert.notEqual(zweiter, erster);
    assert.equal(zweiter.ergebnis, erster.ergebnis);
    assert.deepEqual(erster.hinweise, vorher);
    assert.ok(zweiter.hinweise.some((h) => h.startsWith('Anzeige: nur kleines Gelände')), zweiter.hinweise.join('\n'));
    assert.deepEqual(zweiter.hinweise.filter((h) => !h.startsWith('Anzeige')), vorher.filter((h) => !h.startsWith('Anzeige')));

    await kernAufLauf('A', VORLAUF, 0, []);
    const anderer = { ...zweiter, ergebnis: { ...zweiter.ergebnis }, hinweise: ['anderer Lauf'] };
    useKernLauf.setState({ lauf: anderer });
    const legende = useUmgebungLegende.getState().eintraege;
    await warte(() => useUmgebungLegende.getState().eintraege !== legende);   // die zweite Zeichnung ist durch
    await new Promise((r) => { setTimeout(r, 50); });
    assert.equal(useKernLauf.getState().lauf, anderer);
  });

  it('das Urteil wartet nicht auf das Nachladen: der Lauf steht, bevor eine Antwort von swisstopo da ist', async () => {
    const alt = globalThis.fetch;
    globalThis.fetch = ((u: string | URL | Request, i?: RequestInit) => (/geo\.admin\.ch/.test(String(u)) && !/api3/.test(String(u)) && /3d\.geo|stac\/v1/.test(String(u)) ? new Promise(() => {}) : alt(u, i))) as typeof fetch;
    await kernAufLauf('A', VORLAUF, 0, []);
    assert.ok(useKernLauf.getState().lauf);
    umgebungLeeren();
  });
});
