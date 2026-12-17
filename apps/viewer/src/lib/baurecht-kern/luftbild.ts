/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * UMG.5 (David 3.12.: «mit toggle zum das luftbild auflegen»): SWISSIMAGE als Textur auf dem gezeichneten Gelände, Schalter «Luftbild»,
 * Standard aus. Nur Anzeige. Wiederverwendet von LTplus: die Ebene und ihre Quellenangabe (@ifc-lite/geodata-ch, mapLayers), nur
 * swisstopo-Adressen (@ifc-lite/site-context, swisstopoOnlyFetch), die WMS-Abfrage, der Rand und die UV-Umrechnung des Geländeluftbilds
 * (lib/terrain-imagery) und die Texturnetze des Renderers (textureRef, textureBitmap, uvs). Ein Bild je Feld (eine GetMap-Abfrage),
 * gemerkt, bis ein anderes Feld kommt.
 */

import { create } from 'zustand';
import type { MeshData } from '@ifc-lite/geometry';
import { borderedGpuUvs, borderedTexture, type DrapeTexture } from '@/lib/terrain-imagery/raster-texture';
import { wmsRequest } from '@/lib/terrain-imagery/tile-source';

type Kasten = readonly [number, number, number, number];
/** Feinste Auflösung, m je Pixel (SWISSIMAGE 10 cm). */
export const LUFTBILD_RASTER_M = 0.1;
/** Grösste Bildseite, Pixel; ein grösseres Feld bekommt ein gröberes Raster. */
export const LUFTBILD_MAX_PX = 2048;
const EBENE = 'ch.swisstopo.swissimage';
/** Erdton des Geländes (umgebungAnzeige) und Rand des Luftbilds. UMG.5 (David 3.12.: «das terrain bitte nicht transparent»): undurchsichtig. */
export const GELAENDE_FARBE: [number, number, number, number] = [0.55, 0.47, 0.36, 1];

export interface Luftbild { feld: Kasten; textur: DrapeTexture; textureId: number; quelle: string; raster: number }
export const useLuftbild = create<{ an: boolean; laedt: boolean; bild?: Luftbild; fehler?: string }>(() => ({ an: false, laedt: false }));

/** Lage der Geländeecken in LV95 (E, N je Ecke), gemerkt beim Bau des Netzes. */
const lage = new WeakMap<MeshData, Float64Array>();
export function gelaendeInLv95(m: MeshData, en: Float64Array): void { lage.set(m, en); }
/** GXR.1: ein Geländenetz der Umgebung (nicht Gebäude, nicht Linie) */
export const istGelaende = (m: MeshData): boolean => lage.has(m);

let neuZeichnen: () => void = () => {};
/** overlay3d meldet hier, wie die Umgebung neu gezeichnet wird (kein Kreisimport). */
export function luftbildZeichnetMit(f: () => void): void { neuZeichnen = f; }

/** Das Feld aller Geländenetze (LV95); undefined ohne Gelände. */
export function feldVon(netze: readonly MeshData[]): Kasten | undefined {
  let k = [Infinity, Infinity, -Infinity, -Infinity];
  for (const m of netze) {
    const en = lage.get(m);
    if (!en) continue;
    for (let i = 0; i < en.length; i += 2) k = [Math.min(k[0], en[i]), Math.min(k[1], en[i + 1]), Math.max(k[2], en[i]), Math.max(k[3], en[i + 1])];
  }
  return k.every(Number.isFinite) ? (k as unknown as Kasten) : undefined;
}
const deckt = (a: Kasten, b: Kasten) => a[0] <= b[0] && a[1] <= b[1] && a[2] >= b[2] && a[3] >= b[3];

