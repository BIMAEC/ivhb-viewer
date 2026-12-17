/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Kennungen für die Verweise auf amtliche URIs (kontext.ttl ivhba:verweis). Nur Kennungen, keine Geometrie und
 * keine Werte daraus; die Regeln lesen sie nicht.
 *   - Gebäudeadresse: amtliches Gebäudeadressverzeichnis (geo.admin identify, Ebene ch.swisstopo.amtliches-gebaeudeadressverzeichnis),
 *     Felder bdg_egid (EGID) und adr_egaid (EGAID). Ein AV-Gebäude erhält die Adresse nur, wenn zu seiner EGID genau eine Adresse
 *     gefunden wird, sonst keine (Auftrag «nur bei eindeutiger Zuordnung»).
 * Erreicht die Antwort die Grenze `GRENZE`, kann sie abgeschnitten sein: dann kein Verweis und ein Eintrag in `fehler`.
 */
import type { Geodienst } from '../index.ts';
import type { Pt } from './geometrie2d.ts';

const IDENTIFY = 'https://api3.geo.admin.ch/rest/services/ech/MapServer/identify';
export const ADRESS_EBENE = 'ch.swisstopo.amtliches-gebaeudeadressverzeichnis';
/** Höchstzahl Treffer je Abfrage (Parameter limit); bei so vielen Treffern gilt die Antwort als möglicherweise abgeschnitten */
export const GRENZE = 200;
/** Rand um die Umrisse der AV-Gebäude für die Adresssuche, m (Adresspunkte liegen im oder am Gebäude) */
export const ADRESS_RAND_M = 5;

export type Kasten = readonly [number, number, number, number];

const kennung = (v: unknown): string | undefined =>
  (typeof v === 'number' && Number.isInteger(v) && v > 0 ? String(v) : typeof v === 'string' && /^[1-9]\d*$/.test(v.trim()) ? v.trim() : undefined);

/** Kasten (LV95) um Punkte, mit Rand; undefined ohne Punkte. */
export function kastenUm(punkte: readonly Pt[], rand: number): Kasten | undefined {
  if (!punkte.length) return undefined;
  const xs = punkte.map((p) => p[0]), ys = punkte.map((p) => p[1]);
  return [Math.min(...xs) - rand, Math.min(...ys) - rand, Math.max(...xs) + rand, Math.max(...ys) + rand];
}

/** geo.admin identify im Kasten: die Attribute je Treffer. Wirft bei HTTP-Fehler und bei Erreichen der Grenze. */
async function identify(ebene: string, kasten: Kasten, fetchImpl: typeof fetch): Promise<Record<string, unknown>[]> {
  const q = new URLSearchParams({ geometryType: 'esriGeometryEnvelope', geometry: kasten.map((v) => v.toFixed(1)).join(','), tolerance: '0',
    layers: `all:${ebene}`, sr: '2056', returnGeometry: 'false', limit: String(GRENZE) });
  const r = await fetchImpl(`${IDENTIFY}?${q}`, { signal: AbortSignal.timeout(20_000) });   // API.1: nie unbegrenzt warten
  if (!r.ok) throw new Error(`${ebene}: HTTP ${r.status}`);
  const j = await r.json() as { results?: Array<{ attributes?: Record<string, unknown>; properties?: Record<string, unknown> }> };
  const res = j.results ?? [];
  if (res.length >= GRENZE) throw new Error(`${ebene}: ${res.length} Treffer, Grenze ${GRENZE} erreicht (Antwort evtl. abgeschnitten), keine Verweise`);
  return res.map((x) => x.attributes ?? x.properties ?? {});
}

/** Adressen (EGAID) je EGID im Kasten. */
export async function adressenJeEgid(kasten: Kasten, fetchImpl: typeof fetch): Promise<Map<string, Set<string>>> {
  const aus = new Map<string, Set<string>>();
  for (const a of await identify(ADRESS_EBENE, kasten, fetchImpl)) {
    const egid = kennung(a.bdg_egid), egaid = kennung(a.adr_egaid);
    if (!egid || !egaid) continue;
    aus.set(egid, (aus.get(egid) ?? new Set()).add(egaid));
  }
  return aus;
}

/** AV-Gebäude mit merkmale.adresse, wo die EGID genau eine Adresse hat. `mehrdeutig`: EGIDs mit mehreren Adressen (kein Verweis). */
export function mitAdressen(gebaeude: readonly Geodienst[], adressen: ReadonlyMap<string, ReadonlySet<string>>): { gebaeude: Geodienst[]; mehrdeutig: string[] } {
  const mehrdeutig: string[] = [];
  const aus = gebaeude.map((g) => {
    const egid = g.merkmale?.egid, a = egid ? adressen.get(egid) : undefined;
    if (!a || a.size === 0) return g;
    if (a.size > 1) { mehrdeutig.push(egid!); return g; }
    return { ...g, merkmale: { ...g.merkmale, adresse: [...a][0] } };
  });
  return { gebaeude: aus, mehrdeutig };
}

// ---------------------------------------------------------------------------------------------------------------- Strasse
// Amtliches Strassenverzeichnis (Ebene ch.swisstopo.amtliches-strassenverzeichnis), Felder str_esid (ESID), stn_label (Name),
// com_fosnr (BFS-Nummer). Ein Strassengebiet erhält je Name seiner Achsen (merkmale.strassenname, «Art: Name; ...») die ESID,
// wenn im Kasten genau eine Strasse dieses Namens in derselben Gemeinde (merkmale.bfs) liegt.
export const STRASSEN_EBENE = 'ch.swisstopo.amtliches-strassenverzeichnis';

export interface Strasse { esid: string; name: string; bfs: string }

/** Strassen des amtlichen Verzeichnisses im Kasten. */
export async function strassenImKasten(kasten: Kasten, fetchImpl: typeof fetch): Promise<Strasse[]> {
  return (await identify(STRASSEN_EBENE, kasten, fetchImpl)).flatMap((a) => {
    const esid = kennung(a.str_esid), bfs = kennung(a.com_fosnr), name = typeof a.stn_label === 'string' ? a.stn_label.trim() : '';
    return esid && bfs && name ? [{ esid, name, bfs }] : [];
  });
}

/** Die Namen aus merkmale.strassenname («Art: Name; Art: Name»). */
export const strassennamen = (s: string | undefined): string[] =>
  [...new Set((s ?? '').split('; ').map((t) => (t.includes(': ') ? t.slice(t.indexOf(': ') + 2) : t).trim()).filter(Boolean))];

/** Strassengebiete mit merkmale.strasse (ESIDs, durch Leerzeichen getrennt), je Name nur bei genau einer Strasse in der Gemeinde. */
export function mitStrassen(gebiete: readonly Geodienst[], strassen: readonly Strasse[]): Geodienst[] {
  return gebiete.map((g) => {
    const bfs = g.merkmale?.bfs;
    if (!bfs) return g;
    const esids = strassennamen(g.merkmale?.strassenname).flatMap((n) => {
      const t = [...new Set(strassen.filter((s) => s.bfs === bfs && s.name === n).map((s) => s.esid))];
      return t.length === 1 ? t : [];
    });
    return esids.length ? { ...g, merkmale: { ...g.merkmale, strasse: [...new Set(esids)].join(' ') } } : g;
  });
}
