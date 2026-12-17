/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The result of the Baurecht check ordered like the IVHB (Anhang 1, chapters 1 to 8). Each chapter folds open; each point shows
 * the verdict and the measured value against the limit, and a «Kontrolle» with a drawing of the measurement (plan, section,
 * sketch); for Länge, Breite and the heights also a dimension line in the 3D view. Data: `lib/ivhb/ivhbGliederung.ts`.
 */

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { create } from 'zustand';
import { ChevronDown, ChevronRight, Download, ExternalLink, Eye, RotateCcw } from 'lucide-react';
import { addTopicToProject, addViewpointToTopic, createBCFProject, createBCFTopic, createViewpoint, writeBCF } from '@ifc-lite/bcf';
import { useBCF } from '@/hooks/useBCF';
import { downloadBlob, sanitizeFilename } from '@/lib/export/download';
import { rueckmeldungAlsHtml, rueckmeldungAlsPdf } from '@/lib/ivhb/rueckmeldungExport';
import { lageDaten, lageplanAlsSvg } from '@/lib/ivhb/berichtLageplan';
import { useViewerStore } from '@/store';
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
import { baueIvhbAusPaket, schlechtestes, paketWerteAus, type IvhbKapitel, type IvhbPunkt, type Kontrolle, type MasslinieArt } from '@/lib/ivhb/ivhbGliederung';
import type { Urteil } from '@/lib/rdf/klartext';
import { URTEIL_TEXT } from '@/lib/rdf/klartext';
import { GrenzabstandPlan } from './GrenzabstandPlan';
import type { KernDarstellung } from '@/lib/baurecht-kern/darstellung';
import { useKernLauf, type KernLauf } from '@/lib/baurecht-kern/paket';
import { aufParzelle, linieBeruehrtParzelle, teilstueckIndex, kuerzesteGrenzLinien, type Pt as GrenzPt } from '@/lib/baurecht-kern/grenzLinien';
import { kernGelaende, kernGelaendeAbonnieren } from '@/lib/baurecht-kern/kernGelaende';
import { ohneNummern } from '@/lib/pruefergebnis/klartext';
import { nummernSchalten, useParzellenNummern } from '@/lib/baurecht-kern/parzellenNummern';
import { raumAnzeigeName, raumNamenAusStruktur } from '@/lib/ivhb/massNamen';
import { SoModellieren } from './RichtlinieHost';
import { HINWEIS_WEG, ohneKennungen, pruefungZuHinweis } from '@/lib/pruefergebnis/hinweise';
import { nameImModell } from './PruefergebnisAnsicht';
import { fokusName, hebeAufBauteile, istDachaufbauFlaeche, lageText, legeKernLinien, ZUSTAND_FARBE, type GelegteKernLinien, type VorbereiteteLinien, type ViewerPunkt } from '@/lib/baurecht-kern/kernLinien';
import { entflechteBeschriftungen, imRahmen, schildRahmen, stelleImBild, stuecke, verdeckerAus, type Stueck } from '@/lib/baurecht-kern/masslinienBild';
import { MasslinienSvg, type Bildlinie } from '@/lib/baurecht-kern/masslinienSvg';
import { RechtsgrundlageText } from './RechtsgrundlageText';

const FARBE: Record<Urteil, string> = { ok: '#16a34a', verletzt: '#dc2626', knapp: '#d97706', offen: '#6b7280' };
const SYMBOL: Record<Urteil, string> = { ok: '✓', verletzt: '✗', knapp: '≈', offen: '–' };

