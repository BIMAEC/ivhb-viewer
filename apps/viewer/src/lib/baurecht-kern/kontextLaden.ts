/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * UMG.6: Liegenschaften sowie Bau- und Abstandslinien, geladen vom Knopf des Abschnitts «Site context» (LTplus) für dessen Mitte und
 * Radius. Daten über denselben Code wie die Umgebung des Prüflaufs (umgebungWeit.ts, WFS GIS-ZH, gemerkt je Feld). Gezeichnet auf dem
 * Gelände, das LTplus im selben Klick lädt (Kategorie «terrain»), sonst flach auf ±0.00; kommt das Gelände später, wird neu gezeichnet.
 * Ist «parcel» von LTplus gewählt, fehlt bei uns die eigene Parzelle (keine doppelte Linie). Nur Anzeige: geprüft wird daran nichts.
 */

import type { MeshData } from '@ifc-lite/geometry';
import { useViewerStore } from '@/store';
import type { Terrain } from '@/lib/geo/drape-lines';
import { setSiteContextExtensionStatus, type SiteContextExtensionRequest } from '@/lib/site-context/site-context-extensions';
import type { WfsAbfrage } from './umgebung';
import type { Kasten, Pt } from './umgebungLtplus';
import { feldDesGelaendes, ladeLinienWeit, wfsAnzeige, type WeiteLinien, type WeiteLinienArt } from './umgebungWeit';
import { baender, gelaende as alsGelaende, imRing, LINIEN_ARTEN, lageImViewer, netzAus, ohneDoppelte, projiziere, type Abbildung } from './umgebungAnzeige';
import { linienNetz, umgebung3dSetzen } from './overlay3d';
import { nummernSetzen, schilderAus, type Schild } from './parzellenNummern';
import { TERRAIN_OVERLAY_EXPRESS_ID } from '@/lib/geo/terrain-mesh';
import { KONTEXT_LINIEN, KONTEXT_PARZELLEN } from './kontextEbenen';

export type KontextArt = 'parzellen' | 'linien';
/** Parzellen wie die Nachbarn der Umgebung (overlay3d), Linien in den Farben von LINIEN_ARTEN. */
const PARZELLEN_FARBE: [number, number, number, number] = [0.4, 0.55, 0.65, 1];

interface Geladen { anfrage: SiteContextExtensionRequest; feld: Kasten; daten: WeiteLinien }
let geladen: Partial<Record<KontextArt, Geladen>> = {};
/** Für Tests: vergessen, was geladen ist. */
export const kontextVergessen = (): void => { geladen = {}; };

/** Lage im Viewer (Abbildung LV95 → Viewer und ±0.00) und Gelände in Viewer-Lage (wie gezeichnet); austauschbar für Tests. */
export interface KontextUmgebung {
  lage: (modelId: string) => { ab: Abbildung; bodenY: number } | undefined;
  gelaende: () => Terrain | undefined;
}

/**
 * Das Gelände, das LTplus als Modell «Site context · Terrain» geladen hat, so wie es gezeichnet wird; undefined ohne. Die Föderation
 * backt seine Ecken in den Rahmen des Ankers ein (FederatedModel.preAlignment, alignmentReference): Positionen und origin sind schon
 * Viewer-Lage, nicht mehr der Rahmen des Dokuments (localToProjected). Darauf liegen die Linien so, wie man das Gelände sieht.
 */
export function ltplusGelaende(): Terrain | undefined {
  const s = useViewerStore.getState(), id = s.siteContextCategories.terrain?.modelId;
  const m = id ? s.models.get(id) : undefined;
  if (!m?.geometryResult) return undefined;
  const teile: number[] = [];
  for (const g of m.geometryResult.meshes) {
    const o = g.origin ?? [0, 0, 0];
    for (const i of g.indices) teile.push(g.positions[i * 3] + o[0], g.positions[i * 3 + 1] + o[1], g.positions[i * 3 + 2] + o[2]);
  }
  return teile.length >= 9 ? alsGelaende(Float64Array.from(teile)) : undefined;
}

const STANDARD: KontextUmgebung = { lage: lageImViewer, gelaende: ltplusGelaende };

