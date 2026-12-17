/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * UMG.4 (David 3.12.: «schau, dass für das ganze terrain die parzellen / katasterlinien etc da sind»): Liegenschaften und Abstandslinien
 * für das ganze grosse Gelände der Anzeige, nicht nur für das Feld des Laufs (eigene Liegenschaft ± 60 m). Nur Anzeige: die Prüfung
 * liest weiter ihre eigenen Geodienste (umgebungHolen im Kern), hieran ändert sich nichts. Dieselben Ebenen und Filter wie
 * umgebungHolen (pakete/baurecht/src/kontext/umgebung.ts), eine Abfrage je Ebene für das ganze Feld, auf ein 100-m-Raster gerundet und
 * je Sitzung gemerkt: derselbe Ort fragt den Geodienst nur einmal.
 */

import { protokollFetch, QUELLE_EBENE, wfsAbfrageMit, type Abruf } from '@pruefung/baurecht';
import type { Ebene, WfsAbfrage, WfsFeature } from './umgebung';
import type { Kasten, Pt } from './umgebungLtplus';

export type WeiteLinienArt = 'verkehrsbaulinien' | 'waldabstandslinien' | 'gewaesserabstandslinien';
export interface WeiteLinien {
  /** Aussenringe aller Liegenschaften im Feld (LV95), die eigene eingeschlossen */
  parzellen?: Array<readonly Pt[]>;
  /** UMG.6: je Liegenschaft ihre Nummer (Feld `nummer`, GIS-ZH) und EGRID mit dem grössten Ring, für die Beschriftung */
  nummern?: Array<{ nummer: string; egrid?: string; ring: readonly Pt[] }>;
  /** Abstandslinien je Art als LINESTRING (LV95); fehlt eine Art, kam keine Antwort */
  abstandslinien?: Partial<Record<WeiteLinienArt, Array<{ wkt: string }>>>;
  hinweise: string[];
  /** UMG.7: während des Ladens abgebrochen (Modell entfernt); nichts davon zeichnen */
  abgebrochen?: boolean;
}

/**
 * UMG.7 (Kann-Punkte der Durchsichten): die Abfragen der Anzeige
 * - brechen ab, wenn das Modell geht (weiteLinienAbbrechen, aus overlay3d), und der Speicher wird dann geleert;
 * - holen höchstens HOECHSTENS_TREFFER Objekte je Ebene (WFS 2.0 COUNT), mehr wird mit Hinweis weggelassen;
 * - stehen wie die des Kerns im Abrufprotokoll (GEO.1, protokollFetch: Quelle, Adresse, Zeit, Status, Bytes, SHA-256).
 */
export const HOECHSTENS_TREFFER = 5000;
/** Höchstens so viele Felder × Ebenen gemerkt; das älteste geht zuerst. */
export const HOECHSTENS_GEMERKT = 32;
let abbruch = new AbortController();
const abrufe: Abruf[] = [];
/** Das Abrufprotokoll der Anzeige in dieser Sitzung (GEO.1-Form; der Kern führt seines im Lauf). */
export const anzeigeAbrufe = (): readonly Abruf[] => abrufe;

/** fetch der Anzeige: bricht mit dem Modell ab. */
const mitAbbruch: typeof fetch = (input, init) =>
  globalThis.fetch(input, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, abbruch.signal]) : abbruch.signal });
/** Höchstens HOECHSTENS_TREFFER + 1 Objekte je Abfrage (daran ist «mehr» erkennbar); so steht die Adresse auch im Protokoll. */
const mitObergrenze = (input: Parameters<typeof fetch>[0]): string => {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
  url.searchParams.set('COUNT', String(HOECHSTENS_TREFFER + 1));
  return url.toString();
};
export const wfsAnzeige: WfsAbfrage = wfsAbfrageMit((e) => (input, init) => protokollFetch(abrufe, QUELLE_EBENE[e], mitAbbruch)(mitObergrenze(input), init));

/** Modell entfernt: laufende Abfragen abbrechen und den Speicher leeren. */
export function weiteLinienAbbrechen(): void {
  abbruch.abort();
  abbruch = new AbortController();
  gemerkt.clear();
}

/** Raster, auf das das Feld nach aussen gerundet wird (Cache-Schlüssel), m. */
export const RASTER_M = 100;
/** Wie umgebungHolen: nur rechtskräftige, gerichtete Linien der jeweiligen Art. */
const FILTER: Record<WeiteLinienArt, (e: Record<string, unknown>) => boolean> = {
  verkehrsbaulinien: (e) => e.typ_txt === 'Baulinie.Verkehr',
  waldabstandslinien: (e) => e.typ_txt === 'Waldabstandslinie' && e.rechtsstatus === 'inKraft',
  gewaesserabstandslinien: (e) => (e.rechtsstatus ?? 'inKraft') === 'inKraft',
};

/** Das Quadrat, das das grosse Gelände deckt (Mitte und halbe Kante wie ladeUmgebung), nach aussen auf RASTER_M gerundet. */
export function feldDesGelaendes(k: Kasten): Kasten {
  const r = Math.max(k[2] - k[0], k[3] - k[1]) / 2, e = (k[0] + k[2]) / 2, n = (k[1] + k[3]) / 2;
  const ab = (x: number) => Math.floor(x / RASTER_M) * RASTER_M, auf = (x: number) => Math.ceil(x / RASTER_M) * RASTER_M;
  return [ab(e - r), ab(n - r), auf(e + r), auf(n + r)];
}

