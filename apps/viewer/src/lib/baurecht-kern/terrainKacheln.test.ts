/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * TS.V2: Terrain über mehrere Kacheln (rasterAusKacheln) mit künstlichen Kacheln, kein Netz. Die Höhe jedes Pixels ist eine
 * Funktion seiner Mitte; so prüft der Test Lage und Reihenfolge jedes Punkts, über Kachelgrenzen hinweg.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { aufZentimeter, hrefJeKachel, kachelnUm, rasterAlsTin, rasterAusKacheln, type KachelBild } from './kontext';

const hoeheAn = (e: number, n: number) => (e - 2_600_000) * 7 + (n - 1_200_000) * 0.001;

/** Kachel ek-nk wie swissALTI3D: Ursprung oben links (ek·1000, nk·1000 + 1000), 2000 × 2000 Pixel zu 0.5 m. */
function kachel(ek: number, nk: number, gelesen: string[]): KachelBild {
  const ox = ek * 1000, oy = nk * 1000 + 1000;
  return {
    ox, oy, breite: 2000, hoehe: 2000,
    lies: async ([i0, j0, i1, j1]) => {
      gelesen.push(`${ek}-${nk} [${i0},${j0},${i1},${j1}]`);
      assert.ok(i0 >= 0 && j0 >= 0 && i1 <= 2000 && j1 <= 2000 && i0 < i1 && j0 < j1, `Fenster in der Kachel: ${[i0, j0, i1, j1]}`);
      const w: number[] = [];
      for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) w.push(hoeheAn(ox + 0.5 * i + 0.25, oy - 0.5 * j - 0.25));
      return w;
    },
  };
}

/** Erwartung wie alti05 (Python): alle Pixelmitten im Kasten, Rand eingeschlossen. */
function mitten([e0, n0, e1, n1]: readonly number[]) {
  const es: number[] = [], ns: number[] = [];
  for (let e = Math.ceil((e0 - 0.25) / 0.5) * 0.5 + 0.25; e <= e1; e += 0.5) if (e >= e0) es.push(e);
  for (let n = Math.ceil((n0 - 0.25) / 0.5) * 0.5 + 0.25; n <= n1; n += 0.5) if (n >= n0) ns.push(n);
  return { es, ns: ns.reverse() };
}

