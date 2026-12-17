/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** UMG.4: Parzellen und Abstandslinien im ganzen Feld des Geländes: Feld, Filter wie umgebungHolen, je Ort nur eine Abfrage. */

import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { WfsAbfrage, WfsFeature } from './umgebung';
import { feldDesGelaendes, ladeLinienWeit, weiteLinienVergessen } from './umgebungWeit';

const KASTEN = [2690005, 1229995, 2690045, 1230035] as const;
const QUADRAT = [[2690000, 1230000], [2690010, 1230000], [2690010, 1230010], [2690000, 1230010], [2690000, 1230000]];
const linie = (typ: Record<string, unknown>): WfsFeature => ({ properties: { wirksamkeit: 'links', rechtsstatus: 'inKraft', ...typ }, geometry: { type: 'LineString', coordinates: [[2690000, 1230000], [2690050, 1230000]] } });
const ANTWORT: Record<string, WfsFeature[]> = {
  liegenschaften: [
    { properties: {}, geometry: { type: 'Polygon', coordinates: [QUADRAT] } },
    { properties: {}, geometry: { type: 'MultiPolygon', coordinates: [[QUADRAT.map(([e, n]) => [e + 20, n])], [QUADRAT.map(([e, n]) => [e + 40, n])]] } },
  ],
  verkehrsbaulinien: [linie({ typ_txt: 'Baulinie.Verkehr' }), linie({ typ_txt: 'Baulinie.Andere' }), linie({ typ_txt: 'Baulinie.Verkehr', wirksamkeit: 'beidseitig' })],
  waldabstandslinien: [linie({ typ_txt: 'Waldabstandslinie' }), linie({ typ_txt: 'Waldabstandslinie', rechtsstatus: 'laufendeAenderung' })],
  gewaesserabstandslinien: [linie({}), linie({ rechtsstatus: undefined })],
};

let abfragen: string[] = [];
const wfs = (fehler: string[] = []): WfsAbfrage => async (ebene, kasten) => {
  abfragen.push(`${ebene} ${kasten.join(',')}`);
  if (fehler.includes(ebene)) throw new Error(`${ebene} weg`);
  return ANTWORT[ebene] ?? [];
};

beforeEach(() => { weiteLinienVergessen(); abfragen = []; });

describe('Linien im ganzen Feld (UMG.4)', () => {
  it('Feld: das Quadrat des Geländes, auf 100 m nach aussen gerundet', () => {
    assert.deepEqual(feldDesGelaendes(KASTEN), [2690000, 1229900, 2690100, 1230100]);
  });

  it('alle Liegenschaften als Ringe, Abstandslinien gefiltert wie im Lauf, als LINESTRING', async () => {
    const l = await ladeLinienWeit(KASTEN, wfs());
    assert.equal(l.parzellen?.length, 3);
    assert.deepEqual(l.parzellen![1][0], [2690020, 1230000]);
    assert.deepEqual(Object.fromEntries(Object.entries(l.abstandslinien!).map(([k, v]) => [k, v!.length])), { verkehrsbaulinien: 1, waldabstandslinien: 1, gewaesserabstandslinien: 2 });
    assert.equal(l.abstandslinien!.verkehrsbaulinien![0].wkt, 'LINESTRING (2690000 1230000, 2690050 1230000)');
    assert.deepEqual(l.hinweise, ['Anzeige: Parzellen und Abstandslinien im Feld 100 × 200 m (WFS GIS-ZH, nur Anzeige; geprüft wird mit den Geodiensten des Laufs)']);
    assert.ok(abfragen.every((a) => a.endsWith(' 2690000,1229900,2690100,1230100')));
  });

  it('derselbe Ort: der Geodienst wird nur einmal gefragt; ein Fehler wird nicht gemerkt', async () => {
    await ladeLinienWeit(KASTEN, wfs(['liegenschaften']));
    assert.equal(abfragen.length, 4);
    const zweit = await ladeLinienWeit(KASTEN.map((v) => v + 1) as unknown as typeof KASTEN, wfs());   // gleiches Feld
    assert.deepEqual(abfragen.slice(4), ['liegenschaften 2690000,1229900,2690100,1230100']);
    assert.equal(zweit.parzellen?.length, 3);
  });

  it('eine Ebene fehlt: nur sie fehlt, mit Hinweis; wirft nicht', async () => {
    const l = await ladeLinienWeit(KASTEN, wfs(['liegenschaften', 'waldabstandslinien']));
    assert.equal(l.parzellen, undefined);
    assert.equal(l.abstandslinien!.waldabstandslinien, undefined);
    assert.equal(l.abstandslinien!.verkehrsbaulinien!.length, 1);
    assert.ok(l.hinweise.includes('Anzeige: Parzellen nur im Feld des Laufs, Liegenschaften im ganzen Gelände nicht geladen (liegenschaften weg)'));
    assert.ok(l.hinweise.includes('Anzeige: waldabstandslinien nur im Feld des Laufs (waldabstandslinien weg)'));
  });
});
