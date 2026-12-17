/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * ERS.2 B (David 15.12.2026): projektierte Linien und Flächen der Nutzungsplanung (GIS-ZH), nur als Hinweis, kein Urteil.
 * Dieselbe Regel wie bei den geltenden: ein Hinweis, wenn das Gebäude (Umriss der Baukörper im Grundriss) eine projektierte
 * Verkehrsbau-, Wald- oder Gewässerabstandslinie schneidet oder in einen projektierten Gewässerraum ragt (Fläche > 0, reines Berühren
 * nicht); bei der projektierten Waldgrenze, wenn das Gebäude ihr näher ist als der Waldabstand nach § 262 PBG (Wert der Ontologie).
 * Projektiert heisst: Rechtsstatus «laufendeAenderung…» (öffentliche Auflage, Festsetzung, Rechtsmittelverfahren). Objekte mit
 * «Aufhebung…» (die Linie fällt weg) oder «inKraft» (steht in der geltenden Ebene) zählen nicht.
 */

import type { Pt } from './geometrie2d.ts';
import { QUELLE } from './protokoll.ts';
import { ringeAusWkt } from './nachbarn.ts';

export const PROJEKTIERT_EBENEN = {
  verkehrsbaulinie: 'ms:ogd-0158_arv_basis_abstandslinie_baulinie_proj_l',
  waldabstandslinie: 'ms:ogd-0152_arv_basis_abstandslinie_wald_proj_l',
  gewaesserabstandslinie: 'ms:ogd-0153_giszhpub_abstandslinie_gewaesser_proj_l',
  waldgrenze: 'ms:ogd-0150_arv_basis_abstandslinie_waldgrenze_prj_l',
  gewaesserraum: 'ms:ogd-0185_arv_basis_gewaesserraum_proj_f',
} as const;
export type ProjektiertArt = keyof typeof PROJEKTIERT_EBENEN;
export const QUELLE_PROJEKTIERT: Record<ProjektiertArt, string> = {
  verkehrsbaulinie: QUELLE + 'giszh-ogd-0158', waldabstandslinie: QUELLE + 'giszh-ogd-0152', gewaesserabstandslinie: QUELLE + 'giszh-ogd-0153',
  waldgrenze: QUELLE + 'giszh-ogd-0150', gewaesserraum: QUELLE + 'giszh-ogd-0185',
};
const NAME: Record<ProjektiertArt, string> = {
  verkehrsbaulinie: 'Projektierte Verkehrsbaulinie', waldabstandslinie: 'Projektierte Waldabstandslinie',
  gewaesserabstandslinie: 'Projektierte Gewässerabstandslinie', waldgrenze: 'Projektierte Waldgrenze', gewaesserraum: 'Projektierter Gewässerraum',
};

/** Ein projektiertes Objekt (je Teil eines mehrteiligen ein Eintrag): Linie als Punkte, Fläche als Ringe (aussen, dann Löcher). */
export interface Projektiert {
  art: ProjektiertArt;
  rechtsstatus: string;
  /** Rechtsstatus im Klartext der Quelle (rechtsstatus_auszug), wenn vorhanden */
  auszug?: string;
  objid?: string;
  linie?: Pt[];
  ringe?: Pt[][];
}

interface Feature { geometry?: { type?: string; coordinates?: unknown } | null; properties?: Record<string, unknown> | null }
export const istProjektiert = (rechtsstatus: unknown) => typeof rechtsstatus === 'string' && rechtsstatus.startsWith('laufendeAenderung');

/** Die projektierten Objekte einer Ebene aus der WFS-Antwort (nur «laufendeAenderung…»). */
export function projektiertAus(art: ProjektiertArt, features: readonly Feature[]): Projektiert[] {
  const out: Projektiert[] = [];
  for (const f of features) {
    const e = f.properties ?? {};
    if (!istProjektiert(e.rechtsstatus)) continue;
    const kopf = { art, rechtsstatus: String(e.rechtsstatus), ...(typeof e.rechtsstatus_auszug === 'string' && e.rechtsstatus_auszug ? { auszug: e.rechtsstatus_auszug } : {}),
      ...(e.objid != null && String(e.objid).trim() ? { objid: String(e.objid).trim() } : {}) };
    const g = f.geometry, c = g?.coordinates as unknown;
    const xy = (q: readonly number[]): Pt => [q[0], q[1]];
    if (g?.type === 'LineString') out.push({ ...kopf, linie: (c as number[][]).map(xy) });
    else if (g?.type === 'MultiLineString') for (const l of c as number[][][]) out.push({ ...kopf, linie: l.map(xy) });
    else if (g?.type === 'Polygon') out.push({ ...kopf, ringe: (c as number[][][]).map((r) => r.map(xy)) });
    else if (g?.type === 'MultiPolygon') for (const p of c as number[][][][]) out.push({ ...kopf, ringe: p.map((r) => r.map(xy)) });
  }
  return out;
}

// ---------------------------------------------------------------------------------- Geometrie im Grundriss