/** Ringe als Kanten in LV95 (E, N, 0). */
const ringKanten = (ringe: ReadonlyArray<readonly Pt[]>): number[] => ringe.flatMap((r) => {
  const offen = r.length > 1 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1] ? r.slice(0, -1) : r;
  return offen.length < 2 ? [] : offen.flatMap((a, i) => { const b = offen[(i + 1) % offen.length]; return [a[0], a[1], 0, b[0], b[1], 0]; });
});
const wktKanten = (g: ReadonlyArray<{ wkt: string }>): number[] => g.flatMap(({ wkt }) => {
  const m = /LINESTRING\s*(?:Z\s*)?\(([^()]*)\)/i.exec(wkt);
  const p = (m?.[1] ?? '').split(',').map((t) => t.trim().split(/\s+/).map(Number)).filter((q) => q.length >= 2 && q.every(Number.isFinite));
  return p.slice(1).flatMap((b, i) => [p[i][0], p[i][1], 0, b[0], b[1], 0]);
});

/** Kanten (LV95) in den Viewer, auf ±0.00; mit Gelände darauf gelegt (Viewer-Lage, ausserhalb weggelassen, wie projiziere). */
async function inDenViewer(kanten: readonly number[], ab: Abbildung, bodenY: number, gelaende: Terrain | undefined): Promise<number[]> {
  const punkte = await Promise.all(Array.from({ length: kanten.length / 3 }, (_, i) => ab(kanten[i * 3], kanten[i * 3 + 1])));
  const flach: number[] = [];
  for (let i = 0; i + 1 < punkte.length; i += 2) {
    const a = punkte[i], b = punkte[i + 1];
    if (a && b) flach.push(a.x, bodenY, a.z, b.x, bodenY, b.z);
  }
  return gelaende ? projiziere(flach, gelaende, undefined, { weg: true }).linien : flach;
}

/** Netze und Statuszeilen aus dem, was geladen ist. */
export async function kontextNetze(u: KontextUmgebung = STANDARD): Promise<{ netze: MeshData[]; status: Partial<Record<KontextArt, string>>; schilder?: Schild[] }> {
  let schilder: (Schild[] & { ausserhalb?: number }) | undefined;
  const netze: MeshData[] = [], status: Partial<Record<KontextArt, string>> = {}, gelaende = u.gelaende();
  const wo = gelaende ? 'auf dem Gelände von Site context' : 'flach auf ±0.00 (ohne Gelände: «Terrain» mitladen)';
  // die Hinweise von ladeLinienWeit sprechen vom Lauf; hier zählt nur, was fehlt und warum
  const fehlt = (d: WeiteLinien) => d.hinweise.filter((h) => !h.startsWith('Anzeige: Parzellen und Abstandslinien im Feld'))
    .map((h) => h.replace(/^Anzeige: Parzellen nur im Feld des Laufs, Liegenschaften im ganzen Gelände nicht geladen/, 'Liegenschaften nicht geladen').replace(/^Anzeige: (\w+) nur im Feld des Laufs/, '$1 nicht geladen'));
  const groesse = (f: Kasten) => `${f[2] - f[0]} × ${f[3] - f[1]} m`;
  const p = geladen.parzellen;
  if (p) {
    const lage = u.lage(p.anfrage.anchorModelId);
    const mitte: Pt = [p.anfrage.centre.x, p.anfrage.centre.y], ohneEigene = p.anfrage.categories.includes('parcel');
    const ringe = (p.daten.parzellen ?? []).filter((r) => !(ohneEigene && imRing(mitte, r)));
    const l = lage ? await inDenViewer(ohneDoppelte(ringKanten(ringe)), lage.ab, lage.bodenY, gelaende) : [];
    const m = l.length ? linienNetz(new Float32Array(l), TERRAIN_OVERLAY_EXPRESS_ID + 2, PARZELLEN_FARBE) : null;
    if (m) netze.push(m);
    // die Nummern aller Liegenschaften, auch der eigenen (hervorgehoben), wenn «Parcel» deren Linie zeigt
    schilder = lage ? await schilderAus(p.daten.nummern ?? [], lage.ab, lage.bodenY, gelaende, mitte) : undefined;
    status.parzellen = !lage ? 'nicht gezeichnet: das Modell hat keine Georeferenz'
      : [`${ringe.length} Parzellen${schilder?.length || schilder?.ausserhalb ? ` (${schilder.length} Nummern${schilder.ausserhalb ? `, ${schilder.ausserhalb} ausserhalb des Geländes nicht beschriftet` : ''})` : ''} im Feld ${groesse(p.feld)}${ohneEigene ? ' (die eigene zeigt «Parcel»)' : ''}, ${wo}`, ...fehlt(p.daten)].join('; ');
  }
  const li = geladen.linien;
  if (li) {
    const lage = u.lage(li.anfrage.anchorModelId), teile: string[] = [];
    for (const [art, { name, farbe }] of Object.entries(LINIEN_ARTEN) as Array<[WeiteLinienArt, (typeof LINIEN_ARTEN)[WeiteLinienArt]]>) {
      const g = li.daten.abstandslinien?.[art];
      if (!g) continue;
      teile.push(`${name} ${g.length}`);
      const l = lage && g.length ? await inDenViewer(wktKanten(g), lage.ab, lage.bodenY, gelaende) : [];
      const b = l.length ? baender(l) : new Float32Array();
      if (b.length) netze.push(netzAus(b, [...farbe, 1], true));
    }
    status.linien = !lage ? 'nicht gezeichnet: das Modell hat keine Georeferenz'
      : [`${teile.join(', ') || 'keine'} im Feld ${groesse(li.feld)}, ${wo}`, ...fehlt(li.daten)].join('; ');
  }
  return { netze, status, ...(schilder ? { schilder } : {}) };
}

