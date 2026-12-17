/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Aus apps/viewer/src/lib/baurecht-kern/umgebung.ts in den Kern verschoben, unverändert.
 * TS.V4: Geodienste für den Prüfkern wie kontext_py (pakete/baurecht/test/kette/kontext_py.py im Repo pruefung). kontext_py liest
 * die Umgebungsdatei PARZELLE_<gemeinde>_umgebung.json; diese Datei schreiben
 *   - tools/gis/umgebung-wfs.js (D.6): WFS GIS-ZH OGDZHWFS, Kasten = eigene Liegenschaft ± 60 m, Liegenschaften, Bodenbedeckung,
 *     Strassenachsen; Strassengebiet = Anteil Bodenbedeckung «Strasse|Trottoir|Verkehrsinsel» auf dem 0.5-m-Raster ab 50 %;
 *   - tools/gis/abstandslinien_d8.py (D.8): die Abstandslinien-Ebenen im selben Kasten.
 * Die Umwandlung in WKT ist die von tools/dispatcher/messwerte_sparql.py (verkehrsbaulinien_, waldabstandslinien_,
 * gewaesserabstandslinien_, waldgrenzen_, strassengebiet_, av_bodenflaechen_aus_umgebung; av_gebaeude_aus_lauf).
 * Abgefragt wird genau dieser Dienst mit genau diesen Ebenen, ohne Zuschnitt (alle Objekte, die den Kasten berühren).
 * Anders als D.6: die eigene Liegenschaft kommt nicht über die EGRID, sondern als die Liegenschaft, die den Parzellenring des
 * Laufs enthält (der Kasten ist danach derselbe).
 */

import type { Geodienst, GeodienstSchluessel } from '../index.ts';
import { datumIso, QUELLE } from './protokoll.ts';
import { ANFRAGE_TIMEOUT_MS, grundAusfall, mitWiederholung, type QuellenStatus } from './ausfall.ts';
import { bfsVon, bodenArtVon } from './bodenbedeckung.ts';
import { MESSPARAMETER } from '../messparameter-vorgabe.ts';

type Pt = readonly [number, number];
type Ring = readonly Pt[];
type Poly = readonly Ring[];
type Box = readonly [number, number, number, number];

export const WFS_GISZH = 'https://maps.zh.ch/wfs/OGDZHWFS';
const SRS = 'urn:ogc:def:crs:EPSG::2056';
/** umgebung-wfs.js umgebungHolen(egrid, rand = 60) */
export const RAND_M = 60;
export const EBENEN = {
  liegenschaften: 'ms:ogd-0404_arv_basis_avzh_liegenschaften_f',
  bodenbedeckung: 'ms:ogd-0401_arv_basis_avzh_bodenbedeckung_f',
  strassenachsen: 'ms:ogd-0476_arv_basis_avzh_strassenachsen_l',
  verkehrsbaulinien: 'ms:ogd-0158_arv_basis_abstandslinie_baulinie_l',
  waldabstandslinien: 'ms:ogd-0152_arv_basis_abstandslinie_wald_l',
  gewaesserabstandslinien: 'ms:ogd-0153_arv_basis_abstandslinie_gewaesser_l',
  waldgrenzen: 'ms:ogd-0150_arv_basis_abstandslinie_waldgrenze_l',
  gewaesserraum: 'ms:ogd-0185_arv_basis_gewaesserraum_f',   // ERS.2
} as const;
export type Ebene = keyof typeof EBENEN;

export interface WfsFeature { geometry?: { type?: string; coordinates?: unknown } | null; properties?: Record<string, unknown> | null }
/** Eine GetFeature-Abfrage einer Ebene im Kasten; für Tests ersetzbar. */
export type WfsAbfrage = (ebene: Ebene, kasten: Box) => Promise<WfsFeature[]>;

/** Die Datensätze der Ebenen im Quellenregister (ontologie/extern/QUELLEN.ttl) */
export const QUELLE_EBENE: Record<Ebene, string> = {
  liegenschaften: QUELLE + 'giszh-ogd-0404', bodenbedeckung: QUELLE + 'giszh-ogd-0401', strassenachsen: QUELLE + 'giszh-ogd-0476',
  verkehrsbaulinien: QUELLE + 'giszh-ogd-0158', waldabstandslinien: QUELLE + 'giszh-ogd-0152', gewaesserabstandslinien: QUELLE + 'giszh-ogd-0153',
  waldgrenzen: QUELLE + 'giszh-ogd-0150', gewaesserraum: QUELLE + 'giszh-ogd-0185',
};

