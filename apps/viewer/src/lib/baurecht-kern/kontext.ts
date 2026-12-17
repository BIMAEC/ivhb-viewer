/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * TS.V: Kontext des Prüfkerns (Kontext in pakete/baurecht/src/index.ts), vom Viewer selbst geholt:
 *   - Soll: Variante A die Zonendatei der Gemeinde (ZIELBILD_ZONEN), Variante B die Zonendatei aus den drei Atlas-Teilen (Vorlauf.sollB);
 *   - ALT.1 (D41): Zone und Parzellenfläche (ivhb:katasterFlaeche) aus dem Vorlauf (einKlick.ts), mit denselben Diensten und derselben
 *     Rundung wie kontextLive des Kerns (zonen.parzellenFlaecheM2 auf 2 Stellen), nicht mehr aus dem Ist-Graphen der alten Prüfung;
 *   - Geodienste je Schlüssel als {wkt, merkmale} in EPSG:2056 wie kontext_py: umgebung.ts (TS.V4);
 *   - Terrain als Rückruf: terrainStac des Kerns (TS.K1), swissALTI3D 0.5 m über STAC und geotiff.js (TB.1), Kasten um die Umrisse plus 6 m, Rasterpunkte
 *     wie alti05_gelaende (Python), Dreiecke je Rasterzelle.
 * Geodienste und Terrain gehen nur ins Urteil ein, wenn der Kern selbst misst (kontext.messen, V2).
 */

import proj4 from 'proj4';
import * as kern from '@pruefung/baurecht';
import { zielbildZonendatei } from '@/lib/rdf/zielbildPruefung';
import type { KontextDaten } from './pruefeImWorker';

export type Variante = 'A' | 'B';

/** ALT.1: was der Vorlauf für den Kontext liefert (Zielparzelle und erste Zone der Nutzungsplanung, wie kontextLive des Kerns). */
export interface VorlaufKontext {
  /** erste Zone der Nutzungsplanung GIS-ZH (kontextLive: zonen.zonen[0]) */
  zone: { gemeinde?: string; code: string };
  /** Parzellenfläche (kontextLive: zonen.parzellenFlaecheM2.toFixed(2)) */
  katasterFlaeche: string;
  /** Ring der Zielparzelle in LV95, für die Geodienste */
  ring: Array<[number, number]>;
}

/** Soll (Zonen-Turtle) je Variante; ohne Text, wenn die Variante nicht geht (Grund dabei). B kommt nur aus dem Vorlauf (sollB). */
export function sollFuer(zone: { gemeinde?: string; code?: string } | undefined, variante: Variante, sollB?: { text: string; quelle: string }):
  { text?: string; grund?: string; quelle: string } {
  if (variante === 'A') {
    const d = zielbildZonendatei(zone?.gemeinde, zone?.code);
    return d ? { text: d.text, quelle: `Zonendatei ${d.gemeinde} ${d.code}` } : { grund: 'keine Zonendatei in Zielbild-Form für diese Zone', quelle: 'Zonendatei' };
  }
  return sollB ? { text: sollB.text, quelle: sollB.quelle } : { grund: 'erst «Prüfen B» (Atlas) laufen lassen', quelle: 'Atlas' };
}

/** Kontext ohne Geodienste und Terrain: Soll, Parzellenfläche aus dem Vorlauf, Messgraph (nur als Datei, für den Vergleich). */
export function kontextAusVorlauf(k: VorlaufKontext, zonen: string, modell: string, messwerte?: string): KontextDaten {
  return {
    modell,
    zonen,
    katasterFlaeche: k.katasterFlaeche,
    ...(messwerte !== undefined ? { messwerte } : {}),
  };
}

// ---------------------------------------------------------------------------------------------- Terrain (STAC, TB.1)

// TS.K1 (D17): der Terrain-Code liegt im Prüfkern (pakete/baurecht/src/kontext/terrain.ts, unverändert), gleich für Viewer und CLI;
// der Viewer gibt proj4 und geotiff hinein.
export { kastenUm, rasterAlsTin, erlaubteKachel, TERRAIN_TIMEOUT_MS, kachelnUm, rasterAusKacheln, hrefJeKachel, aufZentimeter } from '@pruefung/baurecht';

/** Eine geöffnete Kachel: Ursprung (oben links), Grösse in Pixeln, Lesen eines Fensters [i0, j0, i1, j1) zeilenweise von oben. */
export interface KachelBild {
  ox: number; oy: number; breite: number; hoehe: number;
  lies(fenster: [number, number, number, number]): Promise<ArrayLike<number>>;
}

/** Terrain-Rückruf für den Kern: terrainStac des Kerns mit proj4 (LV95 -> WGS84) und geotiff.js aus dem Viewer.
 *  KT.2: mit `ring` (Parzelle in LV95) umfasst der Kasten Parzelle und Baukörper (Rand wie bisher), wie der Live-Kontext der CLI
 *  (pakete/baurecht/src/kontext/live.ts, KT.1); so misst der Kern Hangneigung und Falllinie über das Grundstück gleich wie die CLI. */
/** API.1 (GRZ.1): Rand um die Parzelle für den Vorabruf; das Terrain der Prüfung (Parzelle und Baukörper ± 6 m) liegt darin, dann nimmt
 *  terrainStac die gemerkte STAC-Antwort und die geöffneten Kacheln. */
const VORAB_RAND_M = 30;
/** API.1 (GRZ.1): STAC und Kacheln um die Parzelle holen, sobald die Parzelle bekannt ist, parallel zu Umgebung und Rezepten. Wirft nie. */
export async function terrainVorwaermen(ring: ReadonlyArray<readonly [number, number]>): Promise<void> {
  if (!ring.length) return;
  const es = ring.map((p) => p[0]), ns = ring.map((p) => p[1]);
  const kasten: [number, number, number, number] = [Math.min(...es) - VORAB_RAND_M, Math.min(...ns) - VORAB_RAND_M, Math.max(...es) + VORAB_RAND_M, Math.max(...ns) + VORAB_RAND_M];
  try { await kern.terrainVorwaermen(kasten, { nachWgs84: (e, n) => proj4(kern.LV95_PROJ4, 'WGS84', [e, n]), geotiff: await import('geotiff') }); } catch { /* nur Vorabruf */ }
}

export async function terrainStac(umrisse: string[], ring?: ReadonlyArray<readonly [number, number]>): Promise<string> {
  const mit = ring?.length ? [...umrisse, `POLYGON((${ring.map(([e, n]) => `${e} ${n}`).join(', ')}))`] : umrisse;
  return kern.terrainStac(mit, { nachWgs84: (e, n) => proj4(kern.LV95_PROJ4, 'WGS84', [e, n]), geotiff: await import('geotiff') });
}