const ID: Record<KontextArt, string> = { parzellen: KONTEXT_PARZELLEN, linien: KONTEXT_LINIEN };

/** Zeichnet neu, was geladen ist (nach dem Laden und wenn das Gelände von Site context kommt oder geht). */
export async function kontextZeichnen(u: KontextUmgebung = STANDARD): Promise<void> {
  if (!geladen.parzellen && !geladen.linien) return;
  const { netze, status, schilder } = await kontextNetze(u);
  umgebung3dSetzen({ kontext: netze });
  nummernSetzen('kontext', schilder);
  for (const art of Object.keys(status) as KontextArt[]) setSiteContextExtensionStatus(ID[art], status[art]);
}

/** Lädt eine Ebene für Mitte und Radius von Site context und zeichnet; wirft nicht (der Grund steht in der Statuszeile). */
export async function kontextLaden(art: KontextArt, anfrage: SiteContextExtensionRequest, wfs: WfsAbfrage = wfsAnzeige, u: KontextUmgebung = STANDARD): Promise<void> {
  setSiteContextExtensionStatus(ID[art], 'lädt …');
  try {
    const { x, y } = anfrage.centre, r = anfrage.radius, kasten: Kasten = [x - r, y - r, x + r, y + r];
    const daten = await ladeLinienWeit(kasten, wfs, art === 'parzellen' ? { parzellen: true } : { linien: true });
    if (daten.abgebrochen) { setSiteContextExtensionStatus(ID[art], undefined); return; }   // UMG.7: das Modell ist inzwischen weg
    geladen[art] = { anfrage, feld: feldDesGelaendes(kasten), daten };
    await kontextZeichnen(u);
  } catch (err) {
    setSiteContextExtensionStatus(ID[art], `nicht geladen: ${err instanceof Error ? err.message.split('\n')[0] : String(err)}`);
  }
}

// Das Gelände von Site context kommt meist nach unseren Linien (es wird im selben Klick geladen): dann aufs Gelände legen. Geht das
// Modell, zu dem die Ebenen geladen wurden, gehören sie zur alten Lage: weg.
let gelaendeId: string | undefined;
useViewerStore.subscribe((s, alt) => {
  if (s.models !== alt.models) {
    const anker = Object.values(geladen).map((g) => g.anfrage.anchorModelId);
    if (anker.some((id) => !s.models.has(id))) {
      geladen = {};
      for (const id of Object.values(ID)) setSiteContextExtensionStatus(id, undefined);
      umgebung3dSetzen({ kontext: null });
      return;
    }
  }
  const id = s.siteContextCategories.terrain?.modelId, da = id && s.models.get(id)?.geometryResult ? id : undefined;
  if (da === gelaendeId) return;
  gelaendeId = da;
  void kontextZeichnen();
});
