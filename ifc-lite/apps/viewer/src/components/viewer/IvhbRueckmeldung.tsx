/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The result of the Baurecht check ordered like the IVHB (Anhang 1, chapters 1 to 8). Each chapter folds open; each point shows
 * the verdict and the measured value against the limit, and a «Kontrolle» with a drawing of the measurement (plan, section,
 * sketch); for Länge, Breite and the heights also a dimension line in the 3D view. Data: `lib/ivhb/ivhbGliederung.ts`.
 */

import { Fragment, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { create } from 'zustand';
import { ChevronDown, ChevronRight, Download, Eye } from 'lucide-react';
import { addCommentToTopic, addTopicToProject, addViewpointToTopic, createBCFComment, createBCFProject, createBCFTopic, createViewpoint, writeBCF } from '@ifc-lite/bcf';
import { bilderFuerBcf } from '@/lib/baurecht-kern/bcfBilder';
import { bcfCameraState } from '@/hooks/bcf/capture-viewpoint';
import { bcfWorldOffset, projectViewpointsToWorld } from '@/hooks/bcf/viewpoint-world-frame';
import type { ViewerCameraState } from '@ifc-lite/bcf';
import { useEinKlick } from './KernPruefung';
import { downloadBlob, sanitizeFilename } from '@/lib/export/download';
import { ansichtMitLinien, nutzbareAnsicht, punktSchluessel, rueckmeldungAlsPdf, type PdfTabelle, type RaumhoehenZeile } from '@/lib/ivhb/rueckmeldungExport';
import { berichtKopf, ladeLogo } from '@/lib/ivhb/berichtKopf';
import { getGlobalCanvas, getGlobalRenderer } from '@/lib/renderer-ref';
import { captureBcfFrame } from '@/hooks/bcf/capture-frame';
import { useViewerStore } from '@/store';
import { netzAus } from '@/lib/baurecht-kern/umgebungAnzeige';
import { linienNetz, umgebung3dSetzen, umgebungsKennungen } from '@/lib/baurecht-kern/overlay3d';
import type { KoerperNetz } from '@/lib/baurecht-kern/volumenNetz';
import { gatherModelStores } from '@/hooks/gatherModelStores';
import { listBuildings } from '@/hooks/baurechtBuildings';
import { bestimmeBezugsebene, FOOTPRINT_EXCLUDE_TYPES } from '@/lib/geo/bezugsebene';
import { projectedPointToViewer } from '@/lib/geo/projected-to-viewer';
import { metersToMapUnits } from '@/lib/geo/cesium-placement';
import { reprojectLv95ToPoint } from '@/lib/geo/lv95';
import { totalYupOffset } from '@/lib/geo/coordinate-frame';
import { selectAnchorGeoref } from '@/lib/geo/useAnchorGeoreference';
import { azGeschosseAusPruefpaket, azStatusVonRaum, NICHT_IM_PRUEFPAKET, type AzRaum, type AzStatus } from '@/lib/ivhb/azRaeume';
import { applyLevelDisplayMode } from '@/store/levelDisplay';
import { computeStoreyOffsets } from '@/lib/level-offsets';
import type { LevelDisplayMode } from '@/store/slices/levelDisplaySlice';
import { ivhbZiffer, R3_TEXT, baueIvhbAusPaket, herkunftZusatz, attikaRuecksprung, schlechtestes, paketWerteAus, type IvhbKapitel, type IvhbPunkt, type Kontrolle, type MasslinieArt } from '@/lib/ivhb/ivhbGliederung';
import type { Urteil } from '@/lib/rdf/klartext';
import { URTEIL_TEXT } from '@/lib/rdf/klartext';
import { GrenzabstandPlan } from './GrenzabstandPlan';
import { fassadenName, type KernDarstellung } from '@/lib/baurecht-kern/darstellung';
import { useKernLauf, type KernLauf } from '@/lib/baurecht-kern/paket';
import { aufParzelle, grenzZeilen, linieBeruehrtParzelle, teilstueckIndex, mitUrteil, jeTeilstueck, unbeurteilt, type Pt as GrenzPt } from '@/lib/baurecht-kern/grenzLinien';
import { gelaendeY, kernGelaende, kernGelaendeAbonnieren } from '@/lib/baurecht-kern/kernGelaende';
import { ohneNummern } from '@/lib/pruefergebnis/klartext';
import { nichtAnwendbarZeilen, type NichtAnwendbar } from '@/lib/pruefergebnis/nichtAnwendbar';
import { nummernSchalten, useParzellenNummern } from '@/lib/baurecht-kern/parzellenNummern';
import { raumAnzeigeName, raumNamenAusStruktur } from '@/lib/ivhb/massNamen';
import { SoModellieren } from './RichtlinieHost';
import { HinweisText } from './HinweisText';
import { HINWEIS_WEG, ohneKennungen, pruefungZuHinweis, UG_HINWEIS } from '@/lib/pruefergebnis/hinweise';
import { nameImModell, rolleZu, useSprung, Zeichen } from './PruefergebnisAnsicht';
import { zeichenVon, type ZeichenArt } from '@/lib/ivhb/zeichen';
import { fokusName, hebeAufBauteile, istDachaufbauFlaeche, legeKernLinien, ZUSTAND_FARBE, type GelegteKernLinien, type VorbereiteteLinien, type ViewerPunkt } from '@/lib/baurecht-kern/kernLinien';
import { entflechteBeschriftungen, imRahmen, neben, schildBreite, schildRahmen, stelleImBild, sichtStreifen, stuecke, verdeckerAus, type P3, type Stueck } from '@/lib/baurecht-kern/masslinienBild';
import { TERRAIN_OVERLAY_EXPRESS_ID } from '@/lib/geo/terrain-mesh';
import { MasslinienSvg, type Bildlinie } from '@/lib/baurecht-kern/masslinienSvg';
import { RechtsgrundlageText } from './RechtsgrundlageText';
import { vereinigteRechtsgrundlagen } from '@/lib/ivhb/rechtsgrundlage';

const FARBE: Record<Urteil, string> = { ok: '#16a34a', verletzt: '#dc2626', knapp: '#d97706', offen: '#6b7280' };

function Urteilspunkt({ urteil, zustand }: { urteil: Urteil; zustand?: string }) {
  const art: ZeichenArt = zeichenVon({ urteil, zustand });
  return <Zeichen art={art} titel={art === 'nichtPruefbar' ? 'nicht prüfbar' : URTEIL_TEXT[urteil]} />;
}

const MASSLINIE_ID = 'ivhb-masslinie';

/**
 * Axonometric view onto the whole building: the viewer's isometric pose (from the south-east above), fitted to the
 * building with some air around it. The elements stay as they are: nothing ghosted, nothing coloured. (The parallel
 * projection of the viewer cuts the roof off for this model, so the perspective is kept.)
 */
function axonometrie(meshes: ReadonlyArray<{ ifcType?: string; positions: ArrayLike<number>; origin?: ArrayLike<number> }>, extra: Punkt3[] = []) {
  const state = useViewerStore.getState();
  state.setGhostExceptEntities(null);
  const min = { x: Infinity, y: Infinity, z: Infinity };
  const max = { x: -Infinity, y: -Infinity, z: -Infinity };
  for (const m of meshes) {
    if (m.ifcType && FOOTPRINT_EXCLUDE_TYPES.has(m.ifcType)) continue;
    const o = m.origin ?? [0, 0, 0];
    for (let i = 0; i + 2 < m.positions.length; i += 3) {
      const x = m.positions[i] + o[0], y = m.positions[i + 1] + o[1], z = m.positions[i + 2] + o[2];
      if (!Number.isFinite(x + y + z)) continue;
      min.x = Math.min(min.x, x); max.x = Math.max(max.x, x);
      min.y = Math.min(min.y, y); max.y = Math.max(max.y, y);
      min.z = Math.min(min.z, z); max.z = Math.max(max.z, z);
    }
  }
  for (const q of extra) {
    min.x = Math.min(min.x, q.x); max.x = Math.max(max.x, q.x);
    min.y = Math.min(min.y, q.y); max.y = Math.max(max.y, q.y);
    min.z = Math.min(min.z, q.z); max.z = Math.max(max.z, q.z);
  }
  if (!Number.isFinite(min.x)) return;
  const luft = 0.2 * Math.max(max.x - min.x, max.y - min.y, max.z - min.z);
  state.cameraCallbacks.frameClashRegion?.(
    { x: min.x - luft, y: min.y - luft, z: min.z - luft },
    { x: max.x + luft, y: max.y + luft, z: max.z + luft },
  );
}

type Punkt3 = { x: number; y: number; z: number };

/** David 15.12.: Kamera (~0,5 s) auf die Masslinie: Ziel ihre Mitte, Blick von aussen Richtung Gebäudemitte, 35° von oben; false ohne Kamera. */
function blickAufLinie(meshes: ReadonlyArray<{ ifcType?: string; positions: ArrayLike<number>; origin?: ArrayLike<number> }>, linie: { von: Punkt3; bis: Punkt3 }, nah = false): boolean {
  const state = useViewerStore.getState();
  const { applyViewpoint, getViewpoint } = state.cameraCallbacks;
  const jetzt = getViewpoint?.();
  if (!applyViewpoint || !jetzt) return false;
  let n = 0, cx = 0, cz = 0;
  for (const m of meshes) {
    if (m.ifcType && FOOTPRINT_EXCLUDE_TYPES.has(m.ifcType)) continue;
    const o = m.origin ?? [0, 0, 0];
    for (let i = 0; i + 2 < m.positions.length; i += 3) { cx += m.positions[i]! + o[0]!; cz += m.positions[i + 2]! + o[2]!; n++; }
  }
  if (!n) return false;
  cx /= n; cz /= n;
  const ziel = { x: (linie.von.x + linie.bis.x) / 2, y: (linie.von.y + linie.bis.y) / 2, z: (linie.von.z + linie.bis.z) / 2 };
  let dx = ziel.x - cx, dz = ziel.z - cz;
  const l = Math.hypot(dx, dz) || 1;
  dx /= l; dz /= l;
  // eine waagrechte Linie, die in Blickrichtung läuft (Grenzabstand), sähe man nur als Punkt: schräg davon
  const lx = linie.bis.x - linie.von.x, lz = linie.bis.z - linie.von.z, lh = Math.hypot(lx, lz);
  if (lh > Math.abs(linie.bis.y - linie.von.y) && Math.abs((lx * dx + lz * dz) / lh) > 0.35) {
    const w = (70 * Math.PI) / 180;
    [dx, dz] = [dx * Math.cos(w) - dz * Math.sin(w), dx * Math.sin(w) + dz * Math.cos(w)];
  }
  // nah: eine kurze Linie (Rücksprung 2 m) verschwände sonst hinter ihrem Schild
  const radius = nah ? Math.hypot(lx, linie.bis.y - linie.von.y, lz) / 2 + 7 : Math.max(Math.hypot(lx, linie.bis.y - linie.von.y, lz) / 2, Math.hypot(cx - ziel.x, cz - ziel.z)) + 1.5;
  const fov = jetzt.fov ?? Math.PI / 4, abstand = radius / Math.sin(fov / 2), hoch = (35 * Math.PI) / 180;
  state.setGhostExceptEntities(null);
  applyViewpoint({ ...jetzt, position: { x: ziel.x + abstand * Math.cos(hoch) * dx, y: ziel.y + abstand * Math.sin(hoch), z: ziel.z + abstand * Math.cos(hoch) * dz }, target: ziel, up: { x: 0, y: 1, z: 0 } }, true, 500);
  return true;
}

const NAME: Record<MasslinieArt, string> = {
  laenge: 'Länge',
  breite: 'Breite',
  gesamthoehe: 'Gesamthöhe',
  fassadenhoehe: 'Fassadenhöhe traufseitig',
  giebelhoehe: 'Fassadenhöhe giebelseitig',
  lichteHoehe: 'Lichte Höhe',
  grenzabstand: 'Grenzabstand',
  ausnuetzung: 'Ausnützungsziffer',
  vollgeschosse: 'Geschosse',
  messlinie: 'Messlinie',
  flaeche: 'Fläche',
  bauteil: 'Bauteile',
  seite: 'Fassade',
  raeume: 'Räume',
};
/**
 * Draws the dimension lines of a point into the 3D view. Länge, Breite, the heights and the Grenzabstand: the lines the kern
 * measured on, taken from the Prüfpaket (`zeigeKernLinien`); lichte Höhe from the floor of the deciding room upward.
 */
/** Der gemessene Rücksprung des Kerns (gültig wie ungültig, nur über Flachdach): Linie mit Wert, grün reicht, rot reicht nicht. */
function ruecksprungAmBau(): IvhbPunkt | undefined {
  const d = useKernLauf.getState().lauf?.darstellung;
  const p = attikaRuecksprung(d, Object.entries(d?.attika ?? {}).filter(([, a]) => a.flachdach !== false).map(([g]) => g));
  return p && { ...p, messlinien: p.messlinien!.map((l) => {
    const verlangt = d!.attika![l.fokus]!.verlangt;
    return { ...l, ok: verlangt === undefined || l.laenge >= verlangt, text: `${l.laenge.toFixed(2).replace('.', ',')} m` };
  }) };
}

/** David 02.01.2027: die Kachel, zu der die gezeigten Messungen gehören (ein Klick auf eine Messung öffnet sie). */
let kachelGezeigt: string | null = null;

async function zeigeMasslinie(p: IvhbPunkt, melde?: (text: string) => void, kachel: IvhbPunkt = p): Promise<string> {
  // David 17.12.: der Rücksprung wird wie der Kniestock am Gebäude gezeigt, nicht an den Räumen
  const rueck = /Attikagesch/.test(p.titel) ? ruecksprungAmBau() : undefined;
  if (rueck) return zeigeMasslinie(rueck, melde, p);
  const art = p.masslinie;
  if (!art) return '';
  // One point at a time: the lines, rooms and walking of the point shown before go away.
  const gehoben = useViewerStore.getState().levelDisplayMode !== 'stacked' || useViewerStore.getState().appliedEntityLevelOffsets.size > 0;
  zuruecksetzen();
  kachelGezeigt = punktKey(kachel);
  allesStapeln();
  const meine = ansichtNr;
  if (gehoben) await warteAufHebung();
  if (meine !== ansichtNr) return '';
  try { return await zeigeArt(p, art, melde); } catch (e) { if (e === VERALTET) return ''; throw e; }
}

/** David 16.12.: jeder Wechsel der Zeile beginnt gestapelt und ohne Isolierung, auch wenn die Geschosse von Hand getrennt wurden. */
function allesStapeln(): void {
  if (useViewerStore.getState().levelDisplayMode !== 'stacked') applyLevelDisplayMode('stacked');
  useViewerStore.getState().setIsolatedEntities(null);
}

/** Der Geschoss-Effekt verschiebt erst nach dem nächsten Zeichnen; bis dahin liegen die Bauteile noch nicht richtig. */
async function warteAufHebung(): Promise<void> {
  await new Promise((r) => setTimeout(r, 200));
  for (let i = 0; i < 40 && useViewerStore.getState().pendingMeshTranslations !== null; i++) await new Promise((r) => setTimeout(r, 50));
  await new Promise((r) => setTimeout(r, 100));
}

/** Zählt die Zeilenwechsel: eine noch laufende, ältere Darstellung zeichnet nichts mehr. */
let ansichtNr = 0;
const VERALTET = Symbol('veraltet');

async function zeigeArt(p: IvhbPunkt, art: NonNullable<IvhbPunkt['masslinie']>, melde?: (text: string) => void): Promise<string> {
  // KOR.4 (David 11.12.): Parzellennummern nur, wo sie etwas aussagen (Abstände, Baulinien, Grünfläche, Überbauungsziffer)
  if (!/abstand|baulinie|grünfläche|überbauung/i.test(p.titel) && nummernVorher === null) { nummernVorher = useParzellenNummern.getState().an; nummernSchalten(false); }
  const state = useViewerStore.getState();
  const [modelId, model] = [...state.models.entries()][0] ?? [];
  const alle = model?.geometryResult?.meshes ?? [];
  if (alle.length === 0) return 'Keine Geometrie geladen.';
  const store = gatherModelStores(state)[0]?.store;
  // David 17.12.: ALLE Gebäude des Modells (Haus, Anbau, Garage), nicht nur das erste in der Datei
  const bauten = store?.spatialHierarchy ? listBuildings(store.spatialHierarchy.project) : [];
  const haus = bauten.length ? { elementIds: new Set(bauten.flatMap((b) => [...b.elementIds])) } : undefined;
  const eigene = haus ? alle.filter((m) => haus.elementIds.has(m.expressId)) : [];
  const meshes = eigene.length > 0 ? eigene : alle;
  if (art === 'lichteHoehe') return zeigeLichteHoehen(p, alle, store);
  if (art === 'ausnuetzung') return zeigeAzRaeume(p, alle, haus);
  if (art === 'vollgeschosse') return zeigeGeschosse(p, alle, haus);
  if (art === 'raeume') return zeigeGewerbeRaeume(p, alle, haus);
  if (art === 'bauteil') return zeigeBauteile(p, meshes);
  // ±0.00 as in the check (the IFC origin, the usual case): the footprint is taken above it, the line is drawn on it.
  const koord = model?.geometryResult?.coordinateInfo;
  const hierarchie = store?.spatialHierarchy;
  const geschosse = (store?.getEntitiesByType('IfcBuildingStorey') ?? []).map((e) => ({
    elevation: hierarchie?.storeyElevations.get(e.expressId) ?? 0,
    elementIds: hierarchie?.getStoreyElements(e.expressId) ?? [],
  }));
  const bodenY = bestimmeBezugsebene({
    nullpunktRenderY: -((koord?.wasmRtcOffset?.z ?? 0) + (koord?.originShift?.y ?? 0)),
    storeys: geschosse,
    meshes: alle,
  }).renderY;
  const y = bodenY + 0.05;
  return zeigeKernLinien(p, art, meshes, y, modelId, melde);
}

/**
 * The result window floats over the 3D view and would hide the line. Once the pointer leaves it, it turns see-through;
 * when the pointer comes back it is opaque again.
 */
function blendeFensterAus(aus: HTMLElement) {
  const fenster = aus.closest<HTMLElement>('.fixed');
  if (!fenster) return;
  const zurueck = () => {
    fenster.style.opacity = '';
    fenster.removeEventListener('pointerenter', zurueck);
  };
  fenster.addEventListener('pointerleave', () => { fenster.style.opacity = '0.2'; fenster.addEventListener('pointerenter', zurueck); }, { once: true });
}

function zuruecksetzen() { ansichtNr++; seiteGezeigt = null; kachelGezeigt = null;
  zeigeRaumAusTabelle = undefined;
  vorspruengeGezeigt = false;
  if (nummernVorher !== null) { nummernSchalten(nummernVorher); nummernVorher = null; }
  hinweisGezeigt = null;
  seiteGezeigt = null;
  raumGezoomt = null;
  kernLinienNeu?.();
  kernLinienNeu = undefined;
  const state = useViewerStore.getState();
  state.clearEntitySelection();
  state.setGhostExceptEntities(null);
  setzeMasslinien(null, []);
  if (azAnsicht.isoliert) state.setIsolatedEntities(null);
  if (azAnsicht.gefaerbt) state.setPendingColorUpdates(new Map());
  if (azAnsicht.raeumeEingeschaltet && state.typeVisibility.spaces) state.toggleTypeVisibility('spaces');
  if (azAnsicht.vorherigeEbenen) applyLevelDisplayMode(azAnsicht.vorherigeEbenen);
  if (azAnsicht.vorherigerAbstand !== null) state.setExplodedGap(azAnsicht.vorherigerAbstand);
  if (azAnsicht.gelaende) { state.setGroundXrayEnabled(azAnsicht.gelaende.durch); state.setGroundOpacity(azAnsicht.gelaende.deckung); azAnsicht.gelaende = null; }
  Object.assign(azAnsicht, { raeumeEingeschaltet: false, isoliert: false, gefaerbt: false, vorherigeEbenen: null, vorherigerAbstand: null });
  setzeAzLegende(null);
  setzeVgLegende(null);
  if (state.activeTool === 'walk') state.setActiveTool('select');
  if (state.measurements.some((m) => m.id.startsWith(MASSLINIE_ID))) {
    useViewerStore.setState({ measurements: state.measurements.filter((m) => !m.id.startsWith(MASSLINIE_ID)) });
  }
}

type RaumMesh = { expressId: number; positions: ArrayLike<number>; indices?: ArrayLike<number>; origin?: ArrayLike<number> };

/**
 * KOR.4 (David 12.12.): wo die Unterseite des Dachs über einem Raum die Höhe y hat: die Schnittpunkte der schrägen, nach unten
 * gerichteten Dreiecke (Dach, Platten, Bekleidung) mit der Ebene y, nur innerhalb des Grundrisses des Raums; der nächste zur
 * Raummitte. Der Wert kommt aus dem Kern, hier nur die Lage; ohne Treffer null (die Linie bleibt dann in der Mitte).
 */
function stelleDerHoehe(meshes: ReadonlyArray<RaumMesh & { ifcType?: string }>, y: number, b: { x0: number; x1: number; z0: number; z1: number }): { x: number; z: number } | null {
  const mx = (b.x0 + b.x1) / 2, mz = (b.z0 + b.z1) / 2;
  let best: { x: number; z: number; d: number } | null = null;
  for (const m of meshes) {
    if (!/IfcRoof|IfcSlab|IfcCovering/i.test(m.ifcType ?? '')) continue;
    const o = m.origin ?? [0, 0, 0], P = m.positions;
    const pt = (i: number) => ({ x: P[3 * i] + o[0], y: P[3 * i + 1] + o[1], z: P[3 * i + 2] + o[2] });
    const ix = m.indices ?? Array.from({ length: P.length / 3 }, (_, i) => i);
    for (let t = 0; t + 2 < ix.length; t += 3) {
      const q = [pt(ix[t]), pt(ix[t + 1]), pt(ix[t + 2])];
      const u = [q[1].x - q[0].x, q[1].y - q[0].y, q[1].z - q[0].z], v = [q[2].x - q[0].x, q[2].y - q[0].y, q[2].z - q[0].z];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const l = Math.hypot(n[0], n[1], n[2]);
      if (l < 1e-9) continue;
      const ny = n[1] / l;
      if (ny > -0.1 || ny < -0.99) continue; // nur schräge Unterseiten
      for (const [a, c] of [[q[0], q[1]], [q[1], q[2]], [q[2], q[0]]]) {
        if ((a.y - y) * (c.y - y) > 0 || a.y === c.y) continue;
        const k = (y - a.y) / (c.y - a.y), x = a.x + k * (c.x - a.x), z = a.z + k * (c.z - a.z);
        if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) continue;
        const d = Math.hypot(x - mx, z - mz);
        if (!best || d < best.d) best = { x, z, d };
      }
    }
  }
  return best ? { x: best.x, z: best.z } : null;
}

/** KOR.4 (David 11.12.): die Kanten der echten Form eines Raums (IfcSpace): Ränder und Knicke des Netzes, nicht die Flächen-Diagonalen. */
function raumKanten(meshes: ReadonlyArray<RaumMesh>): Punkt3[][] {
  const kanten = new Map<string, { a: Punkt3; b: Punkt3; n: [number, number, number][] }>();
  const k = (p: Punkt3) => `${p.x.toFixed(3)},${p.y.toFixed(3)},${p.z.toFixed(3)}`;
  for (const m of meshes) {
    const o = m.origin ?? [0, 0, 0], P = m.positions;
    const pt = (i: number): Punkt3 => ({ x: P[3 * i] + o[0], y: P[3 * i + 1] + o[1], z: P[3 * i + 2] + o[2] });
    const ix = m.indices ?? Array.from({ length: P.length / 3 }, (_, i) => i);
    for (let t = 0; t + 2 < ix.length; t += 3) {
      const [a, b, c] = [pt(ix[t]), pt(ix[t + 1]), pt(ix[t + 2])];
      const u = [b.x - a.x, b.y - a.y, b.z - a.z], v = [c.x - a.x, c.y - a.y, c.z - a.z];
      const n: [number, number, number] = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const l = Math.hypot(...n);
      if (l < 1e-9) continue;
      const nn: [number, number, number] = [n[0] / l, n[1] / l, n[2] / l];
      for (const [p, q] of [[a, b], [b, c], [c, a]]) {
        const [kp, kq] = [k(p), k(q)], key = kp < kq ? kp + '|' + kq : kq + '|' + kp;
        const e = kanten.get(key) ?? { a: p, b: q, n: [] };
        e.n.push(nn);
        kanten.set(key, e);
      }
    }
  }
  // eine Kante gilt, wo nur eine Fläche anliegt oder die Flächen einen Knick bilden (mehr als etwa 10°)
  return [...kanten.values()].filter((e) => e.n.length !== 2 || e.n[0][0] * e.n[1][0] + e.n[0][1] * e.n[1][1] + e.n[0][2] * e.n[1][2] < 0.985).map((e) => [e.a, e.b]);
}

/** Lichte Höhe: rooms below the minimum red, the others light green; both see-through. */
const LH_FARBE = { ok: [0.13, 0.62, 0.32, 1], zuTief: [0.86, 0.15, 0.15, 1], zustand: [0.42, 0.45, 0.5, 0.3], ohne: [0.82, 0.83, 0.86, 0.12] } satisfies Record<string, [number, number, number, number]>;

/**
 * Lichte Höhe (5.4), KOR.4 (David 11.12.): alle Räume leicht durchsichtig (zu niedrig rot, sonst grün; ohne Urteil hellgrau,
 * «nicht anwendbar» dunkelgrau), dazu die Platten und Decken, an denen gemessen wird; je gemessenen Raum die senkrechte Linie
 * Boden bis Decke mit dem Wert. Geschossweise auseinandergezogen; Linien und Decken heben sich mit.
 */