/** Wie wfsAbfrage, mit eigenem fetch je Ebene (protokollFetch). */
export const wfsAbfrageMit = (fetchJe: (ebene: Ebene) => typeof fetch): WfsAbfrage => (ebene, kasten) => wfsTyp(EBENEN[ebene], kasten, fetchJe(ebene));
/** Eine GetFeature-Abfrage eines Typs (TYPENAMES) im Kasten (auch für die projektierten Ebenen, ERS.2). */
export async function wfsTyp(typ: string, kasten: Box, f: typeof fetch): Promise<WfsFeature[]> {
  const p = new URLSearchParams({ SERVICE: 'WFS', VERSION: '2.0.0', REQUEST: 'GetFeature', OUTPUTFORMAT: 'geojson', SRSNAME: SRS,
    TYPENAMES: typ, BBOX: `${kasten.join(',')},${SRS}` });
  const r = await f(`${WFS_GISZH}?${p}`, { signal: AbortSignal.timeout(ANFRAGE_TIMEOUT_MS) });   // API.1: 20 s (vorher 30 s), dann einmal wiederholt
  if (!r.ok) throw new Error(`WFS ${typ}: HTTP ${r.status}`);
  const d = (await r.json()) as { features?: unknown };
  if (!Array.isArray(d.features)) throw new Error(`WFS ${typ}: keine features`);
  return d.features as WfsFeature[];
}
export const wfsAbfrage: WfsAbfrage = wfsAbfrageMit(() => (i, o) => fetch(i, o));

// ---------------------------------------------------------------------------------- Geometrie wie umgebung-wfs.js

const polys = (g: WfsFeature['geometry']): Poly[] => {
  const c = g?.coordinates as Poly[] | Poly | undefined;
  return g?.type === 'Polygon' ? [c as Poly] : g?.type === 'MultiPolygon' ? (c as Poly[]) : [];
};
const linien = (g: WfsFeature['geometry']): Ring[] => {
  const c = g?.coordinates as Ring[] | Ring | undefined;
  return g?.type === 'LineString' ? [c as Ring] : g?.type === 'MultiLineString' ? (c as Ring[]) : [];
};
const imRing = (p: Pt, ring: Ring) => {
  let innen = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) innen = !innen;
  }
  return innen;
};
const imPoly = (p: Pt, poly: Poly) => imRing(p, poly[0]) && !poly.slice(1).some((h) => imRing(p, h));
const SCHRITT = 0.5;
/** umgebung-wfs.js anteilStrasse: Anteil der Rasterpunkte (0.5 m) der Liegenschaft in einer Strassenfläche, auf 3 Stellen. */
export function anteilStrasse(ps: readonly Poly[], strassenFlaechen: readonly Poly[]): number | null {
  let innen = 0, strasse = 0;
  // Kasten je Strassenfläche vorab (nur für die Zeit): ausserhalb des Kastens ihres Aussenrings liegt kein Punkt in der Fläche
  const kaesten = strassenFlaechen.map((s) => { const xs = s[0].map((c) => c[0]), ys = s[0].map((c) => c[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; });
  const inStrasse = (p: Pt) => strassenFlaechen.some((s, i) => { const k = kaesten[i]; return p[0] >= k[0] && p[0] <= k[2] && p[1] >= k[1] && p[1] <= k[3] && imPoly(p, s); });
  for (const poly of ps) {
    const rx = poly[0].map((c) => c[0]), ry = poly[0].map((c) => c[1]);
    const x1 = Math.max(...rx), y1 = Math.max(...ry);
    for (let x = Math.min(...rx) + SCHRITT / 2; x < x1; x += SCHRITT) {
      for (let y = Math.min(...ry) + SCHRITT / 2; y < y1; y += SCHRITT) {
        const p: Pt = [x, y];
        if (!imPoly(p, poly)) continue;
        innen++;
        if (inStrasse(p)) strasse++;
      }
    }
  }
  return innen > 0 ? Math.round((strasse / innen) * 1000) / 1000 : null;
}
/** umgebung-wfs.js punkteEntlang: Punkte je 1 m entlang der Linien. */
const punkteEntlang = (ls: readonly Ring[]): Pt[] => ls.flatMap((l) => l.slice(1).flatMap((b, i) => {
  const a = l[i];
  const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])));
  return Array.from({ length: n }, (_, k): Pt => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
}));
// Verkehrsfläche wie in der Bodenart (ivhba:MP_Boden_Strasse, kontext.ttl), nicht mit eigener Liste
const istStrasse = (f: WfsFeature) => bodenArtVon(String(f.properties?.art ?? ''), String(f.properties?.artzh ?? '')) === 'strasse';

