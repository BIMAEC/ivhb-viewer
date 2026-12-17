/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** UMG.6: Liegenschaften und Bau-/Abstandslinien über den Knopf von «Site context»: Abfrage, eigene Parzelle, Gelände, Statuszeilen. */

import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { siteContextExtensions, useSiteContextExtensionStatus, type SiteContextExtensionRequest } from '@/lib/site-context/site-context-extensions';
import { TERRAIN_OVERLAY_EXPRESS_ID } from '@/lib/geo/terrain-mesh';
import type { WfsAbfrage } from './umgebung';
import { KONTEXT_LINIEN, KONTEXT_PARZELLEN } from './kontextEbenen';
import { kontextLaden, kontextVergessen, type KontextUmgebung } from './kontextLaden';
import { ladeLinienWeit, weiteLinienVergessen } from './umgebungWeit';
import { useUmgebung3d } from './overlay3d';
import { useParzellenNummern } from './parzellenNummern';
import { gelaende, type Abbildung } from './umgebungAnzeige';

const E0 = 2690000, N0 = 1230000;
const ab: Abbildung = async (e, n, h) => ({ x: e - E0, y: (h ?? 0) - 500, z: N0 - n });
const ring = (e: number, n: number, s: number) => [[e, n], [e + s, n], [e + s, n + s], [e, n + s], [e, n]];
const ANFRAGE: SiteContextExtensionRequest = { anchorModelId: 'm', centre: { x: E0 + 5, y: N0 + 5 }, radius: 100, categories: ['terrain', 'parcel'] };
/** Flaches Gelände auf y = 0 (500 m) über x, z in [-50, 50], in Viewer-Lage (y oben), wie es gezeichnet wird. */
const GELAENDE = gelaende(Float64Array.from([-50, 0, -50, 50, 0, -50, 50, 0, 50, -50, 0, -50, 50, 0, 50, -50, 0, 50]));
const umg = (mitGelaende: boolean): KontextUmgebung => ({ lage: () => ({ ab, bodenY: 1.5 }), gelaende: () => (mitGelaende ? GELAENDE : undefined) });

const abfragen: string[] = [];
const wfs: WfsAbfrage = async (ebene) => {
  abfragen.push(ebene);
  if (ebene === 'liegenschaften') return [{ geometry: { type: 'Polygon', coordinates: [ring(E0, N0, 10)] }, properties: { nummer: '101', egris_egrid: 'CH1' } }, { geometry: { type: 'Polygon', coordinates: [ring(E0 + 20, N0, 10)] }, properties: { nummer: 102 } }];
  if (ebene === 'verkehrsbaulinien') return [{ geometry: { type: 'LineString', coordinates: [[E0 - 200, N0 + 30], [E0 + 200, N0 + 30]] }, properties: { typ_txt: 'Baulinie.Verkehr', wirksamkeit: 'links' } }];
  if (ebene === 'gewaesserabstandslinien') throw new Error('WFS 503\nmehr');
  return [];
};

beforeEach(() => { kontextVergessen(); weiteLinienVergessen(); abfragen.length = 0; useUmgebung3d.setState({ kontext: null }); useSiteContextExtensionStatus.setState({}, true); });

const kontext = () => useUmgebung3d.getState().kontext ?? [];
const ys = (p: Float32Array) => [...new Set(Array.from({ length: p.length / 3 }, (_, i) => Math.round(p[i * 3 + 1] * 100) / 100))];