function Urteilspunkt({ urteil }: { urteil: Urteil }) {
  return (
    <span
      className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white"
      style={{ background: FARBE[urteil] }}
      title={URTEIL_TEXT[urteil]}
    >
      {SYMBOL[urteil]}
    </span>
  );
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
async function zeigeMasslinie(p: IvhbPunkt, melde?: (text: string) => void): Promise<string> {
  const art = p.masslinie;
  if (!art) return '';
  // One point at a time: the lines, rooms and walking of the point shown before go away.
  zuruecksetzen();
  // KOR.4 (David 11.12.): Parzellennummern nur, wo sie etwas aussagen (Abstände, Baulinien, Grünfläche, Überbauungsziffer)
  if (!/abstand|baulinie|grünfläche|überbauung/i.test(p.titel) && nummernVorher === null) { nummernVorher = useParzellenNummern.getState().an; nummernSchalten(false); }
  const state = useViewerStore.getState();
  const [modelId, model] = [...state.models.entries()][0] ?? [];
  const alle = model?.geometryResult?.meshes ?? [];
  if (alle.length === 0) return 'Keine Geometrie geladen.';
  const store = gatherModelStores(state)[0]?.store;
  const haus = store?.spatialHierarchy ? listBuildings(store.spatialHierarchy.project)[0] : undefined;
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

function zuruecksetzen() {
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
const LH_FARBE = { ok: [0.13, 0.62, 0.32, 0.55], zuTief: [0.86, 0.15, 0.15, 0.6], zustand: [0.42, 0.45, 0.5, 0.3], ohne: [0.82, 0.83, 0.86, 0.12] } satisfies Record<string, [number, number, number, number]>;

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
  // KOR.4 (David 11.12., «A und B»): je Geschoss der häufigste Wert; Räume mit diesem Wert bekommen ein gemeinsames Schild,
  //   einzeln nur die Problemfälle (zu niedrig, anderer Wert als das Geschoss, halbe Fläche im DG)
  const hoeheText = (v: number) => zahl2(v);
  const geschossWert = new Map<string, string>();
  {
    const zaehl = new Map<string, Map<string, number>>();
    for (const r of raeume) {
      const u = urteilVon.get(r.guid);
      if (!u || u.zustand || !u.ok || /halben Fläche/.test(u.name)) continue;
      const g = geschossVon(r.expressId), m = zaehl.get(g) ?? new Map<string, number>();
      m.set(hoeheText(u.hoeheM), (m.get(hoeheText(u.hoeheM)) ?? 0) + 1); zaehl.set(g, m);
    }
    for (const [g, m] of zaehl) geschossWert.set(g, [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0]);
  }
  const problem = (r: { expressId: number; guid: string }) => {
    const u = urteilVon.get(r.guid);
    return !!u && !u.zustand && (!u.ok || /halben Fläche/.test(u.name) || geschossWert.get(geschossVon(r.expressId)) !== hoeheText(u.hoeheM));
  };
  // eine Farbe je Gruppe gleicher Höhe und gleichen Urteils; eingehalten grün, leicht abgestuft
  const okWerte = [...new Set(kern.filter((u) => !u.zustand && u.ok).map((u) => hoeheText(u.hoeheM)))].sort();
  const gruen = (i: number): RGBA => { const t = okWerte.length > 1 ? i / (okWerte.length - 1) : 0; return [0.08 + 0.3 * t, 0.5 + 0.25 * t, 0.25 + 0.25 * t, 0.55]; };
  const farbeVon = (guid: string): RGBA => {
    const u = urteilVon.get(guid);
    return !u ? LH_FARBE.ohne : u.zustand ? LH_FARBE.zustand : u.ok ? gruen(okWerte.indexOf(hoeheText(u.hoeheM))) : LH_FARBE.zuTief;
  };
  const css = (f: RGBA) => alsCss(f);
  const linien: Masslinie3D[] = [];
  const schildFuer = new Set<string>();
  for (const r of raeume) {
    const u = urteilVon.get(r.guid);
    const b = boxVon.get(r.expressId);
    if (!u || u.zustand || !b || !Number.isFinite(b.lo)) continue;
    const g = geschossVon(r.expressId);
    if (!problem(r)) {
      // ein Schild je Geschoss, an einem seiner Räume (es hebt sich mit dem Geschoss), über der Mitte aller seiner Räume
      if (schildFuer.has(g)) continue;
      schildFuer.add(g);
      const gleich = raeume.filter((x) => geschossVon(x.expressId) === g && !problem(x) && urteilVon.get(x.guid) && !urteilVon.get(x.guid)!.zustand);
      const bs = gleich.map((x) => boxVon.get(x.expressId)!).filter((x) => x && Number.isFinite(x.lo));
      const q = { x: (Math.min(...bs.map((x) => x.x0)) + Math.max(...bs.map((x) => x.x1))) / 2, y: Math.max(...bs.map((x) => x.hi)), z: (Math.min(...bs.map((x) => x.z0)) + Math.max(...bs.map((x) => x.z1))) / 2 };
      linien.push({ key: `geschoss-${g}`, von: q, bis: q, mass: u.hoeheM, nurText: true, verletzt: false, farbe: css(farbeVon(r.guid)), textFarbe: 'white',
        text: `${g}: ${gleich.length} ${gleich.length === 1 ? 'Raum' : 'Räume'}, ${zahl2(u.hoeheM)} m${mindest !== undefined ? ` (min ${zahl2(mindest)} m)` : ''}` });
      continue;
    }
    let mx = (b.x0 + b.x1) / 2, mz = (b.z0 + b.z1) / 2;
    // KOR.4 (David 12.12.): halbe Fläche: die Linie dort, wo die Unterseite des Dachs die Höhe des Kerns hat
    if (/halben Fläche/.test(u.name)) {
      const ganz = (useViewerStore.getState().models.get(modelId)?.geometryResult?.meshes ?? []) as ReadonlyArray<RaumMesh & { ifcType?: string }>;
      const st = stelleDerHoehe(ganz, b.lo + u.hoeheM, b);
      if (st) { mx = st.x; mz = st.z; }
    }
    // KOR.4: über allem gezeichnet (nicht verdeckt), mit den Kanten der echten Raumform (IfcSpace) in seiner Farbe
    const ringe = raumKanten(alle.filter((m) => m.expressId === r.expressId));
    linien.push({ key: r.guid, von: { x: mx, y: b.lo, z: mz }, bis: { x: mx, y: b.lo + u.hoeheM, z: mz }, mass: u.hoeheM, name: u.name, verletzt: !u.ok, raum: true,
      obenauf: true, kante: true, ringe, farbe: u.ok ? '#15803d' : '#dc2626', textFarbe: 'white', klick: () => zoomeRaum(r.guid),
      ...(/halben Fläche/.test(u.name) ? { text: `${u.name.replace(/ \(über der halben Fläche\)/, '')}: ${zahl2(u.hoeheM)} m über der halben Fläche${mindest !== undefined ? ` (min ${zahl2(mindest)} m)` : ''}` } : {}) });
  }
  // geschossweise auseinandergezogen; Linien und Decken heben sich mit dem Geschoss
  const gid = (expressId: number) => state.toGlobalId(modelId, expressId);
  const decken = [...store.getEntitiesByType('IfcSlab'), ...store.getEntitiesByType('IfcCovering')].map((e) => gid(e.expressId));
  const linieJe = new Map<string, Masslinie3D>();
  for (const l of linien) {
    if (l.key.startsWith('geschoss-')) { const g = l.key.slice(9); const r0 = raeume.find((x) => geschossVon(x.expressId) === g && !problem(x) && urteilVon.get(x.guid) && !urteilVon.get(x.guid)!.zustand); if (r0) linieJe.set(r0.guid, l); }
    else linieJe.set(l.key, l);
  }
  await zeigeRaeumeExplodiert({ store, modelId, raeume, boxVon, art: 'lichteHoehe', dazu: decken,
    farbeVon: (e) => farbeVon(raeume.find((r) => r.expressId === e)?.guid ?? ''),
    linieVon: (e) => linieJe.get(raeume.find((r) => r.expressId === e)?.guid ?? '') ?? null });
  if (state.activeTool === 'walk' || state.activeTool === 'measure') state.setActiveTool('select');
  // KOR.4 (David 12.12.): Klick auf einen Legenden-Eintrag hebt seine Räume hervor, die übrigen blass; nochmals: alle
  let gruppeGezeigt: string | null = null;
  const hebeHervor = (name: string, gehoert: (guid: string) => boolean) => () => {
    gruppeGezeigt = gruppeGezeigt === name ? null : name;
    const farben = new Map<number, RGBA>();
    for (const r of raeume) farben.set(gid(r.expressId), gruppeGezeigt === null || gehoert(r.guid) ? farbeVon(r.guid) : [0.85, 0.85, 0.85, 0.15]);
    useViewerStore.getState().setPendingColorUpdates(farben);
  };
  const okVon = (guid: string) => { const u = urteilVon.get(guid); return u && !u.zustand && u.ok ? hoeheText(u.hoeheM) : null; };
  setzeVgLegende({
    farben: [
      ...okWerte.map((w, i) => ({ farbe: alsCss(gruen(i)), text: (() => { const n = kern.filter((u) => !u.zustand && u.ok && hoeheText(u.hoeheM) === w).length; return `${w} m, hoch genug: ${n} ${n === 1 ? 'Raum' : 'Räume'}`; })(), klick: hebeHervor(w, (g) => okVon(g) === w) })),
      ...(kern.some((u) => !u.zustand && !u.ok) ? [{ farbe: alsCss(LH_FARBE.zuTief), text: 'zu niedrig', klick: hebeHervor('zu niedrig', (g) => { const u = urteilVon.get(g); return !!u && !u.zustand && !u.ok; }) }] : []),
      ...(kern.some((r) => r.zustand) ? [{ farbe: alsCss(LH_FARBE.zustand), text: 'nicht anwendbar' }] : []),
      ...(raeume.some((r) => !urteilVon.has(r.guid)) ? [{ farbe: alsCss(LH_FARBE.ohne), text: 'kein Urteil (keine Hauptnutzfläche)' }] : []),
    ],
    // KOR.4 (David 12.12.): rechts nur die Legende, keine Liste der Räume; Problemfälle im 3D klickbar
    zeilen: [],
  });
  const zuTief = mitWert.filter((r) => !r.ok).length;
  const ohne = raeume.filter((r) => !urteilVon.has(r.guid)).length;
  return `Lichte Höhe: ${mitWert.length} von ${raeume.length} Räumen gemessen (die Hauptnutzflächen)${zuTief ? `, ${zuTief} zu niedrig (rot)` : ''}${ohne ? `; ${ohne} ohne Urteil (hellgrau)` : ''}. Je Raum die Linie vom Boden bis zur Decke mit dem Wert; gezeigt werden Räume, Platten und Decken, die Geschosse auseinandergezogen. Zurücksetzen entfernt die Ansicht.`;
}

/** KOR.4: ob die Parzellennummern vor der Ansicht der lichten Höhe an waren (null: nicht ausgeschaltet). */
let nummernVorher: boolean | null = null;

/**
 * LIN.1: the lines the kern measured on (Prüfpaket, LV95; heights LN02), placed in the viewer by the georeference of the model.
 * Nothing is measured here. Lines without a height (Länge, Breite, Grenzabstand) are drawn on the ground (`y`). DAR.1: the
 * areas of the kern and, dashed, the Seiten of the Urteile that have no line, on the ground too. DAR.2: «on the ground» is the
 * terrain of the surroundings (kernGelaende.ts) at each point; only where there is none, ±0.00 (`y`).
 */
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
  const anchor = selectAnchorGeoref({
    models: state.models,
    legacyDataStore: state.ifcDataStore as Parameters<typeof selectAnchorGeoref>[0]['legacyDataStore'],
    legacyCoordinateInfo: state.geometryResult?.coordinateInfo,
    anchorModelIdOverride: state.anchorModelIdOverride,
    georefMutations: state.georefMutations,
  });
  if (!anchor) return 'Das Modell ist nicht georeferenziert: die Linien lassen sich nicht ins 3D legen.';
  const off = totalYupOffset(anchor.coordinateInfo);
  const originViewer = { x: -off.x, y: -off.y, z: -off.z };
  // into viewer space; the height (y) only where the kern gave one, the rest is laid on the terrain by legeKernLinien
  const insModell = async ([e, n, h]: readonly number[]): Promise<ViewerPunkt | null> => {
    const proj = await reprojectLv95ToPoint(e, n, anchor.eff.projectedCRS, anchor.eff.lengthUnitScale);
    if (!proj) return null;
    const height = h === undefined ? undefined : metersToMapUnits(h, anchor.eff.projectedCRS, anchor.eff.lengthUnitScale);
    const v = projectedPointToViewer({ ...proj, height }, anchor.eff, originViewer);
    return h === undefined ? { x: v.x, z: v.z } : { x: v.x, y: v.y, z: v.z };
  };
  // KOR.4 (David 11.12.): Dachaufbauten: die Wände der Aufbauten grün oder rot, die Breite als Linie an ihrem Fuss zur Traufe hin
  if (p.dachaufbauten?.length && modelId) return zeigeDachaufbauten(p, modelId, flaechen, insModell);
  const vor: VorbereiteteLinien = { linien: [], flaechen: [], orte: [] };
  // UI.4 (David 15.12.): zu jeder Grenze nur EINE Linie: treffen eine Seiten- und eine Eck-Linie dieselbe Stelle (Anfang und Ende nahe beisammen), bleibt die kürzere; eine verletzte bleibt immer
  // David 15.12. (Modell E): in der Standardansicht GENAU eine Linie je Grenzteilstück, die kürzeste über alle Baukörper; ein Klick auf ein Urteil zeigt seine eigene Linie (alleLinien)
  const ringGrenze = useKernLauf.getState().lauf?.parzelle;
  // David 15.12. (Südseite Elgg): Linie und Wert sind die KÜRZESTE Verbindung Gebäude ↔ Grenzteilstück (an einer Verkehrsbaulinie davor gekappt); min und Farbe aus dem Kernurteil dieses Teilstücks
  const lauf0 = useKernLauf.getState().lauf;
  const fass0 = (lauf0?.darstellung?.seiten ?? []).flatMap((s) => (s.von && s.nach ? [{ von: [s.von[0], s.von[1]] as GrenzPt, nach: [s.nach[0], s.nach[1]] as GrenzPt }] : []));
  const zuTeil = art === 'grenzabstand' && !alleLinien && ringGrenze?.length && fass0.length
    ? linien.map((l) => (l.zustand ? -1 : teilstueckIndex(ringGrenze, [l.von[0]!, l.von[1]!], [l.nach[0]!, l.nach[1]!])))
    : undefined;
  const bleibt = zuTeil ? new Set(linien.flatMap((_, i) => (zuTeil[i] === -1 ? [i] : []))) : undefined;
  const kurzeLinien = zuTeil ? kuerzesteGrenzLinien(ringGrenze!, fass0, [], lauf0?.baulinien) : [];
  // David 15.12. (Dürnten): Linien zu Baulinien, Wald, Gewässer, Strasse nur, wenn sie die eigene Parzelle nicht verlassen (Ende auf oder höchstens 10 cm daneben)
  const abstandsLinie = art === 'messlinie' && /baulinie|abstandslinie|wald|gewässer|strasse/i.test(p.titel);
  const aufEigener = (l: { von: readonly number[]; nach: readonly number[]; text?: string }) => !(abstandsLinie || l.text?.startsWith('Überschreitung')) || !ringGrenze?.length || [l.von, l.nach].every((q) => aufParzelle(ringGrenze, [q[0]!, q[1]!]));
  const vorHoehe = (bleibt ? linien.filter((_, i) => bleibt.has(i)) : linien).filter(aufEigener);
  // David 15.12.: bei den Höhen ohne Auswahl nur die Linie der massgebenden (höchsten, eine verletzte zuerst); ein Klick auf eine Zeile zeigt genau diese
  const massgebend = (art === 'fassadenhoehe' || art === 'giebelhoehe' || art === 'gesamthoehe') && !alleLinien && vorHoehe.length > 1
    ? [[...vorHoehe].sort((x, y) => Number(x.ok) - Number(y.ok) || y.laenge - x.laenge)[0]!]
    : undefined;
  const linienEinzeln = massgebend ?? vorHoehe;
  if (linien.length > 0 && linienEinzeln.length === 0 && linien.some((l) => !aufEigener(l))) return 'Keine Baulinie (Abstandslinie) auf der Parzelle: im 3D wird nichts gezeigt.';
  for (const l of linienEinzeln) {
    const [von, bis] = await Promise.all([insModell(l.von), insModell(l.nach)]);
    if (von && bis) {
      const lot = l.lotrecht ? await Promise.all([insModell(l.lotrecht.von), insModell(l.lotrecht.nach)]) : undefined;
      vor.linien.push({ von, bis, l: { ...l, ...(lot?.[0] && lot[1] ? { lotrecht: { von: lot[0], bis: lot[1], laenge: l.lotrecht!.laenge } } : { lotrecht: undefined }) } });
    }
  }
  // UI.4 (David 15.12.): zu jedem Teilstück der Grenze eine Linie, die kürzeste von der Fassade; wo der Kern keine hat, grau und ohne Grenzwert
  if (art === 'grenzabstand') {
    const lauf = useKernLauf.getState().lauf;
    const fassaden = (lauf?.darstellung?.seiten ?? []).flatMap((s) => (s.von && s.nach ? [{ von: [s.von[0], s.von[1]] as GrenzPt, nach: [s.nach[0], s.nach[1]] as GrenzPt }] : []));
    if (lauf?.parzelle?.length && fassaden.length) {
      const z2 = (v: number) => v.toFixed(2).replace('.', ',');
      // alleLinien (Klick auf ein Urteil): nur die grauen Linien zu Teilstücken ohne Kernlinie; sonst je Teilstück die kürzeste (Kern: min und Farbe)
      const kernPunkte = linien.flatMap((l) => [l.von, l.nach, ...(l.lotrecht ? [l.lotrecht.von, l.lotrecht.nach] : [])].map((q): GrenzPt => [q[0]!, q[1]!]));
      for (const g of zuTeil ? kurzeLinien : kuerzesteGrenzLinien(lauf.parzelle, fassaden, kernPunkte, lauf.baulinien)) {
        const k = zuTeil && !g.baulinie
          ? linien.filter((_, i) => zuTeil[i] === g.teilstueck - 1).sort((x, y) => x.laenge - y.laenge)[0]
          : undefined;
        const [von, bis] = await Promise.all([insModell(g.von), insModell(g.nach)]);
        if (!von || !bis) continue;
        if (k) {
          const abw = Math.abs(g.laenge - k.laenge) > 0.05;
          vor.linien.push({ von, bis, l: { fokus: k.fokus, laenge: g.laenge, ok: k.ok, ...(k.soll !== undefined ? { soll: k.soll } : {}), ...(k.op ? { op: k.op } : {}),
            ...(abw ? { text: `kürzest ${z2(g.laenge)} m · lotrecht ${z2(k.laenge)} m${k.soll !== undefined ? ` (${k.op === 'max' ? 'max' : 'min'} ${z2(k.soll)} m)` : ''}` } : {}) } });
        } else {
          vor.linien.push({ von, bis, l: { fokus: `grenze:${g.teilstueck}`, laenge: g.laenge, ok: true, zustand: 'grenze', ...(g.baulinie ? { text: `${z2(g.laenge)} m → Baulinie` } : {}) } });
        }
      }
    }
  }
  // UI.4 (David 15.12.): Streifen des Abstands über die ganze Fassade (senkrecht, nach aussen), gefärbt nach dem Urteil des Kerns: die Hauptwohnseite
  // (grosser Grundabstand) und die Seiten mit Mehrlängenzuschlag (Zusammensetzung des Kerns: Grundwert + Zuschlag)
  if (art === 'grenzabstand') {
    const lauf = useKernLauf.getState().lauf;
    const seiten = lauf?.darstellung?.seiten ?? [];
    const alle = seiten.flatMap((s) => (s.von && s.nach ? [s.von, s.nach] : []));
    const mx = alle.reduce((m, q) => [m[0] + q[0] / alle.length, m[1] + q[1] / alle.length], [0, 0]);
    const zahlM = (v: number) => v.toFixed(2).replace('.', ',');
    for (const s of seiten) {
      if (!s.von || !s.nach) continue;
      const nr = s.fokus.match(/(\d+:seite:\d+)$/)?.[1];
      const u = nr ? linien.find((l) => l.fokus.endsWith(nr) && !l.zustand && l.soll !== undefined) : undefined;
      if (!u) continue;
      const zs = lauf?.darstellung?.zusammensetzung?.[`grenzAbstand ${u.fokus}`];
      const text = s.hauptwohnseite ? `Hauptwohnseite, grosser Grundabstand ${zahlM(u.soll!)} m`
        : zs ? `Mehrlängenzuschlag: ${zahlM(u.soll!)} m (Grundabstand ${zahlM(zs.basis)} m + Zuschlag ${zahlM(zs.zuschlag)} m)` : undefined;
      if (!text) continue;
      const dx = s.nach[0] - s.von[0], dy = s.nach[1] - s.von[1], l0 = Math.hypot(dx, dy) || 1;
      let nx = -dy / l0, ny = dx / l0;
      if ((s.von[0] - mx[0]) * nx + (s.von[1] - mx[1]) * ny < 0) { nx = -nx; ny = -ny; }
      const d = u.soll!;
      const ecken: Array<[number, number]> = [[s.von[0], s.von[1]], [s.nach[0], s.nach[1]], [s.nach[0] + nx * d, s.nach[1] + ny * d], [s.von[0] + nx * d, s.von[1] + ny * d]];
      const ring = (await Promise.all(ecken.map((e) => insModell(e)))).filter((q): q is ViewerPunkt => q !== null);
      if (ring.length === 4) (vor.streifen ??= []).push({ ring: [...ring, ring[0]!], text, ok: u.ok, key: s.fokus });
    }
  }
  // UI.4 (David 15.12.): Gebäudelänge: das umschreibende Rechteck der Fassadenlinien in der Richtung der Längenlinie des Kerns, dazu die Vorsprünge farbig
  let vorspruengeGuids: string[] = [];
  if (art === 'laenge') {
    const lauf = useKernLauf.getState().lauf;
    const l0 = linien.find((l) => !l.zustand) ?? linien[0];
    const pts = (lauf?.darstellung?.seiten ?? []).flatMap((s) => (s.von && s.nach ? [s.von, s.nach] : []));
    if (l0) pts.push(l0.von, l0.nach);   // die Länge des Kerns zählt auch Vorsprünge (Balkon): das Rechteck reicht bis an ihre Linie
    if (l0 && pts.length >= 3) {
      const dx = l0.nach[0] - l0.von[0], dy = l0.nach[1] - l0.von[1], n = Math.hypot(dx, dy) || 1, ux = dx / n, uy = dy / n, vx = -uy, vy = ux;
      const a = pts.map((q) => q[0] * ux + q[1] * uy), b = pts.map((q) => q[0] * vx + q[1] * vy);
      const a0 = Math.min(...a), a1 = Math.max(...a), b0 = Math.min(...b), b1 = Math.max(...b);
      const pt = (s: number, t: number): [number, number] => [s * ux + t * vx, s * uy + t * vy];
      const ecken = [pt(a0, b0), pt(a1, b0), pt(a1, b1), pt(a0, b1)];
      const ring = (await Promise.all(ecken.map((e) => insModell(e)))).filter((q): q is ViewerPunkt => q !== null);
      const z = (v: number) => v.toFixed(2).replace('.', ',');
      if (ring.length === 4) vor.streifen = [{ ring: [...ring, ring[0]!], text: `Umschreibendes Rechteck: ${z(a1 - a0)} m × ${z(b1 - b0)} m`, ok: l0.ok, key: 'laenge-rechteck' }];
    }
    vorspruengeGuids = [...new Set(Object.values(lauf?.darstellung?.vorsprung ?? {}).flat())];
  }
  for (const f of flaechen) {
    const ringe = await Promise.all(f.ringe.map(async (r) => (await Promise.all(r.map(insModell))).filter((q) => q !== null)));
    vor.flaechen.push({ ringe: istDachaufbauFlaeche(f.mass) ? hebeAufBauteile(ringe, meshes, FOOTPRINT_EXCLUDE_TYPES) : ringe, f });
  }
  for (const o of orte) {
    // UI.4: im Grenzabstand keine Etiketten «nicht prüfbar (R3)» oder «Baulinie statt Grenzabstand» am Gebäude: die graue Linie «→ Baulinie» sagt es, R3 steht im Panel
    if (art === 'grenzabstand') continue;
    const [von, bis] = await Promise.all([insModell(o.von), insModell(o.nach)]);
    if (von && bis) vor.orte.push({ von, bis, o });
  }
  const text = (g: GelegteKernLinien, mitGelaende: boolean) => {
    const rot = g.liste.filter((l) => l.verletzt).length;
    const was = [
      ...(g.nLinien ? [`${g.nLinien === 1 ? '1 Messlinie' : `${g.nLinien} Messlinien`} des Kerns`] : []),
      // DAR.9: the Teile of the Bauvolumen: their Grundriss coloured, the Volumen in the label
      ...(g.nFlaechen ? [flaechen.every((f) => f.koerper)
        ? `${g.nFlaechen === 1 ? 'der Körper' : `${g.nFlaechen} Körper`} des Bauvolumens über dem Umriss (eingefärbt, das gezählte Volumen im Schild)`
        : flaechen.every((f) => f.einheit === 'm³')
        ? `${g.nFlaechen === 1 ? '1 Teilvolumen' : `${g.nFlaechen} Teilvolumen`} des Kerns (Grundriss eingefärbt, Volumen im Schild)`
        : `${g.nFlaechen === 1 ? '1 Fläche' : `${g.nFlaechen} Flächen`} des Kerns`] : []),
      ...(g.nOrte ? [`${g.nOrte} ${g.nOrte === 1 ? 'Fassade' : 'Fassaden'} als Ort (gestrichelt, keine Messlinie)`] : []),
    ].join(', ');
    return `${name}: ${was} im 3D${rot ? `; ${rot} nicht eingehalten (rot)` : ''}${p.zustand ? `; grau: ${p.zustand}, kein Urteil` : ''}.${lageText(g, mitGelaende)}${
      art === 'gesamthoehe' ? ' Die Linie steht am massgebenden Punkt des Dachs (grösster Höhenunterschied); ihr Fuss liegt auf dem Terrain lotrecht darunter.' : ''
    }${p.masslinieVerworfen ? ` ${p.masslinieVerworfen}.` : ''}${p.ohneLinie ? ` ${p.ohneLinie}` : ''}${vorspruengeGuids.length ? ' Orange: Vorsprünge der Fassaden (Dach, Balkon …) laut Kern; ob sie in der Länge mitzählen, steht im Hinweis bei der Seite.' : ''} Zurücksetzen entfernt die Linien.`;
  };
  const gelaende = kernGelaende(modelId);
  const g = legeKernLinien(vor, art, gelaende, y);
  if (g.liste.length === 0) return 'Die Linien liessen sich nicht ins Modell umrechnen.';
  setzeMasslinien(art, g.liste);
  if (vorspruengeGuids.length) {
    const state = useViewerStore.getState(), farben = new Map<number, RGBA>();
    for (const { modelId: mid, store } of gatherModelStores(state)) for (const gd of vorspruengeGuids) { const e = store.entities.getExpressIdByGlobalId(gd); if (e >= 0 && !/roof|covering/i.test(store.entities.getTypeName(e) ?? '')) farben.set(state.toGlobalId(mid, e), [0.96, 0.55, 0.1, 1]); }
    if (farben.size) { state.setPendingColorUpdates(farben); azAnsicht.gefaerbt = true; }
  }
  axonometrie(meshes, g.liste.flatMap((l) => [l.von, l.bis, ...(l.ringe ?? []).flat()]));
  if (useViewerStore.getState().activeTool === 'measure') useViewerStore.getState().setActiveTool('select');
  // DAR.2b: comes the terrain later (the large one after loading) or goes, the points without a height move with it; the view stays
  if (g.aufGelaende + g.aufNull > 0) {
    kernLinienNeu = kernGelaendeAbonnieren(() => {
      if (!masslinien.some((x) => x.art === art)) return;
      const jetzt = kernGelaende(modelId);
      const neu = legeKernLinien(vor, art, jetzt, y);
      setzeMasslinien(art, neu.liste);
      melde?.(text(neu, !!jetzt));
    });
  }
  return text(g, !!gelaende);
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
    if (!tief || (!f?.ringe[0] && !a.seite)) continue;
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
    const laenge = a.laenge ?? (a.anteil > 0 ? a.breite / a.anteil : 0);
    const op = a.op === 'min' ? 'min' : 'max';
    // (2) die Breite des Dachaufbaus auf seiner Höhe, (3) das Schild mit dem Anteil darüber
    liste.push({ key: `da-${a.fokus}`, von: { x: best.a.x, y: tief.y, z: best.a.z }, bis: { x: best.b.x, y: tief.y, z: best.b.z }, mass: a.breite,
      verletzt: !a.ok, obenauf: true, text: `Dachaufbau ${zahl(a.breite)} m` });
    const mitte = { x: (best.a.x + best.b.x) / 2, y: tief.y + 1.2, z: (best.a.z + best.b.z) / 2 };
    liste.push({ key: `da-anteil-${a.fokus}`, von: mitte, bis: mitte, mass: a.anteil, nurText: true, verletzt: !a.ok,
      text: `Aufbau ${zahl(a.breite)} m von ${zahl(laenge)} m = ${prozent(a.anteil)}${a.grenze !== undefined ? ` (${op} ${prozent(a.grenze)})` : ''}` });
    // (1) die Länge der Fassade entlang der Traufe: die Seite auf der Höhe der Wandkrone an ihr
    if (a.seite) {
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
        liste.push({ key: `da-dach-${a.fokus}`, von: { x: s0.x, y, z: s0.z }, bis: { x: s1.x, y, z: s1.z }, mass: laenge, obenauf: true, text: `Dach ${zahl(laenge)} m` });
      }
    }
  }
  if (farben.size) { state.setPendingColorUpdates(farben); azAnsicht.gefaerbt = true; }
  setzeMasslinien('flaeche', liste);
  axonometrie(meshes, liste.flatMap((l) => [l.von, l.bis]));
  return `${p.text ?? p.titel} Im 3D: die Wände der Dachaufbauten (grün eingehalten, rot nicht eingehalten) und ihre Breite an der Traufe. Zurücksetzen entfernt die Ansicht.`;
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
  return `${p.titel}: ${farben.size} ${farben.size === 1 ? 'Bauteil' : 'Bauteile'}, an denen der Kern gemessen hat${p.zustand ? ` (grau: ${p.ist ?? p.zustand}, kein Urteil)` : rot ? `; ${rot} nicht eingehalten (rot)` : ' (grün)'}. Zurücksetzen entfernt die Farbe.`;
}