describe('Terrain über mehrere Kacheln', () => {
  it('kachelnUm: alle berührten km-Kacheln', () => {
    assert.deepEqual(kachelnUm([2_688_995, 1_255_990, 2_689_010, 1_256_003]), [[2688, 1255], [2688, 1256], [2689, 1255], [2689, 1256]]);
    assert.deepEqual(kachelnUm([2_688_100, 1_255_100, 2_688_200, 1_255_200]), [[2688, 1255]]);
  });

  it('vier Kacheln: jeder Punkt an seiner Stelle, keine Lücke, kein Doppel', async () => {
    const kasten = [2_688_994.1, 1_255_993.6, 2_689_006.3, 1_256_004.9] as const;
    const gelesen: string[] = [];
    const r = await rasterAusKacheln(kasten, async (ek, nk) => kachel(ek, nk, gelesen));
    const { es, ns } = mitten(kasten);
    assert.equal(r.breite, es.length);
    assert.equal(r.hoehe, ns.length);
    assert.equal(gelesen.length, 4);
    for (let j = 0; j < r.hoehe; j++) for (let i = 0; i < r.breite; i++) {
      assert.equal(r.z[j * r.breite + i], hoeheAn(es[i], ns[j]), `Punkt ${es[i]} ${ns[j]}`);
    }
    // Lage: rasterAlsTin setzt die Mitten bei e0 + 0.25 + 0.5·i und n1 − 0.25 − 0.5·j
    assert.equal(r.e0 + 0.25, es[0]);
    assert.equal(r.n1 - 0.25, ns[0]);
  });

  it('eine Kachel: dasselbe Fenster und TIN wie die frühere Formel (nur eine Kachel)', async () => {
    const kasten = [2_688_103.2, 1_255_400.0, 2_688_131.7, 1_255_420.25] as const;
    const gelesen: string[] = [];
    const r = await rasterAusKacheln(kasten, async (ek, nk) => kachel(ek, nk, gelesen));
    // frühere Formel (TS.V, ed1622151)
    const [e0, n0, e1, n1] = kasten; const ox = 2_688_000, oy = 1_256_000;
    const i0 = Math.ceil((e0 - ox) / 0.5 - 0.5), i1 = Math.floor((e1 - ox) / 0.5 - 0.5);
    const j0 = Math.ceil((oy - n1) / 0.5 - 0.5), j1 = Math.floor((oy - n0) / 0.5 - 0.5);
    assert.deepEqual(gelesen, [`2688-1255 [${i0},${j0},${i1 + 1},${j1 + 1}]`]);
    const alt = await kachel(2688, 1255, []).lies([i0, j0, i1 + 1, j1 + 1]);
    assert.equal(rasterAlsTin(r.e0, r.n1, r.breite, r.hoehe, r.z), rasterAlsTin(ox + 0.5 * i0, oy - 0.5 * j0, i1 - i0 + 1, j1 - j0 + 1, alt));
  });

  it('Kasten genau auf der km-Grenze: die Nachbarkachel ohne Punkt wird nicht geholt', async () => {
    const geholt: string[] = [];
    const r = await rasterAusKacheln([2_688_990, 1_255_990, 2_689_000, 1_256_000], async (ek, nk) => { geholt.push(`${ek}-${nk}`); return kachel(ek, nk, []); });
    assert.deepEqual(geholt, ['2688-1255']);
    assert.equal(r.breite, 20);
    assert.equal(r.hoehe, 20);
  });

  it('Kacheln anderer Grösse: das Fenster bleibt in der Kachel', async () => {
    const gelesen: string[] = [];
    const klein = (ek: number, nk: number): KachelBild => ({ ...kachel(ek, nk, gelesen), breite: 1000, hoehe: 1000 });
    // Kachel 2688-1255 hat hier nur die obere linke Hälfte; der Kasten liegt darin
    const r = await rasterAusKacheln([2_688_100, 1_255_800, 2_688_110, 1_255_810], async (ek, nk) => klein(ek, nk));
    assert.equal(r.breite * r.hoehe, 400);
    assert.match(gelesen[0], /^2688-1255 \[200,380,220,400\]$/);
  });

  it('fehlende Kachel: Fehler, kein Rückfall', async () => {
    const kasten = [2_688_995, 1_255_995, 2_689_005, 1_256_005] as const;
    await assert.rejects(rasterAusKacheln(kasten, async (ek, nk) => {
      if (ek === 2689 && nk === 1256) throw new Error('kein Terrain: keine Kachel 0.5 m für 2689-1256');
      return kachel(ek, nk, []);
    }), /2689-1256/);
  });

  it('aufZentimeter: Höhen wie die XYZ-Ausgabe (cm), auch aus float32', () => {
    const f32 = new Float32Array([488.1749, 488.1751, 487.996, 500]);
    assert.deepEqual(aufZentimeter(f32), [488.17, 488.18, 488, 500]);
    // die 11 verschiedenen Werte der 12 Punkte von M0, an denen die blosse cm-Rundung 1 cm unter der XYZ-Datei lag (Rohwert float32 aus der Kachel 2026)
    const roh = [486.9349670, 487.7049561, 487.4949646, 487.4049988, 487.8349915, 486.8149719, 487.2349548, 487.5549927, 488.0849915, 487.9949951, 488.2849731];
    const xyz = [486.94, 487.71, 487.5, 487.41, 487.84, 486.82, 487.24, 487.56, 488.09, 488, 488.29];
    assert.deepEqual(aufZentimeter(new Float32Array(roh)), xyz);
    assert.equal(rasterAlsTin(0, 1, 2, 2, aufZentimeter(new Float32Array([1.234, 1.236, 2, 3]))), 'TIN Z (((0.25 0.75 1.23, 0.75 0.75 1.24, 0.75 0.25 3, 0.25 0.75 1.23)), ((0.25 0.75 1.23, 0.75 0.25 3, 0.25 0.25 2, 0.25 0.75 1.23)))');
  });

  it('hrefJeKachel: neueste Ausgabe, genau diese Kachel, Asset 0.5 m', () => {
    const f = (id: string, ...hrefs: string[]) => ({ id, assets: Object.fromEntries(hrefs.map((h, i) => [String(i), { href: h }])) });
    const features = [
      f('swissalti3d_2019_2688-1256', 'https://data.geo.admin.ch/a/swissalti3d_2019_2688-1256_0.5_2056_5728.tif'),
      f('swissalti3d_2021_2688-1256', 'https://data.geo.admin.ch/a/swissalti3d_2021_2688-1256_2_2056_5728.tif',
        'https://data.geo.admin.ch/a/swissalti3d_2021_2688-1256_0.5_2056_5728.tif'),
      f('swissalti3d_2023_12688-1256', 'https://data.geo.admin.ch/a/x_0.5_2056_1.tif'),
    ];
    assert.equal(hrefJeKachel(features, 2688, 1256), 'https://data.geo.admin.ch/a/swissalti3d_2021_2688-1256_0.5_2056_5728.tif');
    assert.equal(hrefJeKachel(features, 2689, 1256), undefined);
  });
});