/** Ein Geländenetz mit dem Luftbild als Textur; undefined, wenn es kein Gelände ist. Ausserhalb des Bildes gilt die Randfarbe. */
export function texturiert(m: MeshData, bild: Luftbild): MeshData | undefined {
  const en = lage.get(m);
  if (!en) return undefined;
  const [x0, y0, x1, y1] = bild.feld, uv = new Float64Array(en.length);
  for (let i = 0; i < en.length; i += 2) { uv[i] = (en[i] - x0) / (x1 - x0); uv[i + 1] = (en[i + 1] - y0) / (y1 - y0); }
  return {
    ...m, uvs: borderedGpuUvs(uv, bild.textur.imageWidth, bild.textur.imageHeight),
    textureRef: { textureId: bild.textureId, url: 'SWISSIMAGE', repeatS: false, repeatT: false }, textureBitmap: bild.textur.bitmap,
    color: [1, 1, 1, 1],   // Textur × Grundfarbe: weiss lässt das Bild, wie es ist
  };
}

let naechsteId = -1_900_000_000;   // eigener Bereich, wie die Geländeluftbilder von LTplus (-2e9)
export type Holen = (url: string, init?: RequestInit) => Promise<Response>;

/** Holt SWISSIMAGE über das Feld (eine WMS-GetMap, JPEG) und macht daraus die Textur mit Rand in der Geländefarbe. */
export async function ladeLuftbild(feld: Kasten, rand: readonly [number, number, number], holen: Holen = (u, i) => globalThis.fetch(u, i)): Promise<Luftbild> {
  const [{ swisstopoOnlyFetch }, { createSwissGeodata }] = await Promise.all([import('@ifc-lite/site-context'), import('@ifc-lite/geodata-ch')]);
  const nurSwisstopo = swisstopoOnlyFetch(holen as Parameters<typeof swisstopoOnlyFetch>[0]);
  const ebene = createSwissGeodata({ fetch: nurSwisstopo }).mapLayers().find((l) => l.id === EBENE);
  const wms = ebene?.services.find((s) => s.type === 'WMS');
  if (!ebene || !wms || !('layers' in wms)) throw new Error('SWISSIMAGE ist in @ifc-lite/geodata-ch nicht als WMS beschrieben');
  const seite = Math.max(feld[2] - feld[0], feld[3] - feld[1]);
  const raster = Math.max(LUFTBILD_RASTER_M, Math.ceil((seite / LUFTBILD_MAX_PX) * 100) / 100);
  const anfrage = wmsRequest({ kind: 'wms', url: wms.url, layers: wms.layers, resolution: raster }, 'EPSG:2056', feld);
  if (!anfrage.ok) throw new Error(anfrage.reason);
  const url = new URL(anfrage.value.url);
  url.searchParams.set('FORMAT', 'image/jpeg');   // Luftbild: JPEG ist ein Bruchteil von PNG
  const antwort = await nurSwisstopo(url.toString());
  if (!antwort.ok) throw new Error(`WMS ${antwort.status}`);
  const art = antwort.headers.get('content-type') ?? '';
  if (!art.startsWith('image/')) throw new Error(`WMS ohne Bild (${art || 'ohne Inhaltsart'})`);
  const { width, height, affine } = anfrage.value.placement;
  const bitmap = await createImageBitmap(await antwort.blob());
  try {
    return {
      feld: [affine.c, affine.f - height * raster, affine.c + width * raster, affine.f], raster,
      textur: borderedTexture(bitmap, width, height, rand), textureId: naechsteId++, quelle: `SWISSIMAGE ${ebene.attribution.text}`,
    };
  } finally {
    bitmap.close();
  }
}

/**
 * UMG.7: das Bild (ImageBitmap) schliessen, wenn es nicht mehr gezeichnet wird, und erst, wenn der Renderer die Netze ohne es hat.
 * Der Renderer lädt die Textur synchron hoch: setAuthoringOverlayMeshes → runGpuUpload → appendToBatches → createTexturedMesh →
 * copyExternalImageToTexture (WebGPU kopiert das Bild beim Aufruf); danach liest er die Bitmap nicht mehr. Die GPU-Textur gibt er selbst
 * frei, wenn kein Netz sie mehr nutzt (Referenzzählung in scene.ts). Darum: nach dem Neuzeichnen schliessen (`schliessen`), oder, wenn
 * das Bild mitten im Zeichnen wegfällt (luftbildAuf), am Ende dieses Zeichnens (`nachDemZeichnen`, aus overlay3d).
 */