async function zeigeLichteHoehen(p: IvhbPunkt, alle: ReadonlyArray<RaumMesh & { ifcType?: string }>, store: ReturnType<typeof gatherModelStores>[number]['store'] | undefined): Promise<string> {
  const kern = p.masslinieRaeume ?? [];
  if (kern.length === 0 || !store) return 'Keine Räume mit lichter Höhe.';
  const state = useViewerStore.getState();
  const modelId = gatherModelStores(state)[0]?.modelId;
  if (modelId === undefined) return 'Kein Modell geladen.';
  const boxVon = raumBoxen(alle);
  const struktur = raumNamenAusStruktur(store.spatialHierarchy?.project);
  let ohneNamen = 0;
  const raeume = store.getEntitiesByType('IfcSpace').flatMap((e) => {
    const guid = store.entities.getGlobalId(e.expressId);
    const s = struktur.get(e.expressId);
    // KOR.4: «LongName (Name)» aus dem Modell
    const name = raumAnzeigeName(s?.longName, s?.name ?? store.entities.getName(e.expressId)) ?? `Raum ohne Namen ${++ohneNamen}`;
    return guid && boxVon.has(e.expressId) ? [{ expressId: e.expressId, guid, name }] : [];
  });
  if (raeume.length === 0) return 'Die Räume sind im Modell nicht gefunden.';
  const nameVon = new Map(raeume.map((r) => [r.guid, r.name]));
  // the worse Urteil of a room first (the list has the violated ones first); the name from the model
  const urteilVon = new Map<string, (typeof kern)[number]>();
  // KOR.4: der Zusatz «(über der halben Fläche)» des Kerns bleibt am Namen aus dem Modell
  for (const r of kern) if (!urteilVon.has(r.guid)) urteilVon.set(r.guid, { ...r, name: `${nameVon.get(r.guid) ?? r.name}${/halben Fläche/.test(r.name) && nameVon.has(r.guid) ? ' (über der halben Fläche)' : ''}` });
  const mitWert = kern.filter((r) => !r.zustand);
  const mindest = p.kontrolle?.art === 'raumhoehen' ? p.kontrolle.mindest : undefined;
  const zahl2 = (v: number) => v.toFixed(2).replace('.', ',');
  const geschossVon = (e: number) => { const g = store.spatialHierarchy?.elementToStorey.get(e); return g === undefined ? '' : store.entities.getName(g) || ''; };
  const hoeheText = (v: number) => zahl2(v);
  // eine Farbe je Gruppe gleicher Höhe und gleichen Urteils; eingehalten grün, leicht abgestuft
  const okWerte = [...new Set(kern.filter((u) => !u.zustand && u.ok).map((u) => hoeheText(u.hoeheM)))].sort();
  const gruen = (i: number): RGBA => { const t = okWerte.length > 1 ? i / (okWerte.length - 1) : 0; return [0.08 + 0.3 * t, 0.5 + 0.25 * t, 0.25 + 0.25 * t, 1]; };
  const farbeVon = (guid: string): RGBA => {
    const u = urteilVon.get(guid);
    return !u ? LH_FARBE.ohne : u.zustand ? LH_FARBE.zustand : u.ok ? gruen(okWerte.indexOf(hoeheText(u.hoeheM))) : LH_FARBE.zuTief;
  };
  const css = (f: RGBA) => alsCss(f);
  // die Kanten jetzt, vor dem Auseinanderziehen: danach sind die Netze schon angehoben
  const kantenVon = new Map(raeume.map((r) => [r.expressId, raumKanten(alle.filter((m) => m.expressId === r.expressId))]));
  const raumLinie = (r: (typeof raeume)[number], u: (typeof kern)[number], b: NonNullable<ReturnType<typeof boxVon.get>>): Masslinie3D => {
    let mx = (b.x0 + b.x1) / 2, mz = (b.z0 + b.z1) / 2;
    // KOR.4 (David 12.12.): halbe Fläche: die Linie dort, wo die Unterseite des Dachs die Höhe des Kerns hat
    if (/halben Fläche/.test(u.name)) {
      const ganz = (useViewerStore.getState().models.get(modelId)?.geometryResult?.meshes ?? []) as ReadonlyArray<RaumMesh & { ifcType?: string }>;
      const st = stelleDerHoehe(ganz, b.lo + u.hoeheM, b);
      if (st) { mx = st.x; mz = st.z; }
    }
    // KOR.4: über allem gezeichnet (nicht verdeckt), mit den Kanten der echten Raumform (IfcSpace) in seiner Farbe
    const ringe = kantenVon.get(r.expressId)!;
    return { key: r.guid, von: { x: mx, y: b.lo, z: mz }, bis: { x: mx, y: b.lo + u.hoeheM, z: mz }, mass: u.hoeheM, name: u.name, verletzt: !u.ok, raum: true,
      obenauf: true, kante: true, ringe, farbe: u.ok ? '#15803d' : '#dc2626', textFarbe: 'white',
      // David 16.12.: kein Etikett im 3D, die Werte stehen in der Raumtabelle
      text: '' };
  };
  // geschossweise auseinandergezogen; Linien und Decken heben sich mit dem Geschoss
  const gid = (expressId: number) => state.toGlobalId(modelId, expressId);
  const decken = [...store.getEntitiesByType('IfcSlab'), ...store.getEntitiesByType('IfcCovering')].map((e) => gid(e.expressId));
  await zeigeRaeumeExplodiert({ store, modelId, raeume, boxVon, art: 'lichteHoehe', dazu: decken,
    farbeVon: (e) => farbeVon(raeume.find((r) => r.expressId === e)?.guid ?? ''),
    linieVon: () => null });   // David 17.12.: Messbalken erst bei der Wahl eines Raums
  if (state.activeTool === 'walk' || state.activeTool === 'measure') state.setActiveTool('select');
  // David 16.12.: Klick auf eine Zeile der Tabelle: nur dieser Raum farbig mit seiner Linie, alles andere blass; nochmals: alle
  let raumAusTabelle: string | null = null;
  zeigeRaumAusTabelle = (guid) => {
    const r = raeume.find((x) => x.guid === guid), b = r && boxVon.get(r.expressId);
    if (!r || !b || !Number.isFinite(b.lo)) return;
    raumAusTabelle = raumAusTabelle === guid ? null : guid;
    const farben = new Map<number, RGBA>();
    for (const d of decken) farben.set(d, [0.8, 0.8, 0.82, raumAusTabelle ? 0.05 : 0.12]);
    for (const x of raeume) farben.set(gid(x.expressId), raumAusTabelle === null ? farbeVon(x.guid) : x.guid === guid ? farbeVon(x.guid) : [0.85, 0.85, 0.85, 0.06]);
    // das Einpassen der Kamera hebt die Isolation auf: danach wieder nur Räume und Decken, in ihren Farben
    const rahme = (punkte: Punkt3[]) => {
      axonometrie([], punkte);
      const s2 = useViewerStore.getState();
      s2.setIsolatedEntities(new Set([...raeume.map((x) => gid(x.expressId)), ...decken]));
      azAnsicht.isoliert = true;
      s2.setPendingColorUpdates(farben);
    };
    if (raumAusTabelle === null) {
      setzeMasslinien('lichteHoehe', []);
      const offsets = computeStoreyOffsets(store, useViewerStore.getState().explodedGap);
      rahme(raeume.flatMap((x) => {
        const bx = boxVon.get(x.expressId), sid = store.spatialHierarchy?.elementToStorey.get(x.expressId);
        const dy = sid === undefined ? 0 : (offsets.get(sid) ?? 0);
        return bx && Number.isFinite(bx.lo) ? [{ x: bx.x0, y: bx.lo + dy, z: bx.z0 }, { x: bx.x1, y: bx.hi + dy, z: bx.z1 }] : [];
      }));
      return;
    }
    const g = store.spatialHierarchy?.elementToStorey.get(r.expressId);
    const h = g === undefined ? 0 : (computeStoreyOffsets(store, useViewerStore.getState().explodedGap).get(g) ?? 0);
    const u = urteilVon.get(guid);
    const roh = u && !u.zustand ? raumLinie(r, u, b) : undefined;
    const heb = <P extends { y: number }>(q: P): P => ({ ...q, y: q.y + h });
    // David 16.12.: beim gewählten Raum steht der Kernwert direkt am Messbalken
    const etikett = u && !u.zustand ? `${zahl2(u.hoeheM)} m${mindest === undefined ? '' : ` (min ${zahl2(mindest)} m)`}` : '';
    setzeMasslinien('lichteHoehe', roh ? [{ ...roh, text: etikett, von: heb(roh.von), bis: heb(roh.bis), ...(roh.ringe ? { ringe: roh.ringe.map((ring) => ring.map(heb)) } : {}) }] : []);
    rahme([{ x: b.x0, y: b.lo + h, z: b.z0 }, { x: b.x1, y: b.hi + h, z: b.z1 }]);
  };
  // David 17.12.: ein Klick auf einen Raum im 3D zeigt seinen Messbalken mit Wert, ein Klick daneben wieder alle Farben
  kernLinienNeu?.();
  kernLinienNeu = useViewerStore.subscribe((s2, vor) => {
    if (s2.selectedEntity === vor.selectedEntity) return;
    const sel = s2.selectedEntity;
    const guid = sel && sel.modelId === modelId ? raeume.find((x) => x.expressId === sel.expressId)?.guid : undefined;
    const ziel = guid ?? raumAusTabelle;
    if (ziel !== null && (guid === undefined || guid !== raumAusTabelle)) zeigeRaumAusTabelle?.(ziel);
  });
  const ohne = raeume.filter((r) => !urteilVon.has(r.guid)).length;
  return `${mitWert.length} von ${raeume.length} Räumen gemessen (Hauptnutzflächen).${ohne ? ` Hellgrau: ${ohne} ohne Urteil.` : ''}`;
}

/** KOR.4: ob die Parzellennummern vor der Ansicht der lichten Höhe an waren (null: nicht ausgeschaltet). */
let nummernVorher: boolean | null = null;

/** LV95 (Höhe LN02) in den Raum des Viewers, nach der Georeferenz des Modells; null: nicht georeferenziert. */
function insModellVon(): ((q: readonly number[]) => Promise<ViewerPunkt | null>) | null {
  const state = useViewerStore.getState();
  const anchor = selectAnchorGeoref({
    models: state.models,
    legacyDataStore: state.ifcDataStore as Parameters<typeof selectAnchorGeoref>[0]['legacyDataStore'],
    legacyCoordinateInfo: state.geometryResult?.coordinateInfo,
    anchorModelIdOverride: state.anchorModelIdOverride,
    georefMutations: state.georefMutations,
  });
  if (!anchor) return null;
  const off = totalYupOffset(anchor.coordinateInfo);
  const originViewer = { x: -off.x, y: -off.y, z: -off.z };
  // into viewer space; the height (y) only where the kern gave one, the rest is laid on the terrain by legeKernLinien
  return async ([e, n, h]: readonly number[]): Promise<ViewerPunkt | null> => {
    const proj = await reprojectLv95ToPoint(e, n, anchor.eff.projectedCRS, anchor.eff.lengthUnitScale);
    if (!proj) return null;
    const height = h === undefined ? undefined : metersToMapUnits(h, anchor.eff.projectedCRS, anchor.eff.lengthUnitScale);
    const v = projectedPointToViewer({ ...proj, height }, anchor.eff, originViewer);
    return h === undefined ? { x: v.x, z: v.z } : { x: v.x, y: v.y, z: v.z };
  };
}

/**
 * LIN.1: the lines the kern measured on (Prüfpaket, LV95; heights LN02), placed in the viewer by the georeference of the model.
 * Nothing is measured here. Lines without a height (Länge, Breite, Grenzabstand) are drawn on the ground (`y`). DAR.1: the
 * areas of the kern and, dashed, the Seiten of the Urteile that have no line, on the ground too. DAR.2: «on the ground» is the
 * terrain of the surroundings (kernGelaende.ts) at each point; only where there is none, ±0.00 (`y`).
 */
/** LEN.2 (David 16.12.): die Gesamtlänge zusammengebauter Häuser nur einmal, mit Wort. UI.5: wie Länge/Breite das umschliessende Rechteck des Kerns
 *  dünn, darin die Gesamtlänge als dicke, beschriftete Linie (statt gefülltem Rechteck). */
async function gesamtlaengeEinmal(vor: VorbereiteteLinien, insModell: NonNullable<ReturnType<typeof insModellVon>>, y: number): Promise<void> {
  const gruppen = new Map<string, VorbereiteteLinien['linien']>();
  for (const x of vor.linien) {
    const key = [x.von, x.bis].map((q) => `${q.x.toFixed(1)},${q.z.toFixed(1)}`).join(' ');
    gruppen.set(key, [...(gruppen.get(key) ?? []), x]);
  }
  for (const [key, gleiche] of gruppen) {
    const { von, bis, l } = gleiche[0]!, ok = gleiche.every((x) => x.l.ok), z = (v: number) => v.toFixed(2).replace('.', ',');
    const text = `Gesamtlänge ${z(l.laenge)} m${l.soll !== undefined ? ` (${l.op ?? 'max'} ${z(l.soll)} m)` : ''}`;
    const roh = useKernLauf.getState().lauf?.darstellung?.rechtecke?.find((f) => f.mass === 'gesamtLaenge' && gleiche.some((x) => x.l.fokus === f.fokus))?.ring ?? [];
    const ring = (await Promise.all(roh.map(async (q) => { const v = await insModell(q); return v ? { ...v, y } : null; }))).filter((q): q is NonNullable<typeof q> => q !== null);
    vor.linien = vor.linien.filter((x) => !gleiche.includes(x));
    if (ring.length >= 4) (vor.streifen ??= []).push({ ring, text: '', ok: true, duenn: true, key: `gesamtlaenge-${key}` });
    vor.linien.push({ von: { ...von, y }, bis: { ...bis, y }, l: { ...l, ok, text, ...(ring.length >= 4 ? { dick: true, farbe: ok ? '#15803d' : '#dc2626' } : {}) } });
  }
}

/** Nur Anzeige (Kern): beim Grenzabstand die Fläche ausserhalb der Parzelle rot und «überschreitet die Grenze um x m» statt 0 m; bei Wald und
 *  Gewässer nur die Abstandslinie selbst. David 17.12.: keine Flächenfärbung (die verbotene Seite zeigt das Schraffurband), kein Rahmen um
 *  das Gebäude (der Kern liefert keine überschrittene Fläche), an einer Messlinie nur der Wert. */
export const nurWert = (text: string): string => text.replace(/^überschreitet (?:die \S+ )?um ([\d.,]+ m)$/, '$1').replace(/^([\d.,]+ m) bis (?:Baulinie|Waldabstandslinie|Gewässerabstandslinie)$/, '$1');
async function zusatzAnzeige(vor: VorbereiteteLinien, art: MasslinieArt, p: IvhbPunkt, insModell: NonNullable<ReturnType<typeof insModellVon>>): Promise<void> {
  const lauf = useKernLauf.getState().lauf, d = lauf?.darstellung, titel = p.titel;
  const will = art === 'grenzabstand' ? 'grenze' : /Waldabstandslinie/i.test(titel) ? 'wald' : /Gewässerabstandslinie/i.test(titel) ? 'gewaesser' : undefined;
  if (!will) {
    if (/Baulinie/i.test(titel)) for (const x of vor.linien) if (x.l.text) x.l = { ...x.l, text: nurWert(x.l.text) };
    return;
  }
  // derselbe Wert wie in der Zeile: über alle Seiten der Grenze
  const zeilen = art === 'grenzabstand' && lauf?.parzelle?.length
    ? grenzZeilen(lauf.parzelle, d?.grenzLinien ?? [], (p.messlinien ?? []).map((l) => ({ ...l, von: [l.von[0]!, l.von[1]!] as GrenzPt, nach: [l.nach[0]!, l.nach[1]!] as GrenzPt })))
    : [];
  if (art === 'grenzabstand') for (const x of vor.linien) {
    const seiten = zeilen.find((z) => z.seiten.some((s) => x.l.fokus.endsWith(s)))?.seiten ?? [x.l.fokus];
    const text = grenzUeberText(d?.grenzUeberschreitung, seiten, x.l.laenge);
    if (text) x.l = { ...x.l, text };
  }
  const farbe = will === 'wald' ? '#15803d' : will === 'gewaesser' ? '#2563eb' : undefined;
  // David 17.12.: die Überschreitung von Wald- und Gewässerabstandslinie wie bei der Baulinie vermasst, nur der Wert
  if (farbe) for (const x of vor.linien) x.l = { ...x.l, text: nurWert(x.l.text ?? '') || (x.l.ok ? '' : `${x.l.laenge.toFixed(2).replace('.', ',')} m`) };
  const lege = async (punkte: ReadonlyArray<readonly number[]>) => (await Promise.all(punkte.map(insModell))).filter((q): q is NonNullable<typeof q> => q !== null);
  for (const f of farbe ? [] : d?.anzeige?.flaechen.filter((f) => f.art === will) ?? []) {
    vor.flaechen.push({ ringe: await Promise.all(f.ringe.map(lege)), f: { mass: 'anzeige', einheit: 'm²', ok: will !== 'grenze', ...(farbe ? { farbe } : {}) } });
  }
  for (const [i, l] of (d?.anzeige?.linien.filter((l) => l.art === will) ?? []).entries()) {
    const punkte = await lege(l.punkte);   // hin und zurück: ein Linienzug, keine Fläche
    if (punkte.length > 1) (vor.streifen ??= []).push({ ring: [...punkte, ...[...punkte].reverse()], text: '', ok: true, dick: true, key: `anzeige-${will}-${i}`, ...(farbe ? { farbe } : {}) });
  }
}

/** «überschreitet die Grenze um x m», wo der Abstand 0 ist und der Kern die Überschreitung einer der Seiten liefert. */
function grenzUeberText(ueber: Record<string, number> | undefined, seiten: readonly string[], laenge: number): string | undefined {
  if (!ueber || laenge >= 0.005) return undefined;
  const um = Math.max(0, ...Object.entries(ueber).filter(([k]) => seiten.some((s) => k === s || k.endsWith(`:${s}`))).map(([, v]) => v));
  return um > 0 ? `überschreitet die Grenze um ${um.toFixed(2).replace('.', ',')} m` : undefined;
}

