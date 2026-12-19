/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { ohneNummern } from './klartext';
import { massName } from '@/lib/ivhb/massNamen';
/**
 * VA.1 (Variante A, David 25.11.2026): the viewer only shows the result of the one Prüfweg (Python service: fakten, geo3d,
 * messwerte_sparql; verdicts from za-messwerte/regeln.mjs on the Zielbild ontology). This module reads the result package
 * (`pruefung/tools/zielbild/pruefergebnis.mjs`, format `pruefergebnis-v1`) and derives what the viewer shows: table rows, one
 * verdict per IFC element for colouring, and the building sides as lines in LV95. It measures and judges nothing itself.
 */

export type Urteil = 'erfüllt' | 'verletzt' | 'nicht prüfbar';
/** ZB.2 (David 26.11.2026): the four states per measure at a focus (NZ.1, ivhb.ttl): geprüft (erfüllt or verletzt), nicht
 *  geregelt, nicht anwendbar, nicht prüfbar (R3). The two middle ones carry no verdict and colour nothing. AL.2 (D38, David 01.12.2026):
 *  keine Linie vorhanden (a line check without a line in the data), also no verdict. */
export type Zustand = Urteil | 'nicht geregelt' | 'nicht anwendbar' | 'keine Linie vorhanden';
type OhneUrteil = 'nicht geregelt' | 'nicht anwendbar' | 'keine Linie vorhanden';

/** fundstelle (UI.2): ivhb:fundstelle of the limit the Urteil stands on; older packages have none. */
export interface PaketUrteil { mass: string; fokus: string; ist?: string; grenze?: string; verletzt: boolean; fundstelle?: string; rechtsgrundlage?: PaketRechtsgrundlage[] }
/**
 * REC.1: the legal basis of the limit as the kernel gives it (Urteil.rechtsgrundlage in pakete/baurecht/src/pruefen/za.ts): a
 * Gesetzesstelle of ontologie/erlasse.ttl with label, link (rdfs:seeAlso) and date of the version, or a reason
 * (ivhb:begruendung) when the value is an assumption or a decision. Sorted by the kernel: Stellen by IRI, then reasons by text.
 */
export type PaketRechtsgrundlage =
  | { art: 'stelle'; stelle: string; label: string; link?: string; stand?: string }
  | { art: 'begruendung'; text: string };

