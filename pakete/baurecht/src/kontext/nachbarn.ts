/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Die Nachbargebäude aus den Umrissen der Baukörper, die der Kern misst (dieselben, die an
 * terrain(umrisse) gehen), für Viewer und CLI gleich. Gemessen auf den 6 M0: dieselben Nachbarn wie die Kontext-Datei, 0 Urteile anders.
 *   - fetchBodenbedeckung (maps.zh.ch) um Parzelle und Umrisse; leer oder ohne Antwort: einmal wiederholen (K1a: HTTP 200 mit
 *     0 Flächen kam vor). Bleibt sie leer, ist `leer` gesetzt; der Kern meldet dann die Urteile als nicht prüfbar.
 *   - nachbargebaeude je Umriss; ein Gebäude der Vermessung, das für einen Baukörper «das eigene» ist, fällt für alle weg;
 *     je Gebäude der kleinste Abstand.
 *   - Ersatzbau (ERS.1, David 13./15.12.2026): Jedes Gebäude der Vermessung, dessen Flächenschwerpunkt in der eigenen Parzelle
 *     liegt, fällt weg (kein Nachbar, kein Gebäudeabstand); dazu ein Hinweis mit Zahl und EGID. Mehrere Parzellen: nicht.
 */

import type { Geodienst } from '../index.ts';
import type { Pt } from './geometrie2d.ts';
import { abstandZwischenUmrissen, fetchBodenbedeckung, nachbargebaeude, SUCHRAND_M, type BodenFlaeche, type Nachbargebaeude } from './bodenbedeckung.ts';
import { avGebaeudeEintraege, KEINE_BODENBEDECKUNG, NICHT_ERREICHBAR } from './umgebung.ts';

export const KEIN_UMRISS = 'kein Umriss eines Baukörpers für die Nachbarsuche';

/** Antwort des Rückrufs `Kontext.nachbarn`. */
export interface NachbarAntwort {
  avGebaeude: Geodienst[];
  /** true: keine Nachbarsuche möglich (Bodenbedeckung auch nach der Wiederholung leer oder nicht erreichbar, kein Umriss) */
  leer?: boolean;
  /** Grund zu `leer`, für r3: «Geodienst lieferte keine Bodenbedeckung», «Geodienst nicht erreichbar» oder kein Umriss */
  grund?: string;
  nachbarn?: Nachbargebaeude[];
  fehler?: string[];
  /** Ersatzbau: die weggelassenen Gebäude auf der eigenen Parzelle (für den Viewer: EGID und Umriss LV95) */
  ersetzt?: ErsetztesGebaeude[];
  /** Hinweise für das Prüfpaket (Kern: paket.hinweise) */
  hinweise?: string[];
}

export interface ErsetztesGebaeude { bezeichnung: string; umriss: Pt[]; egid?: string }

/** Flächenschwerpunkt eines Rings (bei Fläche 0 der Mittelwert der Punkte). */
export function schwerpunkt(ring: readonly Pt[]): Pt {
  let a = 0, x = 0, y = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const k = ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
    a += k; x += (ring[j][0] + ring[i][0]) * k; y += (ring[j][1] + ring[i][1]) * k;
  }
  if (Math.abs(a) < 1e-9) return [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length];
  return [x / (3 * a), y / (3 * a)];
}

function imRing(p: Pt, ring: readonly Pt[]): boolean {
  let innen = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) innen = !innen;
  }
  return innen;
}

/** Ersatzbau: die Gebäude-Polygone der Vermessung mit Schwerpunkt in der Parzelle weglassen. Gibt die übrigen Flächen und die weggelassenen zurück. */
export function ohneGebaeudeAufParzelle(flaechen: readonly BodenFlaeche[], parzelle: readonly Pt[]): { flaechen: BodenFlaeche[]; ersetzt: ErsetztesGebaeude[] } {
  const ersetzt: ErsetztesGebaeude[] = [];
  if (parzelle.length < 3) return { flaechen: [...flaechen], ersetzt };
  const out: BodenFlaeche[] = [];
  for (const f of flaechen) {
    if (f.art !== 'gebaeude') { out.push(f); continue; }
    const bleiben = f.polygone.filter((p) => {
      if (!imRing(schwerpunkt(p[0]), parzelle)) return true;
      ersetzt.push({ bezeichnung: f.bezeichnung, umriss: p[0], ...(f.egid ? { egid: f.egid } : {}) });
      return false;
    });
    if (bleiben.length) out.push(bleiben.length === f.polygone.length ? f : { ...f, polygone: bleiben });
  }
  return { flaechen: out, ersetzt };
}

