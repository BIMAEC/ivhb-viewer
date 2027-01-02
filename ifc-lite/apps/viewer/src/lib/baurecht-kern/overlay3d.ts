/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * UPD.2: Gelände, Parzellengrenzen und Nachbargebäude im 3D-Bild über die Overlay-Netze von LTplus (cameraCallbacks
 * setAuthoringOverlayMeshes, ein Kanal je Erzeuger) statt über eigene Änderungen an Renderer, Viewport und Store. Linien sind schmale
 * Bänder (zwei gekreuzte Streifen). Wird ein anderes Modell geladen oder eines entfernt, gilt die Georeferenz nicht mehr: das Bild wird
 * geleert (vorher in store/index.ts und modelSlice.ts).
 */
import { create } from 'zustand';
import type { MeshData } from '@ifc-lite/geometry';
import { useViewerStore, type AuthoringOverlayChannel } from '@/store';
import { TERRAIN_OVERLAY_EXPRESS_ID } from '@/lib/geo/terrain-mesh';
import { istGelaende, luftbildAuf, luftbildFreigeben, luftbildNachDemZeichnen, luftbildZeichnetMit } from './luftbild';
import { weiteLinienAbbrechen } from './umgebungWeit';
import './gelaendeIfcAusblenden';   // GXR.1: derselbe Schalter blendet das Gelände des Modells (IfcSite) aus

type Farbe = [number, number, number, number];
/** Eigene Parzelle orange, Nachbarn blaugrau, wie vorher im Renderer */
const EIGENE: Farbe = [0.85, 0.55, 0.1, 1];
const NACHBARN: Farbe = [0.4, 0.55, 0.65, 1];
/** Breite der Bänder, m */
const BREITE = 0.12;
const KANAL = 'baurecht' as AuthoringOverlayChannel;

/**
 * `weitere`: grosses Gelände, Baulinien und Gebäude (UMG.3), Kennung TERRAIN_OVERLAY_EXPRESS_ID. `kontext` (UMG.6): Ebenen, die der
 * Abschnitt «Site context» geladen hat (kontextEbenen.ts); sie bleiben über einen neuen Prüflauf; kontextLaden.ts leert sie, wenn ihr Modell geht.
 */
export interface Umgebung3d { eigene: Float32Array | null; nachbarn: Float32Array | null; gelaende: MeshData | null; weitere: readonly MeshData[] | null; kontext?: readonly MeshData[] | null; /** DAR.9: der Körper des Bauvolumens, solange seine Zeile gezeigt wird */ koerper?: readonly MeshData[] | null }
const LEER: Umgebung3d = { eigene: null, nachbarn: null, gelaende: null, weitere: null };
/** Was gerade gezeichnet ist (Linienlisten im Viewer-System, Punktpaare) */
export const useUmgebung3d = create<Umgebung3d>(() => ({ ...LEER }));

/**
 * David 02.01.2027: Schalter «Umgebung» (Standard an): Gelände, Parzellengrenzen, Baulinien und Nachbargebäude aus dem Bild nehmen und
 * wieder zeigen. Nur Anzeige: die Daten bleiben, der Körper des Bauvolumens und die Messlinien auch.
 */
export const useUmgebungAn = create<{ an: boolean }>(() => ({ an: true }));
export function umgebungSchalten(an: boolean): void {
  useUmgebungAn.setState({ an });
  umgebung3dSetzen({});
}

/** Linienliste (Punktpaare) als Netz: je Strecke zwei gekreuzte Streifen. */
export function linienNetz(linien: Float32Array, expressId: number, farbe: Farbe, breite = BREITE): MeshData | null {
  const positions: number[] = [], normals: number[] = [], indices: number[] = [];
  for (let i = 0; i + 5 < linien.length; i += 6) {
    const a = linien.slice(i, i + 3), b = linien.slice(i + 3, i + 6);
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d);
    if (!(l > 1e-6)) continue;
    const t = d.map((x) => x / l);
    const senkrecht = Math.hypot(t[0], t[2]) < 1e-6;
    const u = senkrecht ? [1, 0, 0] : [-t[2] / Math.hypot(t[0], t[2]), 0, t[0] / Math.hypot(t[0], t[2])];
    const v = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]];
    for (const [s, n] of [[u, v], [v, u]]) {
      const k = positions.length / 3;
      for (const [p, f] of [[a, 1], [a, -1], [b, 1], [b, -1]] as const) {
        positions.push(...[0, 1, 2].map((j) => p[j] + (f * breite * s[j]) / 2));
        normals.push(...n);
      }
      indices.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
    }
  }
  if (!indices.length) return null;
  return { expressId, positions: new Float32Array(positions), normals: new Float32Array(normals), indices: new Uint32Array(indices), color: farbe };
}

/** Teile der Umgebung setzen (die übrigen bleiben) und zeichnen. */
export function umgebung3dSetzen(teil: Partial<Umgebung3d>): void {
  useUmgebung3d.setState(teil);
  const { eigene, nachbarn, gelaende, weitere, kontext, koerper } = useUmgebung3d.getState();
  const alle = [
    gelaende,
    ...(weitere ?? []),
    eigene && linienNetz(eigene, TERRAIN_OVERLAY_EXPRESS_ID + 1, EIGENE),
    nachbarn && linienNetz(nachbarn, TERRAIN_OVERLAY_EXPRESS_ID + 2, NACHBARN),
    ...(kontext ?? []),
    ...(koerper ?? []),
  ].filter((m): m is MeshData => !!m);
  const sindGelaende = alle.map(istGelaende);   // vor dem Luftbild: dessen Netze sind neue Objekte (gleiche Reihenfolge)
  const netze = !useUmgebungAn.getState().an ? [...(koerper ?? [])] : durchsichtig(luftbildAuf(alle), sindGelaende);   // UMG.5: mit Schalter das Luftbild auf dem Gelände; GXR.1: durchsichtig
  const { setAuthoringOverlayMeshes, clearAuthoringOverlayMeshes } = useViewerStore.getState().cameraCallbacks;
  if (netze.length) setAuthoringOverlayMeshes?.(KANAL, netze); else clearAuthoringOverlayMeshes?.(KANAL);
  luftbildNachDemZeichnen();   // UMG.7: ein dabei weggefallenes Bild erst jetzt schliessen (der Renderer hat die Netze ohne es)
}