async function zeigeKernLinien(
  p: IvhbPunkt,
  art: MasslinieArt,
  meshes: ReadonlyArray<{ ifcType?: string; positions: ArrayLike<number>; origin?: ArrayLike<number> }>,
  y: number,
  modelId?: string,
  melde?: (text: string) => void,
): Promise<string> {
  const linien = p.messlinien ?? [];
  const flaechen = p.flaechen ?? [];
  const orte = p.orte ?? [];
  const name = art === 'messlinie' || art === 'flaeche' || art === 'seite' ? p.titel : NAME[art];
  if (linien.length + flaechen.length + orte.length === 0 && !(p.dachaufbauten?.length && modelId)) return `${name}: keine Messlinie im Prüfpaket.`;
  const state = useViewerStore.getState();
  const insModell = insModellVon();
  if (!insModell) return 'Das Modell ist nicht georeferenziert: die Linien lassen sich nicht ins 3D legen.';
  // KOR.4 (David 11.12.): Dachaufbauten: die Wände der Aufbauten grün oder rot, die Breite als Linie an ihrem Fuss zur Traufe hin
  if (p.dachaufbauten?.length && modelId) return zeigeDachaufbauten(p, modelId, flaechen, insModell);
  const vor: VorbereiteteLinien = { linien: [], flaechen: [], orte: [] };
  // UI.4 (David 15.12.): zu jeder Grenze nur EINE Linie: treffen eine Seiten- und eine Eck-Linie dieselbe Stelle (Anfang und Ende nahe beisammen), bleibt die kürzere; eine verletzte bleibt immer
  // David 15.12. (Modell E): in der Standardansicht GENAU eine Linie je Grenzteilstück, die kürzeste über alle Baukörper; ein Klick auf ein Urteil zeigt seine eigene Linie (alleLinien)
  const ringGrenze = useKernLauf.getState().lauf?.parzelle;
  // David 15.12. (Südseite Elgg): Linie und Wert sind die KÜRZESTE Verbindung Gebäude ↔ Grenzteilstück (an einer Verkehrsbaulinie davor gekappt); min und Farbe aus dem Kernurteil dieses Teilstücks
  const lauf0 = useKernLauf.getState().lauf;
  const kurzeLinien = art === 'grenzabstand' && ringGrenze?.length ? jeTeilstueck(ringGrenze, mitUrteil(lauf0?.darstellung?.grenzLinien ?? [], linien)) : [];
  const zuTeil = (!alleLinien || nurGrenze !== null) && kurzeLinien.length
    ? linien.map((l) => (l.zustand ? -1 : teilstueckIndex(ringGrenze!, [l.von[0]!, l.von[1]!], [l.nach[0]!, l.nach[1]!])))
    : undefined;
  // eine Linie des Urteils bleibt nur, wo der Kern zum Teilstück keine kürzeste Linie führt
  const bleibt = zuTeil ? new Set(linien.flatMap((_, i) => (nurGrenze === null && !kurzeLinien.some((g) => g.teilstueck - 1 === zuTeil[i]) ? [i] : []))) : undefined;
  // David 15.12. (Dürnten): Linien zu Baulinien, Wald, Gewässer, Strasse nur, wenn sie die eigene Parzelle nicht verlassen (Ende auf oder höchstens 10 cm daneben)
  const abstandsLinie = art === 'messlinie' && /baulinie|abstandslinie|wald|gewässer|strasse/i.test(p.titel);
  const aufEigener = (l: { von: readonly number[]; nach: readonly number[]; text?: string; ok?: boolean }) => l.ok === false || !(abstandsLinie || l.text?.includes('bis Baulinie')) || !ringGrenze?.length || [l.von, l.nach].every((q) => aufParzelle(ringGrenze, [q[0]!, q[1]!]));
  const vorHoehe = (bleibt ? linien.filter((_, i) => bleibt.has(i)) : linien).filter(aufEigener).filter((l) => alleLinien || !l.nurListe);
  // David 15.12.: bei den Höhen ohne Auswahl nur die Linie der massgebenden (höchsten, eine verletzte zuerst); ein Klick auf eine Zeile zeigt genau diese
  const massgebend = (art === 'fassadenhoehe' || art === 'giebelhoehe' || art === 'gesamthoehe') && !alleLinien && vorHoehe.length > 1
    ? [[...vorHoehe].sort((x, y) => Number(x.ok) - Number(y.ok) || y.laenge - x.laenge)[0]!]
    : undefined;
  const linienEinzeln = massgebend ?? vorHoehe;
  if (linien.length > 0 && linienEinzeln.length === 0 && linien.some((l) => !aufEigener(l))) return 'Keine Baulinie (Abstandslinie) auf der Parzelle: im 3D wird nichts gezeigt.';
  const hwsFokus = useKernLauf.getState().lauf?.darstellung?.seiten.find((s) => s.hauptwohnseite)?.fokus.match(/\d+:seite:\d+$/)?.[0];
  for (const l of linienEinzeln) {
    const [von, bis] = await Promise.all([insModell(l.von), insModell(l.nach)]);
    if (von && bis) {
      const lot = l.lotrecht && (art !== 'grenzabstand' || (hwsFokus && l.fokus.endsWith(hwsFokus))) ? await Promise.all([insModell(l.lotrecht.von), insModell(l.lotrecht.nach)]) : undefined;
      if (l.bisBruestung) {
        // senkrecht an der Seite, wo das Terrain am tiefsten ist, so lang wie der Wert des Kerns
        const g = kernGelaende(modelId);
        const fuss = Array.from({ length: 11 }, (_, i) => ({ x: von.x + ((bis.x - von.x) * (i + 0.5)) / 11, z: von.z + ((bis.z - von.z) * (i + 0.5)) / 11 }))
          .map((q) => ({ ...q, y: gelaendeY(g, q.x, q.z, 0) ?? y })).reduce((a, b) => (b.y < a.y ? b : a));
        vor.linien.push({ von: fuss, bis: { ...fuss, y: fuss.y + l.laenge }, l: { ...l, lotrecht: undefined, dick: true as const, text: `${l.laenge.toFixed(2).replace('.', ',')} m` } });
        continue;
      }
      vor.linien.push({ von, bis, l: { ...l, ...(art === 'grenzabstand' && hwsFokus && l.fokus.endsWith(hwsFokus) ? { duenn: true as const } : {}), ...(lot?.[0] && lot[1] ? { lotrecht: { von: lot[0], bis: lot[1], laenge: l.lotrecht!.laenge } } : { lotrecht: undefined }) } });
    }
  }
  // TF.1: beim Strassenabstand die Linie je Fassade zur Strasse grau dazu (nur Anzeige; das Urteil bleibt seine eigene Linie)
  if (/^Strassenabstand/.test(p.titel)) {
    // David 16.12.: je Seite nur die kürzeste Linie; hat die Seite schon die Linie des Urteils, keine graue dazu
    const lang = (s: { von: readonly number[]; nach: readonly number[] }) => Math.hypot(s.nach[0]! - s.von[0]!, s.nach[1]! - s.von[1]!);
    const jeSeite = new Map<string, NonNullable<NonNullable<typeof lauf0>['darstellung']>['strassenLinien'] extends (infer L)[] | undefined ? L : never>();
    for (const s of lauf0?.darstellung?.strassenLinien ?? []) { const bisher = jeSeite.get(s.fokus); if (!bisher || lang(s) < lang(bisher)) jeSeite.set(s.fokus, s); }
    for (const s of jeSeite.values()) {
      const seite = s.fokus.match(/\d+:seite:\d+$/)?.[0];
      if (seite && vor.linien.some((x) => x.l.fokus.endsWith(seite))) continue;
      const [von, bis] = await Promise.all([insModell(s.von), insModell(s.nach)]);
      if (!von || !bis) continue;
      const laenge = Math.hypot(s.nach[0] - s.von[0], s.nach[1] - s.von[1]);
      // David 16.12.: liegt sie auf der Linie des Urteils, nur diese zeigen
      const nah = (a: ViewerPunkt, b: ViewerPunkt) => Math.hypot(a.x - b.x, a.z - b.z) < 2;   // praktisch dieselbe Strecke: das Ende verschoben um weniger als 2 m
      if (vor.linien.some((x) => !x.l.fokus.startsWith('strasse:') && ((nah(x.von, von) && nah(x.bis, bis)) || (nah(x.von, bis) && nah(x.bis, von))))) continue;
      vor.linien.push({ von, bis, l: { fokus: `strasse:${s.fokus}`, laenge, ok: true, zustand: 'grenze', text: `${laenge.toFixed(2).replace('.', ',')} m` } });
    }
  }
  // KRZ.1: zu jedem Teilstück der Grenze die kürzeste Linie des Kerns; min und Farbe aus dem Urteil zum Teilstück, sonst grau
  if (art === 'grenzabstand' && kurzeLinien.length) {
    const z2 = (v: number) => v.toFixed(2).replace('.', ',');
    const teilVon = linien.map((l) => (l.zustand ? -1 : teilstueckIndex(ringGrenze!, [l.von[0]!, l.von[1]!], [l.nach[0]!, l.nach[1]!])));
    for (const g of kurzeLinien) {
      if (nurGrenze !== null && g.teilstueck - 1 !== nurGrenze) continue;
      const k = g.teilstueck ? linien.filter((_, i) => teilVon[i] === g.teilstueck - 1).sort((x, y) => x.laenge - y.laenge)[0] : undefined;
      if (!k) continue;   // David 16.12.: nur Linien, die zu einem Urteil grenzAbstand gehören
      if (!zuTeil) continue;   // Klick auf das Urteil: dessen eigene Linie ist schon gezeichnet
      // David 16.12.: gezeichnet wird die Linie des lotrechten Urteils; die kürzere (Ecke) nur, wo sie das Urteil umkehren würde
      const q = k && !unbeurteilt(g.laenge, k) ? { von: k.von, nach: k.nach, laenge: k.laenge } : g;
      const [von, bis] = await Promise.all([insModell(q.von), insModell(q.nach)]);
      if (!von || !bis) continue;
      if (k && unbeurteilt(q.laenge, k)) {
        vor.linien.push({ von, bis, l: { fokus: `grenze:${g.teilstueck}`, laenge: q.laenge, ok: true, zustand: 'grenze', text: `${z2(q.laenge)} m (nicht beurteilt)` } });
      } else if (k) {
        vor.linien.push({ von, bis, l: { fokus: k.fokus, laenge: q.laenge, ok: k.ok, farbe: k.ok ? '#15803d' : '#dc2626', ...(hwsFokus && k.fokus.endsWith(hwsFokus) ? { duenn: true as const } : {}), ...(k.soll !== undefined ? { soll: k.soll } : {}), ...(k.op ? { op: k.op } : {}) } });
      }
    }
  }
  // David 16.12.: eine Fläche NUR beim grossen Grenzabstand: an der Hauptwohnseite, parallel zur Fassade (IVHB), so tief wie das Soll des Kerns, grün
  // eingehalten, rot verletzt. Liegt die Seite hinter einer Baulinie, gibt es dort kein Urteil und keine Fläche
  if (art === 'grenzabstand') {
    const lauf = useKernLauf.getState().lauf;
    const seiten = lauf?.darstellung?.seiten ?? [];
    const zahlM = (v: number) => v.toFixed(2).replace('.', ',');
    for (const s of seiten) {
      if (!s.von || !s.nach || !s.hauptwohnseite) continue;
      const nr = s.fokus.match(/(\d+:seite:\d+)$/)?.[1];
      const dieser = nr ? linien.filter((l) => l.fokus.endsWith(nr) && !l.zustand && l.soll !== undefined) : [];
      // an der Hauptwohnseite stehen auch kleine Werte (Ecke, Grenze): massgebend ist das grösste Soll, der grosse Abstand
      const u = [...dieser].sort((a, b) => b.soll! - a.soll!)[0];
      if (!u) continue;
      const text = `${zahlM(u.laenge)} m (min ${zahlM(u.soll!)} m)`;
      const dx = s.nach[0] - s.von[0], dy = s.nach[1] - s.von[1], l0 = Math.hypot(dx, dy) || 1;
      let nx = -dy / l0, ny = dx / l0;
      // die Seite weist dorthin, wo die Messlinie des Kerns hinläuft (nicht vom Mittelpunkt aller Seiten weg: Kleinbauten ziehen ihn zur Seite)
      if ((u.nach[0] - u.von[0]) * nx + (u.nach[1] - u.von[1]) * ny < 0) { nx = -nx; ny = -ny; }
      const d = u.soll!;
      // David 16.12.: die Fläche beginnt dort, wo die Messlinie des Kerns am Gebäude ansetzt (z. B. Balkonkante), nicht an der Wand
      const aussen = (q: readonly number[]) => (q[0]! - s.von![0]) * nx + (q[1]! - s.von![1]) * ny;
      const ab = Math.max(0, Math.min(aussen(u.von), aussen(u.nach)));
      const ecken: Array<[number, number]> = ([[s.von, ab], [s.nach, ab], [s.nach, ab + d], [s.von, ab + d]] as const).map(([q, w]) => [q[0] + nx * w, q[1] + ny * w]);
      const ring = (await Promise.all(ecken.map((e) => insModell(e)))).filter((q): q is ViewerPunkt => q !== null);
      if (ring.length === 4) for (const x of vor.linien) if (x.l.fokus.endsWith(nr!) && x.l.soll === u.soll) x.l = { ...x.l, text: '' };
      if (ring.length === 4) (vor.streifen ??= []).push({ ring: [...ring, ring[0]!], text, ok: u.ok, key: s.fokus, farbe: u.ok ? '#15803d' : '#dc2626', dick: true });
      // David 18.12.: die Hauptwohnseite selbst eingefärbt (dicke Linie entlang der Fassade, Seite des Kerns), nicht ihre Fenster
      const fassade = (await Promise.all([s.von, s.nach].map((q) => insModell(q)))).filter((q): q is ViewerPunkt => q !== null);
      if (fassade.length === 2) (vor.streifen ??= []).push({ ring: [fassade[0]!, fassade[1]!, fassade[1]!, fassade[0]!], text: '', ok: true, dick: true, farbe: '#2563eb', key: `hws-${s.fokus}` });
    }
  }
  // David 16.12.: Gebäudelänge und -breite: EIN Rechteck des Kerns (LEN.2, alle vier Seiten dünn), darin die Seite des gewählten Masses
  // hervorgehoben und beschriftet. Der Viewer rechnet keine Ecken. Alles auf der Höhe des Fassadenfusses (±0.00).
  let vorspruengeGuids: string[] = [];
  if (art === 'laenge' || art === 'breite') {
    const lauf = useKernLauf.getState().lauf;
    const z = (v: number) => v.toFixed(2).replace('.', ',');
    const lagen = lauf?.darstellung?.messlinien ?? [];
    const gewaehlt = art === 'laenge' ? 'gebaeudeLaenge' : 'gebaeudeBreite';
    const amFuss = async (q: readonly number[]) => { const v = await insModell(q); return v ? { ...v, y } : null; };
    const gezeigt = new Set<string>();
    for (const fokus of new Set([...linien.map((l) => l.fokus), ...orte.map((o) => o.fokus)])) {   // auch ohne Grenzwert («nicht geregelt»)
      const rechteck = lauf?.darstellung?.rechtecke?.find((f) => /^gebaeude(Laenge|Breite)$/.test(f.mass) && f.fokus === fokus)?.ring;
      if (rechteck) {
        const ring = (await Promise.all(rechteck.map(amFuss))).filter((q): q is NonNullable<typeof q> => q !== null);
        if (ring.length === rechteck.length) (vor.streifen ??= []).push({ ring, text: '', ok: true, duenn: true, key: `laenge-rechteck-${fokus}` });
      }
      for (const [mass, name] of [[gewaehlt, art === 'laenge' ? 'Länge' : 'Breite']] as const) {
        const u = lauf?.paket.urteile.find((x) => x.mass === mass && x.fokus === fokus);
        const linie = lagen.find((m) => m.mass === mass && m.fokus === fokus);
        const wert = u ? Number(u.ist) : linie?.ist;
        if (!linie || wert === undefined) continue;
        const [von, bis] = await Promise.all([amFuss(linie.von), amFuss(linie.nach)]);
        if (!von || !bis) continue;
        const soll = u?.grenze !== undefined ? Number(u.grenze) : undefined, op = u?.operator ?? (lauf?.darstellung?.operator?.[mass] === 'min' ? 'min' : 'max');
        gezeigt.add(fokus);
        vor.linien.push({ von, bis, l: { fokus: `${mass}:${fokus}`, laenge: wert, ok: !u?.verletzt, dick: true, ...(u ? { farbe: u.verletzt ? '#dc2626' : '#15803d' } : {}), text: `${name} ${z(wert)} m${soll !== undefined ? ` (${op} ${z(soll)} m)` : ''}` } });
      }
    }
    // die Linien des Kerns selbst nicht noch einmal
    vor.linien = vor.linien.filter((x) => !gezeigt.has(x.l.fokus));
    vorspruengeGuids = [...new Set(Object.values(lauf?.darstellung?.vorsprung ?? {}).flat())];
  }
  if (/^Gesamtlänge/.test(p.titel)) await gesamtlaengeEinmal(vor, insModell, y);
  await zusatzAnzeige(vor, art, p, insModell);
  for (const f of flaechen) {
    const ringe = await Promise.all(f.ringe.map(async (r) => (await Promise.all(r.map(insModell))).filter((q) => q !== null)));
    if (f.mass === 'gewaesserraumUeberschneidung') continue;   // David 16.12.: kein Gewässerraum im 3D, die Gewässerabstandslinie reicht
    vor.flaechen.push({ ringe: istDachaufbauFlaeche(f.mass) ? hebeAufBauteile(ringe, meshes, FOOTPRINT_EXCLUDE_TYPES) : ringe, f });
  }
  // David 17.12.: bei Wald und Gewässer kein Rahmen um das Gebäude (der Kern liefert keine überschrittene Fläche)
  for (const o of /(Wald|Gewässer)abstandslinie/.test(p.titel) ? [] : orte) {
    // UI.4: im Grenzabstand keine Etiketten «nicht prüfbar (R3)» oder «Baulinie statt Grenzabstand» am Gebäude: die graue Linie «→ Baulinie» sagt es, R3 steht im Panel
    // David 16.12. (Elgg A): liegt die Hauptwohnseite hinter der Verkehrsbaulinie, sagt es ein Etikett an dieser Seite, sonst «fehlt» der grosse Abstand
    const hwsOhne = art === 'grenzabstand' && istHwsHinterBaulinie(o);
    if (!hwsOhne && (art === 'grenzabstand' || p.titel === 'Gebäudeabstand' || o.zustand === R3_TEXT)) continue;
    // David 15.12.: bei den Höhen keine gestrichelte Linie entlang der Fassade (sie sah wie eine Breite aus); nur beim Klick auf eine Zeile
    if (!alleLinien && (art === 'fassadenhoehe' || art === 'giebelhoehe' || art === 'gesamthoehe')) continue;
    const [von, bis] = await Promise.all([insModell(o.von), insModell(o.nach)]);
    if (von && bis) vor.orte.push({ von, bis, o: hwsOhne ? { ...o, text: 'Hauptwohnseite: kein Grenzabstand (hinter Verkehrsbaulinie)' } : o });
  }
  const text = (g: GelegteKernLinien, mitGelaende: boolean) => {
    return [p.masslinieVerworfen ? `${p.masslinieVerworfen}.` : '', p.ohneLinie ?? '', vorspruengeGuids.length ? 'Orange: Vorsprünge der Fassaden.' : ''].filter(Boolean).join(' ');
  };
  const gelaende = kernGelaende(modelId);
  const g = legeKernLinien(vor, art, gelaende, y);
  if (g.liste.length === 0) return 'Die Linien liessen sich nicht ins Modell umrechnen.';
  // ATT.1: die Linie liegt auf Geschossbodenhöhe, die Terrassenplatte würde sie verdecken
  // David 17.12.: bei der Gesamthöhe grau und beschriftet, was der Kern nicht als Dachaufbau zählt (Kamin, Solaranlage)
  const ausgenommen = art === 'gesamthoehe' ? zeigeAusgenommene(meshes as unknown as ReadonlyArray<RaumMesh>, modelId!) : [];
  setzeMasslinien(art, p.titel === 'Rücksprung' ? g.liste.map((l) => ({ ...l, obenauf: true as const })) : [...g.liste, ...ausgenommen]);
  if (vorspruengeGuids.length) {
    const state = useViewerStore.getState(), farben = new Map<number, RGBA>();
    for (const { modelId: mid, store } of gatherModelStores(state)) for (const gd of vorspruengeGuids) { const e = store.entities.getExpressIdByGlobalId(gd); if (e >= 0 && !/roof|covering/i.test(store.entities.getTypeName(e) ?? '')) farben.set(state.toGlobalId(mid, e), [0.96, 0.55, 0.1, 1]); }
    if (farben.size) { state.setPendingColorUpdates(farben); azAnsicht.gefaerbt = true; }
  }
  // David 15.12.: eine gewählte Masslinie: sanft so drehen, dass sie in der Mitte steht und man Richtung Gebäudemitte schaut
  const masse = g.liste.filter((l) => !l.nurText && !l.gestrichelt && !l.ringe?.length);
  letzteMeshes = meshes;
  // LEN.2: bei Länge und Breite bleibt das ganze Rechteck im Bild
  if (art === 'laenge' || art === 'breite' || ausgenommen.length > 0 || masse.length !== 1 || !blickAufLinie(meshes, masse[0]!, p.titel === 'Rücksprung')) axonometrie(meshes, g.liste.filter((l) => !l.key.startsWith('streifen-anzeige')).flatMap((l) => [l.von, l.bis, ...(l.ringe ?? []).flat()]));   // die Abstandslinie läuft weit über die Parzelle hinaus
  // nach dem Kameraschritt: der hebt eine Freistellung auf
  // David 18.12.: beim Rücksprung wird nichts ausgeblendet (Dach, Decken ...): nur Messlinie und Färbung kommen dazu
  if (useViewerStore.getState().activeTool === 'measure') useViewerStore.getState().setActiveTool('select');
  // DAR.2b: comes the terrain later (the large one after loading) or goes, the points without a height move with it; the view stays
  if (g.aufGelaende + g.aufNull > 0) {
    kernLinienNeu = kernGelaendeAbonnieren(() => {
      if (!masslinien.some((x) => x.art === art)) return;
      const jetzt = kernGelaende(modelId);
      const neu = legeKernLinien(vor, art, jetzt, y);
      setzeMasslinien(art, [...neu.liste, ...ausgenommen]);
      melde?.(text(neu, !!jetzt));
    });
  }
  return text(g, !!gelaende);
}

/** Färbt die Bauteile des Kern-Hinweises «Nicht als Dachaufbau gezählt» hellgrau und gibt je Bauteil ein Schild an seiner Oberkante zurück. */
function zeigeAusgenommene(meshes: ReadonlyArray<RaumMesh>, modelId: string): Masslinie3D[] {
  const state = useViewerStore.getState();
  const store = gatherModelStores(state)[0]?.store;
  const elemente = ((useKernLauf.getState().lauf?.paket.hinweise ?? []) as unknown as Array<{ text: string; elemente?: { id: string; name: string }[] }>).filter((h) => h.text.startsWith('Nicht als Dachaufbau gezählt')).flatMap((h) => h.elemente ?? []);
  const farben = new Map<number, RGBA>();
  const schilder = [...new Map(elemente.map((e) => [e.id, e.name])).entries()].flatMap(([guid, name]): Masslinie3D[] => {
    const id = store?.entities.getExpressIdByGlobalId(guid);
    if (id === undefined || id <= 0) return [];
    let x = 0, z = 0, n = 0, oben = -Infinity;
    for (const mesh of meshes) {
      if (mesh.expressId !== id) continue;
      const o = mesh.origin ?? [0, 0, 0];
      for (let i = 0; i + 2 < mesh.positions.length; i += 3) {
        x += mesh.positions[i]! + o[0]!; z += mesh.positions[i + 2]! + o[2]!; n++;
        oben = Math.max(oben, mesh.positions[i + 1]! + o[1]!);
      }
    }
    if (!n) return [];
    farben.set(state.toGlobalId(modelId, id), [0.82, 0.82, 0.84, 1]);
    const q = { x: x / n, y: oben + 0.4, z: z / n };
    return [{ key: `ausgenommen-${guid}`, von: q, bis: q, mass: 0, nurText: true, obenauf: true, farbe: '#64748b', textFarbe: 'white', text: `zählt nicht (${name || 'Bauteil'})` }];
  });
  if (farben.size) { state.setPendingColorUpdates(farben); azAnsicht.gefaerbt = true; }
  return schilder;
}

/** KOR.4: Dachaufbauten im 3D: Wände gefärbt; je Seite die Kante der Messfläche mit der Breite der Aufbauten, auf der Höhe ihres
 *  tiefsten Wandpunkts (Fuss an der Traufe), mit «Gaube b m von L m = x % (max y %)». */
async function zeigeDachaufbauten(
  p: IvhbPunkt, modelId: string, flaechen: NonNullable<IvhbPunkt['flaechen']>,
  insModell: (q: readonly number[]) => Promise<ViewerPunkt | null>,
): Promise<string> {
  const state = useViewerStore.getState();
  const eintrag = gatherModelStores(state).find((e) => e.modelId === modelId) ?? gatherModelStores(state)[0];
  const meshes = state.models.get(modelId)?.geometryResult?.meshes ?? [];
  const zahl = (v: number) => v.toFixed(2).replace('.', ',');
  const prozent = (v: number) => `${Math.round(v * 100)} %`;
  const farben = new Map<number, RGBA>();
  const liste: Masslinie3D[] = [];
  for (const a of p.dachaufbauten ?? []) {
    const ids = new Set(a.guids.map((g) => eintrag?.store.entities.getExpressIdByGlobalId(g)).filter((x): x is number => x !== undefined && x > 0));
    for (const id of ids) farben.set(state.toGlobalId(modelId, id), a.ok ? [0.13, 0.62, 0.32, 1] : [0.86, 0.15, 0.15, 1]);
    // tiefster Punkt der Wände: der Fuss der Aufbauten an der Traufe
    let tief: { x: number; y: number; z: number } | null = null;
    for (const m of meshes) {
      if (!ids.has(m.expressId)) continue;
      const o = m.origin ?? [0, 0, 0];
      for (let i = 0; i + 2 < m.positions.length; i += 3) {
        const y = m.positions[i + 1] + o[1];
        if (!tief || y < tief.y) tief = { x: m.positions[i] + o[0], y, z: m.positions[i + 2] + o[2] };
      }
    }
    const f = flaechen.find((x) => x.fokus === a.fokus);
    // KOR.4: beim Flachdach gibt der Kern keine Messfläche; die Lage kommt dann nur aus der Seite und den Wänden (unten)
    if (!a.breite || !tief || (!f?.ringe[0] && !a.seite)) continue;   // ohne Breite aus dem Kern: nur die Wände färben
    const ring = f?.ringe[0] ? (await Promise.all(f.ringe[0].map((q) => insModell(q)))).filter((q): q is ViewerPunkt => q !== null) : [];
    // die Kante der Messfläche so lang wie die Breite, die nächste am Fuss
    let best: { a: ViewerPunkt; b: ViewerPunkt; w: number } | null = null;
    for (let i = 0; i + 1 < ring.length; i++) {
      const u = ring[i], v = ring[i + 1], len = Math.hypot(v.x - u.x, v.z - u.z);
      const d = Math.hypot((u.x + v.x) / 2 - tief.x, (u.z + v.z) / 2 - tief.z);
      const w = Math.abs(len - a.breite) * 10 + d;
      if (!best || w < best.w) best = { a: u, b: v, w };
    }
    // KOR.4 (David 11.12.): die Linie am Fuss der Wände, parallel zur Traufe: die Wände auf die Seite projiziert (von–bis), im
    //   Abstand des tiefsten Punkts von der Seite; nur die Lage kommt aus dem Modell, der Wert (Breite) aus dem Kern
    if (a.seite) {
      const [s0, s1] = await Promise.all([insModell(a.seite[0]), insModell(a.seite[1])]);
      if (s0 && s1) {
        const ll = Math.hypot(s1.x - s0.x, s1.z - s0.z) || 1, ux = (s1.x - s0.x) / ll, uz = (s1.z - s0.z) / ll;
        let t0 = Infinity, t1 = -Infinity;
        for (const m of meshes) {
          if (!ids.has(m.expressId)) continue;
          const o = m.origin ?? [0, 0, 0];
          for (let i = 0; i + 2 < m.positions.length; i += 3) {
            const t = (m.positions[i] + o[0] - s0.x) * ux + (m.positions[i + 2] + o[2] - s0.z) * uz;
            t0 = Math.min(t0, t); t1 = Math.max(t1, t);
          }
        }
        const q = -(tief.x - s0.x) * uz + (tief.z - s0.z) * ux;
        const punkt = (t: number): ViewerPunkt => ({ x: s0.x + ux * t - uz * q, z: s0.z + uz * t + ux * q });
        if (Number.isFinite(t0) && t1 > t0) best = { a: punkt(t0), b: punkt(t1), w: 0 };
      }
    }
    if (!best) continue;
    const laenge = a.laenge;
    const op = a.op === 'min' ? 'min' : 'max';
    // (2) die Breite des Dachaufbaus auf seiner Höhe, (3) das Schild mit dem Anteil darüber
    liste.push({ key: `da-${a.fokus}`, von: { x: best.a.x, y: tief.y, z: best.a.z }, bis: { x: best.b.x, y: tief.y, z: best.b.z }, mass: a.breite,
      verletzt: !a.ok, obenauf: true, text: `${zahl(a.breite)} m` });
    const mitte = { x: (best.a.x + best.b.x) / 2, y: tief.y + 1.2, z: (best.a.z + best.b.z) / 2 };
    // (1) die Länge der Fassade entlang der Traufe: die Seite auf der Höhe der Wandkrone an ihr
    if (a.seite && laenge !== undefined) {
      const [s0, s1] = await Promise.all([insModell(a.seite[0]), insModell(a.seite[1])]);
      if (s0 && s1) {
        const lx = s1.x - s0.x, lz = s1.z - s0.z, ll = Math.hypot(lx, lz) || 1;
        let krone = -Infinity;
        for (const m of meshes) {
          if (!/IfcWall/i.test(m.ifcType ?? '')) continue;
          const o = m.origin ?? [0, 0, 0];
          for (let i = 0; i + 2 < m.positions.length; i += 3) {
            const x = m.positions[i] + o[0], y = m.positions[i + 1] + o[1], z = m.positions[i + 2] + o[2];
            const t = ((x - s0.x) * lx + (z - s0.z) * lz) / ll, q = Math.abs((x - s0.x) * lz - (z - s0.z) * lx) / ll;
            if (t >= -0.1 && t <= ll + 0.1 && q < 0.4 && y < tief.y + 0.01 && y > krone) krone = y;
          }
        }
        const y = Number.isFinite(krone) ? krone : tief.y;
        liste.push({ key: `da-dach-${a.fokus}`, von: { x: s0.x, y, z: s0.z }, bis: { x: s1.x, y, z: s1.z }, mass: laenge, obenauf: true, text: `${zahl(laenge)} m` });
      }
    }
  }
  if (farben.size) { state.setPendingColorUpdates(farben); azAnsicht.gefaerbt = true; }
  setzeMasslinien('flaeche', liste);
  axonometrie(meshes, liste.flatMap((l) => [l.von, l.bis]));
  return 'Grün: eingehalten, rot: nicht eingehalten.';
}

/** DAR.2b: the unsubscribe of the lines that follow the terrain (one Prüfpunkt at a time, ended by zuruecksetzen). */
let kernLinienNeu: (() => void) | undefined;

/** DAR.1: the elements the Urteil was measured on (Dachneigung), coloured; nothing else changes. */
function zeigeBauteile(p: IvhbPunkt, meshes: Parameters<typeof axonometrie>[0]): string {
  const state = useViewerStore.getState();
  const eintrag = gatherModelStores(state)[0];
  if (!eintrag) return 'Kein Modell geladen.';
  const farben = new Map<number, RGBA>();
  for (const b of p.bauteile ?? []) {
    const e = eintrag.store.entities.getExpressIdByGlobalId(b.guid);
    if (e < 0) continue;
    const id = state.toGlobalId(eintrag.modelId, e);
    if (b.ok && farben.has(id)) continue; // the worse of two Urteile
    farben.set(id, b.zustand ? GRAU.dunkel : b.ok ? VG_FARBE.ja : VG_FARBE.rot); // DAR.8: «nicht geregelt» grey
  }
  if (farben.size === 0) return 'Die Bauteile sind im Modell nicht gefunden.';
  axonometrie(meshes);
  state.setPendingColorUpdates(farben);
  azAnsicht.gefaerbt = true;
  if (state.activeTool === 'measure') state.setActiveTool('select');
  const rot = [...farben.values()].filter((f) => f === VG_FARBE.rot).length;
  return '';
}

/** KOR.4 (David 11.12.): die Elemente eines Hinweises hervorheben (ausgewählt, der Rest gedämpft); derselbe Hinweis nochmals: aufheben. */
let hinweisGezeigt: string | null = null;
/** KOR.4: die Messlinien des Punkts, die der Seite hervorgehoben (die übrigen blass), die Kamera auf sie; dazu die genannten Bauteile blau. */
let seiteGezeigt: string | null = null;
/** UI.4: beim Klick auf ein Urteil zeigt der Grenzabstand alle Linien (die des Urteils obenauf), nicht nur die kürzeste je Grenze. */
let alleLinien = false;
/** David 15.12.: Klick auf eine Grenzzeile: genau die Linie dieses Grenzteilstücks. */
let nurGrenze: number | null = null;
let letzteMeshes: Parameters<typeof blickAufLinie>[0] = [];

async function zeigeGrenze(p: IvhbPunkt, teil: number): Promise<void> {
  const schluessel = `${p.nr}|g${teil}`;
  if (seiteGezeigt === schluessel) { zuruecksetzen(); return; }
  nurGrenze = teil; alleLinien = true;
  try { await zeigeMasslinie(p); } finally { nurGrenze = null; alleLinien = false; }
  seiteGezeigt = schluessel;
}

async function zeigeSeite(p: IvhbPunkt, seite: string, guids: readonly string[]): Promise<void> {
  const schluessel = `${p.nr}|${seite}`;
  if (seiteGezeigt === schluessel) { zuruecksetzen(); return; }
  alleLinien = true;
  try { await zeigeMasslinie(p); } finally { alleLinien = false; }
  seiteGezeigt = schluessel;
  // UI.26: auch die Linie, auf der die Linie dieser Seite liegt (deckungsgleich, nur einmal gezeichnet)
  const istSeite = (l: { key: string; auch?: string[] }) => l.key.endsWith(seite) || !!l.auch?.some((f) => f.endsWith(seite));
  const meine = masslinien.filter(istSeite);
  if (meine.length === 0) return;
  masslinien = masslinien.map((l) => (istSeite(l) ? { ...l, obenauf: true as const } : { ...l, farbe: '#9ca3af', textFarbe: '#111827' }));
  hoerer.forEach((h) => h());
  if (!blickAufLinie(letzteMeshes, meine[0]!)) axonometrie([], meine.flatMap((l) => [l.von, l.bis]));
  if (guids.length) {
    const state = useViewerStore.getState(), farben = new Map<number, RGBA>();
    for (const { modelId, store } of gatherModelStores(state)) for (const g of guids) { const e = store.entities.getExpressIdByGlobalId(g); if (e >= 0) farben.set(state.toGlobalId(modelId, e), [0.15, 0.45, 0.95, 1]); }
    if (farben.size) { state.setPendingColorUpdates(farben); azAnsicht.gefaerbt = true; }
  }
}

