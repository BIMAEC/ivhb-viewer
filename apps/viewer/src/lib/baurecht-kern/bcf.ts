/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * ALT.1/D42: the BCF report of the Baurecht panel from the Prüfpaket of the Kern (before: built by the viewer's own check in
 * useBaurechtCheck). One topic: title from the violated Prüfgrössen, description with every Urteil (Ist, Grenze, verletzt) and
 * the Soll; one viewpoint with the camera of the viewer, the violated elements red and the fulfilled green (elementUrteile:
 * a Seite counts for its building, the worst verdict wins). Measures and judges nothing.
 */

import { massName } from '../ivhb/massNamen';
import { ohneNummern } from '../pruefergebnis/klartext';
import { addTopicToProject, addViewpointToTopic, createBCFProject, createBCFTopic, createViewpoint, writeBCF, type BCFProject, type ViewerCameraState } from '@ifc-lite/bcf';
import { elementUrteile, ortText, rechtsgrundlagenAus, ohneFundstelle, type Pruefergebnis, type PaketFokus, type PaketRechtsgrundlage } from '@/lib/pruefergebnis/pruefergebnis';

const ROT = 'FFFF0000';
const GRUEN = 'FF00FF00';

export interface BcfKopf {
  /** e.g. «Parzelle 4042 (CH…), Zone W2/30» */
  parzelle?: string;
  variante: string;
  /** where the limits come from, e.g. «Zonendatei Bassersdorf W2L 1.5» */
  quelle: string;
}

/** Title and description of the topic (pure; tested). */
export function bcfText(p: Pruefergebnis, kopf: BcfKopf): { titel: string; beschreibung: string } {
  const verletzt = p.urteile.filter((u) => u.verletzt);
  const masse = [...new Set(verletzt.map((u) => u.mass))];
  const titel = masse.length > 0 ? `Baurecht-Prüfung: ${masse.map(massName).join(', ')} verletzt` : 'Baurecht-Prüfung: keine Verletzung';
  const zeile = (u: Pruefergebnis['urteile'][number]) =>
    ohneNummern(`- ${massName(u.mass)} · ${ortText(p, u.fokus)}: ${u.ist ?? '–'}${u.grenze !== undefined ? ` (Grenze ${u.grenze})` : ''}${u.verletzt ? ' — verletzt' : ''}`);
  const beschreibung = [
    kopf.parzelle ? `Parzelle: ${kopf.parzelle}` : null,
    `Variante ${kopf.variante}, Soll: ${kopf.quelle}`,
    `Modell: ${p.kopf.modell}`,
    '',
    `${p.urteile.length} Urteile, ${verletzt.length} verletzt; nicht prüfbar ${p.r3.length}.`,
    ...(verletzt.length > 0 ? ['', 'Verletzt:', ...verletzt.map(zeile)] : []),
    '',
    'Alle Urteile des Prüfpakets:',
    ...p.urteile.map(zeile),
  ].filter((l): l is string => l !== null).join('\n');
  return { titel, beschreibung };
}

/** The BCF project (pure apart from the UUIDs); `camera` and `snapshot` from the viewer (useBCF). */
export function bcfProjekt(p: Pruefergebnis, kopf: BcfKopf, camera: ViewerCameraState, snapshot?: string): BCFProject {
  const { titel, beschreibung } = bcfText(p, kopf);
  const urteile = elementUrteile(p);
  const rot = [...urteile].filter(([, u]) => u === 'verletzt').map(([g]) => g);
  const gruen = [...urteile].filter(([, u]) => u === 'erfüllt').map(([g]) => g);
  const project = createBCFProject({ name: 'Baurecht-Prüfung' });
  const topic = createBCFTopic({ title: titel, description: beschreibung, author: 'IFC-Lite Baurecht-Prüfung (Prüfkern)', topicType: 'Issue', topicStatus: 'Open' });
  addTopicToProject(project, topic);
  addViewpointToTopic(topic, createViewpoint({
    camera, snapshot,
    selectedGuids: rot.length > 0 ? rot : undefined,
    coloredGuids: [{ color: ROT, guids: rot }, { color: GRUEN, guids: gruen }],
  }));
  return project;
}

