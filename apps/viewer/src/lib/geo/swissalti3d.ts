/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * TS.H3 (David 30.11.: im Viewer dasselbe Terrain wie in der Prüfung, die neueste Ausgabe im engsten Raster, nur Schweiz):
 * swissALTI3D 0.5 m über STAC mit dem Code des Prüfkerns (terrainRasterStac, hoeheImRaster in pakete/baurecht/src/kontext/terrain.ts).
 * Die 3D-Anzeige, die Höhen der Viewer-Messung und die Prüfung lesen so dieselben Rasterpunkte (neueste Ausgabe je Kachel, cm) und
 * dieselben Dreiecke. Ausserhalb der Schweiz gibt es kein Terrain (kein Ersatz aus einem globalen Modell), nur die Meldung
 * {@link TERRAIN_NUR_SCHWEIZ}.
 */

import proj4 from 'proj4';
import * as kern from '@pruefung/baurecht/terrain';

export interface Lv95Punkt { e: number; n: number }
export type Kasten = [number, number, number, number];

export const TERRAIN_NUR_SCHWEIZ = 'Terrain nur in der Schweiz verfügbar';
export const SWISSALTI3D_RASTER_M = 0.5;
export const SWISSALTI3D_QUELLE = 'swissALTI3D 0.5 m (STAC, neueste Ausgabe)';

/** Grobe Ausdehnung der Schweiz in LV95; ausserhalb hat swissALTI3D keine Kachel. */
const LV95_SCHWEIZ = { eMin: 2_485_000, eMax: 2_834_000, nMin: 1_075_000, nMax: 1_296_000 };
export function inDerSchweiz(p: Lv95Punkt): boolean {
  return p.e >= LV95_SCHWEIZ.eMin && p.e <= LV95_SCHWEIZ.eMax && p.n >= LV95_SCHWEIZ.nMin && p.n <= LV95_SCHWEIZ.nMax;
}

/** Ein Kasten bis zu dieser Seitenlänge wird als ein Raster geholt; sonst je Punkt ein kleiner Kasten. */
const KASTEN_MAX_M = 300;

let werkzeuge: Promise<kern.TerrainWerkzeuge> | undefined;
function terrainWerkzeuge(): Promise<kern.TerrainWerkzeuge> {
  werkzeuge ??= import('geotiff').then((geotiff) => ({
    nachWgs84: (e: number, n: number) => proj4(kern.LV95_PROJ4, 'WGS84', [e, n]),
    geotiff: geotiff as unknown as kern.GeotiffModul,
  }));
  return werkzeuge;
}

/** Geladene Raster der Sitzung (neueste zuerst): eine Prüfung fragt die Höhen in vielen kleinen Schüben; ein Raster, das den Kasten
 *  schon deckt, wird wiederverwendet (gleiche Kacheln, gleiche Werte). */
const RASTER_CACHE_MAX = 8;
const rasterCache: kern.TerrainRaster[] = [];
/** Deckt das Raster den Kasten (alle Punkte im Kasten liegen zwischen Rastermitten)? */
function deckt(r: kern.TerrainRaster, [e0, n0, e1, n1]: Kasten): boolean {
  return e0 >= r.e0 + 0.25 && e1 <= r.e0 + 0.25 + 0.5 * (r.breite - 1) && n1 <= r.n1 - 0.25 && n0 >= r.n1 - 0.25 - 0.5 * (r.hoehe - 1);
}
/** Leert den Cache (Tests). */
export function leereTerrainCache(): void { rasterCache.length = 0; }

/** TS.H4: Meldungen zum Terrain für die Hinweise der Prüfung (nicht nur Konsole): «Terrain nicht in LN02 …» aus dem Prüfkern
 *  (`hinweis` von terrainRasterStac) und {@link TERRAIN_NUR_SCHWEIZ}. Die Prüfung leert sie beim Start und nimmt sie zu den Hinweisen. */
const meldungen = new Set<string>();
/** Hinweise des Kerns je geladenem Raster: ein Raster aus dem Cache meldet sie wieder. */
const rasterHinweise = new WeakMap<kern.TerrainRaster, string[]>();
export function meldeTerrain(text: string): void { meldungen.add(text); }
export function leereTerrainMeldungen(): void { meldungen.clear(); }
/** Die gesammelten Meldungen (in der Reihenfolge ihres ersten Auftretens); leert die Sammlung. */
export function nimmTerrainMeldungen(): string[] { const m = [...meldungen]; meldungen.clear(); return m; }
function meldeRaster(r: kern.TerrainRaster): void { for (const h of rasterHinweise.get(r) ?? []) meldungen.add(h); }

