/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * UMG.3 (David 2.12.): Gelände (swissALTI3D) und Nachbargebäude mit Dach (swissBUILDINGS3D) für die Anzeige, mit dem Umgebungs-Import
 * von LTplus (@ifc-lite/site-context). Nur Anzeige: gemessen wird mit dem Terrain-TIN des Kerns und der amtlichen
 * Vermessung. Alles in LV95 (E, N) und LN02.
 */

import type { SiteContextFeature, SiteContextLayer } from '@ifc-lite/site-context';
import { baseFootprint, overlapArea, ringArea } from './grundriss';
import type { WeiteLinien } from './umgebungWeit';

export type Pt = readonly [number, number];
export type Kasten = readonly [number, number, number, number];
export const TEXT_SWISSTOPO = '© swisstopo';

/** Rasterweite des Anzeige-Geländes, m. 1 m: ein Feld von 170 m gibt rund 58 000 Dreiecke (0.5 m: 230 000). */
export const ANZEIGE_RASTER_M = 1;
/** GIS-Feld des Laufs: eigene Liegenschaft ± 60 m (wie RAND_M der Geodienste). */
export const FELD_RAND_M = 15;
/** Grösser oder länger zählt als Strassen- oder Grossparzelle und bestimmt den Ausschnitt nicht. */
const NACHBAR_FLAECHE = 3, NACHBAR_LAENGE_M = 60;
/** Rand um alles Gezeichnete, m. */
const RAND_M = 5;
/** Nach dieser Zeit bleibt es bei der kleinen Anzeige. */
export const LADEN_TIMEOUT_MS = 60_000;

export interface Gebaeude { name: string; punkte: Float64Array; dach: Uint32Array; wand: Uint32Array }
export interface GeladeneUmgebung {
  /** Dreiecksnetz in LV95/LN02 */
  gelaende?: { punkte: Float64Array; indices: Uint32Array };
  gebaeude?: Gebaeude[];
  /** UMG.4: Parzellen und Abstandslinien im ganzen Feld des Geländes (umgebungWeit.ts) */
  linien?: WeiteLinien;
  hinweise: string[];
}
export type LadeUmgebung = (kasten: Kasten, signal: AbortSignal) => Promise<GeladeneUmgebung>;

/** David 17.12.: Ausschnitt der Anzeige: die eigene Parzelle und die angrenzenden, ganz; Strassenparzellen und andere sehr grosse oder lange nicht. */
export function anzeigeKasten(eigene: ReadonlyArray<readonly Pt[]>, nachbarn: ReadonlyArray<readonly Pt[]>): Kasten | undefined {
  let k: Kasten = [Infinity, Infinity, -Infinity, -Infinity];
  const nimm = (r: readonly Pt[], rand: number) => r.forEach(([e, n]) => { k = [Math.min(k[0], e - rand), Math.min(k[1], n - rand), Math.max(k[2], e + rand), Math.max(k[3], n + rand)]; });
  const laenge = (r: readonly Pt[]) => Math.max(...[0, 1].map((i) => Math.max(...r.map((p) => p[i])) - Math.min(...r.map((p) => p[i]))));
  const flaeche = (r: readonly Pt[]) => Math.abs(ringArea(xy(r)));
  const eigenF = eigene.reduce((s, r) => s + flaeche(r), 0), eigenL = Math.max(0, ...eigene.map(laenge));
  eigene.forEach((r) => nimm(r, FELD_RAND_M));
  nachbarn.filter((r) => flaeche(r) <= NACHBAR_FLAECHE * eigenF && laenge(r) <= Math.max(NACHBAR_LAENGE_M, eigenL)).forEach((r) => nimm(r, RAND_M));
  return k.every(Number.isFinite) ? k : undefined;
}

/** Grundriss eines Gebäudes (konvexe Hülle der untersten Punkte, wie LTplus), Gegenuhrzeigersinn. */
export type Umrissflaeche = Array<{ x: number; y: number }>;
export const grundriss = (g: Gebaeude): Umrissflaeche => baseFootprint(g.punkte);
const xy = (r: readonly Pt[]) => r.map(([x, y]) => ({ x, y }));
/** Anteil des Gebäudegrundrisses, der im Ring liegt (0–1). */
export const anteil = (u: Umrissflaeche, ring: readonly Pt[]): number => overlapArea(xy(ring), u) / (Math.abs(ringArea(u)) || Infinity);
/** Überlappung von Gebäudegrundriss und Ring, an der kleineren Fläche. */
export const ueberlappung = (u: Umrissflaeche, ring: readonly Pt[]): number =>
  overlapArea(xy(ring), u) / (Math.min(Math.abs(ringArea(u)), Math.abs(ringArea(xy(ring)))) || Infinity);

/** ERS.1: steht dieses 3D-Gebäude auf einem weggelassenen AV-Gebäude der eigenen Parzelle (Ersatzbau)? Dann wird es nicht gezeichnet. */
export const aufErsetztem = (u: Umrissflaeche, ersetzt: ReadonlyArray<readonly Pt[]> | undefined): boolean => !!ersetzt?.some((r) => ueberlappung(u, r) >= 0.5);

const punkteVon = (f: SiteContextFeature): Float64Array => Float64Array.from(f.mesh!.positions, (v, i) => v + f.origin[i % 3]);
const schichtFehler = (l: SiteContextLayer): string => l.issues.find((i) => i.severity === 'error')?.message ?? 'keine Daten';