// ---------------------------------------------------------------------------------- WKT wie messwerte_sparql.py

const CRS = '<http://www.opengis.net/def/crs/EPSG/0/2056> ';
const xy = (q: readonly number[]) => `${q[0]} ${q[1]}`;
/** Python: (list(r) + list(r[:1])), der erste Punkt wird immer angehängt (die WFS-Ringe sind schon geschlossen). */
const ringText = (r: Ring) => [...r, ...r.slice(0, 1)].map(xy).join(', ');
const multipolygon = (ps: readonly Poly[]) => {
  const t = ps.filter((p) => p.length && p[0].length >= 3).map((p) => `(${p.map((r) => `(${ringText(r)})`).join(', ')})`);
  return t.length ? `${CRS}MULTIPOLYGON (${t.join(', ')})` : undefined;
};
const linestring = (pts: readonly (readonly number[])[]) => `${CRS}LINESTRING (${pts.map(xy).join(', ')})`;
const text = (v: unknown) => (typeof v === 'string' ? v : '');

/** Abstandslinien einer Ebene, gerichtet: «rechts» umgedreht, so liegt die wirksame Seite links (messwerte_sparql.py). */
function gerichtet(features: readonly WfsFeature[], passt: (e: Record<string, unknown>) => boolean): Geodienst[] {
  const out: Geodienst[] = [];
  for (const f of features) {
    const e = f.properties ?? {};
    if (!passt(e) || (e.wirksamkeit !== 'links' && e.wirksamkeit !== 'rechts')) continue;
    const datenstand = datumIso(e.publiziertab);   // Datenstand des Objekts
    const teile = linien(f.geometry);
    teile.forEach((teil, t) => {
      const pts = teil.map((q) => q.slice(0, 2));
      if (pts.length < 2) return;
      const objid = objidVon(e, t, teile.length);
      const merkmale = { ...(objid ? { objid } : {}), ...(datenstand ? { datenstand } : {}) };
      out.push({ wkt: linestring(e.wirksamkeit === 'rechts' ? pts.reverse() : pts), ...(Object.keys(merkmale).length ? { merkmale } : {}) });
    });
  }
  return out;
}
/** Objekt-ID der Quelle (Feld objid, INTERLIS-OID); bei mehrteiligen Linien mit «-<Teil>» (0-basiert, Reihenfolge der Quelle). */
function objidVon(e: Record<string, unknown>, teil: number, teile: number): string | undefined {
  const o = typeof e.objid === 'string' || typeof e.objid === 'number' ? String(e.objid).trim() : '';
  return o ? (teile > 1 ? `${o}-${teil}` : o) : undefined;
}

export interface Nachbar { bezeichnung?: string; umriss: readonly Pt[]; egid?: string; datenstand?: string; bfs?: string; adresse?: string }

export interface Umgebung {
  geodienste: Partial<Record<GeodienstSchluessel, Geodienst[]>>;
  ohneWaldabstandslinie?: boolean;
  ohneGewaesserabstandslinie?: boolean;
  kasten?: Box;
  /** Geodienste, die ohne Bodenbedeckung blieben (auch nach der Wiederholung), je Schlüssel der Grund; API.1: auch die Geodienste
   *  einer Ebene, die nach einer Wiederholung nicht antwortete (Grund «nicht prüfbar (Quelle …)») */
  leer?: Partial<Record<GeodienstSchluessel, string>>;
  /** API.1: Stand je abgefragter Ebene (ok, Fehler, Zeitüberschreitung) */
  status?: QuellenStatus[];
  fehler: string[];
}