/** REC.1: only well-formed entries of an unknown value (older or foreign packages), in their order; empty: none. */
export function rechtsgrundlagenAus(x: unknown): PaketRechtsgrundlage[] {
  if (!Array.isArray(x)) return [];
  return x.flatMap((r): PaketRechtsgrundlage[] => {
    if (r && r.art === 'stelle' && typeof r.stelle === 'string' && typeof r.label === 'string' && r.label.trim()) {
      return [{ art: 'stelle', stelle: r.stelle, label: r.label.trim(), ...(typeof r.link === 'string' && /^https?:\/\//.test(r.link) ? { link: r.link } : {}), ...(typeof r.stand === 'string' ? { stand: r.stand } : {}) }];
    }
    if (r && r.art === 'begruendung' && typeof r.text === 'string' && r.text.trim()) return [{ art: 'begruendung', text: r.text.trim() }];
    return [];
  });
}
/**
 * REC.1 (Prüfer 03.12.): a reason that only repeats a Fundstelle shown next to it is left out of the display. Variante B writes
 * the Atlas Fundstelle also as ivhb:begruendung (src/soll/atlas.ts); the package keeps both, only the display drops the copy.
 * Texts are compared with whitespace collapsed.
 */
export function ohneFundstelle(rg: readonly PaketRechtsgrundlage[], fundstellen: Iterable<string | undefined>): PaketRechtsgrundlage[] {
  const n = (s: string) => s.replace(/\s+/g, ' ').trim();
  const f = new Set([...fundstellen].flatMap((s) => (s ? [n(s)] : [])));
  return rg.filter((r) => r.art !== 'begruendung' || !f.has(n(r.text)));
}
export interface PaketGrund { fokus: string; grund: string }
/** zu (HZU.1): die Prüfgrössen, bei denen der Hinweis steht; ohne zu ein allgemeiner Hinweis. */
export interface PaketHinweis { fokus: string; text: string; zu?: string[]; elemente?: { id: string; name: string }[]; details?: string[] }
/** NZ.1: from za-messwerte.mjs; `grund` is not in the package yet (ZB.1 point 3), the viewer then shows the definition. */
export interface PaketZustand { zustand: 'nichtGeregelt' | 'nichtAnwendbar' | 'keineLinie'; fokus: string; mass: string; grund?: string }
export type PaketFokus =
  | { art: 'seite'; baukoerper: string; nr: number; gebaeude?: string; crs: string; wkt?: string }
  | { art: 'element'; guid: string }
  | { art: 'parzelle' };

export interface Pruefergebnis {
  format: 'pruefergebnis-v1';
  kopf: { modell: string; commit: string; sauber: boolean; ontologieHash: string; zaUrteileHash: string; messwerte: string; messwerteHash: string; zeit: string; /** ZB.2: basis of the limits; absent = zone graph. */ grundlage?: 'zonengraph' | 'atlas'; /** ZB.4: folder of the zone files the limits came from, with hash. */ zonen?: string; zonenHash?: string; /** UI.1: the zone of the run, from parcel and zone plan. */ zone?: { gemeinde: string; code: string } };
  urteile: PaketUrteil[];
  r3: PaketGrund[];
  hinweise: PaketHinweis[];
  /** NZ.1 (older packages have none). */
  zustaende?: PaketZustand[];
  fokus: Record<string, PaketFokus>;
  /** DL.1: lines on the terrain, file relative to the package (display only). */
  terrainlinien?: { datei: string; hash: string };
}

export interface Zeile { mass: string; fokus: string; ort: string; ist?: number; grenze?: number; urteil: Zustand; grund?: string; fundstelle?: string; rechtsgrundlage?: PaketRechtsgrundlage[] }

/** Reason when the package names none: the definition of the state, shortened from rdfs:comment in ontologie/ivhb.ttl. */
export const ZUSTAND_GRUND: Record<OhneUrteil, string> = {
  'nicht geregelt': 'Weder die Zone noch der Kanton setzen einen Grenzwert für dieses Mass.',
  'nicht anwendbar': 'Ein anderes Mass ersetzt es, die Bedingungen des Grenzwerts treffen hier nicht zu, oder es fehlt das Merkmal, das das Mass voraussetzt.',
  'keine Linie vorhanden': 'An keiner Seite des Gebäudes liegt eine solche Linie (Baulinie, Wald- oder Gewässerabstandslinie) in den Daten.',
};

/** R3 reasons shown with their true cause: the Gewässerabstand has a limit (BZO) but no recipe, so nothing is missing in the model. Goes away with the recipe. */
const GRUND_ANZEIGE: Record<string, string> = { 'Gewässerabstand: Istwert fehlt': 'Gewässerabstand: nicht gemessen, kein Rezept' };

const ZUSTAND: Record<PaketZustand['zustand'], OhneUrteil> = { nichtGeregelt: 'nicht geregelt', nichtAnwendbar: 'nicht anwendbar', keineLinie: 'keine Linie vorhanden' };

/** Reads and checks a package; throws with a short German message when it is not one. */
export function lesePaket(text: string): Pruefergebnis {
  let p: Pruefergebnis;
  try {
    p = JSON.parse(text);
  } catch {
    throw new Error('Keine JSON-Datei.');
  }
  if (p?.format !== 'pruefergebnis-v1') throw new Error(`Kein Prüfergebnis (format ${String((p as { format?: unknown })?.format)}).`);
  if (!Array.isArray(p.urteile) || !Array.isArray(p.r3) || !Array.isArray(p.hinweise) || typeof p.fokus !== 'object' || (p.zustaende !== undefined && !Array.isArray(p.zustaende))) throw new Error('Prüfergebnis unvollständig.');
  return p;
}

const zahl = (t?: string) => (t === undefined || t === '' ? undefined : Number(t));

/** Where a focus is, in words: «Fassade» (UI.1: no numbers, the 3D view shows which), the GUID, or «Parzelle». */
export function ortText(p: Pruefergebnis, fokus: string): string {
  const f = p.fokus[fokus];
  if (f?.art === 'seite') return 'Fassade';
  if (f?.art === 'parzelle') return 'Parzelle';
  return fokus;
}

/** One row per Prüfknoten, then one per R3 reason (nicht prüfbar), then one per state nicht geregelt / nicht anwendbar (ZB.2) / keine Linie vorhanden (AL.2),
 *  in the order of the package. */
const rgFeld = (x: unknown, fundstelle?: string): { rechtsgrundlage?: PaketRechtsgrundlage[] } => { const r = ohneFundstelle(rechtsgrundlagenAus(x), [fundstelle]); return r.length ? { rechtsgrundlage: r } : {}; };
export function zeilen(p: Pruefergebnis): Zeile[] {
  return [
    ...p.urteile.map((u) => ({ mass: u.mass, fokus: u.fokus, ort: ortText(p, u.fokus), ist: zahl(u.ist), grenze: zahl(u.grenze), urteil: (u.verletzt ? 'verletzt' : 'erfüllt') as Urteil, ...(u.fundstelle ? { fundstelle: u.fundstelle } : {}), ...rgFeld(u.rechtsgrundlage, u.fundstelle) })),
    ...p.r3.map((r) => ({ mass: '', fokus: r.fokus, ort: ortText(p, r.fokus), urteil: 'nicht prüfbar' as Urteil, grund: ohneNummern(GRUND_ANZEIGE[r.grund] ?? r.grund) })),
    ...(p.zustaende ?? []).map((z) => ({ mass: z.mass, fokus: z.fokus, ort: ortText(p, z.fokus), urteil: ZUSTAND[z.zustand], grund: ohneNummern(z.grund ?? ZUSTAND_GRUND[ZUSTAND[z.zustand]]) })),
  ];
}

/**
 * David 18.12.: «nicht anwendbar» nur, wo ein ganzes Mass ohne Urteil ist. Hat das Mass irgendwo ein Urteil (andere Fassade, anderes Element),
 * oder wird es nur «ersetzt durch X» und X hat ein Urteil, steht der Teilfall nicht in der Liste und nicht in der Zahl (nur Anzeige).
 */
export function nichtAnwendbarSichtbar(p: Pruefergebnis): PaketZustand[] {
  const mitUrteil = new Set(p.urteile.map((u) => u.mass));
  // «Zahl der Dach- und Attikageschosse» im Grund, «Dach- und Attikageschosse (Anzahl)» als Name des Masses: gleich
  const kern = (t: string) => t.toLowerCase().replace(/\s*\([^)]*\)\s*$/, '').replace(/^zahl (der )?/, '').trim();
  const namen = new Set([...mitUrteil].map((m) => kern(massName(m))));
  return (p.zustaende ?? []).filter((z) => {
    if (z.zustand !== 'nichtAnwendbar') return false;
    if (mitUrteil.has(z.mass)) return false;
    const ers = /^ersetzt durch «(.+?)»/.exec(z.grund ?? '');
    return !(ers && namen.has(kern(ers[1]!)));
  });
}

export function zaehle(p: Pruefergebnis) {
  const zs = p.zustaende ?? [];
  return {
    pruefknoten: p.urteile.length, verletzt: p.urteile.filter((u) => u.verletzt).length, erfuellt: p.urteile.filter((u) => !u.verletzt).length,
    nichtGeregelt: zs.filter((z) => z.zustand === 'nichtGeregelt').length, nichtAnwendbar: nichtAnwendbarSichtbar(p).length,
    keineLinie: zs.filter((z) => z.zustand === 'keineLinie').length,
    nichtPruefbar: p.r3.length, hinweise: p.hinweise.length,
  };
}

const RANG: Record<Urteil, number> = { 'erfüllt': 0, 'nicht prüfbar': 1, verletzt: 2 };

/** The verdict per IFC element (GUID) for colouring: a side counts for its building; the worst verdict wins. */
export function elementUrteile(p: Pruefergebnis): Map<string, Urteil> {
  const m = new Map<string, Urteil>();
  const setze = (guid: string | undefined, u: Urteil) => {
    if (guid && (m.get(guid) === undefined || RANG[u] > RANG[m.get(guid)!])) m.set(guid, u);
  };
  const guidVon = (fokus: string) => {
    const f = p.fokus[fokus];
    return f?.art === 'element' ? f.guid : f?.art === 'seite' ? f.gebaeude : undefined;
  };
  for (const u of p.urteile) setze(guidVon(u.fokus), u.verletzt ? 'verletzt' : 'erfüllt');
  for (const r of p.r3) setze(guidVon(r.fokus), 'nicht prüfbar');
  return m;
}

export interface SeitenLinie { fokus: string; nr: number; baukoerper: string; punkte: Array<[number, number]>; urteil: Urteil }

/** The building sides with their worst verdict (sides without a verdict count as erfüllt). */
export function seitenLinien(p: Pruefergebnis): SeitenLinie[] {
  const urteil = new Map<string, Urteil>();
  const setze = (f: string, u: Urteil) => { if (urteil.get(f) === undefined || RANG[u] > RANG[urteil.get(f)!]) urteil.set(f, u); };
  for (const u of p.urteile) setze(u.fokus, u.verletzt ? 'verletzt' : 'erfüllt');
  for (const r of p.r3) setze(r.fokus, 'nicht prüfbar');
  const linien: SeitenLinie[] = [];
  for (const [fokus, f] of Object.entries(p.fokus)) {
    if (f.art !== 'seite' || !f.wkt) continue;
    const innen = f.wkt.match(/^LINESTRING\s*\(([^)]*)\)/)?.[1];
    if (!innen) continue;
    const punkte = innen.split(',').map((t) => t.trim().split(/\s+/).map(Number) as [number, number]);
    linien.push({ fokus, nr: f.nr, baukoerper: f.baukoerper, punkte, urteil: urteil.get(fokus) ?? 'erfüllt' });
  }
  return linien.sort((a, b) => a.baukoerper.localeCompare(b.baukoerper) || a.nr - b.nr);
}