export function gelaendeAus(l: SiteContextLayer): GeladeneUmgebung['gelaende'] {
  const teile = l.features.filter((f) => f.mesh && f.attributes.part === 'surface');   // ohne die Schürze am Rand
  if (!teile.length) return undefined;
  const punkte = new Float64Array(teile.reduce((n, f) => n + f.mesh!.positions.length, 0));
  const indices = new Uint32Array(teile.reduce((n, f) => n + f.mesh!.indices.length, 0));
  let p = 0, q = 0;
  for (const f of teile) {
    const von = p / 3;
    punkte.set(punkteVon(f), p);
    f.mesh!.indices.forEach((i, j) => { indices[q + j] = i + von; });
    p += f.mesh!.positions.length;
    q += f.mesh!.indices.length;
  }
  return { punkte, indices };
}

export function gebaeudeAus(l: SiteContextLayer): Gebaeude[] {
  return l.features.filter((f) => f.mesh).map((f) => {
    const m = f.mesh!, teil = (name: string) => Uint32Array.from((m.parts ?? []).filter((p) => p.name === name).flatMap((p) => [...m.indices.subarray(p.firstIndex, p.firstIndex + p.indexCount)]));
    const dach = teil('roof');
    return { name: f.name, punkte: punkteVon(f), dach, wand: m.parts ? teil('wall') : m.indices };
  });
}

/** Adresse des Draco-Decoders (WebAssembly), den die Gebäudekacheln brauchen; erst beim Laden, ein Test ersetzt sie. */
const dracoAdresse = async (): Promise<string> => (await import('@ifc-lite/tiles3d/draco_decoder.wasm?url')).default;

/** Lädt beide Schichten gleichzeitig; was fehlt oder zu lange dauert, fehlt mit Hinweis. Wirft nur beim Abbruch von aussen. */
export async function ladeUmgebung(kasten: Kasten, signal: AbortSignal, o: { fetch?: typeof fetch; draco?: () => Promise<string>; timeout_ms?: number } = {}): Promise<GeladeneUmgebung> {
  const t0 = performance.now();
  const { buildSiteContext, swisstopoOnlyFetch } = await import('@ifc-lite/site-context');
  const { createSwissGeodata } = await import('@ifc-lite/geodata-ch');
  const frist = AbortSignal.any([signal, AbortSignal.timeout(o.timeout_ms ?? LADEN_TIMEOUT_MS)]);
  // Bereichsanfragen (COG) ohne HTTP-Cache: sie kamen daraus mit falschen Bytes (TS.V11c, terrain.ts clientOhneCache); alles andere
  // (Kacheln der Gebäude, Verzeichnisse) darf der Browser behalten (David 17.12.: Tempo)
  const holen = swisstopoOnlyFetch((u, init) => (o.fetch ?? globalThis.fetch)(u, { ...init, ...(new Headers(init?.headers).has('range') ? { cache: 'no-store' as const } : {}), signal: init?.signal ? AbortSignal.any([init.signal, frist]) : frist }));
  const gemeinsam = {
    centre: { x: (kasten[0] + kasten[2]) / 2, y: (kasten[1] + kasten[3]) / 2 },
    radius: Math.max(kasten[2] - kasten[0], kasten[3] - kasten[1]) / 2,
    geodata: createSwissGeodata({ fetch: holen, maxRetries: 1 }), signal: frist,
  };
  const schicht = async (art: 'terrain' | 'buildings'): Promise<SiteContextLayer> => {
    const buildings = art === 'buildings' ? await (o.draco ?? dracoAdresse)().then((url) => ({ fetch: holen, dracoModuleOptions: { locateFile: () => url } })) : undefined;
    const d = await buildSiteContext({ ...gemeinsam, layers: [art], resolution: ANZEIGE_RASTER_M, buildings });
    return d.layers[0];
  };
  const [g, h] = await Promise.allSettled([schicht('terrain'), schicht('buildings')]);
  if (signal.aborted) throw signal.reason;
  const text = (err: unknown) => (frist.aborted ? 'Zeit abgelaufen' : err instanceof Error ? err.message.split('\n')[0] : String(err));
  const aus: GeladeneUmgebung = { hinweise: [] };
  if (g.status === 'fulfilled') aus.gelaende = gelaendeAus(g.value);
  if (!aus.gelaende) aus.hinweise.push(`Anzeige: nur kleines Gelände, swissALTI3D nicht geladen (${g.status === 'fulfilled' ? schichtFehler(g.value) : text(g.reason)})`);
  if (h.status === 'fulfilled' && (h.value.features.length || h.value.complete)) aus.gebaeude = gebaeudeAus(h.value);
  else aus.hinweise.push(`Anzeige: Nachbargebäude ohne Dachform, swissBUILDINGS3D nicht geladen (${h.status === 'fulfilled' ? schichtFehler(h.value) : text(h.reason)})`);
  if (aus.gelaende) {
    const s = (2 * gemeinsam.radius).toFixed(0);
    aus.hinweise.push(`Anzeige: Gelände ${s} × ${s} m, swissALTI3D im ${ANZEIGE_RASTER_M}-m-Raster, ${aus.gelaende.indices.length / 3} Dreiecke (${TEXT_SWISSTOPO}; nur Anzeige, keine Messquelle), geladen in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
  }
  return aus;
}