/** API.1: Name der Ebene für Hinweis und Grund */
export const EBENE_NAME: Record<Ebene, string> = {
  liegenschaften: 'Liegenschaften', bodenbedeckung: 'Bodenbedeckung', strassenachsen: 'Strassenachsen', verkehrsbaulinien: 'Baulinien',
  waldabstandslinien: 'Waldabstandslinien', gewaesserabstandslinien: 'Gewässerabstandslinien', waldgrenzen: 'Waldgrenzen', gewaesserraum: 'Gewässerraum',
};
/** API.1: welche Geodienste fehlen, wenn eine Ebene ausfällt (die Bodenbedeckung über bodenGrund) */
const LEER_JE_EBENE: ReadonlyArray<[Ebene, GeodienstSchluessel[]]> = [
  ['liegenschaften', ['strassengebiet']], ['strassenachsen', ['strassengebiet']], ['verkehrsbaulinien', ['verkehrsbaulinien']],
  ['waldabstandslinien', ['waldabstandslinien']], ['gewaesserabstandslinien', ['gewaesserabstandslinien']], ['waldgrenzen', ['waldgrenzen']],
  ['gewaesserraum', ['gewaesserraum']],
];
const DIENST_GISZH = 'maps.zh.ch';

/** Gründe, wenn die Bodenbedeckung ausbleibt (Kontext.leer, r3) */
export const KEINE_BODENBEDECKUNG = 'Geodienst lieferte keine Bodenbedeckung';
export const NICHT_ERREICHBAR = 'Geodienst nicht erreichbar';

/** Gesamtzeit für die Ebenen nach der eigenen Liegenschaft (je Abfrage 20 s, API.1): danach werden die übrigen nicht mehr abgefragt. */
const GESAMT_MS = 90_000;

/** Ein Punkt sicher im Ring (auch bei L- oder U-Form): auf der waagrechten Linie durch die mittlere Höhe die Mitte des ersten
 *  Abschnitts im Ring (Schnitte mit den Kanten, sortiert). Die Linie liegt leicht neben einer Eckhöhe. */
export function innererPunkt(ring: readonly Pt[]): Pt {
  const ys = ring.map((p) => p[1]);
  let y = (Math.min(...ys) + Math.max(...ys)) / 2;
  if (ys.includes(y)) y += 1e-6;
  const xs: number[] = [];
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y)) xs.push(xi + ((y - yi) * (xj - xi)) / (yj - yi));
  }
  xs.sort((a, b) => a - b);
  return xs.length >= 2 ? [(xs[0] + xs[1]) / 2, y] : [ring[0][0], ring[0][1]];
}

const kastenVon = (ps: readonly Poly[], rand: number): Box => {
  const alle = ps.flat(2);
  const xs = alle.map((c) => c[0]), ys = alle.map((c) => c[1]);
  return [Math.min(...xs) - rand, Math.min(...ys) - rand, Math.max(...xs) + rand, Math.max(...ys) + rand];
};

/** av_gebaeude_aus_lauf: Ring geschlossen, nur Umrisse mit mindestens drei Punkten, label = bezeichnung. */
export function avGebaeudeEintraege(nachbarn: readonly Nachbar[]): Geodienst[] {
  return nachbarn.filter((n) => n.umriss.length >= 3).map((n) => {
    const u = n.umriss, r = u[0][0] === u[u.length - 1][0] && u[0][1] === u[u.length - 1][1] ? u : [...u, u[0]];
    const merkmale = { ...(n.bezeichnung ? { label: n.bezeichnung } : {}), ...(n.egid ? { egid: n.egid } : {}), ...(n.datenstand ? { datenstand: n.datenstand } : {}),
      ...(n.bfs ? { bfs: n.bfs } : {}), ...(n.adresse ? { adresse: n.adresse } : {}) };   // bfs, adresse
    return { wkt: `${CRS}POLYGON ((${r.map(xy).join(', ')}))`, ...(Object.keys(merkmale).length ? { merkmale } : {}) };
  });
}

/**
 * Geodienste wie kontext_py für die Parzelle `parzelle` (Ring des Laufs, LV95). `nachbarn`: die AV-Gebäude des Laufs
 * (resultate.gebaeudeabstand.nachbarn, aus dem eigenen Umriss gesucht; dieselbe Quelle wie av_gebaeude_aus_lauf).
 * Eine Ebene, die nicht antwortet, fehlt im Ergebnis und steht in `fehler`.
 */