/** KOR.4 (David 11.12.): die Elemente eines Hinweises hervorheben (ausgewählt, der Rest gedämpft); derselbe Hinweis nochmals: aufheben. */
let hinweisGezeigt: string | null = null;
/** KOR.4: die Messlinien des Punkts, die der Seite hervorgehoben (die übrigen blass), die Kamera auf sie; dazu die genannten Bauteile blau. */
let seiteGezeigt: string | null = null;
/** UI.4: beim Klick auf ein Urteil zeigt der Grenzabstand alle Linien (die des Urteils obenauf), nicht nur die kürzeste je Grenze. */
let alleLinien = false;

async function zeigeSeite(p: IvhbPunkt, seite: string, guids: readonly string[]): Promise<void> {
  const schluessel = `${p.nr}|${seite}`;
  if (seiteGezeigt === schluessel) { seiteGezeigt = null; zuruecksetzen(); return; }
  alleLinien = true;
  try { await zeigeMasslinie(p); } finally { alleLinien = false; }
  seiteGezeigt = schluessel;
  // UI.26: auch die Linie, auf der die Linie dieser Seite liegt (deckungsgleich, nur einmal gezeichnet)
  const istSeite = (l: { key: string; auch?: string[] }) => l.key.endsWith(seite) || !!l.auch?.some((f) => f.endsWith(seite));
  const meine = masslinien.filter(istSeite);
  if (meine.length === 0) return;
  masslinien = masslinien.map((l) => (istSeite(l) ? { ...l, obenauf: true as const } : { ...l, farbe: '#9ca3af', textFarbe: '#111827' }));
  hoerer.forEach((h) => h());
  axonometrie([], meine.flatMap((l) => [l.von, l.bis]));
  if (guids.length) {
    const state = useViewerStore.getState(), farben = new Map<number, RGBA>();
    for (const { modelId, store } of gatherModelStores(state)) for (const g of guids) { const e = store.entities.getExpressIdByGlobalId(g); if (e >= 0) farben.set(state.toGlobalId(modelId, e), [0.15, 0.45, 0.95, 1]); }
    if (farben.size) { state.setPendingColorUpdates(farben); azAnsicht.gefaerbt = true; }
  }
}