const offen: Luftbild[] = [];
function schliessen(b: Luftbild | undefined): void { b?.textur.bitmap.close(); }
/** overlay3d ruft dies, nachdem die Netze beim Renderer sind. */
export function luftbildNachDemZeichnen(): void { offen.splice(0).forEach(schliessen); }
/** Das gezeichnete Bild weg; der Aufrufer hat schon ohne es gezeichnet. */
function bildWeg(): void {
  const { bild } = useLuftbild.getState();
  if (!bild) return;
  useLuftbild.setState({ bild: undefined });
  schliessen(bild);
}
/** Modell entfernt (die Umgebung ist schon geleert): Bild weg; ein Bild, das noch lädt, wird beim Eintreffen geschlossen. */
export function luftbildFreigeben(): void {
  laufend = undefined; fehlgeschlagen = undefined; generation++;
  useLuftbild.setState({ laedt: false });
  bildWeg();
}

let laufend: string | undefined, fehlgeschlagen: string | undefined, generation = 0;
async function laden(feld: Kasten): Promise<void> {
  const schluessel = feld.join(',');
  if (laufend === schluessel || fehlgeschlagen === schluessel) return;   // läuft schon (auch nach aus/ein); ein Fehler wird nicht wiederholt
  laufend = schluessel;
  const gen = generation;
  useLuftbild.setState({ laedt: true, fehler: undefined });
  try {
    const bild = await ladeLuftbild(feld, [GELAENDE_FARBE[0], GELAENDE_FARBE[1], GELAENDE_FARBE[2]]);
    // UMG.7: überholt (anderes Feld, Modell entfernt) oder ausgeschaltet: nie gezeichnet, gleich schliessen
    if (laufend !== schluessel || gen !== generation || !useLuftbild.getState().an) { schliessen(bild); if (gen === generation) useLuftbild.setState({ laedt: false }); return; }
    const alt = useLuftbild.getState().bild;
    useLuftbild.setState({ bild, laedt: false });
    neuZeichnen();
    schliessen(alt);
  } catch (err) {
    if (laufend === schluessel) {
      fehlgeschlagen = schluessel;
      useLuftbild.setState({ laedt: false, fehler: err instanceof Error ? err.message.split('\n')[0] : String(err) });
    }
  } finally {
    if (laufend === schluessel) laufend = undefined;
  }
}

/**
 * Die Netze, wie sie gezeichnet werden: mit dem Schalter an die Geländenetze mit Luftbild. Deckt das gemerkte Bild das Gelände nicht,
 * wird es neu geholt; UMG.7: bis dahin die Geländefarbe, kein altes Bild auf neuem Gelände (das alte wird freigegeben).
 */
export function luftbildAuf(netze: MeshData[]): MeshData[] {
  const { an, bild } = useLuftbild.getState();
  if (!an) return netze;
  const feld = feldVon(netze);
  if (!feld) return netze;
  if (bild && deckt(bild.feld, feld)) return netze.map((m) => texturiert(m, bild) ?? m);
  if (bild) { useLuftbild.setState({ bild: undefined }); offen.push(bild); }   // geschlossen, wenn diese Netze beim Renderer sind
  void laden(feld);
  return netze;
}

/**
 * Schalter «Luftbild». UMG.7: aus gibt das gezeichnete Bild frei (nach dem Neuzeichnen ohne es); ein Abruf, der noch läuft, bleibt und
 * wird nach erneutem Einschalten genommen (kein zweiter Abruf). Einschalten nach dem Freigeben holt das Bild neu (eine GetMap-Abfrage).
 */
export function luftbildSchalten(an: boolean): void {
  fehlgeschlagen = undefined;   // wieder einschalten: neu versuchen
  useLuftbild.setState({ an, fehler: undefined });
  neuZeichnen();
  if (!an) bildWeg();
}