export function bcfAusPaket(p: Pruefergebnis, kopf: BcfKopf, camera: ViewerCameraState, snapshot?: string): Promise<Blob> {
  return writeBCF(bcfProjekt(p, kopf, camera, snapshot));
}

// ---------------------------------------------------------------------------------------------------------------------
// BCF.1: one topic per violated Urteil (several views), one per «nicht prüfbar» (Request), one per Hinweis (Remark).

export type BcfArt = 'uebersicht' | 'verletzung' | 'nichtPruefbar' | 'hinweis';

/** One planned topic: pure data, no UUIDs, so it can be tested; the project is built from it. */
export interface BcfThema {
  art: BcfArt;
  titel: string;
  beschreibung: string;
  typ: 'Issue' | 'Request' | 'Remark';
  status: 'Open';
  labels: string[];
  /** The affected building parts (IFC GlobalIds): selected and red in the views. */
  guids: string[];
}

/** Extent of building parts in render space (Y up), as the viewer's meshes give it. */
export interface BcfBox { x0: number; x1: number; lo: number; hi: number; z0: number; z1: number }

const AUTOR = 'IFC-Lite Baurecht-Prüfung (Prüfkern)';

/** Name of a building part from the viewer, or undefined (then: short GlobalId). */
export type BauteilName = (guid: string) => string | undefined;

const ortBcf = (p: Pruefergebnis, fokus: string, name?: BauteilName): string => {
  const f: PaketFokus | undefined = p.fokus[fokus];
  if (f?.art === 'seite') return `Fassade ${f.nr}, Baukörper ${f.baukoerper}`;
  if (f?.art === 'element') return name?.(f.guid) ?? `Bauteil ${f.guid.slice(0, 8)}`;
  return ortText(p, fokus);
};

/** The GlobalId a focus stands for: the element itself, or the building of a side. */
const guidVonFokus = (p: Pruefergebnis, fokus: string): string | undefined => {
  const f = p.fokus[fokus];
  return f?.art === 'element' ? f.guid : f?.art === 'seite' ? f.gebaeude : undefined;
};

/** «Label: Link» per Gesetzesstelle, the reason as text (the same entries as the panel shows next to the Urteil). */
export function rechtsgrundlageZeilen(rg: readonly PaketRechtsgrundlage[] | undefined, fundstelle?: string): string[] {
  return ohneFundstelle(rechtsgrundlagenAus(rg), [fundstelle]).map((r) => (r.art === 'stelle' ? `${r.label}${r.link ? `: ${r.link}` : ''}${r.stand ? ` (Stand ${r.stand})` : ''}` : `Begründung: ${r.text}`));
}

const kopfZeilen = (p: Pruefergebnis, kopf: BcfKopf): string[] => [
  kopf.parzelle ? `Parzelle: ${kopf.parzelle}` : '',
  `Variante ${kopf.variante}, Soll: ${kopf.quelle}`,
  `Modell: ${p.kopf.modell}`,
].filter((l) => l !== '');