const kreuz = (a: Pt, b: Pt, c: Pt) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
/** Zwei Strecken kreuzen sich echt (nicht nur Berührung an einem Endpunkt oder auf der Strecke). */
const kreuzenEcht = (a: Pt, b: Pt, c: Pt, d: Pt) => {
  const d1 = kreuz(c, d, a), d2 = kreuz(c, d, b), d3 = kreuz(a, b, c), d4 = kreuz(a, b, d);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
};
/** Punkt im Ring (Strahl); auf dem Rand nicht sicher, darum nur für Punkte abseits des Rands verwendet. */
function imRing(p: Pt, ring: readonly Pt[]): boolean {
  let innen = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) innen = !innen;
  }
  return innen;
}
const kanten = (r: readonly Pt[]) => r.map((p, i): [Pt, Pt] => [p, r[(i + 1) % r.length]]).filter(([a, b]) => a[0] !== b[0] || a[1] !== b[1]);
const abstandPunktStrecke = (p: Pt, a: Pt, b: Pt) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
};
const abstandStrecken = (a: Pt, b: Pt, c: Pt, d: Pt) => (kreuzenEcht(a, b, c, d) ? 0
  : Math.min(abstandPunktStrecke(a, c, d), abstandPunktStrecke(b, c, d), abstandPunktStrecke(c, a, b), abstandPunktStrecke(d, a, b)));
const mitte = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

/** Die Linie läuft durch das Innere des Umrisses (echtes Kreuzen einer Kante oder ein Stück im Innern); reines Berühren nicht. */
export function linieSchneidetUmriss(linie: readonly Pt[], umriss: readonly Pt[]): boolean {
  const ku = kanten(umriss);
  for (let i = 0; i + 1 < linie.length; i++) {
    const a = linie[i], b = linie[i + 1];
    if (ku.some(([c, d]) => kreuzenEcht(a, b, c, d))) return true;
    if (imRing(mitte(a, b), umriss) && ku.every(([c, d]) => abstandPunktStrecke(mitte(a, b), c, d) > 1e-6)) return true;
  }
  return linie.some((p) => imRing(p, umriss) && ku.every(([c, d]) => abstandPunktStrecke(p, c, d) > 1e-6));
}

/** Die Fläche (Ringe: aussen, Löcher) und der Umriss überschneiden sich mit Fläche > 0; reines Berühren nicht. */
export function flaecheUeberschneidetUmriss(ringe: readonly Pt[][], umriss: readonly Pt[]): boolean {
  const [aussen, ...loecher] = ringe;
  if (!aussen || aussen.length < 3) return false;
  const inFlaeche = (p: Pt) => imRing(p, aussen) && !loecher.some((h) => imRing(p, h));
  const ku = kanten(umriss), kf = ringe.flatMap(kanten);
  if (ku.some(([a, b]) => kf.some(([c, d]) => kreuzenEcht(a, b, c, d)))) return true;
  const weg = (p: Pt, ks: Array<[Pt, Pt]>) => ks.every(([c, d]) => abstandPunktStrecke(p, c, d) > 1e-6);
  // ohne echtes Kreuzen: eine Ecke oder Kantenmitte des einen liegt im Innern des anderen (enthalten oder gleich)
  const probeU = [...umriss, ...ku.map(([a, b]) => mitte(a, b))], probeF = [...aussen, ...kanten(aussen).map(([a, b]) => mitte(a, b))];
  return probeU.some((p) => weg(p, kf) && inFlaeche(p)) || probeF.some((p) => weg(p, ku) && imRing(p, umriss));
}

/** Kleinster Abstand zwischen Linie und Umriss (0, wenn sie sich kreuzen oder die Linie im Umriss liegt). */
export function abstandLinieUmriss(linie: readonly Pt[], umriss: readonly Pt[]): number {
  if (linie.some((p) => imRing(p, umriss))) return 0;
  let m = Infinity;
  const ku = kanten(umriss);
  for (let i = 0; i + 1 < linie.length; i++) for (const [c, d] of ku) m = Math.min(m, abstandStrecken(linie[i], linie[i + 1], c, d));
  return m;
}

const zahl = (x: number) => x.toFixed(1).replace('.', ',');
const status = (p: Projektiert) => `noch nicht rechtskräftig: ${p.auszug ?? p.rechtsstatus}`;

/**
 * Hinweise zu den projektierten Objekten für die Umrisse der Baukörper (WKT, wie g3:umriss). `waldAbstand`: Waldabstand in m
 * (ivhb:ZH_WaldAbstand_Kanton); ohne ihn kein Hinweis zur Waldgrenze. Je Objekt höchstens ein Hinweis.
 */
export function projektierteHinweise(umrisse: readonly string[], projektiert: readonly Projektiert[], waldAbstand?: number): string[] {
  const ringe = umrisse.flatMap(ringeAusWkt);
  if (!ringe.length) return [];
  const out: string[] = [];
  for (const p of projektiert) {
    let t: string | undefined;
    if (p.art === 'gewaesserraum') {
      if (p.ringe && ringe.some((u) => flaecheUeberschneidetUmriss(p.ringe!, u))) t = `${NAME[p.art]} (${status(p)}) überschneidet das Gebäude; genauer prüfen.`;
    } else if (p.art === 'waldgrenze') {
      if (p.linie && waldAbstand !== undefined) {
        const a = Math.min(...ringe.map((u) => abstandLinieUmriss(p.linie!, u)));
        if (a < waldAbstand) t = `${NAME[p.art]} (${status(p)}) ${zahl(a)} m vom Gebäude, Waldabstand ${zahl(waldAbstand)} m (§ 262 PBG); genauer prüfen.`;
      }
    } else if (p.linie && ringe.some((u) => linieSchneidetUmriss(p.linie!, u))) t = `${NAME[p.art]} (${status(p)}) schneidet das Gebäude; genauer prüfen.`;
    if (t && !out.includes(t)) out.push(t);
  }
  return out;
}