/** Text des Hinweises zum Ersatzbau, oder undefined ohne weggelassene Gebäude. */
export function ersatzbauHinweis(ersetzt: readonly ErsetztesGebaeude[]): string | undefined {
  if (!ersetzt.length) return undefined;
  const egid = [...new Set(ersetzt.flatMap((g) => (g.egid ? [g.egid] : [])))];
  const n = ersetzt.length;
  return `${n} bestehende${n === 1 ? 's Gebäude' : ' Gebäude'} der amtlichen Vermessung auf der Parzelle weggelassen (Ersatzbau angenommen)`
    + `${egid.length ? `, EGID ${egid.join(', ')}` : ''}: ${n === 1 ? 'zählt' : 'zählen'} nicht als Nachbargebäude und nicht für den Gebäudeabstand.`;
}

/** Ringe (x, y) aus WKT-Polygonen (die Umrisse g3:umriss des Kerns, mit oder ohne CRS). */
export function ringeAusWkt(wkt: string): Pt[][] {
  return [...wkt.matchAll(/\(\(([^()]*)\)/g)].map((m) => m[1].split(',').map((p) => p.trim().split(/\s+/).slice(0, 2).map(Number) as Pt))
    .filter((r) => r.length >= 3 && r.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])));
}

/** Nachbarn zu mehreren Umrissen aus denselben Flächen. */
export function nachbarnZuUmrissen(flaechen: readonly BodenFlaeche[], umrisse: readonly Pt[][]): Nachbargebaeude[] {
  const eigene = new Set<string>(), je = new Map<string, Nachbargebaeude>();
  const alle = flaechen.filter((f) => f.art === 'gebaeude').flatMap((f) => f.polygone.map((p) => p[0]));
  for (const u of umrisse) {
    const nb = nachbargebaeude(flaechen, u);
    const gefunden = new Set(nb.map((n) => JSON.stringify(n.umriss)));
    for (const a of alle) { const s = JSON.stringify(a); if (!gefunden.has(s) && abstandZwischenUmrissen(u, a) <= SUCHRAND_M) eigene.add(s); }
    for (const n of nb) { const s = JSON.stringify(n.umriss); const v = je.get(s); if (!v || n.abstand < v.abstand) je.set(s, n); }
  }
  return [...je.entries()].filter(([s]) => !eigene.has(s)).map(([, n]) => n).sort((p, q) => p.abstand - q.abstand);
}

/** Die Nachbargebäude der Parzelle `parzelle` zu den Umrissen (WKT) der Baukörper. */
export async function nachbarnAusUmrissen(umrisse: readonly string[], parzelle: readonly Pt[],
  hole: typeof fetchBodenbedeckung = fetchBodenbedeckung): Promise<NachbarAntwort> {
  const ringe = umrisse.flatMap(ringeAusWkt);
  if (!ringe.length) return { avGebaeude: [], leer: true, grund: KEIN_UMRISS, nachbarn: [], fehler: [`avGebaeude: ${KEIN_UMRISS}`] };
  const punkte = [...parzelle, ...ringe.flat()];
  let flaechen = await hole(punkte, { noCache: true });
  const fehler: string[] = [];
  if (!flaechen?.length) {
    fehler.push(`avGebaeude: Bodenbedeckung ${flaechen ? 'leer (0 Flächen)' : 'ohne Antwort'}, einmal wiederholt`);
    flaechen = await hole(punkte, { noCache: true });
  }
  if (!flaechen?.length) {
    const grund = flaechen ? KEINE_BODENBEDECKUNG : NICHT_ERREICHBAR;   // null: kein HTTP-Ergebnis (Netz, Status, JSON)
    fehler.push(`avGebaeude: ${grund}`);
    return { avGebaeude: [], leer: true, grund, nachbarn: [], fehler };
  }
  const ohne = ohneGebaeudeAufParzelle(flaechen, parzelle);
  const nachbarn = nachbarnZuUmrissen(ohne.flaechen, ringe);
  const h = ersatzbauHinweis(ohne.ersetzt);
  return { avGebaeude: avGebaeudeEintraege(nachbarn), nachbarn, fehler, ...(ohne.ersetzt.length ? { ersetzt: ohne.ersetzt } : {}), ...(h ? { hinweise: [h] } : {}) };
}