/** ATL.7: eine Fassadenseite («1:seite:4») aus der Atlas-Antwort zeigen wie ein Klick auf ihre Zeile (Grenzabstand zuerst). */
export function zeigeFassade(kapitel: readonly IvhbKapitel[], seite: string): void {
  const punkte = kapitel.flatMap((c) => c.punkte).filter((p) => p.masslinie && p.messlinien?.some((l) => l.fokus.endsWith(seite)));
  const punkt = punkte.find((p) => p.titel === 'Grenzabstand') ?? punkte[0];
  if (punkt) void zeigeSeite(punkt, seite, []);
}

export function zeigeHinweisElemente(guids: readonly string[], heller: readonly string[] = []): void {
  const schluessel = [...guids, ...heller].join(' ');
  const war = hinweisGezeigt === schluessel;
  zuruecksetzen();
  // die Zeile der Prüfgrösse ist nicht mehr gezeigt: ein Klick auf sie zeigt sie wieder
  useGewaehlt.setState({ key: null, meldung: null });
  allesStapeln();
  if (war) return;
  const state = useViewerStore.getState();
  const ids = new Set<number>(), blass = new Set<number>();
  for (const { modelId, store } of gatherModelStores(state)) {
    for (const g of heller) { const e = store.entities.getExpressIdByGlobalId(g); if (e >= 0) blass.add(state.toGlobalId(modelId, e)); }
    for (const g of guids) {
      const e = store.entities.getExpressIdByGlobalId(g);
      if (e < 0) continue;
      ids.add(state.toGlobalId(modelId, e));
      // ein Geschoss: seine Bauteile
      for (const x of store.entities.getTypeName(e) === 'IfcBuildingStorey' ? (store.spatialHierarchy?.getStoreyElements(e) ?? []) : []) ids.add(state.toGlobalId(modelId, x));
    }
  }
  if (ids.size === 0) return;
  blass.forEach((id) => ids.add(id));
  // David 16.12.: Räume sind sonst ausgeblendet, und die Kamera geht zu den Bauteilen
  const ziele = gatherModelStores(state).flatMap(({ modelId, store }) => (state.models.get(modelId)?.geometryResult?.meshes ?? [])
    .filter((m) => ids.has(state.toGlobalId(modelId, m.expressId))).map((m) => ({ m, raum: store.entities.getTypeName(m.expressId) === 'IfcSpace' })));
  if (ziele.some((z) => z.raum) && !state.typeVisibility.spaces) { state.toggleTypeVisibility('spaces'); azAnsicht.raeumeEingeschaltet = true; }
  if (ziele.length) axonometrie(ziele.map((z) => ({ positions: z.m.positions, origin: z.m.origin })));
  state.setGhostExceptEntities(ids);
  state.setPendingColorUpdates(new Map([...ids].map((id) => [id, blass.has(id) ? [0.65, 0.78, 0.98, 1] : [0.15, 0.45, 0.95, 1]] as [number, RGBA])));
  azAnsicht.gefaerbt = true;
  hinweisGezeigt = schluessel;
}

/** What the view of the Ausnützungsziffer changed, so «Zurücksetzen» can put it back. */
const azAnsicht: {
  raeumeEingeschaltet: boolean;
  isoliert: boolean;
  gefaerbt: boolean;
  vorherigeEbenen: LevelDisplayMode | null;
  vorherigerAbstand: number | null;
  gelaende: { durch: boolean; deckung: number } | null;
} = {
  raeumeEingeschaltet: false,
  isoliert: false,
  gefaerbt: false,
  vorherigeEbenen: null,
  vorherigerAbstand: null,
  gelaende: null,
};
/** Gap between the storeys pulled apart for the rooms of the Ausnützungsziffer, m. */
const AZ_EXPLOSION_M = 3;

/**
 * Three colours, as the check counts: green the rooms that count in full (Vollgeschoss), orange the rooms of a storey that
 * counts only with its part above the Normalgeschossfläche, grey the rooms that do not count (the room itself is not
 * anrechenbar, or its storey stays within the Normalgeschossfläche). Opaque: see-through grey looked white.
 */
const AZ_FARBE: Record<AzStatus, [number, number, number, number]> = {
  voll: [0.2, 0.66, 0.38, 1],
  teilweise: [0.96, 0.62, 0.2, 1],
  nicht: [0.5, 0.5, 0.53, 1],
  // TS.V10: a storey the Prüfpaket has no value for
  fehlt: [0.8, 0.8, 0.83, 1],
};
const alsCss = (f: [number, number, number, number]) => `rgb(${Math.round(f[0] * 255)}, ${Math.round(f[1] * 255)}, ${Math.round(f[2] * 255)})`;

type RGBA = [number, number, number, number];
type RaumBox = { lo: number; hi: number; x0: number; x1: number; z0: number; z1: number };

/** The extent of each room (IfcSpace) in render space. */
function raumBoxen(alle: ReadonlyArray<RaumMesh & { ifcType?: string }>, auch: ReadonlySet<number> = new Set()): Map<number, RaumBox> {
  const boxVon = new Map<number, RaumBox>();
  for (const m of alle) {
    if (m.ifcType !== 'IfcSpace' && !auch.has(m.expressId)) continue;
    const b = boxVon.get(m.expressId) ?? { lo: Infinity, hi: -Infinity, x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
    const o = m.origin ?? [0, 0, 0];
    for (let i = 0; i + 2 < m.positions.length; i += 3) {
      const x = m.positions[i] + o[0];
      const z = m.positions[i + 2] + o[2];
      b.lo = Math.min(b.lo, m.positions[i + 1] + o[1]);
      b.hi = Math.max(b.hi, m.positions[i + 1] + o[1]);
      b.x0 = Math.min(b.x0, x);
      b.x1 = Math.max(b.x1, x);
      b.z0 = Math.min(b.z0, z);
      b.z1 = Math.max(b.z1, z);
    }
    boxVon.set(m.expressId, b);
  }
  return boxVon;
}

/**
 * The room view shared by the Ausnützungsziffer and the Vollgeschosse: only the rooms shown (everything else hidden), the
 * storeys pulled apart by `AZ_EXPLOSION_M`, each room in its colour; optionally a label hanging from the ceiling in the
 * middle of each room.
 */
async function zeigeRaeumeExplodiert(args: {
  store: NonNullable<ReturnType<typeof gatherModelStores>[number]['store']>;
  modelId: string;
  raeume: ReadonlyArray<{ expressId: number; guid: string }>;
  boxVon: ReadonlyMap<number, RaumBox>;
  farbeVon: (expressId: number) => RGBA;
  schildVon?: (expressId: number) => { mass: number; name: string } | null;
  art: MasslinieArt;
  /** Einheit der Schilder (Standard m²) */
  einheit?: string;
  /** KOR.4: statt eines Schilds eine Linie im Raum (Koordinaten ohne Hebung; sie wird mit dem Geschoss gehoben) */
  linieVon?: (expressId: number) => Masslinie3D | null;
  /** KOR.4: weitere Bauteile, die mit den Räumen sichtbar bleiben (globale Ids, z. B. die Decken), nicht gefärbt */
  dazu?: readonly number[];
  /** Baurecht fork (David 12.12.): die Schilder der Räume erst beim Klick auf den Raum zeigen (nur sein eigenes), sonst nur Färbung */
  schildBeiKlick?: boolean;
  /** S2/S3 (David 16.12.): die Geschosse an ihrem Ort lassen, nicht auseinanderziehen */
  amOrt?: boolean;
}): Promise<void> {
  const { store, modelId, raeume, boxVon, farbeVon, schildVon, art, einheit = 'm²', linieVon, dazu = [], schildBeiKlick = false } = args;
  const klickSchilder = new Map<number, Masslinie3D>();
  const state = useViewerStore.getState();
  // The storeys pulled apart (the viewer's «Exploded»), so the rooms of every storey can be seen; the labels and the frame
  // follow the lift of each storey.
  if (!args.amOrt && state.explodedGap !== AZ_EXPLOSION_M) {
    azAnsicht.vorherigerAbstand = state.explodedGap;
    state.setExplodedGap(AZ_EXPLOSION_M);
  }
  if (!args.amOrt && state.levelDisplayMode !== 'exploded') {
    azAnsicht.vorherigeEbenen = state.levelDisplayMode;
    applyLevelDisplayMode('exploded');
  }
  const hebungen = computeStoreyOffsets(store, useViewerStore.getState().explodedGap);
  const hebung = (expressId: number) => {
    const geschoss = store.spatialHierarchy?.elementToStorey.get(expressId);
    return geschoss === undefined ? 0 : (hebungen.get(geschoss) ?? 0);
  };

  // Labels, and the view framed on the rooms first (framing resets the ghosting, and with it the isolation).
  const schilder: Masslinie3D[] = [];
  const punkte: Punkt3[] = [];
  for (const r of raeume) {
    const b = boxVon.get(r.expressId);
    if (!b || !Number.isFinite(b.lo)) continue;
    const h = hebung(r.expressId);
    punkte.push({ x: b.x0, y: b.lo + h, z: b.z0 }, { x: b.x1, y: b.hi + h, z: b.z1 });
    const l = linieVon?.(r.expressId);
    if (l) schilder.push({ ...l, von: { ...l.von, y: l.von.y + h }, bis: { ...l.bis, y: l.bis.y + h }, ...(l.ringe ? { ringe: l.ringe.map((ring) => ring.map((q) => ({ ...q, y: q.y + h }))) } : {}), ...(l.kasten ? { kasten: l.kasten.map((q) => ({ ...q, y: q.y + h })) } : {}) });
    const s = schildVon?.(r.expressId);
    if (!s) continue;
    // Hanging from the ceiling, in the middle of the room.
    const q = { x: (b.x0 + b.x1) / 2, y: b.hi + h, z: (b.z0 + b.z1) / 2 };
    const schild: Masslinie3D = { key: r.guid, von: q, bis: q, mass: s.mass, name: s.name, einheit, nurText: true, farbe: alsCss(farbeVon(r.expressId)) };
    if (schildBeiKlick) klickSchilder.set(r.expressId, schild); else schilder.push(schild);
  }
  axonometrie([], punkte);

  if (!state.typeVisibility.spaces) {
    state.toggleTypeVisibility('spaces');
    azAnsicht.raeumeEingeschaltet = true;
  }
  const id = (expressId: number) => state.toGlobalId(modelId, expressId);
  state.clearEntitySelection();
  // S3: an Ort bleibt das Gelände der Umgebung mit im Bild
  state.setIsolatedEntities(new Set([...raeume.map((r) => id(r.expressId)), ...dazu, ...(args.amOrt ? [TERRAIN_OVERLAY_EXPRESS_ID] : [])]));
  azAnsicht.isoliert = true;
  // KOR.4: die übrigen gezeigten Bauteile (Decken) stark gedämpft
  const farben = new Map<number, RGBA>([...dazu.map((d) => [d, [0.8, 0.8, 0.82, art === 'vollgeschosse' ? 0.45 : 0.12]] as [number, RGBA]), ...raeume.map((r) => [id(r.expressId), farbeVon(r.expressId)] as [number, RGBA])]);
  state.setPendingColorUpdates(farben);
  // Moving the storeys apart rebuilds their geometry and drops the colours of the lifted storeys: once the move is done,
  // the colours are set again.
  const meine = ansichtNr;
  await warteAufHebung();
  if (meine !== ansichtNr) throw VERALTET;
  useViewerStore.getState().setPendingColorUpdates(new Map(farben));
  azAnsicht.gefaerbt = true;
  setzeMasslinien(art, schilder);
  if (schildBeiKlick) {
    // Klick auf einen Raum: sein Schild (Name, Fläche); ein anderer Klick oder keine Auswahl: kein Schild
    kernLinienNeu?.();
    kernLinienNeu = useViewerStore.subscribe((s2, vor) => {
      if (s2.selectedEntity === vor.selectedEntity) return;
      const sel = s2.selectedEntity;
      setzeMasslinien(art, sel && sel.modelId === modelId && klickSchilder.has(sel.expressId) ? [klickSchilder.get(sel.expressId)!] : []);
    });
  }
  if (state.activeTool === 'measure') state.setActiveTool('select');
}

/**
 * The rooms of the kern run (Prüfpaket) that the model has, optionally only those of one building. Values and storey come
 * from the kern and are matched by GUID; the model gives only the element and its geometry (RAUM.2, D45, D60).
 */
function raeumeAusPruefpaket(
  store: NonNullable<ReturnType<typeof gatherModelStores>[number]['store']>,
  kern: KernDarstellung,
  haus: { elementIds: ReadonlySet<number> } | undefined,
): AzRaum[] {
  const kernRaum = new Map(kern.raeume.map((r) => [r.guid, r]));
  return store
    .getEntitiesByType('IfcSpace')
    .filter((e) => !haus || haus.elementIds.has(e.expressId))
    .flatMap((e) => {
      const guid = store.entities.getGlobalId(e.expressId);
      const k = kernRaum.get(guid);
      return k ? [{ expressId: e.expressId, guid, name: k.name ?? (store.entities.getName(e.expressId) || 'Raum'), flaecheM2: k.flaecheM2 ?? null, anrechenbar: k.anrechenbar, geschoss: k.geschoss ?? '' }] : [];
    });
}

/**
 * Ausnützungsziffer (8.2): the room view, each room coloured by how the check counts it, with its name and area written on
 * it; the legend lists the storeys with the reason.
 */
async function zeigeAzRaeume(
  p: IvhbPunkt,
  alle: ReadonlyArray<RaumMesh & { ifcType?: string }>,
  haus: { elementIds: ReadonlySet<number> } | undefined,
): Promise<string> {
  const eintrag = gatherModelStores(useViewerStore.getState())[0];
  if (!eintrag) return 'Kein Modell geladen.';
  const { modelId, store } = eintrag;
  // TS.V10: the kern leads. Areas, whether a room counts and how a storey counts come from the last kern run for this
  // model (its rule graph, lib/baurecht-kern/darstellung.ts); the model gives only the geometry and the names.
  if (p.zustand) return zeigeZustandRaeume(p, alle, haus);
  const kern = kernLaufFuerGeladenesModell()?.darstellung;
  if (!kern) return `Ausnützungsziffer je Geschoss und Raum: ${NICHT_IM_PRUEFPAKET}. Zuerst die Baurechtsvorprüfung starten.`;
  const boxVon = raumBoxen(alle);
  const raeume = raeumeAusPruefpaket(store, kern, haus);
  if (raeume.length === 0) return `Keine Räume im Prüfpaket (${NICHT_IM_PRUEFPAKET}).`;

  // The storey of each room (as the kern assigns it), and how that storey counts in the Prüfpaket.
  const geschosse = azGeschosseAusPruefpaket(p.azGeschosse ?? [], kern);
  const geschossNach = new Map(geschosse.map((g) => [g.guid, g]));
  const raumNach = new Map(raeume.map((r) => [r.expressId, r]));
  const statusVon = (r: AzRaum): AzStatus => azStatusVonRaum(r, geschossNach.get(r.geschoss));
  const schildJe = new Map<number, Masslinie3D>();
  for (const guid of new Set(raeume.map((r) => r.geschoss))) {
    const im = raeume.filter((r) => r.geschoss === guid);
    const bs = im.map((r) => boxVon.get(r.expressId)).filter((b): b is NonNullable<typeof b> => !!b && Number.isFinite(b.lo));
    if (bs.length === 0) continue;
    const zaehlen = im.filter((r) => statusVon(r) === 'voll' || statusVon(r) === 'teilweise');
    const g = geschossNach.get(guid);
    const m2 = g?.zaehltM2 ?? zaehlen.reduce((s, r) => s + (r.flaecheM2 ?? 0), 0);
    const q = { x: (Math.min(...bs.map((b) => b.x0)) + Math.max(...bs.map((b) => b.x1))) / 2, y: Math.max(...bs.map((b) => b.hi)), z: (Math.min(...bs.map((b) => b.z0)) + Math.max(...bs.map((b) => b.z1))) / 2 };
    const name = g?.name ?? 'Ohne Geschoss';
    const x = [Math.min(...bs.map((b) => b.x0)), Math.max(...bs.map((b) => b.x1))], y = [Math.min(...bs.map((b) => b.lo)), Math.max(...bs.map((b) => b.hi))], z = [Math.min(...bs.map((b) => b.z0)), Math.max(...bs.map((b) => b.z1))];
    const kasten = x.flatMap((a) => y.flatMap((b) => z.map((c) => ({ x: a, y: b, z: c }))));
    schildJe.set(im[0].expressId, { key: `az-${guid}`, von: q, bis: q, mass: m2, nurText: true, kasten, farbe: '#334155', textFarbe: 'white',
      text: `${name}: ${m2.toFixed(1).replace('.', ',')} m² anrechenbar` });
  }

  await zeigeRaeumeExplodiert({
    store,
    modelId,
    raeume,
    boxVon,
    farbeVon: (e) => AZ_FARBE[statusVon(raumNach.get(e)!)],
    // KOR.4 (David 12.12.): keine Schilder je Raum; je Geschoss ein Schild «EG: 77,9 m² anrechenbar (4 von 6 Räumen)», die Summe aus
    //   dem Kern (zählt m² des Geschosses), sonst aus den Flächen der anrechenbaren Räume
    linieVon: (e) => schildJe.get(e) ?? null,
    art: 'ausnuetzung',
  });

  // The legend: storey by storey, top down, with the reason and its rooms.
  const reihenfolge = new Map((p.azGeschosse ?? []).map((g, i) => [g.guid, i]));
  const gruppen: AzLegende['geschosse'] = [...new Set(raeume.map((r) => r.geschoss))]
    .sort((a, b) => (reihenfolge.get(b) ?? -1) - (reihenfolge.get(a) ?? -1))
    .map((guid) => {
      const g = geschossNach.get(guid);
      return {
        name: g?.name ?? 'Ohne Geschoss',
        grund: g?.grund ?? `${NICHT_IM_PRUEFPAKET}.`,
        zaehltM2: g?.zaehltM2,
        // KOR.4 (David 12.12.): rechts nur die Legende, keine Liste der Räume
        raeume: [],
      };
    });
  const summe = geschosse.reduce((s, g) => s + (g.zaehltM2 ?? 0), 0);
  // KOR.4: Klick auf eine Farbe der Legende hebt ihre Räume hervor, die übrigen blass; nochmals: alle
  let gezeigt: AzStatus | null = null;
  const hervor = (st: AzStatus) => {
    gezeigt = gezeigt === st ? null : st;
    const farben = new Map<number, RGBA>();
    for (const r of raeume) farben.set(useViewerStore.getState().toGlobalId(modelId, r.expressId), gezeigt === null || statusVon(r) === gezeigt ? AZ_FARBE[statusVon(r)] : [0.85, 0.85, 0.85, 0.15]);
    useViewerStore.getState().setPendingColorUpdates(farben);
  };
  setzeAzLegende({ geschosse: gruppen, summeM2: summe, hervor, vorhanden: new Set(raeume.map(statusVon)) });

  return 'Die Legende unten nennt je Geschoss den Grund. Zurücksetzen blendet wieder alles ein.';
}

/** Geschosszahlen (6.1 to 6.3 and others): green (red where the Urteil is violated) the storeys that count, grey the others. */
const VG_FARBE = { ja: [0.2, 0.66, 0.38, 1] as RGBA, rot: [0.86, 0.15, 0.15, 1] as RGBA, nein: [0.5, 0.5, 0.53, 1] as RGBA };
/** DAR.7: the views of points without Urteil (Zustand, R3): only greys. */
/** UI.1 (David 11.12.): the storey view in three colours by kind, one legend; any other kind grey. */
const GESCHOSS_FARBE = { voll: [0.2, 0.66, 0.38, 1] as RGBA, unter: [0.23, 0.47, 0.85, 1] as RGBA, dach: [0.96, 0.62, 0.2, 1] as RGBA, andere: [0.62, 0.64, 0.68, 1] as RGBA };
export const geschossFarbe = (art: string | undefined): RGBA => (art === 'Vollgeschoss' ? GESCHOSS_FARBE.voll : art === 'Untergeschoss' ? GESCHOSS_FARBE.unter
  : art === 'Dachgeschoss' || art === 'Attikageschoss' ? GESCHOSS_FARBE.dach : GESCHOSS_FARBE.andere);
const GRAU = { dunkel: [0.42, 0.45, 0.5, 1] as RGBA, hell: [0.82, 0.83, 0.86, 1] as RGBA };

/**
 * Geschosszahlen: the same room view without labels, each room coloured by its storey, whether it counts; the legend lists the
 * storeys with the check's reason. A storey without rooms is shown by its elements.
 */
async function zeigeGeschosse(
  p: IvhbPunkt,
  alle: ReadonlyArray<RaumMesh & { ifcType?: string }>,
  haus: { elementIds: ReadonlySet<number> } | undefined,
): Promise<string> {
  const eintrag = gatherModelStores(useViewerStore.getState())[0];
  if (!eintrag) return 'Kein Modell geladen.';
  const { modelId, store } = eintrag;
  const geschosse = p.vgGeschosse ?? [];
  if (geschosse.length === 0) return 'Keine Geschosse im Ergebnis.';
  const kern = kernLaufFuerGeladenesModell()?.darstellung;
  if (!kern) return `${p.titel}: ${NICHT_IM_PRUEFPAKET}. Zuerst die Baurechtsvorprüfung starten.`;
  const raeume = raeumeAusPruefpaket(store, kern, haus);
  const mitRaeumen = new Set(raeume.map((r) => r.geschoss));
  const mitMesh = new Set(alle.map((m) => m.expressId));
  const ohne = geschosse.filter((g) => !mitRaeumen.has(g.guid));
  const bauteile = ohne.flatMap((g) => {
    const e = store.entities.getExpressIdByGlobalId(g.guid);
    return (e < 0 ? [] : (store.spatialHierarchy?.getStoreyElements(e) ?? [])).filter((x) => mitMesh.has(x)).map((expressId) => ({ expressId, guid: String(expressId), geschoss: g.guid }));
  });
  const mitBauteilen = new Set(bauteile.map((b) => b.geschoss));
  const teile: Array<{ expressId: number; guid: string; geschoss: string }> = [...raeume, ...bauteile];
  if (teile.length === 0) return `Weder Räume im Prüfpaket (${NICHT_IM_PRUEFPAKET}) noch Bauteile der Geschosse im Modell: die Geschosse lassen sich so nicht zeigen.`;
  const boxVon = raumBoxen(alle, new Set(bauteile.map((b) => b.expressId)));
  const geschossNach = new Map(geschosse.map((g) => [g.guid, g]));
  const teilNach = new Map(teile.map((r) => [r.expressId, r]));
  const farbeVon = (e: number): RGBA => geschossFarbe(geschossNach.get(teilNach.get(e)!.geschoss)?.art);

  // David 16.12.: die Aussenwände der Geschosse mit Ausragungs-Linien blass dazu, damit die Linien an der Fassade stehen
  const zeigtUg = (guid: string) => /Unter/.test(p.titel) || geschossNach.get(guid)?.art !== 'Untergeschoss';
  const waende = Object.keys(kern.ugAusragung ?? {}).filter((g) => geschossNach.has(g) && zeigtUg(g)).flatMap((guid) => {
    const e = store.entities.getExpressIdByGlobalId(guid);
    return (e < 0 ? [] : (store.spatialHierarchy?.getStoreyElements(e) ?? [])).filter((x) => mitMesh.has(x) && /wall/i.test(store.entities.getTypeName(x) ?? ''));
  });
  const dazu = waende.map((e) => useViewerStore.getState().toGlobalId(modelId, e));
  await zeigeRaeumeExplodiert({ store, modelId, raeume: teile, boxVon, farbeVon, art: 'vollgeschosse', amOrt: true, dazu });
  // S3: das Gelände halbtransparent, damit man das Untergeschoss darin sieht
  const ansicht = useViewerStore.getState();
  azAnsicht.gelaende = { durch: ansicht.groundXrayEnabled, deckung: ansicht.groundOpacity };
  ansicht.setGroundOpacity(85);   // David 16./17.12.: weniger durchsichtig, die Messlinien stehen sichtbar auf dem Gelände
  ansicht.setGroundXrayEnabled(true);
  // S2: je Geschoss ein Schild neben dem Haus, auf seiner Höhe
  const alleBoxen = teile.flatMap((r) => (boxVon.get(r.expressId) ? [{ r, b: boxVon.get(r.expressId)! }] : []));
  const rechts = Math.max(...alleBoxen.map((x) => x.b.x1)), mitteZ = alleBoxen.reduce((a, x) => a + (x.b.z0 + x.b.z1) / 2, 0) / alleBoxen.length;
  const schilder: Masslinie3D[] = geschosse.flatMap((g) => {
    const eigene = alleBoxen.filter((x) => x.r.geschoss === g.guid).map((x) => x.b);
    if (eigene.length === 0) return [];
    const q = { x: rechts + 1.5, y: (Math.min(...eigene.map((b) => b.lo)) + Math.max(...eigene.map((b) => b.hi))) / 2, z: mitteZ };
    return [{ key: `geschoss-${g.guid}`, von: q, bis: q, mass: 0, nurText: true, text: `${g.name} · ${g.art}`, farbe: alsCss(geschossFarbe(g.art)), textFarbe: 'white' }];
  });
  await zeigeUgAusragung(kern, new Map([...geschossNach].filter(([g]) => zeigtUg(g))), store, modelId, []);

  // S2: die Farben stehen bei den Geschosszeilen im Panel
  return '';
}

/** Die Hebung der Geschosse, solange sie auseinandergezogen sind. */
function gehobeneGeschosse(store: Parameters<typeof computeStoreyOffsets>[0]): ReturnType<typeof computeStoreyOffsets> {
  const s = useViewerStore.getState();
  return s.levelDisplayMode === 'stacked' ? new Map() : computeStoreyOffsets(store, s.explodedGap);
}

/**
 * David 16.12.: die Ausragung des Untergeschosses als lotrechte Linien (Terrain bis Boden darüber), wie der Kern sie gemessen hat, nur an
 * den Geschossen mit solchen Linien. Rot: das Geschoss zählt dadurch als Vollgeschoss; sonst in der Farbe des Untergeschosses.
 */
async function zeigeUgAusragung(
  kern: KernDarstellung, geschossNach: ReadonlyMap<string, { art?: string }>, store: ReturnType<typeof gatherModelStores>[number]['store'], modelId: string,
  schilder: readonly Masslinie3D[],
): Promise<void> {
  const eintraege = Object.entries(kern.ugAusragung ?? {}).filter(([g]) => geschossNach.has(g));
  const insModell = eintraege.length ? insModellVon() : null;
  if (!insModell) { setzeMasslinien('vollgeschosse', [...schilder]); return; }
  const meine = ansichtNr;
  const offsets = gehobeneGeschosse(store);
  const liste: Masslinie3D[] = [];
  for (const [guid, linien] of eintraege) {
    const e = store.entities.getExpressIdByGlobalId(guid);
    const h = e < 0 ? 0 : (offsets.get(e) ?? 0);
    const rot = geschossNach.get(guid)?.art !== 'Untergeschoss';
    const stellen: Array<{ von: Punkt3; bis: Punkt3 } | undefined> = [];
    for (const [i, l] of linien.entries()) {
      const [a, b] = await Promise.all([insModell(l.von), insModell(l.nach)]);
      if (!a || !b || a.y === undefined || b.y === undefined) continue;
      const von = { x: a.x, y: a.y + h, z: a.z }, bis = { x: b.x, y: b.y + h, z: b.z };
      liste.push({ key: `ug-${modelId}-${guid}-${i}`, von, bis, mass: Math.abs(b.y - a.y), verletzt: rot, obenauf: true, text: `${Math.abs(b.y - a.y).toFixed(2).replace('.', ',')} m`, textFarbe: 'white',
        farbe: rot ? '#dc2626' : alsCss(GESCHOSS_FARBE.unter) });
      stellen[i] = { von, bis };
    }
    // David 16.12.: die Fläche zwischen benachbarten Messstellen (Terrain unten, Geschossboden oben), damit die Linien an der Fassade stehen
    for (let i = 0; i < linien.length; i++) {
      const j = (i + 1) % linien.length, p = stellen[i], q = stellen[j];
      if (i === j || !p || !q || Math.hypot(linien[i]!.von[0] - linien[j]!.von[0], linien[i]!.von[1] - linien[j]!.von[1]) > 3.5) continue;
      liste.push({ key: `ugflaeche-${modelId}-${guid}-${i}`, von: p.von, bis: p.von, mass: 0, nurText: true, text: '', blass: true, ringe: [[p.von, q.von, q.bis, p.bis]], farbe: rot ? '#dc2626' : alsCss(GESCHOSS_FARBE.unter) });
    }
  }
  if (meine !== ansichtNr) throw VERALTET;
  // David 17.12.: je Geschoss nur EINE dünne Messlinie (an der höchsten Stelle, die Spitze), nur ihr Wert; das Mittel steht im Panel
  const geschossDer = (key: string) => key.slice(0, key.lastIndexOf('-'));
  const groesste = new Map<string, number>();
  for (const l of liste) if (!l.nurText) groesste.set(geschossDer(l.key), Math.max(groesste.get(geschossDer(l.key)) ?? 0, l.mass));
  const gezeigt = new Set<string>();
  setzeMasslinien('vollgeschosse', [...schilder, ...liste.flatMap((l) => {
    if (l.nurText) return [l];
    const g = geschossDer(l.key);
    if (l.mass !== groesste.get(g) || gezeigt.has(g)) return [];
    gezeigt.add(g);
    return [{ ...l, duenn: true as const }];
  })]);
}

/** DAR.1: rooms by their share of Gewerbe (teilGewerbeanteil of the Prüfpaket). */
const GEWERBE_FARBE = { gewerbe: [0.23, 0.47, 0.85, 1] as RGBA, gemischt: [0.96, 0.62, 0.2, 1] as RGBA, wohnen: [0.2, 0.66, 0.38, 1] as RGBA };

/** DAR.1: Gewerbeanteil and Wohnanteil: the room view of the Ausnützungsziffer, each room coloured by its share of Gewerbe. */
/** David 17.12.: je Geschoss die Flächen der anrechenbaren Räume: Gewerbe, nicht Gewerbe, geteilt (Flur). Nur Werte je Raum aus dem Kern, keine Summen. */
function gewerbeJeGeschoss(kern: KernDarstellung, raeume: readonly AzRaum[], anteil: ReadonlyMap<string, number | undefined>): VgLegende['zeilen'] {
  const m2 = (v: number | null) => (v === null ? '–' : v.toFixed(1).replace('.', ','));
  const zaehlt = raeume.filter((r) => r.anrechenbar !== false && anteil.get(r.guid) !== undefined);
  return [...kern.geschosse].reverse().flatMap((g) => {
    const im = zaehlt.filter((r) => r.geschoss === g.guid);
    // David 18.12.: jeder Raum ein Link ins 3D, ohne Klammern (die Raumnummer grau), die Kategorie mit Farbfeld, kein graues Feld am Geschoss
    const teil = (titel: string, farbe: RGBA, gilt: (a: number) => boolean) => ({
      titel, farbe: alsCss(farbe),
      raeume: im.filter((r) => gilt(anteil.get(r.guid)!)).map((r) => {
        const k = /^(.*?)\s*\(([^)]+)\)\s*$/.exec(r.name ?? '');
        return { guid: r.guid, name: k ? k[1]! : (r.name ?? ''), nr: k?.[2], m2: m2(r.flaecheM2) };
      }),
    });
    return im.length ? [{ name: g.name ?? 'Ohne Geschoss', art: '', farbe: '', grund: '', teile: [teil('Gewerbe', GEWERBE_FARBE.gewerbe, (a) => a >= 1), teil('nicht Gewerbe', GEWERBE_FARBE.wohnen, (a) => a <= 0), teil('geteilt', GEWERBE_FARBE.gemischt, (a) => a > 0 && a < 1)] }] : [];
  });
}