/** Raster der 0.5-m-Punkte im Kasten (LV95), wie die Prüfung es misst. Wirft ausserhalb der Schweiz mit {@link TERRAIN_NUR_SCHWEIZ}. */
export async function terrainRasterLv95(kasten: Kasten): Promise<kern.TerrainRaster> {
  if (!inDerSchweiz({ e: kasten[0], n: kasten[1] }) || !inDerSchweiz({ e: kasten[2], n: kasten[3] })) {
    meldeTerrain(TERRAIN_NUR_SCHWEIZ);
    throw new Error(TERRAIN_NUR_SCHWEIZ);
  }
  const hinweise: string[] = [];
  const r = await kern.terrainRasterStac(kasten, await terrainWerkzeuge(), (h) => {
    meldeTerrain(h);   // sofort: auch wenn danach eine Kachel nicht lädt
    if (!hinweise.includes(h)) hinweise.push(h);
  });
  rasterHinweise.set(r, hinweise);
  rasterCache.unshift(r);
  rasterCache.length = Math.min(rasterCache.length, RASTER_CACHE_MAX);
  return r;
}

/** Ein Raster, das den Kasten deckt: aus dem Cache, sonst neu geladen mit {@link VORRAT_M} Rand (für die nächsten Schübe). */
const VORRAT_M = 40;
/** Laufende Ladungen (gleichzeitige Schübe warten auf dieselbe), mit ihrem Kasten. */
const laufend: Array<{ k: Kasten; p: Promise<kern.TerrainRaster> }> = [];
async function rasterFuer(k: Kasten): Promise<kern.TerrainRaster> {
  const r = rasterCache.find((x) => deckt(x, k));
  if (r) { meldeRaster(r); return r; }
  const innen = (a: Kasten, b: Kasten) => a[0] >= b[0] + 0.5 && a[1] >= b[1] + 0.5 && a[2] <= b[2] - 0.5 && a[3] <= b[3] - 0.5;
  const l = laufend.find((x) => innen(k, x.k));
  if (l) return l.p;
  const gross: Kasten = [k[0] - VORRAT_M, k[1] - VORRAT_M, k[2] + VORRAT_M, k[3] + VORRAT_M];
  const eintrag = { k: gross, p: terrainRasterLv95(gross) };
  laufend.push(eintrag);
  try { return await eintrag.p; } finally { laufend.splice(laufend.indexOf(eintrag), 1); }
}

/**
 * Terrainhöhen (m ü. M., LN02) an LV95-Punkten, aus dem TIN der Prüfung (hoeheImRaster). `null` ausserhalb der Schweiz (mit
 * Konsolenmeldung {@link TERRAIN_NUR_SCHWEIZ}) oder wenn das Terrain nicht lädt.
 */
export async function hoehenLv95(punkte: readonly Lv95Punkt[]): Promise<(number | null)[]> {
  const aus: (number | null)[] = punkte.map(() => null);
  const innen = punkte.map((p, i) => [p, i] as const).filter(([p]) => inDerSchweiz(p));
  if (innen.length < punkte.length) meldeTerrain(TERRAIN_NUR_SCHWEIZ);
  if (innen.length < punkte.length) console.warn(`[swissalti3d] ${TERRAIN_NUR_SCHWEIZ} (${punkte.length - innen.length} von ${punkte.length} Punkten ausserhalb)`);
  if (!innen.length) return aus;
  const rand = 1;   // Punkte auf dem Rand des Kastens brauchen die Nachbarpunkte des Rasters
  const kastenUm = (ps: ReadonlyArray<Lv95Punkt>): Kasten => [
    Math.min(...ps.map((p) => p.e)) - rand, Math.min(...ps.map((p) => p.n)) - rand,
    Math.max(...ps.map((p) => p.e)) + rand, Math.max(...ps.map((p) => p.n)) + rand,
  ];
  const k = kastenUm(innen.map(([p]) => p));
  const gruppen = k[2] - k[0] <= KASTEN_MAX_M && k[3] - k[1] <= KASTEN_MAX_M ? [innen] : innen.map((x) => [x]);
  for (const g of gruppen) {
    try {
      const r = await rasterFuer(kastenUm(g.map(([p]) => p)));
      for (const [p, i] of g) aus[i] = kern.hoeheImRaster(r, p.e, p.n) ?? null;
    } catch (err) {
      console.warn('[swissalti3d] Terrain nicht geladen:', err);
    }
  }
  return aus;
}