/** WFS.2: führt `f` für alle Einträge aus, höchstens `n` gleichzeitig; das Ergebnis steht in der Reihenfolge der Einträge. */
export async function jeHoechstens<T, R>(n: number, eintraege: readonly T[], f: (x: T) => Promise<R>): Promise<R[]> {
  const aus: R[] = new Array(eintraege.length);
  let naechster = 0;
  const arbeiter = async () => { while (naechster < eintraege.length) { const i = naechster++; aus[i] = await f(eintraege[i]); } };
  await Promise.all(Array.from({ length: Math.min(n, eintraege.length) }, arbeiter));
  return aus;
}
/** WFS.2: so viele WFS-Abfragen gleichzeitig */
export const WFS_GLEICHZEITIG = 4;

export async function umgebungHolen(parzelle: readonly Pt[], nachbarn?: readonly Nachbar[], wfs: WfsAbfrage = wfsAbfrage): Promise<Umgebung> {
  const fehler: string[] = [];
  const g: Partial<Record<GeodienstSchluessel, Geodienst[]>> = {};
  if (parzelle.length >= 3) g.parzelle = [{ wkt: `${CRS}POLYGON ((${parzelle.map(xy).join(', ')}))` }];
  // Ohne `nachbarn` sucht der Kern die Nachbargebäude selbst (Kontext.nachbarn, K1b); dann keine Meldung
  if (nachbarn) g.avGebaeude = avGebaeudeEintraege(nachbarn);

  // Kasten: eigene Liegenschaft ± 60 m (D.6). Die eigene ist die, deren Fläche einen inneren Punkt der Parzelle enthält.
  const m = innererPunkt(parzelle);
  // API.1: jede Ebene ohne Antwort einmal wiederholt; der Stand je Ebene steht in `status`
  const status: QuellenStatus[] = [];
  // WFS.2: Fehler und Stand je Abfrage erst gesammelt, damit sie bei gleichzeitigen Abfragen in der Reihenfolge von EBENEN stehen
  const holeEinzeln = async (e: Ebene, k: Box) => {
    const r = await mitWiederholung(EBENE_NAME[e], DIENST_GISZH, () => wfs(e, k));
    const f = r.fehler.map((x) => `${e}: ${String(x)}`);
    if (r.fehler.length) f.push(`${e}: ${r.wert ? 'nach einer Wiederholung geladen' : 'auch nach einer Wiederholung ohne Antwort'}`);
    return { wert: r.wert, f, st: r.status };
  };
  const hole = async (e: Ebene, k: Box): Promise<WfsFeature[] | undefined> => {
    const r = await holeEinzeln(e, k);
    fehler.push(...r.f); status.push(r.st);
    return r.wert;
  };
  const ausfall = (e: Ebene) => status.find((s) => s.name === EBENE_NAME[e] && s.status !== 'ok');
  const lg = await hole('liegenschaften', kastenVon([[parzelle]], 0));
  const eigen = lg?.find((f) => polys(f.geometry).some((p) => imPoly(m, p)));
  if (!eigen) {
    if (lg) { fehler.push('Liegenschaften: keine Liegenschaft enthält die Parzelle'); return { geodienste: g, fehler, status }; }
    // ohne Liegenschaften kein Kasten: alle Ebenen fehlen
    const grund = grundAusfall(ausfall('liegenschaften')!);
    const leer: Partial<Record<GeodienstSchluessel, string>> = {};
    for (const s of ['strassengebiet', 'bodenflaechen', ...LEER_JE_EBENE.flatMap(([, ks]) => ks)] as GeodienstSchluessel[]) leer[s] = grund;
    return { geodienste: g, fehler, status, leer };
  }
  // BFS-Nummer der eigenen Liegenschaft an die Parzelle (Verweis auf die Gemeinde)
  const bfsEigen = bfsVon(eigen.properties?.bfsnr);
  if (bfsEigen && g.parzelle?.[0]) g.parzelle[0] = { ...g.parzelle[0], merkmale: { ...g.parzelle[0].merkmale, bfs: bfsEigen } };
  const kasten = kastenVon(polys(eigen.geometry), RAND_M);
  const roh: Partial<Record<Ebene, WfsFeature[]>> = {};
  const start = Date.now();
  // WFS.2: gleichzeitig (höchstens WFS_GLEICHZEITIG), zusammen höchstens GESAMT_MS; Fehler und Stand in der Reihenfolge von EBENEN
  const jeEbene = await jeHoechstens(WFS_GLEICHZEITIG, Object.keys(EBENEN) as Ebene[], async (e) => {
    const f: string[] = [], st: QuellenStatus[] = [];
    if (Date.now() - start > GESAMT_MS) {
      const grund = `nicht abgefragt (Geodienste über ${GESAMT_MS / 1000} s)`;
      f.push(`${e}: ${grund}`);
      st.push({ name: EBENE_NAME[e], dienst: DIENST_GISZH, status: 'zeitueberschreitung', zeit: new Date().toISOString(), versuche: 0, grund });
      return { f, st };
    }
    const r = await holeEinzeln(e, kasten);   // API.1: ohne Antwort einmal wiederholt
    roh[e] = r.wert; f.push(...r.f); st.push(r.st);
    // K1a 27.11.: maps.zh.ch gab für die Bodenbedeckung zweimal HTTP 200 mit 0 Flächen; im Kanton Zürich hat jeder Kasten
    // Bodenbedeckung, darum bei 0 Flächen einmal wiederholen; bleibt sie aus, steht es in `leer`
    if (e === 'bodenbedeckung' && roh[e] && !roh[e].length) {
      f.push('bodenbedeckung: leer (0 Flächen), einmal wiederholt');
      try { roh[e] = await wfs(e, kasten); } catch (err) { f.push(`${e}: ${String(err)}`); }
    }
    return { f, st };
  });
  for (const x of jeEbene) { fehler.push(...x.f); status.push(...x.st); }
  // K1c: 0 Treffer und keine Antwort (Netzfehler, HTTP-Status) getrennt; API.1: ohne Antwort mit Quelle und Art des Ausfalls
  const bodenGrund = roh.bodenbedeckung?.length ? undefined : roh.bodenbedeckung ? KEINE_BODENBEDECKUNG
    : (ausfall('bodenbedeckung') ? grundAusfall(ausfall('bodenbedeckung')!) : NICHT_ERREICHBAR);
  if (bodenGrund) fehler.push(`bodenbedeckung: ${bodenGrund}`);

  if (roh.bodenbedeckung) {
    // av_bodenflaechen_aus_umgebung: Text «art artzh», je Fläche ein MULTIPOLYGON
    g.bodenflaechen = roh.bodenbedeckung.flatMap((f) => {
      const t = [f.properties?.art, f.properties?.artzh].map(text).filter(Boolean).join(' ').trim();
      const w = multipolygon(polys(f.geometry));
      const datenstand = datumIso(f.properties?.bearbeitungsdatum);
      return t && w ? [{ wkt: w, merkmale: { bodenArt: t, quelle: 'AV-Bodenbedeckung (WFS GIS-ZH, Bestand)', ...(datenstand ? { datenstand } : {}) } }] : [];
    });
  }
  if (roh.liegenschaften && roh.bodenbedeckung && roh.strassenachsen) {
    // umgebung-wfs.js liegenschaften[].strassengebiet, strassen; strassengebiet_aus_umgebung (nicht die eigene)
    const strassenFlaechen = roh.bodenbedeckung.filter(istStrasse).flatMap((f) => polys(f.geometry));
    const achsen = roh.strassenachsen.map((a) => ({ a, pts: punkteEntlang(linien(a.geometry)) }));
    // die eigene: gleiche EGRID, ohne EGRID gleiche Geometrie (sonst fielen bei fehlendem Feld alle weg)
    const eigeneNr = eigen.properties?.egris_egrid, eigeneGeo = JSON.stringify(eigen.geometry);
    const istEigene = (f: WfsFeature) => (eigeneNr != null ? f.properties?.egris_egrid === eigeneNr : JSON.stringify(f.geometry) === eigeneGeo);
    g.strassengebiet = roh.liegenschaften.flatMap((f) => {
      if (istEigene(f)) return [];
      const ps = polys(f.geometry);
      const anteil = anteilStrasse(ps, strassenFlaechen);
      if (anteil === null || anteil < MESSPARAMETER.MP_Strassengebiet_Anteil_Min) return [];
      const namen = [...new Set(achsen.filter(({ pts }) => pts.some((p) => ps.some((poly) => imPoly(p, poly))))
        .map(({ a }) => `${a.properties?.art_txt}: ${a.properties?.text}`))].join('; ');
      const w = multipolygon(ps);
      const egrid = typeof f.properties?.egris_egrid === 'string' && f.properties.egris_egrid ? f.properties.egris_egrid : undefined;
      const datenstand = datumIso(f.properties?.bearbeitungsdatum);
      const bfs = bfsVon(f.properties?.bfsnr);   // für die Zuordnung zur Strasse im amtlichen Verzeichnis
      const merkmale = { ...(namen ? { strassenname: namen } : {}), ...(egrid ? { egrid } : {}), ...(datenstand ? { datenstand } : {}), ...(bfs ? { bfs } : {}) };
      return w ? [{ wkt: w, ...(Object.keys(merkmale).length ? { merkmale } : {}) }] : [];
    });
  } else fehler.push('strassengebiet: Liegenschaften, Bodenbedeckung oder Strassenachsen fehlen');
  if (roh.verkehrsbaulinien) {
    g.verkehrsbaulinien = gerichtet(roh.verkehrsbaulinien, (e) => e.typ_txt === 'Baulinie.Verkehr').map((e) => ({ wkt: e.wkt, merkmale: { quelle: 'WFS GIS-ZH', ...e.merkmale } }));
  }
  let ohneWald: boolean | undefined, ohneGewaesser: boolean | undefined;
  if (roh.waldabstandslinien) {
    g.waldabstandslinien = gerichtet(roh.waldabstandslinien, (e) => e.typ_txt === 'Waldabstandslinie' && e.rechtsstatus === 'inKraft');
    ohneWald = g.waldabstandslinien.length === 0 && !!g.parzelle;
  }
  if (roh.gewaesserabstandslinien) {
    g.gewaesserabstandslinien = gerichtet(roh.gewaesserabstandslinien, (e) => (e.rechtsstatus === undefined ? 'inKraft' : e.rechtsstatus) === 'inKraft');   // wie e.get("rechtsstatus", "inKraft"): null zählt nicht
    ohneGewaesser = g.gewaesserabstandslinien.length === 0 && !!g.parzelle;
  }
  if (roh.waldgrenzen) {
    g.waldgrenzen = roh.waldgrenzen.flatMap((f) => { const datenstand = datumIso(f.properties?.publiziertab);
      const teile = linien(f.geometry);
      return teile.flatMap((t, i) => {   // objid wie bei den Abstandslinien
        const p = t.map((q) => q.slice(0, 2));
        if (p.length < 2) return [];
        const objid = objidVon(f.properties ?? {}, i, teile.length);
        const merkmale = { ...(objid ? { objid } : {}), ...(datenstand ? { datenstand } : {}) };
        return [{ wkt: linestring(p), ...(Object.keys(merkmale).length ? { merkmale } : {}) }];
      }); });
  }
  if (roh.gewaesserraum) {   // ERS.2: Flächen in Kraft, je Fläche ein MULTIPOLYGON mit objid
    g.gewaesserraum = roh.gewaesserraum.flatMap((f) => {
      const e = f.properties ?? {};
      if (e.rechtsstatus !== 'inKraft') return [];
      const w = multipolygon(polys(f.geometry));
      const objid = objidVon(e, 0, 1), datenstand = datumIso(e.publiziertab);
      const merkmale = { ...(objid ? { objid } : {}), ...(datenstand ? { datenstand } : {}) };
      return w ? [{ wkt: w, ...(Object.keys(merkmale).length ? { merkmale } : {}) }] : [];
    });
  }
  const leer: Partial<Record<GeodienstSchluessel, string>> = bodenGrund ? { strassengebiet: bodenGrund, bodenflaechen: bodenGrund } : {};
  for (const [e, ks] of LEER_JE_EBENE) { const a = ausfall(e); if (a) for (const k of ks) leer[k] ??= grundAusfall(a); }   // API.1
  return {
    geodienste: g, kasten, fehler, status,
    ...(Object.keys(leer).length ? { leer } : {}),
    ...(ohneWald !== undefined ? { ohneWaldabstandslinie: ohneWald } : {}),
    ...(ohneGewaesser !== undefined ? { ohneGewaesserabstandslinie: ohneGewaesser } : {}),
  };
}