function zeigeHinweisElemente(guids: readonly string[]): void {
  const schluessel = guids.join(' ');
  const war = hinweisGezeigt === schluessel;
  zuruecksetzen();
  if (war) return;
  const state = useViewerStore.getState();
  const ids = new Set<number>();
  for (const { modelId, store } of gatherModelStores(state)) {
    for (const g of guids) {
      const e = store.entities.getExpressIdByGlobalId(g);
      if (e < 0) continue;
      ids.add(state.toGlobalId(modelId, e));
      // ein Geschoss: seine Bauteile
      for (const x of store.entities.getTypeName(e) === 'IfcBuildingStorey' ? (store.spatialHierarchy?.getStoreyElements(e) ?? []) : []) ids.add(state.toGlobalId(modelId, x));
    }
  }
  if (ids.size === 0) return;
  state.setGhostExceptEntities(ids);
  state.setPendingColorUpdates(new Map([...ids].map((id) => [id, [0.15, 0.45, 0.95, 1]] as [number, RGBA])));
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
} = {
  raeumeEingeschaltet: false,
  isoliert: false,
  gefaerbt: false,
  vorherigeEbenen: null,
  vorherigerAbstand: null,
};
/** Gap between the storeys pulled apart for the rooms of the Ausnützungsziffer, m. */
const AZ_EXPLOSION_M = 6;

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
}): Promise<void> {
  const { store, modelId, raeume, boxVon, farbeVon, schildVon, art, einheit = 'm²', linieVon, dazu = [], schildBeiKlick = false } = args;
  const klickSchilder = new Map<number, Masslinie3D>();
  const state = useViewerStore.getState();
  // The storeys pulled apart (the viewer's «Exploded»), so the rooms of every storey can be seen; the labels and the frame
  // follow the lift of each storey.
  if (state.explodedGap !== AZ_EXPLOSION_M) {
    azAnsicht.vorherigerAbstand = state.explodedGap;
    state.setExplodedGap(AZ_EXPLOSION_M);
  }
  if (state.levelDisplayMode !== 'exploded') {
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
    if (l) schilder.push({ ...l, von: { ...l.von, y: l.von.y + h }, bis: { ...l.bis, y: l.bis.y + h }, ...(l.ringe ? { ringe: l.ringe.map((ring) => ring.map((q) => ({ ...q, y: q.y + h }))) } : {}) });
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
  state.setIsolatedEntities(new Set([...raeume.map((r) => id(r.expressId)), ...dazu]));
  azAnsicht.isoliert = true;
  // KOR.4: die übrigen gezeigten Bauteile (Decken) stark gedämpft
  const farben = new Map<number, RGBA>([...dazu.map((d) => [d, [0.8, 0.8, 0.82, 0.12]] as [number, RGBA]), ...raeume.map((r) => [id(r.expressId), farbeVon(r.expressId)] as [number, RGBA])]);
  state.setPendingColorUpdates(farben);
  // Moving the storeys apart rebuilds their geometry and drops the colours of the lifted storeys: once the move is done,
  // the colours are set again.
  await new Promise((r) => setTimeout(r, 200)); // the level effect pushes the move after the next render
  for (let i = 0; i < 40 && useViewerStore.getState().pendingMeshTranslations !== null; i++) await new Promise((r) => setTimeout(r, 50));
  await new Promise((r) => setTimeout(r, 100));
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
  if (!kern) return `Ausnützungsziffer je Geschoss und Raum: ${NICHT_IM_PRUEFPAKET}. Zuerst den Prüfkern laufen lassen (Prüfergebnis, «Prüfen (A)»).`;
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
    schildJe.set(im[0].expressId, { key: `az-${guid}`, von: q, bis: q, mass: m2, nurText: true, farbe: '#334155', textFarbe: 'white',
      text: `${name}: ${m2.toFixed(1).replace('.', ',')} m² anrechenbar (${zaehlen.length} von ${im.length} ${im.length === 1 ? 'Raum' : 'Räumen'})` });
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

  const zahl = (st: AzStatus) => raeume.filter((r) => statusVon(r) === st).length;
  return (
    `Ausnützungsziffer: grün ${zahl('voll')} Räume zählen ganz, orange ${zahl('teilweise')} nur über der Normalgeschossfläche, ` +
    `grau ${zahl('nicht')} zählen nicht${zahl('fehlt') ? `, hellgrau ${zahl('fehlt')} ${NICHT_IM_PRUEFPAKET}` : ''}. ` +
    `Die Legende unten nennt je Geschoss den Grund. Zurücksetzen blendet wieder alles ein.`
  );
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
  if (!kern) return `${p.titel}: ${NICHT_IM_PRUEFPAKET}. Zuerst den Prüfkern laufen lassen (Prüfergebnis, «Prüfen (A)»).`;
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

  await zeigeRaeumeExplodiert({ store, modelId, raeume: teile, boxVon, farbeVon, art: 'vollgeschosse' });

  // UI.2 (David 12.12.): die Legende mit drei Farben bleibt, die Auflistung pro Geschoss entfällt
  setzeVgLegende({
    farben: [
      { farbe: alsCss(GESCHOSS_FARBE.voll), text: 'Vollgeschoss' },
      { farbe: alsCss(GESCHOSS_FARBE.unter), text: 'Untergeschoss' },
      { farbe: alsCss(GESCHOSS_FARBE.dach), text: 'Dach- oder Attikageschoss' },
      ...(geschosse.some((g) => geschossFarbe(g.art) === GESCHOSS_FARBE.andere) ? [{ farbe: alsCss(GESCHOSS_FARBE.andere), text: 'anderes Geschoss' }] : []),
    ],
    zeilen: [],
  });
  if (p.zustand) return `${p.titel}: ${p.zustand}, kein Urteil. Die Legende unten nennt die Farben.`;
  const n = geschosse.filter((g) => g.zaehlt).length;
  return `${p.titel}: ${istErlaubt(p.ist ?? String(n), p.soll)}${p.urteil === 'verletzt' ? ', nicht eingehalten' : ''}. Die Legende unten nennt die Farben.`;
}

/** DAR.1: rooms by their share of Gewerbe (teilGewerbeanteil of the Prüfpaket). */
const GEWERBE_FARBE = { gewerbe: [0.23, 0.47, 0.85, 1] as RGBA, gemischt: [0.96, 0.62, 0.2, 1] as RGBA, wohnen: [0.2, 0.66, 0.38, 1] as RGBA };

/** DAR.1: Gewerbeanteil and Wohnanteil: the room view of the Ausnützungsziffer, each room coloured by its share of Gewerbe. */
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
  setzeVgLegende({ farben: [...zahl].map(([text, x]) => ({ farbe: alsCss(x.farbe), text: `${text}: ${x.n} ${x.n === 1 ? 'Raum' : 'Räume'}` })), zeilen: [] });
  return `${p.titel}: ${p.ist ?? ''}${p.soll ? ` / ${p.soll}` : ''}${p.urteil === 'verletzt' ? ', nicht eingehalten' : ''}. Ein Klick auf einen Raum zeigt sein Schild; die Legende nennt die Farben.`;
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
  return `${p.titel}: ${p.zustand}, kein Urteil. Gezeigt sind die Räume in Grau (hell: nicht anrechenbar). Zurücksetzen blendet wieder alles ein.`;
}