/** All topics of the BCF in their order: Übersicht, then each violation, each «nicht prüfbar», each Hinweis (pure; tested). */
export function bcfThemen(p: Pruefergebnis, kopf: BcfKopf, mitUebersicht = true, name?: BauteilName): BcfThema[] {
  const themen: BcfThema[] = [];
  if (mitUebersicht) {
    const t = bcfText(p, kopf);
    themen.push({ art: 'uebersicht', titel: t.titel, beschreibung: t.beschreibung, typ: 'Remark', status: 'Open', labels: ['Baurecht', 'Übersicht'], guids: [] });
  }
  // as in the panel: whole numbers as they are, others to two decimals
  const zahl = (t?: string) => { if (t === undefined || t === '') return '–'; const n = Number(t); return !Number.isFinite(n) ? t : Number.isInteger(n) ? String(n) : n.toFixed(2); };
  for (const u of p.urteile.filter((x) => x.verletzt)) {
    const ort = ortBcf(p, u.fokus, name);
    const guid = guidVonFokus(p, u.fokus);
    const rg = rechtsgrundlageZeilen(u.rechtsgrundlage, u.fundstelle);
    themen.push({
      art: 'verletzung',
      titel: `${massName(u.mass)} ${ort}: Ist ${zahl(u.ist)}, Grenze ${zahl(u.grenze)} – verletzt`,
      beschreibung: [
        `${massName(u.mass)} · ${ort}`,
        `Ist ${zahl(u.ist)}, Grenze ${zahl(u.grenze)}: verletzt.`,
        u.fundstelle ? `Fundstelle: ${u.fundstelle}` : '',
        ...(rg.length > 0 ? ['Rechtsgrundlage:', ...rg.map((z) => `- ${z}`)] : []),
        guid ? `Betroffenes Bauteil (GlobalId): ${guid}` : '',
        '',
        ...kopfZeilen(p, kopf),
      ].filter((l, i, a) => l !== '' || (i > 0 && a[i - 1] !== '')).join('\n'),
      typ: 'Issue', status: 'Open', labels: ['Baurecht', massName(u.mass)], guids: guid ? [guid] : [],
    });
  }
  for (const r of p.r3) {
    const ort = ortBcf(p, r.fokus, name);
    const guid = guidVonFokus(p, r.fokus);
    themen.push({
      art: 'nichtPruefbar',
      titel: `Nicht prüfbar ${ort}: ${ohneNummern(r.grund)}`,
      beschreibung: [`Nicht prüfbar · ${ort}`, `Grund: ${ohneNummern(r.grund)}`, guid ? `Betroffenes Bauteil (GlobalId): ${guid}` : '', '', ...kopfZeilen(p, kopf)].join('\n'),
      typ: 'Request', status: 'Open', labels: ['Baurecht', 'Nicht prüfbar'], guids: guid ? [guid] : [],
    });
  }
  // one Remark per kind of Hinweis (the text with its numbers taken out), the places as a list
  const arten = new Map<string, typeof p.hinweise>();
  for (const h of p.hinweise) { const k = ohneNummern(h.text).replace(/[\d.,]+/g, '#'); arten.set(k, [...(arten.get(k) ?? []), h]); }
  for (const hs of arten.values()) {
    const guids = [...new Set(hs.flatMap((h) => { const g = guidVonFokus(p, h.fokus); return g ? [g] : []; }))];
    const zeilen = hs.map((h) => `- ${ortBcf(p, h.fokus, name)}: ${ohneNummern(h.text)}`);
    themen.push({
      art: 'hinweis',
      titel: (hs.length === 1 ? `Hinweis ${ortBcf(p, hs[0].fokus, name)}: ${ohneNummern(hs[0].text)}` : `Hinweis (${hs.length} Orte): ${ohneNummern(hs[0].text)}`).slice(0, 120),
      beschreibung: [hs.length === 1 ? 'Hinweis' : `Hinweis an ${hs.length} Orten:`, ...zeilen, '', ...kopfZeilen(p, kopf)].join('\n'),
      typ: 'Remark', status: 'Open', labels: ['Baurecht', 'Hinweis'], guids,
    });
  }
  return themen;
}

/** Camera looking at a box from the south-east above, as far away as the whole box fits (pure; Y up). */
export function kameraAufBox(b: BcfBox, fov: number): ViewerCameraState {
  const cx = (b.x0 + b.x1) / 2, cy = (b.lo + b.hi) / 2, cz = (b.z0 + b.z1) / 2;
  const radius = Math.max(2, Math.hypot(b.x1 - b.x0, b.hi - b.lo, b.z1 - b.z0) / 2);
  const abstand = (radius / Math.sin(Math.max(0.2, fov) / 2)) * 2; // twice the fitting distance: the part with its surroundings
  const richtung = { x: 0.6, y: 0.5, z: 0.62 };
  const n = Math.hypot(richtung.x, richtung.y, richtung.z);
  return {
    position: { x: cx + (richtung.x / n) * abstand, y: cy + (richtung.y / n) * abstand, z: cz + (richtung.z / n) * abstand },
    target: { x: cx, y: cy, z: cz },
    up: { x: 0, y: 1, z: 0 },
    fov, isOrthographic: false,
  };
}

