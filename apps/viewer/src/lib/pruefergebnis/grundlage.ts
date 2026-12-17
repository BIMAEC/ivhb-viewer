/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * ZB.2 (David 26.11.2026): the basis of the check, chosen in «Prüfergebnis». ARCH.1 and David 26.11. («Warum behalten wir die
 * Viewer-Messung bei?»): the viewer does not measure, so the verdicts always come from the package of the Prüfdienst (Python
 * measurements, rules of the ontology); the viewer only chooses which package and labels it.
 * - «zonengraph»: the package of experiments/runs/pruefergebnis, limits from the zone graphs (experiments/regeldateien/zonen-zielbild).
 *   The label says what the zone graph file itself says about its values (rd:pruefstand), never more.
 * - «atlas» (ZB.4): the same Python measurements, the limits from Atlas answers (runner cache, majority, tools/runner/grenzwerte-zielbild.mjs),
 *   judged by the Prüfdienst with GRUNDLAGE=atlas; such a package says so in `kopf.grundlage` and is labelled «KI-Vorprüfung, unverbindlich».
 */

import { geladeneZonen } from '../rdf/ontologieOnline';
import { lesePaket, type Pruefergebnis } from './pruefergebnis';

export type Grundlage = 'zonengraph' | 'atlas';

export const GRUNDLAGE_TITEL: Record<Grundlage, string> = {
  zonengraph: 'Zonengraph (ontologie/zonen) mit dem Paket des Prüfdienstes',
  atlas: 'Atlas für diese Parzelle neu abfragen, Messwerte aus dem Paket des Prüfdienstes',
};
export const VERMERK = {
  bestaetigt: 'von uns gegen die BZO durchgesehen, nicht amtlich vorgeprüft',
  entwurf: 'Entwurf: von Claude gegen die BZO gelesen, nicht von einem Menschen bestätigt',
  atlas: 'KI-Vorprüfung, unverbindlich',
} as const;

/** Counts the values of a zone graph by their `rd:pruefstand` («entwurf», «durchgesehen», «bestaetigt», …). */
export function pruefstaende(ttl: string): Record<string, number> {
  const n: Record<string, number> = {};
  for (const m of ttl.matchAll(/rd:pruefstand\s+"([^"]*)"/g)) n[m[1]] = (n[m[1]] ?? 0) + 1;
  return n;
}

/** The label of a zone graph from its own Prüfstand: reviewed values («durchgesehen», since ZV.2; older files «bestaetigt»)
 * «von uns gegen die BZO durchgesehen …», the others «Entwurf: …», each with «n von m Werten». */
export function zonengraphVermerk(ttl: string): string {
  const n = pruefstaende(ttl);
  const m = Object.values(n).reduce((a, b) => a + b, 0);
  if (m === 0) return 'Prüfstand: keine Angabe in der Datei';
  const b = (n.durchgesehen ?? 0) + (n.bestaetigt ?? 0);
  const teile: string[] = [];
  if (b > 0) teile.push(`${VERMERK.bestaetigt} (${b} von ${m} Werten)`);
  if (b < m) teile.push(`${VERMERK.entwurf} (${m - b} von ${m} Werten)`);
  return teile.join('; ');
}

/** Model file name → municipality, as tools/zielbild/za-messwerte.mjs (GEMEINDE): EFH_M0_bassersdorf → Bassersdorf. */
const GEMEINDE: Record<string, string> = { bassersdorf: 'Bassersdorf', duernten: 'Durnten', elgg: 'Elgg', embrach: 'Embrach', neftenbach: 'Neftenbach', richterswil: 'Richterswil' };

/** The zone graph the Prüfdienst used for a model (one zone per municipality, as za-messwerte.mjs), or undefined. */
export function zonengraphFuerModell(modell: string): { gemeinde: string; code: string; text: string } | undefined {
  const gemeinde = GEMEINDE[modell.split('_')[2]?.toLowerCase() ?? ''];
  if (!gemeinde) return undefined;
  // The file names of the Prüfdienst write «Durnten», the zone graph «Dürnten»: compared without umlauts.
  const ohne = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const e = Object.entries(geladeneZonen()).find(([k]) => ohne(k.split('|')[0]) === ohne(gemeinde));
  return e && { gemeinde: e[0].split('|')[0], code: e[0].split('|')[1], text: e[1] };
}

/** Where the viewer looks for the package of a model (same origin; VITE_PRUEFDIENST_PAKETE, default the demo folder). */
export function paketUrl(modell: string, basis: string = import.meta.env?.VITE_PRUEFDIENST_PAKETE ?? '/demo-tmp/pruefergebnis/'): string {
  return `${basis.endsWith('/') ? basis : basis + '/'}${encodeURIComponent(modell)}.json`;
}

