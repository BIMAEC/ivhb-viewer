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
import { addCommentToTopic, addTopicToProject, addViewpointToTopic, createBCFComment, createBCFProject, createBCFTopic, createViewpoint, writeBCF, type BCFProject, type ViewerCameraState } from '@ifc-lite/bcf';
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

const AUTOR = 'ivhb-check.ch';

/** «Grenzabstand (m)» → «Grenzabstand»: the unit belongs to the table, not to a title. */
const kurzMass = (mass: string): string => massName(mass).replace(/ \([^)]*\)$/, '');

/** One compact line with where the check ran: parcel, variant, zone file, model; nothing twice, no GUID of a part. */
export function kontextZeile(p: Pruefergebnis, kopf: BcfKopf): string {
  const parzelle = kopf.parzelle ? (/^Parzelle\b/.test(kopf.parzelle) ? kopf.parzelle : `Parzelle ${kopf.parzelle}`) : '';
  return ['Geprüft für', [parzelle, `Variante ${kopf.variante}`, kopf.quelle, `Modell ${p.kopf.modell}`].filter((x) => x !== '').join(' · ')].join(': ');
}

/** Title and description of the overview topic (pure; tested); `alle` goes in a comment so the description stays short. */
export function bcfText(p: Pruefergebnis, kopf: BcfKopf): { titel: string; beschreibung: string; alle: string } {
  const verletzt = p.urteile.filter((u) => u.verletzt);
  const masse = [...new Set(verletzt.map((u) => u.mass))];
  const titel = masse.length > 0 ? `Baurechtsvorprüfung: ${masse.map(kurzMass).join(', ')} verletzt` : 'Baurechtsvorprüfung: keine Verletzung';
  const zeile = (u: Pruefergebnis['urteile'][number]) =>
    ohneNummern(`- ${massName(u.mass)} · ${ortText(p, u.fokus)}: ${u.ist ?? '–'}${u.grenze !== undefined ? ` (Grenze ${u.grenze})` : ''}${u.verletzt ? ' – verletzt' : ''}`);
  const beschreibung = [
    `${p.urteile.length} ${p.urteile.length === 1 ? 'Urteil' : 'Urteile'}, davon ${verletzt.length} verletzt; nicht prüfbar: ${p.r3.length}.`,
    ...(verletzt.length > 0 ? ['', 'Verletzt:', ...verletzt.map(zeile)] : []),
    '',
    kontextZeile(p, kopf),
  ].join('\n');
  return { titel, beschreibung, alle: ['Alle Urteile:', ...p.urteile.map(zeile)].join('\n') };
}

/** The BCF project (pure apart from the UUIDs); `camera` and `snapshot` from the viewer (useBCF). */
export function bcfProjekt(p: Pruefergebnis, kopf: BcfKopf, camera: ViewerCameraState, snapshot?: string): BCFProject {
  const { titel, beschreibung, alle } = bcfText(p, kopf);
  const urteile = elementUrteile(p);
  const rot = [...urteile].filter(([, u]) => u === 'verletzt').map(([g]) => g);
  const gruen = [...urteile].filter(([, u]) => u === 'erfüllt').map(([g]) => g);
  const project = createBCFProject({ name: 'Baurechtsvorprüfung' });
  const topic = createBCFTopic({ title: titel, description: beschreibung, author: AUTOR, topicType: 'Issue', topicStatus: 'Open' });
  addTopicToProject(project, topic);
  addCommentToTopic(topic, createBCFComment({ author: AUTOR, comment: alle }));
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
  /** The measure of a violation (for its picture from the report) and the side it is on («1:seite:4»). */
  mass?: string; seite?: string;
  /** Short comments under the topic («Was tun», «Grundlage»): the description stays the finding. */
  kommentare: string[];
}

/** Extent of building parts in render space (Y up), as the viewer's meshes give it. */
export interface BcfBox { x0: number; x1: number; lo: number; hi: number; z0: number; z1: number }

/** Name of a building part from the viewer, or undefined (then: short GlobalId). */
export type BauteilName = (guid: string) => string | undefined;