const vereinige = (boxen: BcfBox[]): BcfBox | undefined =>
  boxen.length === 0 ? undefined : boxen.reduce((a, b) => ({ x0: Math.min(a.x0, b.x0), x1: Math.max(a.x1, b.x1), lo: Math.min(a.lo, b.lo), hi: Math.max(a.hi, b.hi), z0: Math.min(a.z0, b.z0), z1: Math.max(a.z1, b.z1) }));

/**
 * The BCF with one topic per case (BCF.1). Views per topic: «Übersicht» (the camera of the viewer, the affected parts selected
 * and red, the other violated ones red as context) and, when the extent of the parts is known (`boxVon`), «Auf die Bauteile»
 * (camera from their box). The overview topic keeps the whole result as before.
 */
export function bcfProjektJeFall(
  p: Pruefergebnis, kopf: BcfKopf, camera: ViewerCameraState, snapshot?: string, boxVon?: (guid: string) => BcfBox | undefined,
  mitUebersicht = true, name?: BauteilName,
): BCFProject {
  const project = createBCFProject({ name: 'Baurecht-Prüfung' });
  const urteile = elementUrteile(p);
  const alleRot = [...urteile].filter(([, u]) => u === 'verletzt').map(([g]) => g);
  const alleGruen = [...urteile].filter(([, u]) => u === 'erfüllt').map(([g]) => g);
  for (const t of bcfThemen(p, kopf, mitUebersicht, name)) {
    const topic = createBCFTopic({ title: t.titel, description: t.beschreibung, author: AUTOR, topicType: t.typ, topicStatus: t.status, labels: t.labels });
    if (t.art === 'uebersicht') {
      addViewpointToTopic(topic, createViewpoint({
        camera, snapshot,
        selectedGuids: alleRot.length > 0 ? alleRot : undefined,
        coloredGuids: [{ color: ROT, guids: alleRot }, { color: GRUEN, guids: alleGruen }],
      }));
    } else {
      const farbe = t.art === 'verletzung' ? ROT : 'FFFFA500';
      const kontext = t.art === 'verletzung' ? alleRot.filter((g) => !t.guids.includes(g)) : [];
      const farben = [{ color: farbe, guids: t.guids }, ...(kontext.length > 0 ? [{ color: 'FFFF9999', guids: kontext }] : [])];
      // (a) overview: the camera of the viewer, the parts of this case selected
      addViewpointToTopic(topic, createViewpoint({ camera, selectedGuids: t.guids.length > 0 ? t.guids : undefined, coloredGuids: farben }));
      // (b) on the parts, when their extent is known
      const box = boxVon ? vereinige(t.guids.flatMap((g) => { const b = boxVon(g); return b ? [b] : []; })) : undefined;
      if (box && Number.isFinite(box.x0)) {
        addViewpointToTopic(topic, createViewpoint({ camera: kameraAufBox(box, camera.fov ?? Math.PI / 4), selectedGuids: t.guids, coloredGuids: farben }));
      }
    }
    addTopicToProject(project, topic);
  }
  return project;
}

export function bcfAusPaketJeFall(
  p: Pruefergebnis, kopf: BcfKopf, camera: ViewerCameraState, snapshot?: string, boxVon?: (guid: string) => BcfBox | undefined, name?: BauteilName,
): Promise<Blob> {
  return writeBCF(bcfProjektJeFall(p, kopf, camera, snapshot, boxVon, true, name));
}