/** The folder of the packages per basis (same origin): VITE_PRUEFDIENST_PAKETE and VITE_PRUEFDIENST_PAKETE_ATLAS, default the demo folders. */
export function paketBasis(g: Grundlage, env: Record<string, string | undefined> = import.meta.env ?? {}): string {
  return g === 'atlas' ? env.VITE_PRUEFDIENST_PAKETE_ATLAS ?? '/demo-tmp/pruefergebnis-atlas/' : env.VITE_PRUEFDIENST_PAKETE ?? '/demo-tmp/pruefergebnis/';
}

/** A package fits the chosen basis only if its header says so: «atlas» needs kopf.grundlage "atlas", the zone graph needs none. */
export function passtZurGrundlage(kopf: { grundlage?: string }, g: Grundlage): boolean {
  return g === 'atlas' ? kopf.grundlage === 'atlas' : kopf.grundlage === undefined || kopf.grundlage === 'zonengraph';
}

/** Model name from a file name or URL: «…/EFH_M0_bassersdorf.ifc» → «EFH_M0_bassersdorf». */
// ZB.5: decoded first (so «%2F» cannot hide a path), then the last path part; a malformed escape, or a name with «..»,
// «/», «\» or control characters left, is refused with a message, so the package address only points into the package folder.
export function modellName(datei: string): string {
  let d: string;
  try { d = decodeURIComponent(datei.replace(/[?#].*$/, '')); } catch { throw new Error(`Modellname «${datei}» ist nicht lesbar (fehlerhafte %-Kodierung).`); }
  const n = d.replace(/^.*[\\/]/, '').replace(/\.(ifc|ifczip|ifcxml)$/i, '');
  // eslint-disable-next-line no-control-regex
  if (!n || n.includes('..') || /[\\/\u0000-\u001f]/.test(n)) throw new Error(`Modellname «${n || datei}» abgelehnt: leer oder mit «..», «/» oder Steuerzeichen.`);
  return n;
}

/**
 * ZB.5 (7): which federated model the package belongs to: the active model of the federation, else the model of the selection,
 * else the only one. With several models and none chosen, undefined: the dialog then asks for a choice.
 */
export function gewaehltesModell(
  modelle: Array<{ id: string; name: string }>, aktiv?: string | null, auswahl?: string | null,
): { id: string; name: string } | undefined {
  return modelle.find((m) => m.id === aktiv) ?? modelle.find((m) => m.id === auswahl) ?? (modelle.length === 1 ? modelle[0] : undefined);
}

/**
 * ZB.5 (6): loads the package of a model for a basis. Pure apart from `holen` (fetch), so it can be tested: a missing package
 * (404, network error, or the dev server's HTML fallback) gives a message with the command of the Prüfdienst; a package of the
 * other basis is refused.
 */
export async function ladePaketZumModell(
  modell: string, g: Grundlage, holen: (url: string) => Promise<{ ok: boolean; text: () => Promise<string> }>,
  seite: string, env?: Record<string, string | undefined>,
): Promise<{ paket: Pruefergebnis; href: string } | { fehler: string }> {
  const href = new URL(paketUrl(modell, paketBasis(g, env)), seite).href;
  const befehl = g === 'atlas'
    ? `GRUNDLAGE=atlas ZONEN_DIR=(Zonendateien aus Atlas) node tools/zielbild/pruefergebnis.mjs ${modell}`
    : `node tools/zielbild/pruefergebnis.mjs ${modell}`;
  let t: string | undefined;
  try {
    const r = await holen(href);
    t = r.ok ? await r.text() : undefined;
  } catch { t = undefined; }
  if (!t || !t.trimStart().startsWith('{')) {
    return { fehler: `Für das Modell ${modell} liegt kein Paket des Prüfdienstes${g === 'atlas' ? ' mit Atlas-Sollwerten' : ''} vor (${href}). Das Paket kam vom Prüfdienst (${befehl}, Python-Messwerte aus experiments/); dieses Skript liegt seit BRN.3 nur noch im Tag vor-bereinigung von pruefung. Geprüft wird heute mit «Prüfen A» oder «Prüfen B».` };
  }
  try {
    const p = lesePaket(t);
    if (!passtZurGrundlage(p.kopf, g)) return { fehler: `Das Paket ${href} trägt die Grundlage «${p.kopf.grundlage ?? 'zonengraph'}», gewählt ist «${g}»: nicht angezeigt.` };
    return { paket: p, href };
  } catch (e) {
    return { fehler: e instanceof Error ? e.message : String(e) };
  }
}