luftbildZeichnetMit(() => umgebung3dSetzen({}));

/**
 * GXR.1 (David 4.12.: «Gelände durchsichtig als Option wäre gut»): das Gelände der Umgebung (UMG.3) durchsichtig, nur Anzeige, Standard aus.
 * Ground X-ray von LTplus (50fb098bf) wirkt nur auf den Cesium-Globus im World mode; unser Gelände sind Overlay-Netze. Darum hier dieselben
 * Zustände (groundXrayEnabled, groundOpacity in %), damit ein Schalter beides steuert. Netze mit Alpha < 0.99 zeichnet der Renderer im
 * Transparenz-Durchgang. Nachbargebäude und Linien bleiben deckend.
 */
export function durchsichtig(netze: MeshData[], gelaende: readonly boolean[]): MeshData[] {
  const { groundXrayEnabled, groundOpacity } = useViewerStore.getState();
  if (!groundXrayEnabled) return netze;
  const alpha = Math.min(1, Math.max(0, groundOpacity / 100));
  return netze.map((m, i) => (gelaende[i] ? { ...m, color: [m.color[0], m.color[1], m.color[2], alpha] } : m));
}
useViewerStore.subscribe((s, vorher) => {
  if (s.groundXrayEnabled === vorher.groundXrayEnabled && s.groundOpacity === vorher.groundOpacity) return;
  const { gelaende, weitere } = useUmgebung3d.getState();
  if (gelaende || weitere?.length) umgebung3dSetzen({});
});

let abbruch = new AbortController();
/** Gilt bis zum nächsten Leeren (neuer Lauf, Prüfmodus, Modell entfernt): wer noch lädt oder rechnet, zeichnet dann nicht mehr (UMG.3). */
export const umgebung3dSignal = (): AbortSignal => abbruch.signal;

export function umgebung3dLeeren(): void {
  abbruch.abort();
  abbruch = new AbortController();
  umgebung3dSetzen({ ...LEER });
}

// Ein entferntes oder neu geladenes Modell: die gezeichnete Umgebung gehört zur alten Georeferenz. Ein zusätzliches Modell
// (Föderation) lässt sie stehen, wie vorher.
// UMG.6 (Prüfmodus, David 3.12.): Einfärben macht alles andere durchscheinend (ghostExceptEntities, Prüfergebnis «Bauteile
// einfärben»); die Umgebung gehört nicht zu den Bauteilen und bleibt, wie sie ist. Isolieren (Räume) blendet sie weiterhin aus: dort
// würde das Gelände das Untergeschoss verdecken.
export const UMGEBUNG_IDS: readonly number[] = [TERRAIN_OVERLAY_EXPRESS_ID, TERRAIN_OVERLAY_EXPRESS_ID + 1, TERRAIN_OVERLAY_EXPRESS_ID + 2];
/** Unsere Umgebungsnetze und die Modelle von «Site context» (Gelände, Parzelle, Gebäude), als globale Kennungen. */
export function umgebungsKennungen(s: Pick<ReturnType<typeof useViewerStore.getState>, 'models' | 'siteContextModels'>): number[] {
  const ids = [...UMGEBUNG_IDS];
  for (const id of s.siteContextModels.keys()) {
    const m = s.models.get(id);
    if (m) for (let e = 0; e <= (m.maxExpressId ?? 0); e++) ids.push(m.idOffset + e);
  }
  return ids;
}
useViewerStore.subscribe((s, alt) => {
  const g = s.ghostExceptEntities;
  if (!g || g === alt.ghostExceptEntities) return;
  const fehlt = umgebungsKennungen(s).filter((id) => !g.has(id));
  if (fehlt.length) s.setGhostExceptEntities(new Set([...g, ...fehlt]));
});

// UMG.6: ein hinzugefügtes Modell (etwa die von «Site context») baut die Szene neu auf (reshapeSceneKeepingPresentInstanced) und nimmt
// dabei die Overlay-Netze mit; sie werden kurz danach neu hochgeladen.
export const NEU_HOCHLADEN_MS = 500;
let neuHochladen: ReturnType<typeof setTimeout> | undefined;
useViewerStore.subscribe((s, alt) => {
  if (s.models === alt.models) return;
  // UMG.7: mit dem Modell auch die laufenden Abfragen der Anzeige, ihr Speicher und das Luftbild (Bitmap) weg
  for (const id of alt.models.keys()) if (!s.models.has(id)) { umgebung3dLeeren(); weiteLinienAbbrechen(); luftbildFreigeben(); return; }
  const u = useUmgebung3d.getState();
  if (!(u.eigene || u.nachbarn || u.gelaende || u.weitere?.length || u.kontext?.length)) return;
  clearTimeout(neuHochladen);
  neuHochladen = setTimeout(() => umgebung3dSetzen({}), NEU_HOCHLADEN_MS);
});