const gemerkt = new Map<string, Promise<WfsFeature[]>>();
/** Für Tests: den Speicher leeren. */
export const weiteLinienVergessen = (): void => gemerkt.clear();

function abfrage(wfs: WfsAbfrage, ebene: Ebene, feld: Kasten): Promise<WfsFeature[]> {
  const schluessel = `${ebene}|${feld.join(',')}`;
  const da = gemerkt.get(schluessel);
  if (da) return da;
  const p = wfs(ebene, feld);
  gemerkt.set(schluessel, p);
  while (gemerkt.size > HOECHSTENS_GEMERKT) gemerkt.delete(gemerkt.keys().next().value!);
  p.catch(() => gemerkt.delete(schluessel));   // ein Fehler wird nicht gemerkt
  return p;
}

type Koord = ReadonlyArray<readonly number[]>;
const ringeVon = (g: WfsFeature['geometry']): Koord[] => {
  const c = g?.coordinates as Koord[] | Koord[][] | undefined;
  return g?.type === 'Polygon' ? [(c as Koord[])[0]] : g?.type === 'MultiPolygon' ? (c as Koord[][]).map((p) => p[0]) : [];
};
const linienVon = (g: WfsFeature['geometry']): Koord[] => {
  const c = g?.coordinates as Koord | Koord[] | undefined;
  return g?.type === 'LineString' ? [c as Koord] : g?.type === 'MultiLineString' ? (c as Koord[]) : [];
};
/** Der Ring mit der grössten Fläche (Teile einer Liegenschaft: beschriftet wird der grösste). */
function groessterRing(ringe: Koord[]): Pt[] | undefined {
  const flaeche = (r: Koord) => Math.abs(r.reduce((a, p, i) => { const q = r[(i + 1) % r.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
  const r = ringe.filter((x) => x.length >= 3).sort((a, b) => flaeche(b) - flaeche(a))[0];
  return r?.map((q) => [q[0], q[1]] as const);
}
const linestring = (p: Koord) => `LINESTRING (${p.map((q) => `${q[0]} ${q[1]}`).join(', ')})`;

/**
 * Holt Liegenschaften und Abstandslinien im Feld des grossen Geländes; was nicht kommt, fehlt mit Hinweis. Wirft nicht. UMG.6: `nur`
 * wählt die Ebenen (Site context: nur, was angekreuzt ist); ohne Angabe alle.
 */
export async function ladeLinienWeit(kasten: Kasten, wfs: WfsAbfrage = wfsAnzeige, nur: { parzellen?: boolean; linien?: boolean } = { parzellen: true, linien: true }): Promise<WeiteLinien> {
  const feld = feldDesGelaendes(kasten), aus: WeiteLinien = { hinweise: [] }, signal = abbruch.signal;
  const text = (err: unknown) => (err instanceof Error ? err.message.split('\n')[0] : String(err));
  const arten = nur.linien ? (Object.keys(FILTER) as WeiteLinienArt[]) : [];
  // UMG.7: höchstens HOECHSTENS_TREFFER je Ebene
  const kappen = (ebene: Ebene) => (fs: WfsFeature[]) => {
    if (fs.length <= HOECHSTENS_TREFFER) return fs;
    aus.hinweise.push(`Anzeige: ${ebene} mehr als ${HOECHSTENS_TREFFER} Objekte im Feld, nur die ersten ${HOECHSTENS_TREFFER} gezeichnet`);
    return fs.slice(0, HOECHSTENS_TREFFER);
  };
  const [lieg, ...linien] = await Promise.allSettled([nur.parzellen ? abfrage(wfs, 'liegenschaften', feld).then(kappen('liegenschaften')) : Promise.resolve(null),
    ...arten.map((a) => abfrage(wfs, a, feld).then(kappen(a)))]);
  if (signal.aborted) return { hinweise: [], abgebrochen: true };
  if (lieg.status === 'fulfilled') {
    if (lieg.value) aus.parzellen = lieg.value.flatMap((f) => ringeVon(f.geometry)).filter((r) => r.length >= 3).map((r) => r.map((q) => [q[0], q[1]] as const));
    if (lieg.value) aus.nummern = lieg.value.flatMap((f) => {
      const nr = f.properties?.nummer, egrid = f.properties?.egris_egrid, ring = groessterRing(ringeVon(f.geometry));
      return nr != null && String(nr) && ring ? [{ nummer: String(nr), ...(typeof egrid === 'string' && egrid ? { egrid } : {}), ring }] : [];
    });
  }
  else aus.hinweise.push(`Anzeige: Parzellen nur im Feld des Laufs, Liegenschaften im ganzen Gelände nicht geladen (${text(lieg.reason)})`);
  if (nur.linien) aus.abstandslinien = {};
  arten.forEach((art, i) => {
    const r = linien[i];
    if (r.status === 'rejected') { aus.hinweise.push(`Anzeige: ${art} nur im Feld des Laufs (${text(r.reason)})`); return; }
    aus.abstandslinien![art] = (r.value ?? []).filter((f) => FILTER[art](f.properties ?? {}) && ['links', 'rechts'].includes(String(f.properties?.wirksamkeit)))
      .flatMap((f) => linienVon(f.geometry)).filter((l) => l.length >= 2).map((l) => ({ wkt: linestring(l) }));
  });
  const s = feld[2] - feld[0];
  aus.hinweise.push(`Anzeige: Parzellen und Abstandslinien im Feld ${s} × ${feld[3] - feld[1]} m (WFS GIS-ZH, nur Anzeige; geprüft wird mit den Geodiensten des Laufs)`);
  return aus;
}