// ── The legend of the storeys and of the shares of Gewerbe, in the result window under the message. ──
type VgLegende = { farben: Array<{ farbe: string; text: string; /** KOR.4: hebt die Räume dieser Gruppe hervor (nochmals: alle) */ klick?: () => void }>; zeilen: Array<{ name: string; art: string; farbe: string; grund: string; hinweis?: string; klick?: () => void }> };
/** KOR.4: Zoom auf die Messlinie eines Raums (schon gehoben), ein zweiter Klick auf denselben Raum: wieder alle Linien. */
let raumGezoomt: string | null = null;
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
            ? <button type="button" key={f.text} className="flex items-center gap-1.5 underline decoration-dotted underline-offset-2 hover:decoration-solid" title="Diese Räume hervorheben (nochmals klicken: alle)" onClick={f.klick}><Farbfeld farbe={f.farbe} />{f.text}</button>
            : <span key={f.text} className="flex items-center gap-1.5"><Farbfeld farbe={f.farbe} />{f.text}</span>
        ))}
      </div>
      {l.zeilen.map((g, i) => (
        <div key={`${g.name}-${i}`} className="mt-1.5 flex gap-1.5 border-t pt-1">
          <Farbfeld farbe={g.farbe} />
          <div className="flex-1">
            <div>
              {g.klick ? <button type="button" className="font-medium underline decoration-dotted underline-offset-2 hover:decoration-solid" title="Auf den Raum zoomen (nochmals klicken: alle Räume)" onClick={g.klick}>{g.name}</button> : <span className="font-medium">{g.name}</span>} · {g.art}
              {g.hinweis && <span className="text-muted-foreground"> ({g.hinweis})</span>}
            </div>
            {g.grund && <div className="text-muted-foreground">{g.grund}</div>}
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
            ? <button type="button" key={st} className="flex items-center gap-1.5 underline decoration-dotted underline-offset-2 hover:decoration-solid" title="Diese Räume hervorheben (nochmals klicken: alle)" onClick={() => l.hervor!(st)}><Farbfeld farbe={alsCss(AZ_FARBE[st])} />{text}</button>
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
/**
 * DAR.9: the outline of a column of a body in the picture: the convex hull of its points (Andrew's monotone chain), all turned the
 * same way, so that nonzero fills the columns as one.
 */
const huelle = <P extends { x: number; y: number }>(punkte: (P | null)[]): P[] => {
  const p = (punkte.filter((q) => q !== null) as P[]).sort((a, b) => a.x - b.x || a.y - b.y);
  if (p.length < 3) return p;
  const kreuz = (o: P, a: P, b: P) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const unten: P[] = [], oben: P[] = [];
  for (const q of p) { while (unten.length >= 2 && kreuz(unten[unten.length - 2], unten[unten.length - 1], q) <= 0) unten.pop(); unten.push(q); }
  for (const q of [...p].reverse()) { while (oben.length >= 2 && kreuz(oben[oben.length - 2], oben[oben.length - 1], q) <= 0) oben.pop(); oben.push(q); }
  return [...unten.slice(0, -1), ...oben.slice(0, -1)];
};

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
  /** DAR.1: a Seite shown as place only. */
  gestrichelt?: boolean;
  /** DAR.9: a body: the rings filled as one (nonzero). */
  koerper?: true;
  /** KOR.4: über allem gezeichnet, ohne Verdeckung */
  obenauf?: true;
  /** KOR.4: die Ringe nur als Kanten, ohne Füllung */
  kante?: true;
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

function Masslinien3D() {
  const linien = useSyncExternalStore(abonniere, () => masslinien);
  const [bild, setBild] = useState<Bildlinie[]>([]);
  const [klammer, setKlammer] = useState<string>();
  useEffect(() => {
    if (linien.length === 0) { setBild([]); return; }
    let lauf = 0;
    let letzt = '';
    // DAR.3 (A3): what hides the lines (the building of the loaded models), and the pieces per line for the last eye
    const verdecker = verdeckerAus([...useViewerStore.getState().models.values()].flatMap((m) => m.geometryResult?.meshes ?? []));
    let blick = '';
    const teileJe = new Map<string, Stueck[]>();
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
        if (b !== blick) { blick = b; teileJe.clear(); }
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
          const sx = r.left + anker.x, sy = r.top + anker.y + (l.nurText ? 12 : 0);
          neu.push({
            key,
            x1: r.left + a.x, y1: r.top + a.y, x2: r.left + z.x, y2: r.top + z.y,
            text,
            farbe: l.farbe ?? (l.verletzt ? '#dc2626' : 'var(--color-primary)'),
            textFarbe: l.textFarbe ?? (l.farbe ? '#111827' : 'white'),
            ...(l.kante ? { kante: true as const } : {}),
            ...(l.klick ? { klick: l.klick } : {}),
            nurText: l.nurText,
            gestrichelt: l.gestrichelt,
            ...(l.koerper ? { koerper: true as const } : {}),
            // DAR.9: a body as the outlines of its columns
            ...(ringe.length > 0 ? { pfad: (l.koerper ? ringe.map(huelle) : ringe).map((ring) => `M${ring.map((q) => `${(r.left + q!.x).toFixed(1)} ${(r.top + q!.y).toFixed(1)}`).join('L')}Z`).join('') } : {}),
            ...(teile ? { teile } : {}),
            ...(stueck && stueck.every((s) => !s.sichtbar) ? { ganzVerdeckt: true } : {}),
            sx, sy, lx: sx, ly: sy,
          });
        }
        // A2: labels that cover one another are moved apart (the line stays). UI.1b: the labels are taken from `neu` itself, so the
        // place of label i always goes to line i (before, a second list had to stay in step with `neu`).
        // DAR.4: 4 px between two labels, so two stacked labels read as two
        entflechteBeschriftungen(neu, SCHILD_LUFT);
      }
      const sig = neu.map((n) => `${n.x1.toFixed(1)},${n.y1.toFixed(1)},${n.x2.toFixed(1)},${n.y2.toFixed(1)},${n.lx.toFixed(1)},${n.ly.toFixed(1)}${n.pfad ?? ''}${n.teile?.map((t) => `${t.x1.toFixed(1)}${t.sichtbar ? '+' : '-'}`).join('') ?? ''}`).join(';');
      if (sig !== letzt) { letzt = sig; setBild(neu); }
      lauf = requestAnimationFrame(schritt);
    };
    lauf = requestAnimationFrame(schritt);
    return () => cancelAnimationFrame(lauf);
  }, [linien]);
  if (bild.length === 0) return null;
  // DAR.5: the drawing itself is in masslinienSvg.tsx (tested there)
  return createPortal(<MasslinienSvg bild={bild} klammer={klammer} />, document.body);
}