async function zeigeGewerbeRaeume(
  p: IvhbPunkt,
  alle: ReadonlyArray<RaumMesh & { ifcType?: string }>,
  haus: { elementIds: ReadonlySet<number> } | undefined,
): Promise<string> {
  if (p.zustand) return zeigeZustandRaeume(p, alle, haus);
  const eintrag = gatherModelStores(useViewerStore.getState())[0];
  const kern = kernLaufFuerGeladenesModell()?.darstellung;
  if (!eintrag || !kern) return `${p.titel}: ${NICHT_IM_PRUEFPAKET}.`;
  const raeume = raeumeAusPruefpaket(eintrag.store, kern, haus);
  if (raeume.length === 0) return `Keine Räume im Prüfpaket (${NICHT_IM_PRUEFPAKET}).`;
  const anteil = new Map(kern.raeume.map((r) => [r.guid, r.gewerbeanteil]));
  const raumNach = new Map(raeume.map((r) => [r.expressId, r]));
  // David 18.12.: ein Klick auf einen Raum der Liste zoomt in dieser Vorschau auf ihn; das Fenster rechts bleibt, die Räume bleiben freigestellt
  const boxen = raumBoxen(alle);
  gewerbeZoom = (guid) => {
    const r = raeume.find((x) => x.guid === guid), b = r && boxen.get(r.expressId);
    if (!r || !b || !Number.isFinite(b.lo)) return;
    const st = useViewerStore.getState();
    const g = eintrag.store.spatialHierarchy?.elementToStorey.get(r.expressId);
    const h = g === undefined ? 0 : (computeStoreyOffsets(eintrag.store, st.explodedGap).get(g) ?? 0);
    axonometrie([], [{ x: b.x0 - 2, y: b.lo + h - 1, z: b.z0 - 2 }, { x: b.x1 + 2, y: b.hi + h + 1, z: b.z1 + 2 }]);
    st.setIsolatedEntities(new Set(raeume.map((x) => st.toGlobalId(eintrag.modelId, x.expressId))));
    st.setSelectedEntity({ modelId: eintrag.modelId, expressId: r.expressId });
  };
  const artVon = (r: AzRaum): { text: string; farbe: RGBA } => {
    const a = anteil.get(r.guid);
    if (r.anrechenbar === false) return { text: 'nicht anrechenbar', farbe: AZ_FARBE.nicht };
    if (a === undefined) return { text: `Gewerbeanteil ${NICHT_IM_PRUEFPAKET}`, farbe: AZ_FARBE.fehlt };
    return a >= 1 ? { text: 'Gewerbe', farbe: GEWERBE_FARBE.gewerbe } : a > 0 ? { text: 'geteilte Räume (Wohnen und Gewerbe, anteilig)', farbe: GEWERBE_FARBE.gemischt } : { text: 'Wohnen', farbe: GEWERBE_FARBE.wohnen };
  };
  await zeigeRaeumeExplodiert({
    store: eintrag.store,
    modelId: eintrag.modelId,
    raeume,
    boxVon: raumBoxen(alle),
    farbeVon: (e) => artVon(raumNach.get(e)!).farbe,
    schildVon: (e) => {
      const r = raumNach.get(e);
      return r && r.flaecheM2 !== null ? { mass: r.flaecheM2, name: r.name } : null;
    },
    art: 'raeume',
    schildBeiKlick: true,
  });
  const zahl = new Map<string, { n: number; farbe: RGBA }>();
  for (const r of raeume) { const a = artVon(r); zahl.set(a.text, { n: (zahl.get(a.text)?.n ?? 0) + 1, farbe: a.farbe }); }
  setzeVgLegende({ farben: [...zahl].map(([text, x]) => ({ farbe: alsCss(x.farbe), text: `${text}: ${x.n} ${x.n === 1 ? 'Raum' : 'Räume'}` })), zeilen: gewerbeJeGeschoss(kern, raeume, anteil) });
  return 'Ein Klick auf einen Raum zeigt seinen Wert.';
}

/**
 * DAR.7: the rooms of the Prüfpaket for a Mass without Urteil (Ausnützungsziffer, Gewerbe- or Wohnanteil «nicht geregelt»):
 * the room view in grey only, dark the rooms that are anrechenbar, light the others; no areas, no values.
 */
async function zeigeZustandRaeume(
  p: IvhbPunkt,
  alle: ReadonlyArray<RaumMesh & { ifcType?: string }>,
  haus: { elementIds: ReadonlySet<number> } | undefined,
): Promise<string> {
  const eintrag = gatherModelStores(useViewerStore.getState())[0];
  const kern = kernLaufFuerGeladenesModell()?.darstellung;
  if (!eintrag || !kern) return `${p.titel}: ${NICHT_IM_PRUEFPAKET}.`;
  const raeume = raeumeAusPruefpaket(eintrag.store, kern, haus);
  if (raeume.length === 0) return `Keine Räume im Prüfpaket (${NICHT_IM_PRUEFPAKET}).`;
  const raumNach = new Map(raeume.map((r) => [r.expressId, r]));
  const farbe = (r: AzRaum) => (r.anrechenbar === false ? GRAU.hell : GRAU.dunkel);
  await zeigeRaeumeExplodiert({ store: eintrag.store, modelId: eintrag.modelId, raeume, boxVon: raumBoxen(alle), farbeVon: (e) => farbe(raumNach.get(e)!), art: p.masslinie ?? 'raeume' });
  const n = raeume.filter((r) => r.anrechenbar !== false).length;
  setzeVgLegende({ farben: [
    { farbe: alsCss(GRAU.dunkel), text: `Raum: ${n}` },
    { farbe: alsCss(GRAU.hell), text: `nicht anrechenbar: ${raeume.length - n}` },
  ], zeilen: [] });
  return 'Hellgrau: nicht anrechenbar.';
}

// ── The legend of the storeys and of the shares of Gewerbe, in the result window under the message. ──
type VgLegende = { farben: Array<{ farbe: string; text: string; /** KOR.4: hebt die Räume dieser Gruppe hervor (nochmals: alle) */ klick?: () => void }>; zeilen: Array<{ name: string; art: string; farbe: string; grund: string; hinweis?: string; klick?: () => void; /** David 18.12.: Räume je Kategorie, klickbar */ teile?: Array<{ titel: string; farbe: string; raeume: Array<{ guid: string; name: string; nr?: string; m2: string }> }> }> };
/** KOR.4: Zoom auf die Messlinie eines Raums (schon gehoben), ein zweiter Klick auf denselben Raum: wieder alle Linien. */
let raumGezoomt: string | null = null;
/** David 18.12.: Zoom auf einen Raum der Gewerbeanteil-Liste (gesetzt, solange diese Ansicht steht). */
let gewerbeZoom: ((guid: string) => void) | null = null;
function zoomeRaum(guid: string): void {
  const l = masslinien.find((x) => x.key === guid);
  const alleLinien = () => masslinien.flatMap((x) => [x.von, x.bis]);
  if (!l || raumGezoomt === guid) { raumGezoomt = null; axonometrie([], alleLinien()); return; }
  raumGezoomt = guid;
  axonometrie([], [l.von, l.bis, ...(l.ringe ?? []).flat()]);
}
let vgLegende: VgLegende | null = null;
const vgHoerer = new Set<() => void>();
function setzeVgLegende(l: VgLegende | null) {
  vgLegende = l;
  vgHoerer.forEach((h) => h());
}
const abonniereVg = (h: () => void) => { vgHoerer.add(h); return () => { vgHoerer.delete(h); }; };