const ortBcf = (p: Pruefergebnis, fokus: string, name?: BauteilName): string => {
  const f: PaketFokus | undefined = p.fokus[fokus];
  if (f?.art === 'seite') return `Fassade ${f.nr}, Baukörper ${f.baukoerper}`;
  if (f?.art === 'element') return name?.(f.guid) ?? 'ein Bauteil';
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

/**
 * BCF.1 (David 18.12.): only Hinweise that are fixed by changing the model. Whitelist by wording of the kern's hints; anything not
 * listed (Hauptwohnseite, «fast gleich», Näherbaurecht, angenommen, Ausblick …) is information or needs an assessment: left out.
 */
export const MODELLIERUNGSFEHLER: readonly RegExp[] = [
  /endet [\d.,]+ m unter der Decke/,                       // room below the ceiling
  /Kein Dachelement mit LoadBearing/,                       // LoadBearing missing on the roof elements
  /Raum ohne SIA-416-Klassifikation/,                       // room without classification
  /Raum-Wand-Grenzen fehlen im Geschoss/,                   // space boundaries missing
  /Geschoss .*ohne Räume, nicht gezählt/,                   // storey without rooms
  /Nutzungsangabe(, Zugang)? (oder Zugang |oder Fläche )?fehlt/, // usage / access / area missing on rooms
  /vermutlich fehlen im Modell Wände/,                      // walls missing in the model
  /haben kein Material/,                                    // glass not recognisable: no material
  /die Geometrie erfüllt die Einstufung nicht/,             // name says one thing, geometry another
];
export const istModellierungsfehler = (text: string): boolean => MODELLIERUNGSFEHLER.some((r) => r.test(text));

/** Sentences of a text (split after . ! ? before a capital or «), without the final full stop. */
export const saetze = (text: string): string[] => text.split(/(?<=[.!?])\s+(?=[A-ZÄÖÜ«])/).map((x) => x.trim().replace(/\.$/, '')).filter((x) => x !== '');

/** A closing sentence that tells what to do: no finite verb of its own, ends in an infinitive («Raum bis Unterkante Decke modellieren»). */
const istAnweisung = (satz: string): boolean => /\b[a-zäöüß]+(ieren|en|ern|eln)$/.test(satz) && !/\b(ist|sind|wird|werden|hat|haben|liegt|liegen|endet|beträgt)\b/.test(satz);

/** Short title of a Hinweis from its first sentence; the lichte Höhe of a room gets the form «Lichte Höhe: Empfang (EG06) 0,26 m unter der Decke». */
function hinweisTitel(erster: string, ort: string): string {
  const m = /^Raum «([^»]+)» endet ([\d.,]+ m) unter der Decke/.exec(erster);
  if (m) return `Lichte Höhe: ${m[1]}${ort && ort !== 'ein Bauteil' && !ort.includes(m[1]) ? ` (${ort})` : ''} ${m[2]} unter der Decke`;
  return `Hinweis: ${erster}${ort && ort !== 'Parzelle' && ort !== 'ein Bauteil' && !erster.includes(ort) ? ` (${ort})` : ''}`;
}

/** The topics of the BCF in their order, only problems: each violation, each «nicht prüfbar» and Hinweis at a building part; the Übersicht only on request (pure; tested). */
export function bcfThemen(p: Pruefergebnis, kopf: BcfKopf, mitUebersicht = true, name?: BauteilName): BcfThema[] {
  const themen: BcfThema[] = [];
  if (mitUebersicht) {
    const t = bcfText(p, kopf);
    themen.push({ art: 'uebersicht', titel: t.titel, beschreibung: t.beschreibung, typ: 'Remark', status: 'Open', labels: ['Baurecht', 'Übersicht'], guids: [], kommentare: [t.alle] });
  }
  // as in the panel: whole numbers as they are, others to two decimals
  const zahl = (t?: string) => { if (t === undefined || t === '') return '–'; const n = Number(t); return !Number.isFinite(n) ? t : Number.isInteger(n) ? String(n) : n.toFixed(2); };
  const kontext = kontextZeile(p, kopf);
  for (const u of p.urteile.filter((x) => x.verletzt)) {
    const ort = ortBcf(p, u.fokus, name);
    const guid = guidVonFokus(p, u.fokus);
    const rg = rechtsgrundlageZeilen(u.rechtsgrundlage, u.fundstelle);
    const werte = `Ist ${zahl(u.ist)}, Grenze ${zahl(u.grenze)}`;
    const grundlage = (rg.length > 0 ? rg : u.fundstelle ? [u.fundstelle] : []).map((z) => `- ${z}`);
    themen.push({
      art: 'verletzung', mass: u.mass, seite: /\d+:seite:\d+$/.exec(u.fokus)?.[0],
      titel: `${kurzMass(u.mass)} verletzt: ${ort} (${werte})`,
      beschreibung: [`Was: ${massName(u.mass)} ist verletzt. ${werte}.`, `Wo: ${ort}`, '', kontext].join('\n'),
      typ: 'Issue', status: 'Open', labels: ['Baurecht', kurzMass(u.mass)], guids: guid ? [guid] : [],
      kommentare: [
        'Was tun: Entwurf oder Modell so ändern, dass die Grenze eingehalten wird, dann erneut prüfen.',
        ...(grundlage.length > 0 ? [['Grundlage:', ...grundlage].join('\n')] : []),
      ],
    });
  }
  // only problems: a «nicht prüfbar» counts when it points at a building part, a Hinweis when it is a modelling fault (see MODELLIERUNGSFEHLER)
  const amBauteil = (fokus: string) => p.fokus[fokus]?.art === 'element';
  for (const r of p.r3.filter((x) => amBauteil(x.fokus))) {
    const ort = ortBcf(p, r.fokus, name);
    const guid = guidVonFokus(p, r.fokus);
    const grund = ohneNummern(r.grund);
    themen.push({
      art: 'nichtPruefbar',
      titel: `Nicht prüfbar: ${ort} – ${grund}`.slice(0, 120),
      beschreibung: ['Was: Das Mass lässt sich nicht prüfen.', `Grund: ${grund}`, `Wo: ${ort}`, '', kontext].join('\n'),
      typ: 'Request', status: 'Open', labels: ['Baurecht', 'Nicht prüfbar'], guids: guid ? [guid] : [],
      kommentare: ['Was tun: Die fehlende Angabe im Modell ergänzen, dann erneut prüfen.'],
    });
  }
  // one Remark per kind of Hinweis (the text with its numbers taken out), the places as a list
  const arten = new Map<string, typeof p.hinweise>();
  for (const h of p.hinweise.filter((x) => amBauteil(x.fokus) && istModellierungsfehler(x.text))) { const k = ohneNummern(h.text).replace(/[\d.,]+/g, '#'); arten.set(k, [...(arten.get(k) ?? []), h]); }
  for (const hs of arten.values()) {
    const guids = [...new Set(hs.flatMap((h) => { const g = guidVonFokus(p, h.fokus); return g ? [g] : []; }))];
    const s = saetze(ohneNummern(hs[0].text));
    const tun = s.length > 1 && istAnweisung(s[s.length - 1]) ? s[s.length - 1] : undefined;
    const mitte = s.slice(1, tun ? -1 : undefined);
    const orte = hs.map((h) => `- ${ortBcf(p, h.fokus, name)}${hs.length > 1 ? `: ${ohneNummern(h.text)}` : ''}`);
    const ort1 = hs.length === 1 ? ortBcf(p, hs[0].fokus, name) : '';
    themen.push({
      art: 'hinweis',
      titel: (hs.length === 1 ? hinweisTitel(s[0] ?? '', ort1) : `Hinweis (${hs.length} Orte): ${s[0] ?? ''}`).slice(0, 120),
      beschreibung: [
        hs.length === 1 ? `Was: ${s[0] ?? ''}.` : `Was: ${s[0] ?? ''}. Gilt an ${hs.length} Orten.`,
        ...(hs.length === 1 && mitte.length > 0 ? [`Warum: ${mitte.join('. ')}.`] : []),
        ...(hs.length === 1 ? (ort1 !== 'Parzelle' ? [`Wo: ${ort1}`] : []) : ['Wo:', ...orte]),
        '', kontext,
      ].join('\n'),
      typ: 'Remark', status: 'Open', labels: ['Baurecht', 'Hinweis'], guids,
      kommentare: tun ? [`Was tun: ${tun}.`] : [],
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

/** IVHB point of the report for each measure: its picture there is the one a violation of that measure gets in the BCF. */
export const MASS_NR: Record<string, string> = {
  gebaeudeLaenge: '4.1', gebaeudeBreite: '4.2', gesamtHoehe: '5.1', fassadenHoehe: '5.2', lichteHoehe: '5.4', lichteHoeheHalbeFlaeche: '5.4',
  grenzAbstand: '7.1', gebaeudeAbstandGebaeude: '7.2', baulinienUeberschreitung: '7.3', gewaesserraumUeberschneidung: '7.4',
  ausnuetzungsziffer: '8.2', geschossflaechenziffer: '8.2', baumassenziffer: '8.3',
};

/** One planned view of a topic: `key` names it for its picture (`snapshots`), `guids` are the parts selected in it. */
export interface BcfAnsicht { key: string; camera: ViewerCameraState; guids: string[]; /** a violation: its picture comes from the report (`massBild`: `mass#seite`, else `mass`) */ mass?: string; seite?: string }

/**
 * Views per topic (pure): the Übersicht the camera of the viewer with all violated parts; every other topic one view, on the
 * parts when their extent is known (`boxVon`), else the camera of the viewer. Each view gets its own picture in the BCF.
 */
export function bcfAnsichten(p: Pruefergebnis, kopf: BcfKopf, camera: ViewerCameraState, boxVon?: (guid: string) => BcfBox | undefined, mitUebersicht = true, name?: BauteilName): BcfAnsicht[][] {
  const alleRot = [...elementUrteile(p)].filter(([, u]) => u === 'verletzt').map(([g]) => g);
  return bcfThemen(p, kopf, mitUebersicht, name).map((t, i) => {
    if (t.art === 'uebersicht') return [{ key: `${i}`, camera, guids: alleRot }];
    const box = boxVon ? vereinige(t.guids.flatMap((g) => { const b = boxVon(g); return b ? [b] : []; })) : undefined;
    return [{ key: `${i}`, camera: box && Number.isFinite(box.x0) ? kameraAufBox(box, camera.fov ?? Math.PI / 4) : camera, guids: t.guids, ...(t.mass ? { mass: t.mass, seite: t.seite } : {}) }];
  });
}

/**
 * The BCF with one topic per case (BCF.1), each with its view, its picture (`snapshots` by the key of the view, taken by the
 * viewer) and short comments. The overview topic keeps the whole result, as the comment «Alle Urteile».
 */
export function bcfProjektJeFall(
  p: Pruefergebnis, kopf: BcfKopf, camera: ViewerCameraState, snapshots?: ReadonlyMap<string, string>, boxVon?: (guid: string) => BcfBox | undefined,
  mitUebersicht = true, name?: BauteilName, massBild?: ReadonlyMap<string, string>,
): BCFProject {
  const project = createBCFProject({ name: 'Baurechtsvorprüfung' });
  const urteile = elementUrteile(p);
  const alleRot = [...urteile].filter(([, u]) => u === 'verletzt').map(([g]) => g);
  const alleGruen = [...urteile].filter(([, u]) => u === 'erfüllt').map(([g]) => g);
  const ansichten = bcfAnsichten(p, kopf, camera, boxVon, mitUebersicht, name);
  bcfThemen(p, kopf, mitUebersicht, name).forEach((t, i) => {
    const topic = createBCFTopic({ title: t.titel, description: t.beschreibung, author: AUTOR, topicType: t.typ, topicStatus: t.status, labels: t.labels });
    for (const a of ansichten[i]) {
      const farben = t.art === 'uebersicht'
        ? [{ color: ROT, guids: alleRot }, { color: GRUEN, guids: alleGruen }]
        : [{ color: t.art === 'verletzung' ? ROT : 'FFFFA500', guids: t.guids }, ...(t.art === 'verletzung' ? [{ color: 'FFFF9999', guids: alleRot.filter((g) => !t.guids.includes(g)) }] : [])].filter((f) => f.guids.length > 0);
      addViewpointToTopic(topic, createViewpoint({ camera: a.camera, snapshot: (a.mass ? (a.seite ? massBild?.get(`${a.mass}#${a.seite}`) : undefined) ?? massBild?.get(a.mass) : undefined) ?? snapshots?.get(a.key), selectedGuids: a.guids.length > 0 ? a.guids : undefined, coloredGuids: farben }));
    }
    for (const k of t.kommentare) addCommentToTopic(topic, createBCFComment({ author: AUTOR, comment: k }));
    addTopicToProject(project, topic);
  });
  return project;
}

export function bcfAusPaketJeFall(
  p: Pruefergebnis, kopf: BcfKopf, camera: ViewerCameraState, snapshots?: ReadonlyMap<string, string>, boxVon?: (guid: string) => BcfBox | undefined, name?: BauteilName,
  massBild?: ReadonlyMap<string, string>,
): Promise<Blob> {
  return writeBCF(bcfProjektJeFall(p, kopf, camera, snapshots, boxVon, false, name, massBild));
}