/** Lichte Höhe (5.4): every room with its measured height against the minimum, the too low ones first. */
function RaumhoehenTabelle({ k }: { k: Extract<Kontrolle, { art: 'raumhoehen' }> }) {
  const zeilen = [...k.raeume].sort((a, b) => Number(a.ok) - Number(b.ok) || a.hoeheM - b.hoeheM);
  const m = (v: number) => `${v.toFixed(2).replace('.', ',')} m`;
  return (
    <table className="w-full text-[11px]">
      <thead>
        <tr className="border-b text-left text-muted-foreground">
          <th className="py-0.5 font-medium">Raum</th>
          <th className="py-0.5 text-right font-medium">Lichte Höhe</th>
          <th className="py-0.5 pl-3 font-medium">Mindestens {m(k.mindest)}</th>
        </tr>
      </thead>
      <tbody>
        {zeilen.map((r, i) => (
          <tr key={`${r.name}-${i}`} className="border-b border-border/50">
            <td className="py-0.5">{r.name}</td>
            <td className="py-0.5 text-right tabular-nums">{m(r.hoeheM)}</td>
            <td className="py-0.5 pl-3" style={{ color: r.ok ? FARBE.ok : FARBE.verletzt }}>{r.ok ? '✓ erfüllt' : '✗ zu niedrig'}</td>
          </tr>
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
 * viewpoint of a topic stands in the room (eye height 1.60 m, looking at its middle), the room selected and red; the first
 * topic carries a picture of the current view.
 */
async function raumhoehenBcf(p: IvhbPunkt, mindest: number, bild: string | null): Promise<string> {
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

  const project = createBCFProject({ name: 'Baurecht-Prüfung: lichte Höhe' });
  zuTief.forEach((r, i) => {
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
    const topic = createBCFTopic({
      title: `Lichte Höhe zu niedrig: ${r.name} (${m(r.hoeheM)} < ${m(mindest)})`,
      description: [
        `Raum: ${r.name} (GlobalId ${r.guid})`,
        `Gemessene lichte Höhe: ${m(r.hoeheM)}`,
        `Mindestens: ${m(mindest)} — fehlt ${m(mindest - r.hoeheM)}`,
        herkunft,
      ].join('\n'),
      author: 'IFC-Lite Baurecht-Prüfung',
      topicType: 'Issue',
      topicStatus: 'Open',
      labels: ['Baurecht', 'Lichte Höhe'],
    });
    if (kamera) {
      addViewpointToTopic(
        topic,
        createViewpoint({
          camera: kamera,
          snapshot: i === 0 && bild ? bild : undefined,
          selectedGuids: [r.guid],
          coloredGuids: [{ color: 'FFFF0000', guids: [r.guid] }],
        }),
      );
    }
    addTopicToProject(project, topic);
  });
  const blob = await writeBCF(project);
  downloadBlob(blob, `${sanitizeFilename('Lichte-Hoehe-zu-niedrig')}.bcfzip`);
  return `BCF mit ${zuTief.length} ${zuTief.length === 1 ? 'Thema' : 'Themen'} heruntergeladen (ein Thema je zu niedrigem Raum, Ansicht im Raum).`;
}

/** The button of 5.4: exports the rooms below the minimum as BCF. */
function RaumhoehenBcfKnopf({ p, mindest }: { p: IvhbPunkt; mindest: number }) {
  const { captureSnapshot } = useBCF();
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
            setMeldung(await raumhoehenBcf(p, mindest, await captureSnapshot()));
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

function KontrolleAnsicht({ k }: { k: Kontrolle }) {
  if (k.art === 'raumhoehen') return <RaumhoehenTabelle k={k} />;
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

/** Shows a point in 3D on selection; one point at a time (zeigeMasslinie takes the one before away). */
async function waehle(p: IvhbPunkt, ziel: HTMLElement): Promise<void> {
  const key = punktKey(p);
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
  const naeher = hs.filter((h) => /Näherbaurecht \(§ 270 Abs\. 3 PBG\)/.test(h.text));
  const vor = hs.filter((h) => /Vorspringender Gebäudeteil/.test(h.text));
  const rest = hs.filter((h) => !naeher.includes(h) && !vor.includes(h));
  if (naeher.length) {
    const orte = naeher.map((h) => { const m = h.text.match(/Grenzabstand( über die Gebäudeecke)? ([\d.,]+) m \(min ([\d.,]+) m\)/); return m ? `${m[1] ? 'Ecke ' : ''}${m[2]} m (min ${m[3]} m)` : undefined; });
    aus.push(orte.every(Boolean)
      ? { text: `Näherbaurecht (§ 270 Abs. 3 PBG) möglich, genauer prüfen: ${orte.join(', ')}.`, guids: [...new Set(naeher.flatMap((h) => h.guids))] }
      : { text: naeher[0]!.text, guids: naeher[0]!.guids, ...(naeher[0]!.seite ? { seite: naeher[0]!.seite } : {}) });
  }
  if (vor.length) {
    const orte = vor.map((h) => { const m = h.text.match(/^Seite (\d+): .*?: ([\d.,]+) m breit/); return m ? `Seite ${m[1]} (${m[2]} m breit)` : undefined; }).filter(Boolean);
    aus.push({ text: `Vorspringende Gebäudeteile zählen ganz zum Gebäude (§ 6c Abs. 1 ABV), mehr als die Hälfte der Fassade: ${orte.join(', ')}. Klick: orange = zählt mit.`, guids: [...new Set(vor.flatMap((h) => h.guids))], vorsprung: true, seiten: vor.flatMap((h) => (h.seite ? [h.seite] : [])) });
  }
  const gruppen = new Map<string, NonNullable<IvhbPunkt['hinweise']>[number][]>();
  for (const h of rest) gruppen.set(h.text.replace(/^Seite \d+: /, ''), [...(gruppen.get(h.text.replace(/^Seite \d+: /, '')) ?? []), h]);
  for (const [k, g] of gruppen) {
    if (g.length === 1) { aus.push(g[0]!); continue; }
    const seiten = g.map((h) => h.text.match(/^Seite (\d+): /)?.[1]).filter(Boolean);
    aus.push({ text: seiten.length === g.length ? `${k} (Seite ${seiten.join(', ')})` : k, guids: [...new Set(g.flatMap((h) => h.guids))] });
  }
  return aus;
}

/** UI.4: die mitzählenden vorspringenden Teile im 3D, orange (Elemente des Prüfpakets: ivhba:vorsprungElement); nicht mitzählende kennt das Paket nicht, sie bleiben ungefärbt. */
let vorspruengeGezeigt = false;
function zeigeVorspruenge(zaehlen: readonly string[], seiten: readonly string[]): void {
  const war = vorspruengeGezeigt;
  zuruecksetzen();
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

/** UI.4: Fundstelle und Rechtsgrundlage nennen dieselbe Stelle (ohne Satzzeichen und Leerraum verglichen): nur eine Zeile. */
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9äöüß]/g, '');
function gleicheFundstelle(p: IvhbPunkt): boolean {
  if (!p.fundstellen || !p.rechtsgrundlagen) return false;
  const rg = p.rechtsgrundlagen.flatMap((r) => (r.art === 'stelle' ? [r.label] : []));
  return rg.length > 0 && p.rechtsgrundlagen.every((r) => r.art === 'stelle') && norm(rg.join('')) === norm(p.fundstellen.join(''));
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
    const alt = useViewerStore.getState().models.size;
    const ab = useViewerStore.subscribe((s) => { if (s.models.size !== alt) { zuruecksetzen(); useGewaehlt.setState({ key: null, meldung: null }); } });
    return () => { ab(); zuruecksetzen(); useGewaehlt.setState({ key: null, meldung: null }); };
  }, []);
  return (
    <button type="button" onClick={() => { zuruecksetzen(); useGewaehlt.setState({ key: null, meldung: null }); }}
      className="flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs hover:bg-muted" data-testid="baurecht-zuruecksetzen"
      title="3D-Ansicht zurücksetzen: Messlinien, Farben und Auswahl entfernen">
      <RotateCcw className="h-3.5 w-3.5" />
      Zurücksetzen
    </button>
  );
}

/** UI.1 (David 11.12.): a storey count against its limit, which is a maximum. */
const istErlaubt = (ist: string, soll?: string) => `Ist ${ist}${soll ? `, ${/^(min|max) /.test(soll) ? soll : `max ${soll}`}` : ''}`;

function Punkt({ p }: { p: IvhbPunkt }) {
  const [offen, setOffen] = useState(false);
  const gewaehlt = useGewaehlt((z) => z.key === punktKey(p));
  const meldung = useGewaehlt((z) => (z.key === punktKey(p) ? z.meldung : null));
  const hatKontrolle = behaltenIn2D(p);
  return (
    <div className="border-t first:border-t-0">
      <div
        role="button"
        tabIndex={0}
        aria-pressed={gewaehlt}
        data-testid="punkt-zeile"
        title="Anklicken: im 3D zeigen"
        onClick={(e) => { if (!(e.target as HTMLElement).closest('a, button')) void waehle(p, e.currentTarget); }}
        onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); void waehle(p, e.currentTarget); } }}
        className={`flex cursor-pointer items-start gap-2 px-2 py-1.5 hover:bg-muted/40 ${gewaehlt ? 'bg-primary/10' : ''}`}
      >
        <Urteilspunkt urteil={p.urteil} />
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
              </span>
            )}
          </div>
          {p.fundstellen && !gleicheFundstelle(p) && (
            <p className="mt-0.5 text-[11px]" data-testid="punkt-fundstelle" title="Fundstelle des Grundwerts, wie sie das Prüfpaket nennt (ivhb:fundstelle); Zuschläge sind darin nicht genannt. Der Text kann auch eine Annahme oder einen Entscheid nennen.">
              <span className="text-muted-foreground">Fundstelle (Grundwert): </span>
              <span className="font-medium">{p.fundstellen.join('; ')}</span>
            </p>
          )}
          {p.rechtsgrundlagen && (
            <p className="mt-0.5 text-[11px]" data-testid="punkt-rechtsgrundlage" title="Rechtsgrundlage des Grundwerts (ivhb:rechtsgrundlage): Gesetzesstelle mit Link auf die amtliche Quelle, oder eine Begründung, wenn der Wert eine Annahme oder ein Entscheid ist. Zuschläge sind darin nicht genannt.">
              <span className="text-muted-foreground">{gleicheFundstelle(p) ? 'Fundstelle (Grundwert): ' : 'Rechtsgrundlage (Grundwert): '}</span>
              <RechtsgrundlageText rg={p.rechtsgrundlagen} />
            </p>
          )}
          {p.text && <p className="mt-0.5 text-[11px] text-muted-foreground">{seitenZeilenFolgen(p) ? textOhneWiederholung(p.nr, p.text) : p.text}</p>}
          {/* KOR.4 (David 11.12.): je Seite eine Zeile, ein Klick zeigt ihre Messlinie */}
          {p.masslinie && ((p.messlinien?.filter((l) => /:seite:\d+$/.test(l.fokus) && !l.zustand).length ?? 0) > 1 || p.grenzAbstandGross) && (
            <ul className="mt-0.5 space-y-0.5 text-[11px]" data-testid="punkt-seiten">
              {p.grenzAbstandGross && (() => {
                const g = p.grenzAbstandGross, l = g.seite ? p.messlinien?.find((x) => x.fokus.endsWith(g.seite!) && !x.zustand) : undefined;
                return (
                  <li key="gross">
                    <span className="font-medium">Grosser Grenzabstand{g.seite ? ` (Hauptwohnseite ${fokusName(g.seite)})` : ''}: </span>
                    {l ? (
                      <button type="button" className="text-left underline decoration-dotted underline-offset-2 hover:decoration-solid" style={{ color: l.ok ? FARBE.ok : FARBE.verletzt }}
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
                  <button type="button" className="text-left underline decoration-dotted underline-offset-2 hover:decoration-solid" style={{ color: l.ok ? FARBE.ok : FARBE.verletzt }}
                    title="Messlinie dieser Seite im 3D zeigen (nochmals klicken: aufheben)" onClick={() => void zeigeSeite(p, l.fokus.match(/(\d+:seite:\d+)$/)![1], [])}>
                    {l.ecke ? 'Ecke ' : ''}{fokusName(l.fokus)}: {l.laenge.toFixed(2).replace('.', ',')} m{l.soll !== undefined ? ` (${l.op === 'max' ? 'max' : 'min'} ${l.soll.toFixed(2).replace('.', ',')} m${l.zusammen ? ` = ${l.zusammen}` : ''})` : ''}{l.ok ? '' : ', nicht eingehalten'}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {p.hinweise && p.hinweise.length > 0 && (
            <ul className="mt-0.5 space-y-0.5 text-[11px] text-blue-700 dark:text-blue-300" data-testid="punkt-hinweise">
              {buendeln(p.hinweise).map((h) => h.vorsprung ? (
                <li key={h.text}>
                  <button type="button" className="text-left underline decoration-dotted underline-offset-2 hover:decoration-solid" title="Alle vorspringenden Teile im 3D zeigen (nochmals klicken: aufheben)"
                    onClick={() => zeigeVorspruenge(h.guids, h.seiten ?? [])}>Hinweis: {h.text}</button>
                </li>
              ) : h.seite && p.masslinie && p.messlinien?.some((l) => l.fokus.endsWith(h.seite!)) ? (
                <li key={h.text}>
                  <button type="button" className="text-left underline decoration-dotted underline-offset-2 hover:decoration-solid" title="Messlinie dieser Seite im 3D zeigen (nochmals klicken: aufheben)"
                    onClick={() => void zeigeSeite(p, h.seite!, h.guids)}>Hinweis: {h.text}</button><SoModellieren hinweis={h.text} />
                </li>
              ) : h.guids.length === 0 ? <li key={h.text}>Hinweis: {h.text}<SoModellieren hinweis={h.text} /></li> : (
                <li key={h.text}>
                  <button type="button" className="text-left underline decoration-dotted underline-offset-2 hover:decoration-solid" title="Im 3D hervorheben (nochmals klicken: aufheben)"
                    onClick={() => zeigeHinweisElemente(h.guids)}>Hinweis: {h.text}</button><SoModellieren hinweis={h.text} />
                </li>
              ))}
            </ul>
          )}
          {p.kontrolle?.art === 'ziffer' && <ZifferWerte k={p.kontrolle} />}
          {p.kniestock?.messlinien?.[0] && (
            <button type="button" className="mt-0.5 block text-left text-[11px] text-primary underline decoration-dotted underline-offset-2 hover:decoration-solid" title="Messlinie des Kniestocks im 3D zeigen"
              onClick={(e) => { e.stopPropagation(); void waehle(p.kniestock!, e.currentTarget); }}>
              Kniestock {p.kniestock.messlinien[0].laenge.toFixed(2).replace('.', ',')} m (im 3D zeigen)
            </button>
          )}
          {p.soll && (
            <p className="mt-0.5 text-[11px]">
              {!p.ist && <span className="font-medium">Grenzwert {/^(min|max) /.test(p.soll) ? p.soll : `= ${p.soll}`} · </span>}
              <span className="text-muted-foreground">Herkunft: {p.herkunft?.text ?? 'von der Prüfung nicht angegeben'}</span>
              {p.herkunft?.links.map((l) => (
                <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" className="ml-2 inline-flex items-center gap-0.5 text-primary underline-offset-2 hover:underline">
                  <ExternalLink className="h-3 w-3" />
                  {l.titel}
                </a>
              ))}
            </p>
          )}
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
          <KontrolleAnsicht k={p.kontrolle} />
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

function Kapitel({ kapitel, offenStart }: { kapitel: IvhbKapitel; offenStart: boolean }) {
  const [offen, setOffen] = useState(offenStart);
  const [ngOffen, setNgOffen] = useState(false);
  const Pfeil = offen ? ChevronDown : ChevronRight;
  // KOR.4 (David 11.12.): unter «Weitere Prüfgrössen» steht, was geprüft wird; was die Zone nicht regelt, ist eingeklappt
  const ng = (p: IvhbPunkt) => kapitel.nr === '9' && p.urteil === 'offen' && (p.zustand ?? '').startsWith('nicht geregelt');
  const sichtbar = kapitel.punkte.filter((p) => !ng(p)), ngPunkte = kapitel.punkte.filter(ng);
  return (
    <div className="rounded-md border">
      <button type="button" aria-expanded={offen} onClick={() => setOffen(!offen)} className="flex w-full items-center gap-2 px-2 py-1.5 text-left hover:bg-muted/40">
        <Pfeil className="h-3.5 w-3.5 shrink-0" />
        <Urteilspunkt urteil={kapitel.urteil} />
        <span className="text-xs font-semibold">
          {kapitel.titel}
        </span>
        <span className="ml-auto text-[11px] text-muted-foreground">{kapitel.punkte.length} Punkte</span>
      </button>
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
      const t = pruefungZuHinweis(h.text, titel);
      const p = t === undefined ? undefined : punkte.find((x) => x.titel === t);
      if (!p) continue;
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
        if (a?.ruecksprung !== undefined) {
          const soll = a.hoeheBisDach !== undefined && l.darstellung?.attikaAnteil !== undefined ? a.hoeheBisDach * l.darstellung.attikaAnteil : undefined;
          z.push(`Rücksprung ${m2(a.ruecksprung)} m${soll !== undefined ? ` (min ${m2(soll)} m)` : ''}${soll !== undefined && a.ruecksprung < soll ? ' – nicht erfüllt' : ''}`);
        } else z.push('Rücksprung: nicht im Prüfpaket');
        if (a?.flachdach !== undefined) z.push(`Flachdach darunter: ${a.flachdach ? 'ja' : 'nein'}`);
        text += ` ${z.join(' · ')}.`;
      }
      const seite = h.fokus.match(/(\d+:seite:\d+)$/)?.[1];
      // KOR.4: bei Vorsprung-Hinweisen die Elemente der Vorsprünge dieser Seite (abl:vorsprungElement), sonst die im Text genannten
      const vorsprung = seite && /vorsprung|vorsprünge|vorspringend/i.test(h.text) ? Object.entries(l.darstellung?.vorsprung ?? {}).find(([k]) => k.endsWith(seite))?.[1] : undefined;
      const guids = [...new Set(vorsprung ?? [...h.text.matchAll(/urn:ifc:([0-9A-Za-z_$]{22})/g)].map((m) => m[1]))];
      if (!(p.hinweise ??= []).some((x) => x.text === text)) p.hinweise.push({ text, guids: attGuid ? [attGuid] : guids, ...(seite ? { seite } : {}) });
    }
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
    // David 15.12.: liegt keine Baulinie / Abstandslinie an der eigenen Parzelle, ist die Prüfung «nicht relevant» (nur Anzeige, das Urteil bleibt im Prüfpaket)
    const ring = l.parzelle as Array<[number, number]> | undefined;
    if (ring?.length) {
      for (const c of kapitel) c.punkte = c.punkte.map((p) => {
        if (!/baulinie|waldabstand|gewässerabstand|gewässerraum|strassenabstand/i.test(p.titel)) return p;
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
  return (
    <div className="space-y-1.5">
      <p className="text-[11px] text-muted-foreground">
        Gegliedert wie die IVHB (Anhang 1, Begriffe und Messweisen); was die IVHB-Kapitel nicht fassen, steht unter «Weitere Prüfgrössen». Kapitel mit einer Verletzung sind offen. Ein Klick auf eine Prüfung zeigt sie im 3D.
      </p>
      {kapitel.map((c) => (
        <Kapitel key={c.nr} kapitel={c} offenStart={c.urteil === 'verletzt'} />
      ))}
      <Masslinien3D />
    </div>
  );
}

/**
 * Two buttons for the head of the result window: the feedback «Ergebnis nach IVHB» as an HTML page or as a PDF to pass on
 * (`lib/ivhb/rueckmeldungExport.ts`).
 */
export function RueckmeldungExportKnoepfe({ adresse, zone }: { adresse: string; zone?: string }) {
  const kapitel = useIvhbKapitel();
  const [laeuft, setLaeuft] = useState(false);
  if (kapitel.length === 0) return null;
  const kopf = () => ({
    adresse,
    zone,
    erstellt: new Date().toLocaleString('de-CH', { dateStyle: 'medium', timeStyle: 'short' }),
    ...((d) => (d ? { lageplan: lageplanAlsSvg(d) } : {}))(lageDaten(kapitel, useKernLauf.getState().lauf)),
  });
  const name = sanitizeFilename(`Baurecht-Rueckmeldung ${adresse}`.slice(0, 80));
  const knopf = 'flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs hover:bg-muted disabled:opacity-50';
  return (
    <>
      <button
        type="button"
        className={knopf}
        title="Rückmeldung als HTML-Seite speichern"
        onClick={() => downloadBlob(new Blob([rueckmeldungAlsHtml(kapitel, kopf())], { type: 'text/html;charset=utf-8' }), `${name}.html`)}
      >
        <Download className="h-3.5 w-3.5" />
        HTML
      </button>
      <button
        type="button"
        className={knopf}
        title="Rückmeldung als PDF speichern"
        disabled={laeuft}
        onClick={async () => {
          setLaeuft(true);
          try {
            downloadBlob(await rueckmeldungAlsPdf(kapitel, kopf()), `${name}.pdf`);
          } finally {
            setLaeuft(false);
          }
        }}
      >
        <Download className="h-3.5 w-3.5" />
        PDF
      </button>
    </>
  );
}
