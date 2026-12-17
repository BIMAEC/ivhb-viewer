/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** UMG.6: Parzellennummern (Schilder) und die Umgebung beim Einfärben. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { useViewerStore } from '@/store';
import { TERRAIN_OVERLAY_EXPRESS_ID } from '@/lib/geo/terrain-mesh';
import { alleSchilder, nummernSetzen, schilderAus, useParzellenNummern, verteile, zuschneiden, type Schild } from './parzellenNummern';
import { umgebung3dSetzen, umgebungsKennungen, UMGEBUNG_IDS, useUmgebung3d } from './overlay3d';
import { gelaende, type Abbildung } from './umgebungAnzeige';

const schild = (text: string, eigene = false): Schild => ({ key: text, text, eigene, punkt: { x: 0, y: 0, z: 0 } });

describe('Parzellennummern (UMG.6)', () => {
  it('verteilen: nur im Bild, die eigene zuerst, keine Überdeckung', () => {
    const p = verteile([
      { key: 'a', text: '100', eigene: false, x: 400, y: 300 },
      { key: 'b', text: '101', eigene: true, x: 410, y: 305 },   // überdeckt a: die eigene gewinnt
      { key: 'c', text: '102', eigene: false, x: 600, y: 300 },
      { key: 'd', text: '103', eigene: false, x: -5, y: 300 },   // ausserhalb
    ], 800, 600);
    assert.deepEqual(p.map((x) => x.key), ['b', 'c']);
  });

  it('dieselbe Nummer aus Lauf und Site context einmal', () => {
    assert.deepEqual(alleSchilder({ umgebung: [schild('1'), schild('2')], kontext: [schild('2'), schild('3')] }).map((s) => s.text), ['1', '2', '3']);
  });

  it('Schild am inneren Punkt; ohne Gelände auf ±0.00; die eigene über einen Punkt in ihr', async () => {
    const ab: Abbildung = async (e, n) => ({ x: e - 2690000, y: 0, z: 1230000 - n });
    const ring = [[2690000, 1230000], [2690010, 1230000], [2690010, 1230010], [2690000, 1230010]] as const;
    const [s] = await schilderAus([{ nummer: '7', ring }], ab, 1.2, undefined, [2690005, 1230005]);
    assert.equal(s.eigene, true);
    assert.equal(s.punkt.y, 1.2);
    assert.ok(s.punkt.x > 0 && s.punkt.x < 10 && s.punkt.z < 0 && s.punkt.z > -10);
  });

  it('UMG.8: mit Gelände nur Parzellen darin; eine teilweise darin am inneren Punkt ihres Teils, eine daneben ohne Schild', async () => {
    const ab: Abbildung = async (e, n) => ({ x: e - 2690000, y: 0, z: 1230000 - n });
    // flaches Gelände über e 2690000…2690020, n 1230000…1230020 (Viewer x 0…20, z −20…0)
    const g = gelaende(Float64Array.from([0, 0, 0, 20, 0, 0, 20, 0, -20, 0, 0, 0, 20, 0, -20, 0, 0, -20]));
    const r = (e0: number, e1: number) => [[e0, 1230005], [e1, 1230005], [e1, 1230010], [e0, 1230010], [e0, 1230005]] as const;
    const s = await schilderAus([
      { nummer: 'drin', ring: r(2690002, 2690008) },
      { nummer: 'teils', ring: r(2690015, 2690045) },   // innerer Punkt bei e 2690030, daneben
      { nummer: 'daneben', ring: r(2690050, 2690060) },
    ], ab, 1.2, g, undefined);
    assert.deepEqual(s.map((x) => x.text), ['drin', 'teils']);
    assert.ok(s.every((x) => Math.abs(x.punkt.y - 0.05) < 0.01), 'auf dem Gelände');
    const teils = s[1].punkt;
    assert.ok(teils.x > 15 && teils.x < 20 && teils.z < -5 && teils.z > -10, `im Teil auf dem Gelände: ${teils.x}, ${teils.z}`);
    // ohne Gelände wie bisher alle, flach
    assert.equal((await schilderAus([{ nummer: 'daneben', ring: r(2690050, 2690060) }], ab, 1.2, undefined, undefined)).length, 1);
  });

  // UMG.9: Gelände aus Zellen von 10 m (Viewer x, z; z nach Süden negativ), flach auf 0
  const zellen = (...z: Array<[number, number]>) => gelaende(Float64Array.from(z.flatMap(([x, s]) =>
    [x, 0, s, x + 10, 0, s, x + 10, 0, s - 10, x, 0, s, x + 10, 0, s - 10, x, 0, s - 10])));
  const ab9: Abbildung = async (e, n) => ({ x: e - 2690000, y: 0, z: 1230000 - n });
  const quadrat = (e0: number, n0: number, e1: number, n1: number) => [[e0, n0], [e1, n0], [e1, n1], [e0, n1], [e0, n0]] as const;

  it('UMG.9: Gelände mit Loch: Parzelle über dem Loch am Rand beschriftet, ganz im Loch nicht', async () => {
    // 3 × 3 Zellen (x 0…30, z 0…−30) ohne die mittlere (x 10…20, z −10…−20)
    const g = zellen([0, 0], [10, 0], [20, 0], [0, -10], [20, -10], [0, -20], [10, -20], [20, -20]);
    const s = await schilderAus([
      { nummer: 'ueber', ring: quadrat(2690008, 1230008, 2690022, 1230022) },   // innerer Punkt im Loch, Rand auf dem Gelände
      { nummer: 'imLoch', ring: quadrat(2690012, 1230012, 2690018, 1230018) },
    ], ab9, 1.2, g, undefined);
    assert.deepEqual(s.map((x) => x.text), ['ueber']);
    assert.equal(s.ausserhalb, 1);
    const { x, z, y } = s[0].punkt;
    assert.ok(Math.abs(y - 0.05) < 0.01, 'auf dem Gelände');
    assert.ok(x > 8 && x < 22 && z < -8 && z > -22, `in der Parzelle: ${x}, ${z}`);
    assert.ok(!(x > 10 && x < 20 && z < -10 && z > -20), `nicht im Loch: ${x}, ${z}`);
  });

  it('UMG.9: nicht rechteckiges Gelände (L): Teil auf dem Gelände beschriftet, im fehlenden Viertel nicht', async () => {
    // x 0…20 / z 0…−10 und x 0…10 / z −10…−20; es fehlt x 10…20 / z −10…−20 (im Kasten des Geländes)
    const g = zellen([0, 0], [10, 0], [0, -10]);
    const s = await schilderAus([
      { nummer: 'teils', ring: quadrat(2690005, 1230011, 2690019, 1230019) },   // nur x 5…10 auf dem Gelände
      { nummer: 'fehlt', ring: quadrat(2690012, 1230012, 2690018, 1230018) },
      { nummer: 'drin', ring: quadrat(2690002, 1230002, 2690008, 1230008) },
    ], ab9, 1.2, g, undefined);
    assert.deepEqual(s.map((x) => x.text), ['teils', 'drin']);
    assert.equal(s.ausserhalb, 1);
    const { x, z } = s[0].punkt;
    assert.ok(x > 5 && x < 10 && z < -11 && z > -19, `im Teil auf dem Gelände: ${x}, ${z}`);
    // ohne Gelände: alle, nichts ausserhalb
    const ohne = await schilderAus([{ nummer: 'fehlt', ring: quadrat(2690012, 1230012, 2690018, 1230018) }], ab9, 1.2, undefined, undefined);
    assert.equal(ohne.length, 1);
    assert.equal(ohne.ausserhalb, 0);
  });

  it('UMG.8: Zuschnitt eines Rings auf den Kasten', () => {
    const z = zuschneiden([[-5, 0], [5, 0], [5, 4], [-5, 4], [-5, 0]] as never, [0, 0, 10, 10]);
    const flaeche = Math.abs(z.slice(1).reduce((a, q, i) => a + z[i][0] * q[1] - q[0] * z[i][1], 0)) / 2;
    assert.deepEqual(z[0], z[z.length - 1], 'geschlossen');
    assert.equal(flaeche, 20);   // 5 × 4 im Kasten
    assert.ok(z.every((q) => q[0] >= 0 && q[0] <= 5 && q[1] >= 0 && q[1] <= 4));
    assert.deepEqual(zuschneiden([[20, 20], [30, 20], [30, 30], [20, 20]] as never, [0, 0, 10, 10]), []);
  });

  it('gehen mit ihren Linien: Umgebung leer, Site context leer', () => {
    umgebung3dSetzen({ nachbarn: new Float32Array(6), kontext: [] });
    nummernSetzen('umgebung', [schild('1')]);
    umgebung3dSetzen({ nachbarn: null });
    assert.equal(useParzellenNummern.getState().quellen.umgebung, undefined);
  });
});

describe('Einfärben lässt die Umgebung, wie sie ist (UMG.6, Prüfmodus)', () => {
  it('ghostExceptEntities bekommt die Umgebungsnetze und die Modelle von Site context dazu', () => {
    const vorher = useViewerStore.getState();
    try {
      useViewerStore.setState({ models: new Map([['t', { idOffset: 1000, maxExpressId: 2 }]]), siteContextModels: new Map([['t', {}]]) } as never);
      assert.deepEqual(umgebungsKennungen(useViewerStore.getState()), [...UMGEBUNG_IDS, 1000, 1001, 1002]);
      useViewerStore.getState().setGhostExceptEntities(new Set([5]));
      const g = useViewerStore.getState().ghostExceptEntities!;
      assert.ok(g.has(5) && g.has(TERRAIN_OVERLAY_EXPRESS_ID) && g.has(TERRAIN_OVERLAY_EXPRESS_ID + 2) && g.has(1001));
      useViewerStore.getState().setGhostExceptEntities(null);
      assert.equal(useViewerStore.getState().ghostExceptEntities, null);
    } finally { useViewerStore.setState(vorher, true); useUmgebung3d.setState({ kontext: null }); }
  });
});