describe('Site context: unsere Ebenen (UMG.6)', () => {
  it('beide Ebenen angemeldet, Standard an', () => {
    const ids = siteContextExtensions().map((e) => e.id);
    assert.ok(ids.includes(KONTEXT_PARZELLEN) && ids.includes(KONTEXT_LINIEN));
    assert.ok(siteContextExtensions().filter((e) => e.id.startsWith('pruefung-')).every((e) => e.defaultOn));
  });

  it('Liegenschaften: nur diese Abfrage; die eigene fehlt, wenn «Parcel» von LTplus geladen wird; ohne Gelände flach auf ±0.00', async () => {
    await kontextLaden('parzellen', ANFRAGE, wfs, umg(false));
    assert.deepEqual(abfragen, ['liegenschaften']);
    const [m] = kontext();
    assert.equal(m.expressId, TERRAIN_OVERLAY_EXPRESS_ID + 2);
    assert.deepEqual(ys(m.positions).every((y) => Math.abs(y - 1.5) < 0.1), true);
    const xs = Array.from({ length: m.positions.length / 3 }, (_, i) => m.positions[i * 3]);
    assert.ok(Math.min(...xs) > 19, 'die eigene Parzelle (E0 … E0+10) ist nicht gezeichnet');
    assert.match(useSiteContextExtensionStatus.getState()[KONTEXT_PARZELLEN]!, /^1 Parzellen \(2 Nummern\) im Feld 300 × 300 m \(die eigene zeigt «Parcel»\), flach auf ±0\.00/);
  });

  it('ohne «Parcel» von LTplus: alle Parzellen; mit Gelände darauf (Höhe 500 + 5 cm)', async () => {
    await kontextLaden('parzellen', { ...ANFRAGE, categories: ['terrain'] }, wfs, umg(true));
    const [m] = kontext();
    const xs = Array.from({ length: m.positions.length / 3 }, (_, i) => m.positions[i * 3]);
    assert.ok(Math.min(...xs) < 1);
    assert.ok(ys(m.positions).every((y) => Math.abs(y - 0.05) < 0.1));
    assert.match(useSiteContextExtensionStatus.getState()[KONTEXT_PARZELLEN]!, /^2 Parzellen .* auf dem Gelände von Site context$/);
    // Nummern am inneren Punkt auf dem Gelände, die eigene (Mitte der Anfrage) hervorgehoben
    const s = useParzellenNummern.getState().quellen.kontext!;
    assert.deepEqual(s.map((x) => [x.text, x.eigene, x.key]), [['101', true, 'CH1'], ['102', false, s[1].key]]);
    assert.ok(s.every((x) => Math.abs(x.punkt.y - 0.05) < 0.01));
    assert.ok(s[0].punkt.x > 0 && s[0].punkt.x < 10 && s[1].punkt.x > 20 && s[1].punkt.x < 30);
  });

  it('Linien: je Art gezählt, auf dem Gelände nur der Teil darauf; eine Ebene ohne Antwort steht mit Grund in der Statuszeile', async () => {
    await kontextLaden('linien', ANFRAGE, wfs, umg(true));
    assert.deepEqual(abfragen.sort(), ['gewaesserabstandslinien', 'verkehrsbaulinien', 'waldabstandslinien']);
    const [m] = kontext();
    assert.deepEqual(m.color, [0.72, 0.72, 0.76, 1]);
    const xs = Array.from({ length: m.positions.length / 3 }, (_, i) => m.positions[i * 3]);
    assert.ok(Math.min(...xs) > -51 && Math.max(...xs) < 51, 'ausserhalb des Geländes weggelassen');
    const s = useSiteContextExtensionStatus.getState()[KONTEXT_LINIEN]!;
    assert.match(s, /^Verkehrsbaulinie 1, Waldabstandslinie 0 im Feld 300 × 300 m, auf dem Gelände/);
    assert.match(s, /; gewaesserabstandslinien nicht geladen \(WFS 503\)$/);
  });

  it('beide Ebenen nacheinander: beide gezeichnet; ohne Georeferenz nichts mit Grund', async () => {
    await kontextLaden('parzellen', ANFRAGE, wfs, umg(false));
    await kontextLaden('linien', ANFRAGE, wfs, umg(false));
    assert.equal(kontext().length, 2);
    await kontextLaden('linien', ANFRAGE, wfs, { lage: () => undefined, gelaende: () => undefined });
    assert.equal(kontext().length, 0);
    assert.match(useSiteContextExtensionStatus.getState()[KONTEXT_LINIEN]!, /keine Georeferenz/);
  });
});

describe('ladeLinienWeit: Auswahl der Ebenen (UMG.6)', () => {
  it('nur Linien: keine Liegenschaften abgefragt, keine Parzellen im Ergebnis', async () => {
    const r = await ladeLinienWeit([E0, N0, E0 + 10, N0 + 10], wfs, { linien: true });
    assert.equal(abfragen.includes('liegenschaften'), false);
    assert.equal(r.parzellen, undefined);
    assert.equal(r.abstandslinien?.verkehrsbaulinien?.length, 1);
  });
  it('ohne Angabe wie bisher alle Ebenen', async () => {
    await ladeLinienWeit([E0, N0, E0 + 10, N0 + 10], wfs);
    assert.equal(abfragen.length, 4);
  });
});

describe('Overlay nach einem hinzugefügten Modell neu hochladen (UMG.6)', () => {
  it('ein neues Modell (Neuaufbau der Szene): kurz danach dieselben Netze noch einmal; ohne Umgebung nichts', async () => {
    const { useViewerStore } = await import('@/store');
    const { fixtureModel } = await import('@/test/store-fixture');
    const { NEU_HOCHLADEN_MS } = await import('./overlay3d');
    const vorher = useViewerStore.getState();
    const hoch: number[] = [];
    useViewerStore.setState({ models: new Map([['m', fixtureModel('m')]]), cameraCallbacks: { ...vorher.cameraCallbacks, setAuthoringOverlayMeshes: (_k: unknown, m: unknown[]) => { hoch.push(m.length); }, clearAuthoringOverlayMeshes: () => {} } } as never);
    try {
      await kontextLaden('linien', ANFRAGE, wfs, umg(false));
      const n = hoch.length;
      useViewerStore.setState({ models: new Map([['m', fixtureModel('m')], ['t', fixtureModel('t')]]) } as never);
      await new Promise((r) => { setTimeout(r, NEU_HOCHLADEN_MS + 100); });
      assert.equal(hoch.length, n + 1);
      assert.equal(hoch[hoch.length - 1], 1);
      useUmgebung3d.setState({ kontext: null });
      useViewerStore.setState({ models: new Map([['m', fixtureModel('m')], ['t', fixtureModel('t')], ['u', fixtureModel('u')]]) } as never);
      await new Promise((r) => { setTimeout(r, NEU_HOCHLADEN_MS + 100); });
      assert.equal(hoch.length, n + 1);
    } finally { useViewerStore.setState(vorher, true); }
  });
});