function VgLegendeAnsicht() {
  const l = useSyncExternalStore(abonniereVg, () => vgLegende);
  if (!l) return null;
  return (
    <div className="mt-1 w-full rounded-md border bg-muted/30 p-2 text-[11px]">
      <div className="flex flex-wrap gap-x-3 gap-y-0.5">
        {l.farben.map((f) => (
          f.klick
            ? <button type="button" key={f.text} className="flex items-center gap-1.5 underline underline-offset-2" title="Diese Räume hervorheben (nochmals klicken: alle)" onClick={f.klick}><Farbfeld farbe={f.farbe} />{f.text}</button>
            : <span key={f.text} className="flex items-center gap-1.5"><Farbfeld farbe={f.farbe} />{f.text}</span>
        ))}
      </div>
      {l.zeilen.map((g, i) => (
        <div key={`${g.name}-${i}`} className="mt-1.5 flex gap-1.5 border-t pt-1">
          {!g.teile && <Farbfeld farbe={g.farbe} />}
          <div className="flex-1">
            <div>
              {g.klick ? <button type="button" className="font-medium underline underline-offset-2" title="Auf den Raum zoomen (nochmals klicken: alle Räume)" onClick={g.klick}>{g.name}</button> : <span className="font-medium">{g.name}</span>}{g.art && ' · '}{g.art}
              {g.hinweis && <span className="text-muted-foreground"> ({g.hinweis})</span>}
            </div>
            {g.grund && <div className="whitespace-pre-line text-muted-foreground">{g.grund}</div>}
            {g.teile?.map((t) => (
              <div key={t.titel} className="flex items-start gap-1.5 text-muted-foreground">
                <span className="mt-[3px]"><Farbfeld farbe={t.farbe} /></span>
                <span>{t.titel}: {t.raeume.length ? t.raeume.map((r, i) => (
                  <span key={r.guid}>{i > 0 && ', '}<button type="button" className="underline underline-offset-2" title="Den Raum im 3D zeigen" onClick={() => gewerbeZoom?.(r.guid)}>{r.name}</button>{r.nr && <span className="opacity-60"> {r.nr}</span>} {r.m2} m²</span>
                )) : '–'}</span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

// ── The legend of the room colours (Ausnützungsziffer), shown over the 3D view while the rooms are. ──
type AzRaumZeile = { name: string; flaecheM2: number | null; farbe: string; hinweis?: string };
type AzLegende = {
  geschosse: Array<{ name: string; grund: string; zaehltM2?: number; raeume: AzRaumZeile[] }>;
  summeM2: number;
  normalM2?: number;
  /** KOR.4: hebt die Räume einer Farbe hervor */
  hervor?: (st: AzStatus) => void;
  vorhanden?: ReadonlySet<AzStatus>;
};
let azLegende: AzLegende | null = null;
const legendenHoerer = new Set<() => void>();
function setzeAzLegende(l: AzLegende | null) {
  azLegende = l;
  legendenHoerer.forEach((h) => h());
}
const abonniereLegende = (h: () => void) => { legendenHoerer.add(h); return () => { legendenHoerer.delete(h); }; };

const flaecheText = (v: number | null | undefined) => (v === null || v === undefined ? '–' : `${v.toFixed(1).replace('.', ',')} m²`);

function Farbfeld({ farbe }: { farbe: string }) {
  return <span className="inline-block h-3 w-3 shrink-0 rounded-sm border" style={{ background: farbe }} />;
}

/** The legend in the result window, under the message of the Ausnützungsziffer: the colours, then storey by storey. */
function AzLegendeAnsicht() {
  const l = useSyncExternalStore(abonniereLegende, () => azLegende);
  if (!l) return null;
  return (
    <div className="mt-1 w-full rounded-md border bg-muted/30 p-2 text-[11px]">
      <div className="flex flex-wrap gap-x-3 gap-y-0.5">
        {([['voll', 'anrechenbar'], ['teilweise', 'geteilt, zählt nur über der Normalgeschossfläche'], ['nicht', 'nicht anrechenbar'], ['fehlt', NICHT_IM_PRUEFPAKET]] as Array<[AzStatus, string]>)
          .filter(([st]) => !l.vorhanden || l.vorhanden.has(st))
          .map(([st, text]) => l.hervor
            ? <button type="button" key={st} className="flex items-center gap-1.5 underline underline-offset-2" title="Diese Räume hervorheben (nochmals klicken: alle)" onClick={() => l.hervor!(st)}><Farbfeld farbe={alsCss(AZ_FARBE[st])} />{text}</button>
            : <span key={st} className="flex items-center gap-1.5"><Farbfeld farbe={alsCss(AZ_FARBE[st])} />{text}</span>)}
      </div>
      {l.geschosse.map((g, i) => (
        <div key={`${g.name}-${i}`} className="mt-1.5 border-t pt-1">
          <div className="flex justify-between gap-2">
            <span className="font-medium">{g.name}</span>
            {g.zaehltM2 !== undefined && <span className="tabular-nums">zählt {flaecheText(g.zaehltM2)}</span>}
          </div>
          <div className="text-muted-foreground">{g.grund}</div>
          <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-muted-foreground">
            {g.raeume.map((r, j) => (
              <span key={`${r.name}-${j}`} className="flex items-center gap-1">
                <Farbfeld farbe={r.farbe} />
                {r.name}{r.hinweis ? ` (${r.hinweis})` : ''} <span className="tabular-nums">{flaecheText(r.flaecheM2)}</span>
              </span>
            ))}
          </div>
        </div>
      ))}
      <div className="mt-1.5 flex justify-between border-t pt-1 font-semibold">
        <span>Angerechnet</span>
        <span className="tabular-nums">{flaecheText(l.summeM2)}</span>
      </div>
    </div>
  );
}

// ── The dimension lines in the 3D view: one per art, drawn over the canvas, the pointer goes through them. ──
type Masslinie3D = {
  key: string;
  von: Punkt3;
  bis: Punkt3;
  mass: number;
  /** Shown before the value (the room name). */
  name?: string;
  /** Red for a value that breaks the rule. */
  verletzt?: boolean;
  /** Own colour of the label (a room's colour); the text is then dark. */
  farbe?: string;
  /** Unit of the value (default m). */
  einheit?: string;
  /** Only the label at `von` (no line): the area written on a room. */
  nurText?: boolean;
  /** The limit, shown after the value. */
  soll?: number;
  /** KOR.4: «max» oder «min» vor dem Grenzwert (sonst «Grenze») */
  op?: 'max' | 'min';
  /** DAR.1: the whole label in place of value and limit ('': no label). */
  text?: string;
  /** DAR.1: the rings of an area, filled half-transparent (holes by the even-odd rule). */
  ringe?: Punkt3[][];
  /** David 16.12.: Ecken eines Blocks (Geschoss): das Schild steht seitlich daneben, auf halber Höhe. */
  kasten?: Punkt3[];
  /** DAR.1: a Seite shown as place only. */
  gestrichelt?: boolean;
  /** DAR.9: a body: the rings filled as one (nonzero). */
  koerper?: true;
  netz?: KoerperNetz;
  /** KOR.4: über allem gezeichnet, ohne Verdeckung */
  obenauf?: true;
  /** KOR.4: die Ringe nur als Kanten, ohne Füllung */
  kante?: true;
  /** LEN.2: hervorgehobene Seite bzw. dünner Umriss des Rechtecks */
  dick?: true; duenn?: true;
  /** kräftig gefüllte Fläche (nicht bebaubar) */
  satt?: true;
  blass?: true;
  /** KOR.4: eigene Textfarbe des Schilds */
  textFarbe?: string;
  /** A room line: while the camera stands in a room, only the lines of that storey (floor to ceiling) are shown. */
  raum?: boolean;
  /** KOR.4 (David 12.12.): Klick auf das Schild (Problemfall: Zoom auf den Raum) */
  klick?: () => void;
};
type LinienArt = MasslinieArt;
let masslinien: Array<Masslinie3D & { art: LinienArt }> = [];
const hoerer = new Set<() => void>();
/** Replaces the lines of one art (`null`: removes all). */
function setzeMasslinien(art: LinienArt | null, liste: Masslinie3D[]) {
  masslinien = art ? [...masslinien.filter((m) => m.art !== art), ...liste.map((l) => ({ ...l, art }))] : [];
  hoerer.forEach((h) => h());
}
const abonniere = (h: () => void) => { hoerer.add(h); return () => { hoerer.delete(h); }; };

/** The canvas of the 3D view: the largest one on the page (`projectToScreen` gives pixels inside it). */
function viewerCanvas(): HTMLCanvasElement | null {
  let best: HTMLCanvasElement | null = null;
  let flaeche = 0;
  document.querySelectorAll('canvas').forEach((c) => {
    const r = c.getBoundingClientRect();
    if (r.width * r.height > flaeche) { flaeche = r.width * r.height; best = c; }
  });
  return best;
}

/** DAR.4: pixels between two labels moved apart. */
const SCHILD_LUFT = 4;
const einheit = (v: Punkt3): Punkt3 => { const l = Math.hypot(v.x, v.y, v.z) || 1; return { x: v.x / l, y: v.y / l, z: v.z / l }; };

/** Der Körper des Bauvolumens: eine ruhige, leicht durchsichtige Fläche mit dünner Kante, im 3D (mit Verdeckung). */
function zeichneKoerper(linien: readonly Masslinie3D[]): () => void {
  const netze = linien.flatMap((l) => (l.netz?.flaeche.length
    ? [netzAus(l.netz.flaeche, [0.55, 0.72, 0.95, 0.5]), linienNetz(l.netz.kanten, TERRAIN_OVERLAY_EXPRESS_ID, [0.2, 0.38, 0.7, 1], 0.03)].filter((m) => !!m)
    : []));
  if (!netze.length) return () => {};
  const s = useViewerStore.getState();
  // der Körper liegt genau auf Wänden und Dach: solange er gezeigt wird, ist das Modell durchscheinend (sonst verdeckt es ihn)
  const durchscheinend = s.ghostExceptEntities ? null : new Set(umgebungsKennungen(s));
  if (durchscheinend) s.setGhostExceptEntities(durchscheinend);
  // im selben Kanal wie die Umgebung (ein eigener Kanal nahm beim Ausblenden das Gelände mit); erst nach dem Durchscheinen, sonst
  // kam das Netz beim ersten Mal nicht ins Bild
  const spaeter = setTimeout(() => umgebung3dSetzen({ koerper: netze }), 100);
  return () => {
    clearTimeout(spaeter);
    const jetzt = useViewerStore.getState();
    umgebung3dSetzen({ koerper: null });
    if (durchscheinend && jetzt.ghostExceptEntities === durchscheinend) jetzt.setGhostExceptEntities(null);
  };
}

function Masslinien3D() {
  const linien = useSyncExternalStore(abonniere, () => masslinien);
  const [bild, setBild] = useState<Bildlinie[]>([]);
  const [klammer, setKlammer] = useState<string>();
  useEffect(() => zeichneKoerper(linien), [linien]);
  useEffect(() => {
    if (linien.length === 0) { setBild([]); return; }
    let lauf = 0;
    let letzt = '';
    // DAR.3 (A3): what hides the lines (the building of the loaded models), and the pieces per line for the last eye
    const verdecker = verdeckerAus([...useViewerStore.getState().models.values()].flatMap((m) => m.geometryResult?.meshes ?? []));
    let blick = '';
    const teileJe = new Map<string, Stueck[]>();
    const sichtJe = new Map<string, P3[][] | null>();
    const schritt = () => {
      const projekt = useViewerStore.getState().cameraCallbacks.projectToScreen;
      const r = viewerCanvas()?.getBoundingClientRect();
      const neu: Bildlinie[] = [];
      // UI.4 (David 15.12.): die Etiketten werden auf das 3D-Fenster beschnitten, sie ragten ins Seitenpanel
      if (r) { const k = `inset(${r.top.toFixed(0)}px ${(window.innerWidth - r.right).toFixed(0)}px ${(window.innerHeight - r.bottom).toFixed(0)}px ${r.left.toFixed(0)}px)`; setKlammer((alt) => (alt === k ? alt : k)); }
      if (projekt && r) {
        // Inside the building (walking): only the room lines of the storey the camera is on, else they shine through floors.
        const vp = useViewerStore.getState().cameraCallbacks.getViewpoint?.();
        const auge = vp?.position;
        const imGeschoss = (l: Masslinie3D) => !!auge && auge.y >= l.von.y - 0.2 && auge.y <= l.bis.y + 0.2;
        // KOR.4: nur beim Gehen; beim Drehen und Zoomen liegt das Auge oft auf der Höhe eines Geschosses, dann verschwanden die anderen
        const drinnen = useViewerStore.getState().activeTool === 'walk' && linien.some((l) => l.raum && imGeschoss(l));
        const ortho = vp?.projectionMode === 'orthographic' && vp.target;
        const richtung = ortho ? einheit({ x: vp.target!.x - auge!.x, y: vp.target!.y - auge!.y, z: vp.target!.z - auge!.z }) : undefined;
        const b = auge ? `${auge.x.toFixed(2)},${auge.y.toFixed(2)},${auge.z.toFixed(2)},${richtung ? 'o' : 'p'}` : '';
        if (b !== blick) { blick = b; teileJe.clear(); sichtJe.clear(); }
        for (const l of linien) {
          if (l.raum && drinnen && !imGeschoss(l)) continue;
          const a = projekt(l.von);
          const z = projekt(l.bis);
          if (!a || !z) continue;
          const ringe = (l.ringe ?? []).map((ring) => ring.map((q) => projekt(q)));
          if (ringe.some((ring) => ring.some((q) => !q))) continue;
          const wert = `${l.mass.toFixed(l.einheit === 'm²' || l.einheit === 'm³' ? 1 : 2).replace('.', ',')} ${l.einheit ?? 'm'}`;
          const key = `${l.art}-${l.key}`;
          // A3: a line (not a label alone) in pieces seen and hidden; the label on the longest seen piece
          let stueck: Stueck[] | undefined;
          if (!l.nurText && !l.obenauf && auge && verdecker.teile.length) {
            stueck = teileJe.get(key) ?? stuecke(verdecker, l.von, l.bis, auge, richtung);
            teileJe.set(key, stueck);
          }
          // David 18.12.: eine Bodenfläche, die das Gebäude vom Auge aus verdeckt, ist dort blasser (die Fläche zeichnet sonst über das Haus)
          let sicht: string | undefined;
          if (ringe.length > 0 && !l.netz && !l.koerper && !l.raum && !l.key.startsWith('ugflaeche-') && !l.obenauf && auge && verdecker.teile.length) {
            let q = sichtJe.get(key);
            if (q === undefined) { q = sichtStreifen(verdecker, l.ringe!, auge, richtung) ?? null; sichtJe.set(key, q); }
            if (q) sicht = q.map((c) => { const pp = c.map((e) => projekt(e)); return pp.every(Boolean) ? `M${pp.map((e) => `${(r.left + e!.x).toFixed(1)} ${(r.top + e!.y).toFixed(1)}`).join('L')}Z` : ''; }).join('');
          }
          const bei = (s: number) => projekt({ x: l.von.x + (l.bis.x - l.von.x) * s, y: l.von.y + (l.bis.y - l.von.y) * s, z: l.von.z + (l.bis.z - l.von.z) * s });
          const teile = stueck && stueck.some((s) => !s.sichtbar)
            ? stueck.flatMap((s) => { const p = bei(s.a), q = bei(s.b); return p && q ? [{ x1: r.left + p.x, y1: r.top + p.y, x2: r.left + q.x, y2: r.top + q.y, sichtbar: s.sichtbar }] : []; })
            : undefined;
          const text = l.text ?? `${l.name ? `${l.name}: ` : ''}${wert}${l.soll !== undefined ? ` (${l.op === 'min' ? 'min' : l.op === 'max' ? 'max' : 'Grenze'} ${l.soll.toFixed(2).replace('.', ',')} m)` : ''}`;
          // DAR.4: the label on a piece of the line that is seen and inside the picture (the canvas less half a label), so it does not
          // run out of the picture when the line does
          const stelle = l.nurText ? 0.5 : stelleImBild(stueck, imRahmen(bei, schildRahmen(text, r.width, r.height)));
          const anker = stelle === 0.5 ? { x: (a.x + z.x) / 2, y: (a.y + z.y) / 2 } : (bei(stelle) ?? { x: (a.x + z.x) / 2, y: (a.y + z.y) / 2 });
          // A label alone (a room) hangs below its point (the ceiling); a line's label sits on the line.
          // David 16.12.: das graue Etikett sitzt AUF seiner Linie (daneben schwebte es bei vielen Seiten und war nicht zuzuordnen)
          const weg = l.nurText ? { x: 0, y: 12 } : l.farbe === ZUSTAND_FARBE ? { x: 0, y: 0 } : neben(z.x - a.x, z.y - a.y, text);
          let sx = r.left + anker.x + weg.x, sy = r.top + anker.y + weg.y;
          const ecken = l.kasten?.map((q) => projekt(q)).filter((q): q is NonNullable<typeof q> => !!q);
          if (ecken?.length) {
            // neben den Block: rechts davon, ohne Platz links; auf der Höhe der Blockmitte
            const xs = ecken.map((q) => q.x), ys = ecken.map((q) => q.y), breit = schildBreite(text);
            const rechts = Math.max(...xs) + 6 + breit / 2;
            sx = r.left + (rechts + breit / 2 <= r.width ? rechts : Math.max(breit / 2, Math.min(...xs) - 6 - breit / 2));
            sy = r.top + (Math.min(...ys) + Math.max(...ys)) / 2;
          }
          neu.push({
            key,
            x1: r.left + a.x, y1: r.top + a.y, x2: r.left + z.x, y2: r.top + z.y,
            text,
            farbe: l.farbe ?? (l.verletzt ? '#dc2626' : 'var(--color-primary)'),
            textFarbe: l.textFarbe ?? (l.farbe ? '#111827' : 'white'),
            ...(l.kante ? { kante: true as const } : {}),
            ...(l.satt ? { satt: true as const } : {}), ...(l.blass ? { blass: true as const } : {}),
            ...(l.dick ? { dick: true as const } : {}), ...(l.duenn ? { duenn: true as const } : {}),
            ...(l.klick || kachelGezeigt ? { klick: () => { l.klick?.(); oeffneKachel(); } } : {}),
            nurText: l.nurText,
            gestrichelt: l.gestrichelt,
            ...(l.koerper ? { koerper: true as const } : {}),
            ...(ringe.length > 0 && !l.netz ? { pfad: ringe.map((ring) => `M${ring.map((q) => `${(r.left + q!.x).toFixed(1)} ${(r.top + q!.y).toFixed(1)}`).join('L')}Z`).join('') } : {}),
            ...(teile ? { teile } : {}),
            ...(sicht !== undefined ? { sicht } : {}),
            ...(stueck && stueck.every((s) => !s.sichtbar) ? { ganzVerdeckt: true } : {}),
            sx, sy, lx: sx, ly: sy,
          });
        }
        // A2: labels that cover one another are moved apart (the line stays). UI.1b: the labels are taken from `neu` itself, so the
        // place of label i always goes to line i (before, a second list had to stay in step with `neu`).
        // DAR.4: 4 px between two labels, so two stacked labels read as two
        // David 16.12.: die Etiketten mit Urteil bekommen ihren Platz zuerst und liegen über den grauen (später gezeichnet = oben)
        const grau = (b: { farbe: string }) => Number(b.farbe === ZUSTAND_FARBE);
        neu.sort((a, b) => grau(a) - grau(b));
        entflechteBeschriftungen(neu, SCHILD_LUFT);
        neu.sort((a, b) => grau(b) - grau(a));
      }
      const sig = neu.map((n) => `${n.x1.toFixed(1)},${n.y1.toFixed(1)},${n.x2.toFixed(1)},${n.y2.toFixed(1)},${n.lx.toFixed(1)},${n.ly.toFixed(1)}${n.pfad ?? ''}${n.sicht ?? ''}${n.teile?.map((t) => `${t.x1.toFixed(1)}${t.sichtbar ? '+' : '-'}`).join('') ?? ''}`).join(';');
      if (sig !== letzt) { letzt = sig; setBild(neu); }
      lauf = requestAnimationFrame(schritt);
    };
    lauf = requestAnimationFrame(schritt);
    return () => cancelAnimationFrame(lauf);
  }, [linien]);
  if (bild.length === 0) return null;
  // DAR.5: the drawing itself is in masslinienSvg.tsx (tested there)
  return createPortal(<MasslinienSvg bild={bild} klammer={klammer} rad={(e) => viewerCanvas()?.dispatchEvent(new WheelEvent('wheel', e))} />, document.body);
}

/** Lichte Höhe (5.4), David 16.12.: die gemessenen Räume je Geschoss (von unten), darin nach Raumnummer; jede Zeile ein Link ins 3D. */
let zeigeRaumAusTabelle: ((guid: string) => void) | undefined;
function RaumhoehenTabelle({ p, k }: { p: IvhbPunkt; k: Extract<Kontrolle, { art: 'raumhoehen' }> }) {
  const m = (v: number) => `${v.toFixed(2).replace('.', ',')} m`;
  const store = gatherModelStores(useViewerStore.getState())[0]?.store;
  const struktur = raumNamenAusStruktur(store?.spatialHierarchy?.project);
  const gesehen = new Set<string>();
  const zeilen = (p.masslinieRaeume ?? []).filter((r) => !r.zustand && !gesehen.has(r.guid) && !!gesehen.add(r.guid)).map((r) => {
    const e = store?.entities.getExpressIdByGlobalId(r.guid) ?? -1;
    const s = struktur.get(e);
    const st = store?.spatialHierarchy?.elementToStorey.get(e);
    const geschoss = (st !== undefined && store?.entities.getName(st)) || 'ohne Geschoss';
    const name = (e >= 0 ? raumAnzeigeName(s?.longName, s?.name ?? store?.entities.getName(e)) : undefined) ?? `Raum ${geschoss} · ${r.guid.slice(-4)}`;
    return { ...r, name, nummer: s?.name ?? name, geschoss, hoehe: (st !== undefined ? store?.spatialHierarchy?.storeyElevations.get(st) : undefined) ?? 0 };
  }).sort((a, b) => a.hoehe - b.hoehe || a.geschoss.localeCompare(b.geschoss) || a.nummer.localeCompare(b.nummer, 'de', { numeric: true }));
  return (
    <table className="w-full text-[11px]" data-testid="raumhoehen-tabelle">
      <thead>
        <tr className="border-b text-left text-muted-foreground">
          <th className="py-0.5 font-medium">Raum</th>
          <th className="py-0.5 text-right font-medium">Lichte Höhe</th>
          <th className="py-0.5 pl-3 font-medium">min {m(k.mindest)}</th>
        </tr>
      </thead>
      <tbody>
        {zeilen.map((r, i) => (
          <Fragment key={r.guid}>
            {r.geschoss !== zeilen[i - 1]?.geschoss && <tr className="border-b"><th colSpan={3} className="pt-1.5 text-left font-semibold">{r.geschoss}</th></tr>}
            <tr className="border-b border-border/50" style={{ color: r.ok ? FARBE.ok : FARBE.verletzt }}>
              <td className="py-0.5">
                <button type="button" className="text-left underline underline-offset-2" title="Raum im 3D zeigen (nochmals klicken: alle)" onClick={() => zeigeRaumAusTabelle?.(r.guid)}>{r.name}</button>
              </td>
              <td className="py-0.5 text-right tabular-nums">{m(r.hoeheM)}</td>
              <td className="py-0.5 pl-3" style={{ color: r.ok ? FARBE.ok : FARBE.verletzt }}>{r.ok ? '✓ erfüllt' : '✗ zu niedrig'}</td>
            </tr>
          </Fragment>
        ))}
      </tbody>
    </table>
  );
}

/** The 2D drawings kept (Liane 2026-11-25): only the plan of the Grenzabstand (7.1); the room heights stay as a table. */
function behaltenIn2D(p: IvhbPunkt): boolean {
  return (p.nr === '7.1' && p.kontrolle?.art === 'lageplan') || p.kontrolle?.art === 'raumhoehen';
}

/**
 * Lichte Höhe (5.4): a BCF file with one topic per room below the minimum, so each can be assigned and followed up. The
 * viewpoint of a topic stands in the room (eye height 1.60 m, looking at its middle), the room selected and red; each
 * viewpoint carries a picture of its own view (BCF.1).
 */
async function raumhoehenBcf(p: IvhbPunkt, mindest: number, melde?: (text: string) => void): Promise<string> {
  const zuTief = (p.masslinieRaeume ?? []).filter((r) => !r.ok);
  if (zuTief.length === 0) return 'Alle Räume halten die lichte Höhe ein: kein BCF nötig.';
  const state = useViewerStore.getState();
  const model = [...state.models.values()][0];
  const eintrag = gatherModelStores(state)[0];
  const boxVon = raumBoxen(model?.geometryResult?.meshes ?? []);
  const idVon = new Map<string, number>();
  for (const e of eintrag?.store.getEntitiesByType('IfcSpace') ?? []) idVon.set(eintrag!.store.entities.getGlobalId(e.expressId), e.expressId);
  const jetzt = state.cameraCallbacks.getViewpoint?.();
  const fov = jetzt?.fov ?? Math.PI / 4;
  const m = (v: number) => `${v.toFixed(2)} m`;
  const herkunft = p.herkunft ? `Grenzwert ${m(mindest)}, Herkunft: ${p.herkunft.text}${p.herkunft.links.length ? ` (${p.herkunft.links.map((l) => l.url).join(', ')})` : ''}` : `Grenzwert ${m(mindest)}`;
  const lauf = useKernLauf.getState().lauf, parzelle = useEinKlick.getState().vorlauf?.parzelle;
  const kontext = lauf ? `Geprüft für: ${[parzelle, `Variante ${lauf.variante}`, lauf.quelle, `Modell ${lauf.ergebnis.kopf.modell}`].filter(Boolean).join(' · ')}` : '';

  const project = createBCFProject({ name: 'Baurechtsvorprüfung: lichte Höhe' });
  const eintraege = zuTief.map((r) => {
    const id = idVon.get(r.guid);
    const b = id !== undefined ? boxVon.get(id) : undefined;
    // In the room when its extent is known, else the current view.
    const kamera =
      b && Number.isFinite(b.lo)
        ? {
            position: { x: b.x0 + (b.x1 - b.x0) * 0.15, y: b.lo + 1.6, z: b.z0 + (b.z1 - b.z0) * 0.15 },
            target: { x: (b.x0 + b.x1) / 2, y: b.lo + r.hoeheM / 2, z: (b.z0 + b.z1) / 2 },
            up: { x: 0, y: 1, z: 0 },
            fov,
            isOrthographic: false,
          }
        : jetzt
          ? { position: jetzt.position, target: jetzt.target, up: jetzt.up, fov, isOrthographic: false }
          : undefined;
    return { r, id, kamera };
  });
  // a picture of each room's view
  const bilder = await bilderFuerBcf(getGlobalRenderer(), getGlobalCanvas(),
    eintraege.flatMap((e, i) => (e.kamera ? [{ key: String(i), camera: e.kamera as never, expressIds: e.id !== undefined ? [e.id] : [] }] : [])), melde);
  eintraege.forEach(({ r, kamera }, i) => {
    const topic = createBCFTopic({
      title: `Lichte Höhe: ${r.name} ${m(r.hoeheM)}, mindestens ${m(mindest)}`,
      description: [
        `Was: Die lichte Höhe von «${r.name}» beträgt ${m(r.hoeheM)}, verlangt sind mindestens ${m(mindest)}.`,
        `Wo: Raum «${r.name}»`,
        ...(kontext ? ['', kontext] : []),
      ].join('\n'),
      author: 'ivhb-check.ch',
      topicType: 'Issue',
      topicStatus: 'Open',
      labels: ['Baurecht', 'Lichte Höhe'],
    });
    if (kamera) {
      addViewpointToTopic(
        topic,
        createViewpoint({
          camera: kamera,
          snapshot: bilder.get(String(i)),
          selectedGuids: [r.guid],
          coloredGuids: [{ color: 'FFFF0000', guids: [r.guid] }],
        }),
      );
    }
    addCommentToTopic(topic, createBCFComment({ author: 'ivhb-check.ch', comment: 'Was tun: Raum bis Unterkante Decke modellieren oder die Raumhöhe erhöhen, dann erneut prüfen.' }));
    addCommentToTopic(topic, createBCFComment({ author: 'ivhb-check.ch', comment: `Grundlage: ${herkunft}` }));
    addTopicToProject(project, topic);
  });
  // BCF viewpoints are in IFC world coordinates, the renderer's are shifted: write world, the viewer shifts back on «Zur Ansicht wechseln»
  projectViewpointsToWorld(project, bcfWorldOffset(state.models, state.geometryResult));
  const blob = await writeBCF(project);
  downloadBlob(blob, `${sanitizeFilename('Lichte-Hoehe-zu-niedrig')}.bcfzip`);
  return `BCF mit ${zuTief.length} ${zuTief.length === 1 ? 'Thema' : 'Themen'} heruntergeladen (ein Thema je zu niedrigem Raum, Ansicht im Raum).`;
}

/** The button of 5.4: exports the rooms below the minimum as BCF. */
function RaumhoehenBcfKnopf({ p, mindest }: { p: IvhbPunkt; mindest: number }) {
  const [meldung, setMeldung] = useState<string | null>(null);
  const anzahl = (p.masslinieRaeume ?? []).filter((r) => !r.ok).length;
  if (anzahl === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={async () => {
          setMeldung('BCF wird erstellt …');
          try {
            setMeldung(await raumhoehenBcf(p, mindest, setMeldung));
          } catch (e) {
            setMeldung(`BCF konnte nicht erstellt werden: ${e instanceof Error ? e.message : String(e)}`);
          }
        }}
        className="flex items-center gap-1 rounded border px-2 py-1 text-[11px] hover:bg-muted"
      >
        <Download className="h-3 w-3" />
        BCF der {anzahl} zu niedrigen {anzahl === 1 ? 'Raums' : 'Räume'}
      </button>
      {meldung && <span className="text-[11px] text-muted-foreground">{meldung}</span>}
    </div>
  );
}

function KontrolleAnsicht({ p, k }: { p: IvhbPunkt; k: Kontrolle }) {
  if (k.art === 'raumhoehen') return <RaumhoehenTabelle p={p} k={k} />;
  if (k.art === 'lageplan') return <GrenzabstandPlan daten={k.plan} />;
  return null;
}

/** Ziffern (Ausnützungsziffer and the others): only the current value and the limit, no bar. */
function ZifferWerte({ k }: { k: Extract<Kontrolle, { art: 'ziffer' }> }) {
  const z = (v: number) => `${v.toFixed(2).replace('.', ',')}${k.einheit ? ` ${k.einheit}` : ''}`;
  return (
    <p className="mt-0.5 text-[11px]">
      Aktuell: <span className="font-medium tabular-nums">{z(k.ist)}</span>
      <span className="text-muted-foreground"> · </span>
      Grenzwert: <span className="font-medium tabular-nums">{k.soll !== undefined ? z(k.soll) : 'nicht angegeben'}</span>
    </p>
  );
}

/** UI.1 (David 11.12.): the one point shown in 3D, and what the view says about it. */
const useGewaehlt = create<{ key: string | null; meldung: string | null }>(() => ({ key: null, meldung: null }));
const punktKey = (p: IvhbPunkt) => `${p.nr}|${p.titel}`;

/** David 02.01.2027: Klick auf eine Messung im 3D: ihre Kachel rechts aufklappen, hinrollen und markieren (Kapitel, `useSprung`). */
function oeffneKachel(): void {
  if (kachelGezeigt) useSprung.getState().springe('punkt', kachelGezeigt);
}
/** Die Kachel zu einem Schlüssel; Rücksprung und Kniestock stehen in der Kachel ihres Geschosses. */
const istKachel = (p: IvhbPunkt, key: string) => [p, p.ruecksprung, p.kniestock].some((q) => q && punktKey(q) === key);

/** Shows a point in 3D on selection; one point at a time (zeigeMasslinie takes the one before away). */
async function waehle(p: IvhbPunkt, ziel: HTMLElement): Promise<void> {
  const key = punktKey(p);
  // David 16.12.: zweiter Klick auf dieselbe Zeile: zurück in die Normalansicht
  if (useGewaehlt.getState().key === key) { baurechtZuruecksetzen(); return; }
  zuruecksetzen();
  useGewaehlt.setState({ key, meldung: p.masslinie ? 'Ansicht wird eingestellt …' : p.masslinieFehlt ?? 'Zu dieser Prüfung gibt es keine 3D-Ansicht.' });
  if (!p.masslinie) return;
  blendeFensterAus(ziel);
  const melde = (meldung: string) => { if (useGewaehlt.getState().key === key) useGewaehlt.setState({ meldung }); };
  melde(await zeigeMasslinie(p, melde));
}

/**
 * UI.4 (David 15.12.): Hinweise zu EINEM zusammenfassen: alle «Näherbaurecht» (mit Ortsliste), alle «Vorspringender Gebäudeteil» (ein Klick markiert
 * alle Teile, zwei Farben), sonst gleiche Hinweise, die sich nur in der Seite unterscheiden, mit Seitenliste.
 */
type Hinweis = NonNullable<IvhbPunkt['hinweise']>[number] & { vorsprung?: true; seiten?: string[] };
function buendeln(hs: readonly NonNullable<IvhbPunkt['hinweise']>[number][]): Hinweis[] {
  const aus: Hinweis[] = [];
  const naeher = hs.filter((h) => /Näherbaurecht \(§ 270 Abs\. 3 PBG\)/.test(h.text) && !/über die Gebäudeecke/.test(h.text));
  const vor = hs.filter((h) => /Vorspringender Gebäudeteil/.test(h.text));
  // David 16.12.: bei den Grenzabständen keine Ecken erwähnen
  const rest = hs.filter((h) => !naeher.includes(h) && !vor.includes(h) && !/über die Gebäudeecke/.test(h.text));
  if (naeher.length) {
    const orte = naeher.map((h) => { const m = h.text.match(/Grenzabstand( über die Gebäudeecke)? ([\d.,]+) m \(min ([\d.,]+) m\)/); return m ? `${m[1] ? 'Ecke ' : ''}${m[2]} m (min ${m[3]} m)` : undefined; });
    aus.push(orte.every(Boolean)
      ? { text: `Näherbaurecht (§ 270 Abs. 3 PBG) möglich, genauer prüfen: ${orte.join(', ')}.`, guids: [...new Set(naeher.flatMap((h) => h.guids))] }
      : { text: naeher[0]!.text, guids: naeher[0]!.guids, ...(naeher[0]!.seite ? { seite: naeher[0]!.seite } : {}) });
  }
  if (vor.length) {
    // TXT1 (B5): der Grund aus dem Kern (zu tief oder länger als die Hälfte der Fassade), je Seite
    const orte = vor.map((h) => { const m = h.text.match(/^(?:Seite (\d+): )?Vorspringender Gebäudeteil(?: \([^)]*\))? (.*?) – zählt ganz/); return m ? `${m[1] ? `Seite ${m[1]} ` : ''}${m[2]!.replace(': ', ', ')}` : undefined; }).filter(Boolean);
    aus.push({ text: `Vorspringende Gebäudeteile zählen ganz zum Gebäude (§ 6c Abs. 1 ABV)${orte.length ? `: ${[...new Set(orte)].join('; ')}` : ''}. Klick: orange = zählt mit.`, guids: [...new Set(vor.flatMap((h) => h.guids))], vorsprung: true, seiten: vor.flatMap((h) => (h.seite ? [h.seite] : [])) });
  }
  const DECKE = /^Raum(?: «[^»]*»| ohne Namen(?: \([^)]*\))?)? endet (\d+[.,]\d+) m unter der Decke\.\s*/;
  const decke = rest.filter((h) => DECKE.test(h.text));
  if (decke.length > 1) {
    const m = decke.map((h) => Number(DECKE.exec(h.text)![1]!.replace(',', '.'))).sort((a, b) => a - b);
    const z = (v: number) => v.toFixed(2).replace('.', ',');
    aus.push({ text: `${decke.length} Räume enden unter der Decke (${m[0] === m.at(-1) ? z(m[0]!) : `${z(m[0]!)}–${z(m.at(-1)!)}`} m). ${decke[0]!.text.replace(DECKE, '')}`.trim(), guids: [...new Set(decke.flatMap((h) => h.guids))], elemente: decke.flatMap((h) => h.elemente ?? []) });
  }
  const gruppen = new Map<string, NonNullable<IvhbPunkt['hinweise']>[number][]>();
  for (const h of rest.filter((x) => decke.length <= 1 || !decke.includes(x))) gruppen.set(h.text.replace(/^Seite \d+: /, ''), [...(gruppen.get(h.text.replace(/^Seite \d+: /, '')) ?? []), h]);
  for (const [k, g] of gruppen) {
    if (g.length === 1) { aus.push(g[0]!); continue; }
    const seiten = g.map((h) => h.text.match(/^Seite (\d+): /)?.[1]).filter(Boolean);
    aus.push({ text: seiten.length === g.length ? `${k} (Seite ${seiten.join(', ')})` : k, guids: [...new Set(g.flatMap((h) => h.guids))] });
  }
  // David 16.12.: die Hauptwohnseite zuoberst
  return aus.sort((a, b) => Number(/Hauptwohnseite/.test(b.text)) - Number(/Hauptwohnseite/.test(a.text)));
}

/** UI.4: die mitzählenden vorspringenden Teile im 3D, orange (Elemente des Prüfpakets: ivhba:vorsprungElement); nicht mitzählende kennt das Paket nicht, sie bleiben ungefärbt. */
let vorspruengeGezeigt = false;
/** David 17.12.: hebt ein Klick auf diese Elemente etwas hervor? Nur dann ist ein Hinweis ein Link. */
function hatZiel(guids: readonly string[]): boolean {
  const state = useViewerStore.getState();
  return gatherModelStores(state).some(({ modelId, store }) => {
    const netze = state.models.get(modelId)?.geometryResult?.meshes ?? [];
    return guids.some((g) => {
      const e = store.entities.getExpressIdByGlobalId(g);
      if (e < 0) return false;
      const ids = new Set([e, ...(store.entities.getTypeName(e) === 'IfcBuildingStorey' ? (store.spatialHierarchy?.getStoreyElements(e) ?? []) : [])]);
      return netze.some((m) => ids.has(m.expressId));
    });
  });
}

function zeigeVorspruenge(zaehlen: readonly string[], seiten: readonly string[]): void {
  const war = vorspruengeGezeigt;
  zuruecksetzen();
  allesStapeln();
  if (war) { vorspruengeGezeigt = false; return; }
  const state = useViewerStore.getState();
  const vorsprung = useKernLauf.getState().lauf?.darstellung?.vorsprung ?? {};
  // zählen mit: die Vorsprünge der Seiten, zu denen das Prüfpaket «zählt ganz zum Gebäude» sagt (plus die Elemente, die ein Hinweis selbst nennt)
  const mit = new Set([...zaehlen, ...seiten.flatMap((s) => Object.entries(vorsprung).filter(([k]) => k === s || k.endsWith(s)).flatMap(([, v]) => v))]);
  const farben = new Map<number, RGBA>();
  for (const { modelId, store } of gatherModelStores(state)) for (const g of mit) {
    const e = store.entities.getExpressIdByGlobalId(g);
    if (e >= 0) if (mit.has(g)) farben.set(state.toGlobalId(modelId, e), [0.96, 0.55, 0.1, 1]);
  }
  if (farben.size === 0) return;
  state.setGhostExceptEntities(new Set(farben.keys()));
  state.setPendingColorUpdates(farben);
  azAnsicht.gefaerbt = true;
  vorspruengeGezeigt = true;
}

/** UI.4: die Einzelzeilen je Seite stehen unter dem Text (dieselbe Bedingung wie die Liste weiter unten). */
const seitenZeilenFolgen = (p: IvhbPunkt) => !!p.masslinie && ((p.messlinien?.filter((l) => /:seite:\d+$/.test(l.fokus) && !l.zustand).length ?? 0) > 1 || !!p.grenzAbstandGross);
/** UI.4: Sätze «An zwei Fassaden eingehalten: 10,15 m und 9,62 m, max …» wiederholen die Zeilen darunter: weg; bei 7.1 bleibt die Zählung. */
function textOhneWiederholung(nr: string, text: string): string {
  return text.replace(/\b[Aa]n (einer|zwei|drei|vier|fünf|sechs|\d+) (Fassade|Fassaden|Ecke|Ecken) (?:verletzt|eingehalten): [^.]*\./g, (satz) => {
    if (nr !== '7.1') return '';
    const teile = satz.slice(0, -1).split('; ').map((t) => t.match(/[Aa]n (\S+) (\S+) (verletzt|eingehalten):/)).filter((m): m is RegExpMatchArray => !!m).map((m) => `${m[1]![0]!.toUpperCase()}${m[1]!.slice(1)} ${m[2]} ${m[3]}`);
    return `${teile.join('; ')}.`;
  }).replace(/\s{2,}/g, ' ').trim();
}

/** UI.4: alles zurücksetzen, auch von aussen (Schliessen des Panels). */
export function baurechtZuruecksetzen(): void { zuruecksetzen(); useGewaehlt.setState({ key: null, meldung: null }); }

/** UI.1: the one «Zurücksetzen», at the top of the Baurecht panel. */
export function ZuruecksetzenKnopf() {
  // UI.4 (David 15.12.): verlässt man die Prüfung (Panel zu) oder wird ein anderes Modell geladen, wird wie mit «Zurücksetzen» alles zurückgesetzt
  useEffect(() => {
    let alt = useViewerStore.getState().models.size;
    // alt zuerst nachführen: «zuruecksetzen» setzt selbst den Store, sonst Endlosschleife
    const ab = useViewerStore.subscribe((s) => { if (s.models.size !== alt) { alt = s.models.size; zuruecksetzen(); useGewaehlt.setState({ key: null, meldung: null }); } });
    return () => { ab(); zuruecksetzen(); useGewaehlt.setState({ key: null, meldung: null }); };
  }, []);
  // David 18.12.: «Zurücksetzen» ist unnötig, kein Knopf; das Zurücksetzen beim Schliessen und Modellwechsel bleibt
  return null;
}

/** UI.1 (David 11.12.): a storey count against its limit, which is a maximum. */
const istErlaubt = (ist: string, soll?: string) => `Ist ${ist}${soll ? `, ${/^(min|max) /.test(soll) ? soll : `max ${soll}`}` : ''}`;

/** Die Seite ist nach dem Kern die Hauptwohnseite und liegt hinter der Verkehrsbaulinie (dort gilt kein Grenzabstand, auch nicht der grosse). */
function istHwsHinterBaulinie(o: { seite: string; text?: string }): boolean {
  return o.text === 'hinter Verkehrsbaulinie' && !!useKernLauf.getState().lauf?.darstellung?.seiten.some((s) => s.hauptwohnseite && s.fokus === o.seite);
}

/** David 15.12.: Grenzabstand: «x von y Grenzen eingehalten», dann je Grenze eine Zeile (Ecken mit drin, Hauptwohnseite als Zusatz) */
function GrenzZeilen({ p }: { p: IvhbPunkt }) {
  const lauf = useKernLauf((s) => s.lauf);
  const ring = lauf?.parzelle;
  const zeilen = ring?.length
    ? grenzZeilen(ring, lauf?.darstellung?.grenzLinien ?? [], (p.messlinien ?? []).map((l) => ({ ...l, von: [l.von[0]!, l.von[1]!] as GrenzPt, nach: [l.nach[0]!, l.nach[1]!] as GrenzPt })))
    : [];
  if (!zeilen.length) return p.text ? <p className="mt-0.5 text-[11px] text-muted-foreground">{p.text}</p> : null;
  const z2 = (v: number) => v.toFixed(2).replace('.', ',');
  const hws = p.grenzAbstandGross?.seite;
  // TXT1 (B6): Hauptwohnseite nur, wenn die gemessene Seite dieser Grenze (kürzeste Linie) die Hauptwohnseite ist, nicht wegen einer
  //   anderen Linie zur selben Grenze (z. B. einer Pergola); die Zeile nennt die Fassade (Seite, bei einem weiteren Bau mit Nummer)
  const istHws = (z: (typeof zeilen)[number]) => !!hws && !!z.seite && hws.endsWith(z.seite);
  // UI.5 (David 16.12.): die Fassade nach Himmelsrichtung (ivhb:azimut des Kerns) statt «Seite N»; die Nummer nur, wo zwei gleich heissen
  const azi = lauf?.darstellung?.azimut ?? {};
  const richtung = (z: (typeof zeilen)[number]) => { const a = z.seite ? azi[z.seite] : undefined; return a === undefined ? undefined : fassadenName(a); };
  const fassade = (z: (typeof zeilen)[number]) => {
    const m = z.seite?.match(/(\d+):seite:(\d+)$/);
    if (!m) return '';
    const r = richtung(z), doppelt = r !== undefined && zeilen.some((x) => x !== z && x.seite !== z.seite && richtung(x) === r);
    const name = r ? `${r}${doppelt ? ` (Seite ${m[2]})` : ''}` : `Seite ${m[2]}`;
    return `${name}${m[1] !== '1' ? ` (Bau ${m[1]})` : ''}${istHws(z) ? (r ? ' (Hauptwohnseite)' : ', Hauptwohnseite') : ''} → `;
  };
  return (
    <div className="mt-0.5 text-[11px]" data-testid="punkt-seiten">
      <p className="font-medium">{zeilen.filter((z) => z.ok).length} von {zeilen.length} Grenzen eingehalten</p>
      <ul className="mt-0.5 space-y-0.5">
        {/* UI.10 (David 23.12.): die Hauptwohnseite fehlte, wenn eine andere Seite zur selben Grenze näher liegt (eine Zeile je Grenze zeigt nur die kürzeste Linie): dann eine eigene Zeile für den grossen Grenzabstand */}
        {hws && !zeilen.some(istHws) && (() => {
          const l = p.messlinien?.find((x) => x.fokus.endsWith(hws) && !x.zustand);
          return l ? (
            <li key="gross">
              <button type="button" className="text-left underline underline-offset-2" style={{ color: l.ok ? FARBE.ok : FARBE.verletzt }}
                title="Messlinie dieser Seite im 3D zeigen (nochmals klicken: aufheben)" onClick={() => void zeigeSeite(p, hws, [])}>
                <span className="font-medium">Grosser Grenzabstand · </span>{fokusName(hws)}{' (Hauptwohnseite)'}: {z2(l.laenge)} m{l.soll !== undefined ? ` (${l.op === 'max' ? 'max' : 'min'} ${z2(l.soll)} m)` : ''}
              </button>
            </li>
          ) : null;
        })()}
        {[...zeilen].sort((a, b) => Number(istHws(b)) - Number(istHws(a))).map((z) => (
          <li key={z.name}>
            <button type="button" className="text-left underline underline-offset-2" style={{ color: z.ok ? FARBE.ok : FARBE.verletzt }}
              title="Messlinie dieser Grenze im 3D zeigen (nochmals klicken: aufheben)" onClick={() => void zeigeGrenze(p, z.teil)}>
              {hws && <span className="font-medium">{istHws(z) ? 'Grosser Grenzabstand · ' : 'Kleiner Grenzabstand · '}</span>}{fassade(z)}Grenze {z.name}: {z.beurteilt !== undefined ? 'kürzest ' : ''}{grenzUeberText(lauf?.darstellung?.grenzUeberschreitung, z.seiten, z.laenge) ?? `${z2(z.laenge)} m`}{z.beurteilt !== undefined ? ` (nicht beurteilt) · beurteilt ${z2(z.beurteilt)} m` : ''}{z.soll !== undefined ? ` (${z.op === 'max' ? 'max' : 'min'} ${z2(z.soll)} m)` : ''}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** David 17.12. (§ 275 Abs. 3 PBG): der Satz des Kerns zum Untergeschoss, als Hinweis und zwei Werte oben bei den Vollgeschossen; seit UG.1 (18.12.) nur für ein Geschoss, das als Vollgeschoss zählt. */
const UG_SATZ = /im Mittel ([\d.,]+) m über dem Terrain \(höchstens ([\d.,]+) m\), an der höchsten Stelle ([\d.,]+) m \(höchstens ([\d.,]+) m\)/;
/** David 17.12.: jeder Hinweis beginnt mit dem «!» der Kachel Hinweise, eingerückt unter seiner Prüfung. */
function HinweisZeichen() {
  return <Zeichen art="hinweis" titel="Hinweis" klasse="mr-1 h-3.5 w-3.5 align-text-bottom text-[9px]" />;
}
function UgAusragungZeilen({ zeilen }: { zeilen: NonNullable<IvhbPunkt['geschossZeilen']> }) {
  const z = (v: string) => Number(v.replace(',', '.'));
  return (
    <>
      {zeilen.map((g) => {
        // UG.1 (David 18.12.): kein Hinweis für ein gewöhnliches Untergeschoss, nur wenn es als Vollgeschoss zählt; die Zeile «UG · Untergeschoss» bleibt
        const m = g.grund && g.art !== 'Untergeschoss' ? UG_SATZ.exec(g.grund) : null;
        if (!m) return null;
        const [, mittel, mittelMax, spitze, spitzeMax] = m as unknown as string[];
        const satz = `${g.name} zählt als Vollgeschoss, nicht als Untergeschoss (§ 275 Abs. 3 PBG).`;
        return (
          <div key={g.guid} className="mt-0.5 pl-3 text-[11px]" data-testid="ug-ausragung">
            <button type="button" className="block text-left text-primary underline underline-offset-2" title="Geschoss im 3D hervorheben (nochmals klicken: aufheben)" onClick={() => zeigeHinweisElemente([g.guid])}><HinweisZeichen />{satz}</button>
            {([['Mittel', mittel!, mittelMax!], ['Höchste Stelle', spitze!, spitzeMax!]] as const).map(([name, wert, max]) => (
              <button key={name} type="button" className="block text-left font-semibold underline underline-offset-2" style={{ color: z(wert) <= z(max) ? FARBE.ok : FARBE.verletzt }}
                title="Geschoss im 3D hervorheben (nochmals klicken: aufheben)" onClick={() => zeigeHinweisElemente([g.guid])}>{name} {wert} m (max {max} m)</button>
            ))}
          </div>
        );
      })}
    </>
  );
}

/** TXT1 (G2): die Grenze des Kniestocks aus dem Satz des Kerns am Geschoss (abl:geschossAnzeige, «Kniestock 1,71 m (höchstens 1,50 m) (§ 275 …)»). */
function kniestockGrenze(geschosse: ReadonlyArray<{ anzeige?: string }> | undefined): string {
  const m = (geschosse ?? []).map((g) => /Kniestock [\d,]+ m \(höchstens ([\d,]+) m\) \(([^)]*)\)/.exec(g.anzeige ?? '')).find(Boolean);
  return m ? ` (höchstens ${m[1]} m, ${m[2]})` : '';
}

function Punkt({ p }: { p: IvhbPunkt }) {
  const [aufgeklappt, setOffen] = useState<boolean | null>(null);
  const gewaehlt = useGewaehlt((z) => z.key === punktKey(p));
  // David 16.12.: die Raumtabelle steht beim Öffnen der Prüfgrösse gleich offen
  const offen = aufgeklappt ?? (gewaehlt && p.kontrolle?.art === 'raumhoehen');
  const meldung = useGewaehlt((z) => (z.key === punktKey(p) ? z.meldung : null));
  const hatKontrolle = behaltenIn2D(p);
  return (
    <div className="border-t first:border-t-0">
      <div
        role="button"
        tabIndex={0}
        aria-pressed={gewaehlt}
        data-testid="punkt-zeile"
        data-punkt={punktKey(p)}
        data-urteil={p.urteil}
        title="Anklicken: im 3D zeigen"
        onClick={(e) => { if (!(e.target as HTMLElement).closest('a, button')) void waehle(p, e.currentTarget); }}
        onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); void waehle(p, e.currentTarget); } }}
        className={`flex cursor-pointer items-start gap-2 px-2 py-1.5 hover:bg-muted/40 ${gewaehlt ? 'bg-primary/10' : ''}`}
      >
        <Urteilspunkt urteil={p.urteil} zustand={p.zustand} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-xs font-medium">{p.titel}</span>
            {p.ist && p.vgGeschosse && !p.zustand && (
              <span className="text-xs font-semibold" style={{ color: FARBE[p.urteil] }}>{istErlaubt(p.ist, p.soll)}</span>
            )}
            {p.ist && !(p.vgGeschosse && !p.zustand) && (
              <span className="text-xs">
                <span className="font-semibold" style={{ color: FARBE[p.urteil] }}>
                  {p.ist}
                </span>
                {p.soll && <span className="text-muted-foreground">{/^(min|max) /.test(p.soll) ? ` (${p.soll})` : ` / ${p.soll}`}</span>}
                {p.soll && herkunftZusatz(p) && <span className="text-muted-foreground"> ({herkunftZusatz(p)})</span>}
              </span>
            )}
          </div>
          {(p.fundstellen || p.rechtsgrundlagen) && (
            <p className="mt-0.5 text-[11px]" data-testid="punkt-rechtsgrundlage" title="Rechtsgrundlage des Grundwerts; Zuschläge sind darin nicht genannt.">
              <span className="text-muted-foreground">Rechtsgrundlage: </span>
              <RechtsgrundlageText rg={vereinigteRechtsgrundlagen(p)} />
            </p>
          )}
          {p.titel === 'Grenzabstand' && <GrenzZeilen p={p} />}
          {p.titel === 'Grenzabstand' && p.orte?.some(istHwsHinterBaulinie) && <p className="mt-0.5 text-[11px]" data-testid="hws-hinter-baulinie">Hauptwohnseite: liegt hinter der Verkehrsbaulinie, dort gilt kein Grenzabstand (auch nicht der grosse).</p>}
          {p.text && p.titel !== 'Grenzabstand' && <p className="mt-0.5 text-[11px] text-muted-foreground">{seitenZeilenFolgen(p) ? textOhneWiederholung(p.nr, p.text) : p.text}</p>}
          {/* KOR.4 (David 11.12.): je Seite eine Zeile, ein Klick zeigt ihre Messlinie */}
          {p.titel !== 'Grenzabstand' && p.titel !== 'Gebäudeabstand' && p.masslinie && ((p.messlinien?.filter((l) => /:seite:\d+$/.test(l.fokus) && !l.zustand).length ?? 0) > 1 || p.grenzAbstandGross || p.messlinien?.some((l) => l.zeile)) && (
            <ul className="mt-0.5 space-y-0.5 text-[11px]" data-testid="punkt-seiten">
              {p.grenzAbstandGross && (() => {
                const g = p.grenzAbstandGross, l = g.seite ? p.messlinien?.find((x) => x.fokus.endsWith(g.seite!) && !x.zustand) : undefined;
                return (
                  <li key="gross">
                    <span className="font-medium">Grosser Grenzabstand{g.seite ? ` (Hauptwohnseite ${fokusName(g.seite)})` : ''}: </span>
                    {l ? (
                      <button type="button" className="text-left underline underline-offset-2" style={{ color: l.ok ? FARBE.ok : FARBE.verletzt }}
                        title="Messlinie dieser Seite im 3D zeigen (nochmals klicken: aufheben)" onClick={() => void zeigeSeite(p, g.seite!, [])}>
                        {l.laenge.toFixed(2).replace('.', ',')} m{l.soll !== undefined ? `, min ${l.soll.toFixed(2).replace('.', ',')} m` : ''}{l.ok ? '' : ', nicht eingehalten'}
                      </button>
                    ) : <span className="text-muted-foreground">{g.text}</span>}
                  </li>
                );
              })()}
              {p.grenzAbstandGross && <li key="klein" className="font-medium">Kleiner Grenzabstand (übrige Seiten):</li>}
              {p.messlinien!.filter((l) => /:seite:\d+$/.test(l.fokus) && !l.zustand && !(p.grenzAbstandGross?.seite && l.fokus.endsWith(p.grenzAbstandGross.seite))).map((l, i) => (
                <li key={`${l.fokus}-${i}`}>
                  <button type="button" className="text-left underline underline-offset-2" style={{ color: l.ok ? FARBE.ok : FARBE.verletzt }}
                    title="Messlinie dieser Seite im 3D zeigen (nochmals klicken: aufheben)" onClick={() => void zeigeSeite(p, l.fokus.match(/(\d+:seite:\d+)$/)![1], [])}>
                    {l.zeile ?? <>{l.ecke ? 'Ecke ' : ''}{fokusName(l.fokus)}: {l.laenge.toFixed(2).replace('.', ',')} m{l.bisBruestung ? ' bis Oberkante Brüstung' : ''}{l.soll !== undefined ? ` (${l.op === 'max' ? 'max' : 'min'} ${l.soll.toFixed(2).replace('.', ',')} m${l.zusammen ? ` = ${l.zusammen}` : ''})` : ''}{l.ok ? '' : ', nicht eingehalten'}</>}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {p.hinweise && p.hinweise.length > 0 && (
            <ul className="mt-0.5 space-y-0.5 pl-3 text-[11px] text-foreground [&_button]:text-blue-700 dark:[&_button]:text-blue-300" data-testid="punkt-hinweise">
              {buendeln(p.hinweise).map((h) => h.vorsprung ? (
                <li key={h.text}>
                  <button type="button" className="text-left underline underline-offset-2" title="Alle vorspringenden Teile im 3D zeigen (nochmals klicken: aufheben)"
                    onClick={() => zeigeVorspruenge(h.guids, h.seiten ?? [])}><HinweisZeichen />{h.text}</button>
                </li>
              ) : h.seite && p.masslinie && p.messlinien?.some((l) => l.fokus.endsWith(h.seite!)) ? (
                <li key={h.text}>
                  <button type="button" className="text-left underline underline-offset-2" title="Messlinie dieser Seite im 3D zeigen (nochmals klicken: aufheben)"
                    onClick={() => void zeigeSeite(p, h.seite!, h.guids)}><HinweisZeichen />{h.text}</button><SoModellieren hinweis={h.text} />
                </li>
              ) : h.elemente?.some((e) => h.text.includes(e.name || 'ohne Namen')) || h.elemente?.some((e) => !e.name) ? (
                <li key={h.text}><HinweisZeichen /><HinweisText text={h.text} elemente={h.elemente} zeige={zeigeHinweisElemente} /><SoModellieren hinweis={h.text} /></li>
              ) : !hatZiel(h.guids) && !attikaRuecksprung(useKernLauf.getState().lauf?.darstellung, h.guids) ? <li key={h.text}><HinweisZeichen />{h.text}<SoModellieren hinweis={h.text} /></li> : (
                <li key={h.text}>
                  <button type="button" className="text-left underline underline-offset-2" title="Im 3D hervorheben (nochmals klicken: aufheben)"
                    onClick={(e) => { const linie = attikaRuecksprung(useKernLauf.getState().lauf?.darstellung, h.guids); if (linie) void waehle(linie, e.currentTarget); else zeigeHinweisElemente(h.guids); }}><HinweisZeichen />{h.text}</button><SoModellieren hinweis={h.text} />
                </li>
              ))}
            </ul>
          )}
          {p.vorsprungGrau && p.vorsprungGrau.map((t) => <p key={t} className="mt-0.5 text-[11px] text-muted-foreground" data-testid="vorsprung-grau">{t}</p>)}
          {p.geschossZeilen && <UgAusragungZeilen zeilen={p.geschossZeilen} />}
          {p.geschossZeilen && (
            <ul className="mt-1 space-y-1" data-testid="geschoss-zeilen">
              {p.geschossZeilen.map((g) => (
                <li key={g.guid} className="flex gap-1.5 text-[11px]">
                  <Farbfeld farbe={alsCss(geschossFarbe(g.art))} />
                  <span><span className="font-medium">{g.name}</span> · {g.art}{g.grund && !UG_SATZ.test(g.grund) && <span className="block text-muted-foreground">{g.grund}</span>}</span>
                </li>
              ))}
            </ul>
          )}
          {!p.vgGeschosse && p.begruendung?.map((t) => <p key={t} className="mt-0.5 text-[11px] text-muted-foreground">{t}</p>)}
          {p.kontrolle?.art === 'ziffer' && !p.text?.includes('÷') && <ZifferWerte k={p.kontrolle} />}
          {p.ruecksprung?.messlinien?.[0] && (
            <button type="button" className="mt-0.5 block text-left text-[11px] text-primary underline underline-offset-2" title="Messlinie des Rücksprungs im 3D zeigen"
              onClick={(e) => { e.stopPropagation(); void waehle(p.ruecksprung!, e.currentTarget); }}>
              {p.ruecksprung.messlinien[0].text} (im 3D zeigen)
            </button>
          )}
          {p.kniestock?.messlinien?.[0] && (
            <button type="button" className="mt-0.5 block text-left text-[11px] text-primary underline underline-offset-2" title="Messlinie des Kniestocks im 3D zeigen"
              onClick={(e) => { e.stopPropagation(); void waehle(p.kniestock!, e.currentTarget); }}>
              Kniestock {p.kniestock.messlinien[0].laenge.toFixed(2).replace('.', ',')} m{kniestockGrenze(useKernLauf.getState().lauf?.darstellung?.geschosse)} (im 3D zeigen)
            </button>
          )}
          {p.soll && !p.ist && <p className="mt-0.5 text-[11px] font-medium">Grenzwert {/^(min|max) /.test(p.soll) ? p.soll : `= ${p.soll}`}</p>}
        </div>
        {hatKontrolle && (
          <button
            type="button"
            onClick={() => setOffen(!offen)}
            aria-expanded={offen}
            className="flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] hover:bg-muted"
          >
            <Eye className="h-3 w-3" />
            Kontrolle
          </button>
        )}
      </div>
      {offen && hatKontrolle && p.kontrolle && (
        <div className="space-y-2 bg-muted/20 px-3 py-2">
          <KontrolleAnsicht p={p} k={p.kontrolle} />
          {p.kontrolle.art === 'raumhoehen' && <RaumhoehenBcfKnopf p={p} mindest={p.kontrolle.mindest} />}
        </div>
      )}
      {gewaehlt && (
        <div className="px-3 pb-2" data-testid="punkt-ansicht">
          {meldung && <p className="text-[11px] text-muted-foreground">{meldung}</p>}
          {p.masslinie === 'ausnuetzung' && !p.zustand && <AzLegendeAnsicht />}
          {(p.masslinie === 'vollgeschosse' || p.masslinie === 'raeume' || p.masslinie === 'lichteHoehe' || (p.masslinie === 'ausnuetzung' && p.zustand)) && <VgLegendeAnsicht />}
        </div>
      )}
    </div>
  );
}

/** David 16.12.: «nicht anwendbar» je Abschnitt am Ende, zugeklappt, grau, ohne Zeichen. */
function NichtAnwendbarBlock({ zeilen }: { zeilen: readonly NichtAnwendbar[] }) {
  const [offen, setOffen] = useState(false);
  const sprung = useSprung((s) => s.n);
  useEffect(() => { if (useSprung.getState().gruppe === 'nicht anwendbar') setOffen(true); }, [sprung]);
  if (zeilen.length === 0) return null;
  return (
    <div className="border-t px-2 py-1 text-[11px] text-muted-foreground" data-testid="nicht-anwendbar">
      <button type="button" aria-expanded={offen} onClick={() => setOffen(!offen)} className="flex w-full items-center gap-1.5 text-left hover:bg-muted/40">
        {offen ? <ChevronDown className="h-3 w-3 shrink-0" /> : <ChevronRight className="h-3 w-3 shrink-0" />}
        {zeilen.reduce((s, z) => s + z.anzahl, 0)} nicht anwendbar
      </button>
      {offen && <ul className="ml-4 space-y-0.5">{zeilen.map((z) => <li key={z.text}>{z.text}</li>)}</ul>}
    </div>
  );
}

function Kapitel({ kapitel, offenStart, na = [] }: { kapitel: IvhbKapitel; offenStart: boolean; na?: readonly NichtAnwendbar[] }) {
  const [offen, setOffen] = useState(offenStart);
  const [ngOffen, setNgOffen] = useState(false);
  const Pfeil = offen ? ChevronDown : ChevronRight;
  // KOR.4 (David 11.12.): unter «Weitere Prüfgrössen» steht, was geprüft wird; was die Zone nicht regelt, ist eingeklappt
  const ng = (p: IvhbPunkt) => kapitel.nr === '9' && p.urteil === 'offen' && (p.zustand ?? '').startsWith('nicht geregelt');
  const sichtbar = kapitel.punkte.filter((p) => !ng(p)), ngPunkte = kapitel.punkte.filter(ng);
  const sprung = useSprung((s) => s.n);
  const erledigt = useRef(sprung);
  useEffect(() => {
    const { ziel, gruppe: key } = useSprung.getState();
    if (ziel === 'punkt') {
      const p = key && erledigt.current !== sprung ? kapitel.punkte.find((x) => istKachel(x, key)) : undefined;
      erledigt.current = sprung;
      if (!p) return;
      setOffen(true);
      if (kapitel.nr === '9' && p.urteil === 'offen' && (p.zustand ?? '').startsWith('nicht geregelt')) setNgOffen(true);
      if (useGewaehlt.getState().key !== punktKey(p)) useGewaehlt.setState({ key: punktKey(p), meldung: null });
      rolleZu(`[data-punkt=${JSON.stringify(punktKey(p))}]`);
      return;
    }
    if (useSprung.getState().gruppe === 'nicht anwendbar' && na.length) { setOffen(true); rolleZu('[data-testid="nicht-anwendbar"]'); return; }
    if (useSprung.getState().ziel === 'hinweise' && kapitel.punkte.some((x) => x.hinweise?.length)) { setOffen(true); rolleZu('[data-testid="punkt-hinweise"]'); return; }
    if (useSprung.getState().ziel !== 'verletzt' || kapitel.urteil !== 'verletzt') return;
    setOffen(true);
    rolleZu('[data-testid="punkt-zeile"][data-urteil="verletzt"]');
  }, [sprung, kapitel.urteil, na.length, kapitel.punkte]);
  const ziffer = ivhbZiffer(kapitel.nr);
  const geprueft = kapitel.punkte.filter((p) => p.urteil !== 'offen').length; // David 16.12.: ohne «nicht geregelt» u. ä.
  return (
    <div className="rounded-md border">
      <div className="flex flex-wrap items-center gap-1 px-2 py-1.5 hover:bg-muted/40">
        <button type="button" aria-expanded={offen} onClick={() => setOffen(!offen)} className="flex min-w-0 items-center gap-2 text-left">
          <Pfeil className="h-3.5 w-3.5 shrink-0" />
          <Urteilspunkt urteil={kapitel.urteil} />
          <span className="text-xs font-semibold">
            {kapitel.titel}
          </span>
        </button>
        {ziffer && <span className="shrink-0 whitespace-nowrap text-[11px]">(<a href={ziffer.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">{ziffer.text}</a>)</span>}
        <button type="button" tabIndex={-1} onClick={() => setOffen(!offen)} className="ml-auto whitespace-nowrap text-[11px] text-muted-foreground">{geprueft} {geprueft === 1 ? 'Punkt' : 'Punkte'}</button>
      </div>
      {offen && (
        <div className="border-t">
          {sichtbar.map((p, i) => (
            <Punkt key={`${p.nr}-${p.titel}-${i}`} p={p} />
          ))}
          {ngPunkte.length > 0 && (
            <>
              <button type="button" aria-expanded={ngOffen} onClick={() => setNgOffen(!ngOffen)} data-testid="nicht-geregelt-umschalten"
                className="flex w-full items-center gap-1.5 border-t px-2 py-1 text-left text-[11px] text-muted-foreground hover:bg-muted/40">
                {ngOffen ? <ChevronDown className="h-3 w-3 shrink-0" /> : <ChevronRight className="h-3 w-3 shrink-0" />}
                {ngPunkte.length} weitere, in dieser Zone nicht geregelt
              </button>
              {ngOffen && ngPunkte.map((p, i) => <Punkt key={`ng-${p.nr}-${p.titel}-${i}`} p={p} />)}
            </>
          )}
          <NichtAnwendbarBlock zeilen={na} />
        </div>
      )}
    </div>
  );
}

/** Whether a kern run was for one of the models loaded now (by the model name, as KernPruefung writes it). */
function fuerGeladenesModell(lauf: KernLauf | undefined, models: ReadonlyMap<string, { name?: string }>): KernLauf | undefined {
  if (!lauf) return undefined;
  return [...models.values()].some((m) => (m.name ?? '').replace(/\.ifc$/i, '') === lauf.ergebnis.kopf.modell) ? lauf : undefined;
}

/** The last kern run for a model loaded now, outside React (the 3D views). */
function kernLaufFuerGeladenesModell(): KernLauf | undefined {
  return fuerGeladenesModell(useKernLauf.getState().lauf, useViewerStore.getState().models);
}

/**
 * ALT.1/D42: the feedback from the Prüfpaket of the last kern run alone, when it was for a model loaded now (the viewer's own
 * check is gone); without such a run no chapters.
 */
export function useIvhbKapitel(): IvhbKapitel[] {
  const lauf = useKernLauf((s) => s.lauf);
  const models = useViewerStore((s) => s.models);
  return useMemo(() => {
    const l = fuerGeladenesModell(lauf, models);
    if (!l) return [];
    const kapitel = baueIvhbAusPaket(paketWerteAus(l.paket.urteile, l.darstellung, { zustaende: l.paket.zustaende, r3: l.paket.r3 }), l.quelle);
    // KOR.4 (David 11.12.): jeder Hinweis bei der Prüfung, zu der er gehört (die übrigen stehen unten unter «Allgemeine Hinweise»)
    const punkte = kapitel.flatMap((c) => c.punkte);
    const titel = punkte.map((p) => p.titel);
    for (const h of l.ergebnis.hinweise) {
      if (HINWEIS_WEG.test(h.text)) continue;
      // David 16.12.: die Einstufung als Untergeschoss steht bei den Geschosszahlen als Begründung je Geschoss (unten), nicht zweimal
      if (UG_HINWEIS.test(h.text)) continue;
      const zu = pruefungZuHinweis(h, titel);
      for (const p of punkte.filter((x) => zu.includes(x.titel))) {
      // KOR.4 (David 11.12.): «… Das wird nicht geprüft.» nicht dort, wo die Prüfung ein Urteil hat
      if (/wird nicht geprüft\.?$/.test(h.text) && p.urteil && p.urteil !== 'offen') continue;
      const ort = /:seite:\d+$/.test(h.fokus) && !/Näherbaurecht/.test(h.text) ? `${fokusName(h.fokus)}: ` : '';
      let text = `${ort}${ohneNummern(ohneKennungen(h.text, nameImModell))}`;
      // David 15.12.: ein Geschoss, dessen Name auf ein Attikageschoss deutet, das die Einstufung aber nicht erfüllt: die Werte des Prüfpakets dazu, Klick hebt das Geschoss hervor
      const attGuid = /deutet auf Attikageschoss/.test(h.text) ? h.fokus.replace(/^urn:ifc:/, '') : undefined;
      if (attGuid) {
        const a = l.darstellung?.attika?.[attGuid];
        const m2 = (v: number) => v.toFixed(2).replace('.', ',');
        const z: string[] = [];
        z.push(a?.ruecksprung !== undefined ? `Rücksprung ${m2(a.ruecksprung)} m` : 'Rücksprung: nicht im Prüfpaket');
        if (a?.flachdach !== undefined) z.push(`Flachdach darunter: ${a.flachdach ? 'ja' : 'nein'}`);
        text += ` ${z.join(' · ')}.`;
      }
      const seite = h.fokus.match(/(\d+:seite:\d+)$/)?.[1];
      // KOR.4: bei Vorsprung-Hinweisen die Elemente der Vorsprünge dieser Seite (abl:vorsprungElement), sonst die im Text genannten
      const vorsprung = seite && /vorsprung|vorsprünge|vorspringend/i.test(h.text) ? Object.entries(l.darstellung?.vorsprung ?? {}).find(([k]) => k.endsWith(seite))?.[1] : undefined;
      const imText = [...new Set(vorsprung ?? [...h.text.matchAll(/urn:ifc:([0-9A-Za-z_$]{22})/g)].map((m) => m[1]!))];
      // ein Hinweis zu einem Raum oder Bauteil (Fokus ist seine Kennung) hebt es hervor
      const ids = h.elemente?.map((e) => e.id) ?? [];
      const guids = ids.length ? [...new Set([...ids, ...imText])] : imText.length || !/^[0-9A-Za-z_$]{22}$/.test(h.fokus) ? imText : [h.fokus];
      if (!(p.hinweise ??= []).some((x) => x.text === text)) p.hinweise.push({ text, guids: attGuid ? [attGuid] : guids, ...(h.elemente ? { elemente: h.elemente } : {}), ...(seite ? { seite } : {}) });
      }
    }
    // UGV.1: je Untergeschoss (oder als Vollgeschoss gezähltem) der Satz des Kerns in beiden Geschosszahlen
    const begruendung = (l.darstellung?.geschosse ?? []).flatMap((g) => (g.anzeige ? [`${g.name ? `Geschoss «${g.name}» · ` : ''}${g.anzeige}`] : []));
    if (begruendung.length) for (const x of punkte) if (/^(Vollgeschosse|Untergeschosse)/.test(x.titel)) x.begruendung = begruendung;
    const ga = punkte.find((x) => x.titel === 'Grenzabstand');
    if (ga) ga.vorsprungGrau = l.darstellung?.vorsprungBegruendung;
    const vg = punkte.find((x) => /^Vollgeschosse/.test(x.titel) && x.vgGeschosse);
    if (vg) vg.geschossZeilen = [...vg.vgGeschosse!].reverse().map((g) => {
      const k0 = l.darstellung?.geschosse.find((k) => k.guid === g.guid);
      const grund = ([k0?.anzeige, k0?.grund].filter(Boolean).join(' ') || undefined)
        ?? vg.hinweise?.find((h) => h.guids.includes(g.guid) && !/^Geschossfläche/.test(h.text))?.text;
      return { guid: g.guid, name: g.name, art: g.art, ...(grund ? { grund } : {}) };
    });
    // KOR.4 (David 11.12.): Grenzabstand in gross (Hauptwohnseite) und klein (übrige Seiten)
    for (const p of punkte) {
      if (p.titel !== 'Grenzabstand' || !p.messlinien?.length) continue;
      const hws = l.darstellung?.seiten.find((x) => x.hauptwohnseite)?.fokus.match(/(\d+:seite:\d+)$/)?.[1];
      if (!hws) { p.grenzAbstandGross = { text: 'keine Hauptwohnseite ermittelt' }; continue; }
      const mitUrteil = p.messlinien.some((x) => x.fokus.endsWith(hws) && !x.zustand);
      const baulinie = p.orte?.some((x) => x.fokus.endsWith(hws));
      p.grenzAbstandGross = { seite: hws, ...(mitUrteil ? {} : { text: baulinie ? 'nicht anwendbar, Baulinie davor (§ 264 PBG)' : 'keine Messung' }) };
    }
    // KOR.4 (David 11.12.): bei den Höhen einmal die Messgrundlage
    for (const p of punkte) {
      if (!/^(Gesamthöhe|Fassadenhöhe)/.test(p.titel) || !p.urteil || p.urteil === 'offen') continue;
      const text = 'Gemessen bis Oberkante Dachkonstruktion; Terrain aus swissALTI3D (swisstopo), massgebendes Terrain angenommen';
      if (!(p.hinweise ??= []).some((x) => x.text === text)) p.hinweise.unshift({ text, guids: [] });
    }
    // David 15.12.: alle Abstände in EINEN Abschnitt: was unter «Weitere» zu Abständen, Baulinien, Wald, Gewässer, Strasse steht, kommt nach 7
    const sieben = kapitel.find((c) => c.nr === '7'), neun = kapitel.find((c) => c.nr === '9');
    const abstand = /abstand|baulinie|gewässer|strasse/i;
    if (neun) {
      const dazu = neun.punkte.filter((p) => abstand.test(p.titel));
      if (dazu.length) {
        neun.punkte = neun.punkte.filter((p) => !dazu.includes(p));
        if (sieben) sieben.punkte.push(...dazu);
        else kapitel.splice(kapitel.indexOf(neun), 0, { nr: '7', titel: 'Abstände und Abstandsbereiche', urteil: 'offen', punkte: dazu });
      }
    }
    // David 16.12.: Attika- und Dachgeschosse gehören zu den Geschossen, nicht unter «Weitere»
    const sechs = kapitel.find((c) => c.nr === '6'), weitere = kapitel.find((c) => c.nr === '9');
    if (sechs && weitere) {
      const dazu = weitere.punkte.filter((p) => /^(Attika|Dach)geschosse/.test(p.titel));
      weitere.punkte = weitere.punkte.filter((p) => !dazu.includes(p));
      sechs.punkte.push(...dazu);
    }
    // David 15.12.: liegt keine Baulinie / Abstandslinie an der eigenen Parzelle, ist die Prüfung «nicht relevant» (nur Anzeige, das Urteil bleibt im Prüfpaket)
    const ring = l.parzelle as Array<[number, number]> | undefined;
    if (ring?.length) {
      for (const c of kapitel) c.punkte = c.punkte.map((p) => {
        // TF.3: ein verletztes Urteil wird nie ausgeblendet
        if (p.urteil === 'verletzt' || !/baulinie|waldabstand|gewässerabstand|gewässerraum|strassenabstand/i.test(p.titel)) return p;
        const liniegen = (p.messlinien ?? []).filter((m) => !m.zustand);
        const keine = /baulinie/i.test(p.titel) && !p.messlinien?.length
          ? !linieBeruehrtParzelle(ring, (l.baulinien ?? []) as Array<Array<[number, number]>>)
          : liniegen.length > 0 && liniegen.every((m) => !aufParzelle(ring, [m.von[0]!, m.von[1]!]) || !aufParzelle(ring, [m.nach[0]!, m.nach[1]!]));
        if (!keine) return p;
        const { ist: _i, soll: _s, messlinien: _m, masslinie: _ml, kontrolle: _k, ...rest } = p;
        return { ...rest, urteil: 'offen' as const, zustand: 'nicht relevant', text: 'nicht relevant: keine Baulinie (Abstandslinie) auf der Parzelle', ...(p.hinweise ? { hinweise: [] } : {}) };
      });
    }
    for (const c of kapitel) c.urteil = schlechtestes(c.punkte.filter((p) => p.zustand !== 'nicht relevant').map((p) => p.urteil).concat(c.punkte.every((p) => p.zustand === 'nicht relevant') ? ['offen' as const] : []));
    return kapitel.filter((c) => c.punkte.length > 0);
  }, [lauf, models]);
}

export function IvhbRueckmeldung() {
  const kapitel = useIvhbKapitel();
  // a new result: the point shown before belongs to the old one
  const lauf = useKernLauf((z) => z.lauf?.ergebnis);
  useEffect(() => { useGewaehlt.setState({ key: null, meldung: null }); }, [lauf]);
  if (kapitel.length === 0) return null;
  // ein Abschnitt ohne Prüfung gibt seine «nicht anwendbar»-Zeilen an den letzten ab
  const na = lauf ? nichtAnwendbarZeilen(lauf) : [];
  const da = new Set(kapitel.map((c) => c.nr));
  const letzter = kapitel.at(-1)!.nr;
  return (
    <div className="space-y-1.5">
      {kapitel.map((c) => (
        <Kapitel key={c.nr} kapitel={c} offenStart={c.urteil === 'verletzt'} na={na.filter((z) => (da.has(z.abschnitt) ? z.abschnitt : letzter) === c.nr)} />
      ))}
      <Masslinien3D />
    </div>
  );
}

/**
 * PDF.1 (David 16.12.: «Lageplan reicht, den Rest mit Screenshots machen»): je Prüfgrösse mit 3D-Ansicht dieselbe Ansicht wie nach dem
 * Klick (`zeigeMasslinie`), als Bild in Farbe mit der Farblegende; dazwischen und am Schluss zurückgesetzt. Die Abstände zeigt der Lageplan. Nur Anzeige, der Viewer
 * misst nichts.
 */
/** David 18.12.: die Tabellen, die das Panel zur gezeigten Ansicht zeigt (Ausnützung je Geschoss, Gewerbeanteil je Geschoss), für das PDF; gleiche Daten, keine neue Rechnung. */
function legendeTabellen(p: IvhbPunkt): PdfTabelle[] {
  if (p.zustand) return [];
  const rgb = (css: string): [number, number, number] => { const m = /(\d+)\D+(\d+)\D+(\d+)/.exec(css); return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [200, 200, 200]; };
  if (p.masslinie === 'ausnuetzung' && azLegende) {
    const l = azLegende, gs = useKernLauf.getState().lauf?.darstellung?.grundstueckM2;
    const zeilen: PdfTabelle['zeilen'] = l.geschosse.map((g) => ({ zellen: [g.name, g.grund, g.zaehltM2 !== undefined ? flaecheText(g.zaehltM2) : '–'] }));
    zeilen.push({ zellen: ['Angerechnet', '', flaecheText(l.summeM2)], fett: true });
    if (typeof gs === 'number') zeilen.push({ zellen: ['Grundstücksfläche', '', flaecheText(gs)] });
    if (p.ist) zeilen.push({ zellen: [p.titel, '', p.ist], fett: true });
    return [{ titel: 'Ausnützung: anrechenbare Fläche je Geschoss', kopf: ['Geschoss', 'Anrechnung', 'Fläche'], breiten: [130, 'auto', 80], zeilen }];
  }
  const vg = vgLegende;
  if (p.masslinie === 'raeume' && vg?.zeilen.some((z) => z.teile)) {
    const zeilen: PdfTabelle['zeilen'] = vg.zeilen.flatMap((g) => (g.teile ?? []).map((t, i) => ({
      zellen: [i === 0 ? g.name : '', t.titel, t.raeume.length ? t.raeume.map((r) => `${r.name}${r.nr ? ` ${r.nr}` : ''}${r.m2 !== '–' ? ` ${r.m2} m²` : ''}`).join(', ') : '–'],
      farbe: rgb(t.farbe),
    })));
    return [{ titel: 'Gewerbeanteil: Räume je Geschoss', kopf: ['Geschoss', 'Nutzung', 'Räume mit Fläche'], farbeSpalte: 1, breiten: [60, 105, 'auto'], zeilen }];
  }
  return [];
}

export async function ansichtenJePunkt(kapitel: readonly IvhbKapitel[], fortschritt: (text: string) => void, tabellen: Record<string, PdfTabelle[]> = {}, jeSeite = false, kameras: Record<string, ViewerCameraState> = {}): Promise<Record<string, string>> {
  const renderer = getGlobalRenderer(), canvas = getGlobalCanvas();
  const aus: Record<string, string> = {};
  if (!renderer || !canvas) return aus;
  // ohne Grenzwert keine Prüfung, also kein Bild; die lichte Höhe zeigt die Raumtabelle. David 18.12.: kein Lageplan mehr, auch die Abstände als 3D-Bild (ein Bild je Mass)
  const alle = kapitel.flatMap((c) => c.punkte).filter((p) => p.masslinie && p.masslinie !== 'lichteHoehe' && p.urteil !== 'offen');
  // David 18.12.: auch die Geschosse je Zeile mit ihrer Ansicht (Voll-, Unter-, Dach- und Attikageschosse)
  const punkte = alle;
  try {
    for (const [i, p] of punkte.entries()) {
      fortschritt(`Ansicht ${i + 1} von ${punkte.length} …`);
      await zeigeMasslinie(p);
      const tab = legendeTabellen(p);
      if (tab.length) tabellen[punktSchluessel(p)] = tab;
      // die Kamera fährt hin; erst danach aufnehmen
      await new Promise((r) => setTimeout(r, 1500));
      const nimm = async (): Promise<string | undefined> => {
        const bild = await captureBcfFrame(renderer, canvas, () => null).catch(() => null);
        // die Masslinien (SVG über dem Canvas, `MasslinienSvg`) kommen dazu, in den Farben des Viewers
        const overlay = document.querySelector<SVGSVGElement>('svg[class*="z-[35]"]');
        const legende = (vgLegende?.farben ?? []).map((f) => ({ farbe: f.farbe, text: f.text }));
        return nutzbareAnsicht(await ansichtMitLinien(bild?.snapshot, overlay, canvas.getBoundingClientRect(), { width: window.innerWidth, height: window.innerHeight }, legende));
      };
      const gut = await nimm();
      // BCF.1: the camera of exactly this picture (for «Zur Ansicht wechseln»)
      const kam0 = bcfCameraState(renderer);
      if (gut) { aus[punktSchluessel(p)] = gut; if (kam0) kameras[punktSchluessel(p)] = kam0; }
      // BCF.1 (David 18.12.): je verletzter Linie ein Bild, auf die Linie gezoomt (gleiche Ansicht, nur die Kamera: schräg von oben, Rand 30 %); das PDF ruft ohne `jeSeite` auf
      if (jeSeite) {
        const gesehen = new Set<string>();
        for (const l of masslinien.filter((x) => x.verletzt && !x.nurText && !x.ringe)) {
          const seite = /\d+:seite:\d+$/.exec(l.key)?.[0];
          if (!seite || gesehen.has(seite)) continue;
          gesehen.add(seite);
          const rand = Math.max(1.5, 0.3 * Math.hypot(l.bis.x - l.von.x, l.bis.y - l.von.y, l.bis.z - l.von.z));
          useViewerStore.getState().cameraCallbacks.frameClashRegion?.(
            { x: Math.min(l.von.x, l.bis.x) - rand, y: Math.min(l.von.y, l.bis.y) - rand, z: Math.min(l.von.z, l.bis.z) - rand },
            { x: Math.max(l.von.x, l.bis.x) + rand, y: Math.max(l.von.y, l.bis.y) + rand, z: Math.max(l.von.z, l.bis.z) + rand },
          );
          await new Promise((r) => setTimeout(r, 900));
          const nah = await nimm();
          if (nah) { aus[`${punktSchluessel(p)}#${seite}`] = nah; const k1 = bcfCameraState(renderer); if (k1) kameras[`${punktSchluessel(p)}#${seite}`] = k1; }
        }
      }
      zuruecksetzen();
    }
  } finally {
    zuruecksetzen();
    useGewaehlt.setState({ key: null, meldung: null });
  }
  return aus;
}

/** David 18.12.: die Einzelwerte der Geschosse für das PDF, wie im Panel: UG (Ausragung über dem Terrain), Kniestock, Attika (Rücksprung). Kernwerte, keine Messung. */
function geschossDetails(kapitel: readonly IvhbKapitel[]): Record<string, string[]> {
  const aus: Record<string, string[]> = {};
  for (const p of kapitel.flatMap((c) => c.punkte)) {
    const z: string[] = [];
    for (const g of p.geschossZeilen ?? []) {
      const m = g.grund && g.art !== 'Untergeschoss' ? UG_SATZ.exec(g.grund) : null;
      if (m) z.push(`${g.name} zählt als Vollgeschoss, nicht als Untergeschoss: Mittel ${m[1]} m (max ${m[2]} m), höchste Stelle ${m[3]} m (max ${m[4]} m) über dem Terrain.`);
    }
    if (p.kniestock?.messlinien?.[0]) z.push(`Kniestock ${p.kniestock.messlinien[0].laenge.toFixed(2).replace('.', ',')} m${kniestockGrenze(useKernLauf.getState().lauf?.darstellung?.geschosse)}`);
    if (p.ruecksprung?.messlinien?.[0]) { const t = p.ruecksprung.messlinien[0].text; if (t) z.push(t); }
    if (z.length) aus[punktSchluessel(p)] = z;
  }
  return aus;
}

/**
 * PDF.1 (David 16.12.: «im PDF einfach die Tabelle»): zur lichten Höhe die Räume des Kerns (`masslinieRaeume`, Höhe und Urteil aus dem
 * Prüfpaket) mit Geschoss und Namen aus dem Modell, nach Geschoss geordnet (von unten nach oben). Nur Anzeige, keine Messung.
 */
function raumhoehenJePunkt(kapitel: readonly IvhbKapitel[]): Record<string, RaumhoehenZeile[]> {
  const store = gatherModelStores(useViewerStore.getState())[0]?.store;
  const aus: Record<string, RaumhoehenZeile[]> = {};
  const hierarchie = store?.spatialHierarchy;
  const idVon = new Map<string, number>();
  for (const e of store?.getEntitiesByType('IfcSpace') ?? []) idVon.set(store!.entities.getGlobalId(e.expressId), e.expressId);
  const struktur = raumNamenAusStruktur(hierarchie?.project);
  for (const p of kapitel.flatMap((c) => c.punkte)) {
    if (p.masslinie !== 'lichteHoehe' || !p.masslinieRaeume?.length) continue;
    const mindest = p.kontrolle?.art === 'raumhoehen' ? p.kontrolle.mindest : undefined;
    const zeilen = p.masslinieRaeume.map((r) => {
      const id = idVon.get(r.guid), g = id !== undefined ? hierarchie?.elementToStorey.get(id) : undefined;
      const s = id !== undefined ? struktur.get(id) : undefined;
      const name = (s ? raumAnzeigeName(s.longName, s.name) : undefined) ?? r.name;
      return {
        geschoss: g !== undefined ? store!.entities.getName(g) || 'ohne Geschoss' : 'ohne Geschoss',
        hoehe: g !== undefined ? hierarchie?.storeyElevations.get(g) ?? 0 : Number.POSITIVE_INFINITY,
        raum: `${name}${/halben Fläche/.test(r.name) && !/halben Fläche/.test(name) ? ' (über der halben Fläche)' : ''}`,
        lichteHoehe: r.zustand ? '–' : `${r.hoeheM.toFixed(2).replace('.', ',')} m`,
        urteil: r.zustand ? r.zustand : `${r.ok ? 'erfüllt' : 'zu niedrig'}${mindest !== undefined ? ` (min ${mindest.toFixed(2).replace('.', ',')} m)` : ''}`,
        ok: r.zustand ? undefined : r.ok,
      };
    });
    // je Raum einmal (der Kern kann einen Raum mit zwei Massen führen: das erste Urteil zählt), nach Geschoss geordnet
    const gesehen = new Set<string>();
    aus[punktSchluessel(p)] = zeilen
      .filter((z) => (gesehen.has(`${z.geschoss}|${z.raum}`) ? false : (gesehen.add(`${z.geschoss}|${z.raum}`), true)))
      .sort((a, b) => a.hoehe - b.hoehe || a.geschoss.localeCompare(b.geschoss) || a.raum.localeCompare(b.raum))
      .map(({ hoehe: _h, ...z }) => z);
  }
  return aus;
}

/**
 * The button for the head of the result window: the feedback «Ergebnis nach IVHB» as a PDF to pass on
 * (`lib/ivhb/rueckmeldungExport.ts`; David 16.12.: kein HTML mehr).
 */
export function RueckmeldungExportKnoepfe({ adresse, zone }: { adresse: string; zone?: string }) {
  const kapitel = useIvhbKapitel();
  const [laeuft, setLaeuft] = useState<string | null>(null);
  if (kapitel.length === 0) return null;
  // PDF.1: Kopf mit Datum der Prüfung, Logo, Lageplan aus dem Prüfpaket und den 3D-Ansichten je Prüfgrösse
  const kopf = async () => {
  const tabellen: Record<string, PdfTabelle[]> = {};
  return {
    ...berichtKopf(kapitel, useKernLauf.getState().lauf, adresse, zone),
    logo: await ladeLogo(),
    ansichten: await ansichtenJePunkt(kapitel, setLaeuft, tabellen),
    tabellen,
    raumhoehen: raumhoehenJePunkt(kapitel),
    details: geschossDetails(kapitel),
    // HZU.1: die Hinweise je Prüfgrösse wie im Panel gebündelt, ohne die Bedienhilfe «Klick: …»
    hinweise: Object.fromEntries(kapitel.flatMap((c) => c.punkte).filter((p) => p.hinweise?.length).map((p) => [punktSchluessel(p), buendeln(p.hinweise!).map((h) => h.text.replace(/\s*Klick: [^.]*\.?$/, '').trim())])),
  };
  };
  const erstelle = async () => {
    setLaeuft('Bericht wird erstellt …');
    try {
      const k = await kopf();
      setLaeuft('Bericht wird erstellt …');
      downloadBlob(await rueckmeldungAlsPdf(kapitel, k), `${name}.pdf`);
    } finally {
      setLaeuft(null);
    }
  };
  const name = sanitizeFilename(`Baurecht-Rueckmeldung ${adresse}`.slice(0, 80));
  const knopf = 'flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs hover:bg-muted disabled:opacity-50';
  return (
    <>
      <button
        type="button"
        className={knopf}
        title="Rückmeldung als PDF speichern"
        disabled={laeuft !== null}
        onClick={() => void erstelle()}
      >
        <Download className="h-3.5 w-3.5" />
        PDF
      </button>
      {laeuft && <span className="text-xs text-muted-foreground" data-testid="bericht-fortschritt">{laeuft}</span>}
    </>
  );
}
