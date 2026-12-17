/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * TS.I Schritt 3a: der Kontext der Parzelle (Geodienste und Flags aus `Kontext`) als RDF, so wie
 * messwerte_sparql.schreibe_modell (Tag python-referenz) ihn vor den Rezepten in den Faktengraphen schreibt:
 * Parzelle, AV-Gebäude, Verkehrsbaulinien, Wald- und Gewässerabstandslinien, Waldgrenzen, Strassengebiet, Bodenflächen,
 * je mit `geo:hasGeometry <iri:geometrie>` und `geo:asWKT`, dazu Label, Bodenart, Quelle und die
 * Flags ohneWald-/ohneGewaesserabstandslinie an der Parzelle. Ohne fs und Netz.
 * Feste Kennungen wie beim IFC (GlobalId). Die Parzelle heisst `urn:egrid:<EGRID>`, ein Strassengebiet
 * (Liegenschaft) ebenso, ein AV-Gebäude `urn:egid:<EGID>`, jeweils mit `dct:identifier`. Ohne Kennung (gespeicherte
 * Kontext-Dateien, Gebäude ohne GWR-Eintrag) oder bei doppelter Kennung in einer Liste bleibt die bisherige IRI
 * (`urn:parzelle:eigene`, `urn:<art>:<i>`); dann ist die IRI nur innerhalb des Laufs eindeutig.
 * Klasse, Stamm, Kennung und Reihenfolge je Liste kommen aus der Ontologie (kontext.ttl, zuordnung.ts).
 * Jedes Objekt nennt seinen Datensatz im Quellenregister (dct:source, ontologie/extern/QUELLEN.ttl) und, wo der
 * Dienst ihn liefert, seinen Datenstand (dct:modified, xsd:date). Abrufzeit und Hash der Antworten stehen im Protokoll des Laufs.
 */

import { ZUORDNUNG_VORGABE, type Kontextebene } from './zuordnung.ts';
import { sha256Hex } from './sha256.ts';

export interface Term { termType: string; value: string }
export interface Quad { subject: Term; predicate: Term; object: Term }
export interface DataFactory {
  namedNode(v: string): Term;
  literal(v: string, langOrDt?: string | Term): Term;
  quad(s: Term, p: Term, o: Term): Quad;
}

/** Ein Eintrag eines Geodienstes wie `Geodienst` in src/index.ts */
export interface KontextEintrag { wkt: string; merkmale?: { label?: string; bodenArt?: string; quelle?: string; strassenname?: string; egrid?: string; egid?: string; objid?: string; datenstand?: string } }
export interface KontextEingabe {
  geodienste?: Partial<Record<'parzelle' | 'avGebaeude' | 'verkehrsbaulinien' | 'waldabstandslinien' | 'waldgrenzen'
    | 'gewaesserabstandslinien' | 'strassengebiet' | 'bodenflaechen' | 'gewaesserraum', KontextEintrag[]>>;
  ohneWaldabstandslinie?: boolean;
  ohneGewaesserabstandslinie?: boolean;
}

const RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type', RDFS_LABEL = 'http://www.w3.org/2000/01/rdf-schema#label';
const GEO = 'http://www.opengis.net/ont/geosparql#', IVHBA = 'https://w3id.org/ivhb/ableitung#';
const XSD_BOOLEAN = 'http://www.w3.org/2001/XMLSchema#boolean', DCT = 'http://purl.org/dc/terms/', XSD_DATE = 'http://www.w3.org/2001/XMLSchema#date';

/** IRI der eigenen Parzelle ohne EGRID (früher immer). */
export const PARZELLE_OHNE_EGRID = 'urn:parzelle:eigene';

/**
 * Die IRIs einer Liste: `urn:<kennung>:<wert>`, wo die Kennung da und in der Liste eindeutig ist, sonst `urn:<stamm>:<i>`.
 * Kennung `objid` (Objekt-ID der Quelle, nur innerhalb des Datensatzes eindeutig, darum mit Stamm):
 * `urn:<stamm>:objid:<objid>` mit dct:identifier; fehlt sie (gespeicherte Kontext-Dateien), heisst das Objekt
 * `urn:<stamm>:geo:<sha256(Quelle + Zeilenumbruch + WKT), 16 Zeichen>`, ohne dct:identifier (keine Kennung der Quelle).
 * Doppelte Werte in der Liste: wie bisher `urn:<stamm>:<i>`.
 */
export function kontextIris(ebene: Pick<Kontextebene, 'stamm' | 'kennung' | 'quelle'>, eintraege: readonly KontextEintrag[]): Array<{ iri: string; kennung?: string }> {
  const { stamm, kennung: art } = ebene;
  const wert = (e: KontextEintrag) => (art ? e.merkmale?.[art]?.trim() || undefined : undefined);
  const roh = eintraege.map((e) => {
    const w = wert(e);
    if (art !== 'objid') return w ? { iri: `urn:${art}:${w}`, kennung: w } : undefined;
    if (w) return { iri: `urn:${stamm}:objid:${encodeURIComponent(w)}`, kennung: w };
    return { iri: `urn:${stamm}:geo:${sha256Hex(`${ebene.quelle ?? ''}\n${e.wkt}`).slice(0, 16)}` };
  });
  const zahl = new Map<string, number>();
  for (const r of roh) if (r) zahl.set(r.iri, (zahl.get(r.iri) ?? 0) + 1);
  return roh.map((r, i) => (r && zahl.get(r.iri) === 1 ? r : { iri: `urn:${stamm}:${i}` }));
}

/** Zahl der Objekte je Art der IRI in einer Liste (kontextIris). */
export interface KennungsZahl { kennung: number; hash: number; indexDoppelt: number; indexOhne: number }
/**
 * Wie viele Objekte je Ebene eine feste Kennung, einen Hash oder den Rückfall `urn:<stamm>:<i>` bekommen
 * (indexDoppelt: Kennung oder Hash doppelt in der Liste; indexOhne: Ebene ohne objid-Rückfall und ohne Kennung, z. B. Gebäude ohne EGID).
 * Für das Protokoll eines Laufs (cli/pruefe.mjs), ändert den Graphen nicht. Nur Ebenen mit Kennung.
 */
export function kennungsArten(k: KontextEingabe, zuordnung: readonly Kontextebene[] = ZUORDNUNG_VORGABE): Record<string, KennungsZahl> {
  const aus: Record<string, KennungsZahl> = {};
  for (const ebene of zuordnung.filter((e) => e.kennung)) {
    const liste = k.geodienste?.[ebene.schluessel as keyof NonNullable<KontextEingabe['geodienste']>] ?? [];
    if (!liste.length) continue;
    const z: KennungsZahl = { kennung: 0, hash: 0, indexDoppelt: 0, indexOhne: 0 };
    const iris = ebene.reihenfolge === 0 ? [{ iri: parzellenIri(k, zuordnung) }] : kontextIris(ebene, liste);
    iris.forEach(({ iri }, i) => {
      if (iri === PARZELLE_OHNE_EGRID || iri === `urn:${ebene.stamm}:${i}`) {
        const hatWert = ebene.kennung === 'objid' || !!liste[i]?.merkmale?.[ebene.kennung!]?.trim();
        if (hatWert) z.indexDoppelt++; else z.indexOhne++;
      } else if (iri.startsWith(`urn:${ebene.stamm}:geo:`)) z.hash++;
      else z.kennung++;
    });
    aus[ebene.schluessel] = z;
  }
  return aus;
}

/** IRI der eigenen Parzelle im Kontext (über die EGRID, sonst PARZELLE_OHNE_EGRID). */
export function parzellenIri(k: KontextEingabe, zuordnung: readonly Kontextebene[] = ZUORDNUNG_VORGABE): string {
  const p = k.geodienste?.parzelle?.[0], z = zuordnung.find((e) => e.reihenfolge === 0);
  const r = p && z ? kontextIris(z, [p])[0] : undefined;
  return r?.kennung ? r.iri : PARZELLE_OHNE_EGRID;
}

/** Kontext als Quads (Reihenfolge wie schreibe_modell; der Graph ist eine Menge). `zuordnung`: die Tabelle aus kontext.ttl (zuordnungAusQuads). */
export function kontextAlsRdf(df: DataFactory, k: KontextEingabe, zuordnung: readonly Kontextebene[] = ZUORDNUNG_VORGABE): Quad[] {
  const N = (v: string) => df.namedNode(v);
  const aus: Quad[] = [];
  const add = (s: string, p: string, o: Term) => aus.push(df.quad(N(s), N(p), o));
  const geometrie = (s: string, ebene: Kontextebene, e: KontextEintrag, kennung?: string) => {
    add(s, RDF_TYPE, N(ebene.klasse));
    add(s, GEO + 'hasGeometry', N(s + ':geometrie'));
    add(s + ':geometrie', GEO + 'asWKT', df.literal(e.wkt, N(GEO + 'wktLiteral')));
    if (kennung) add(s, DCT + 'identifier', df.literal(kennung));
    if (ebene.quelle) add(s, DCT + 'source', N(ebene.quelle));
    if (e.merkmale?.datenstand) add(s, DCT + 'modified', df.literal(e.merkmale.datenstand, N(XSD_DATE)));
    // Verweise auf amtliche URIs nach kontext.ttl ivhba:verweis; ohne Merkmal keiner
    for (const v of ebene.verweise ?? []) {
      const wert = (e.merkmale as Record<string, unknown> | undefined)?.[v.merkmal];
      if (typeof wert === 'string') for (const w of wert.split(/\s+/).filter(Boolean)) add(s, v.praedikat, N(v.stamm + encodeURIComponent(w)));
    }
  };
  const g = k.geodienste ?? {};
  // parzelle_aus_lauf: eine Parzelle oder keine; leerer Text wie «keine»
  const parzelle = g.parzelle?.[0]?.wkt;
  const piri = parzellenIri(k, zuordnung);
  const pz = zuordnung.find((e) => e.reihenfolge === 0);
  if (!pz) throw new Error('kontextAlsRdf: keine Ebene für die eigene Parzelle (ivhba:reihenfolge 0) in der Zuordnung');
  if (parzelle) geometrie(piri, pz, g.parzelle![0], piri === PARZELLE_OHNE_EGRID ? undefined : g.parzelle?.[0]?.merkmale?.egrid?.trim());
  for (const ebene of zuordnung.filter((e) => e.reihenfolge > 0)) {
    const art = ebene.schluessel as keyof NonNullable<KontextEingabe['geodienste']>;
    const liste = g[art] ?? [];
    const iris = kontextIris(ebene, liste);
    liste.forEach((e, i) => {
      const s = iris[i].iri;
      geometrie(s, ebene, e, iris[i].kennung);
      const m = e.merkmale ?? {};
      if (art === 'avGebaeude' && m.label) add(s, RDFS_LABEL, df.literal(m.label));
      if (art === 'strassengebiet' && m.strassenname) add(s, RDFS_LABEL, df.literal(m.strassenname));
      if (art === 'bodenflaechen') {
        add(s, IVHBA + 'bodenArt', df.literal(m.bodenArt ?? ''));
        add(s, IVHBA + 'quelle', df.literal(m.quelle ?? ''));
      }
    });
  }
  // Wald- oder Gewässerabstandslinien: Ebene da, keine Linie in Kraft; nur mit Parzelle (wie schreibe_modell)
  const wahr = () => df.literal('true', N(XSD_BOOLEAN));
  if (parzelle && k.ohneWaldabstandslinie) add(piri, IVHBA + 'ohneWaldabstandslinie', wahr());
  if (parzelle && k.ohneGewaesserabstandslinie) add(piri, IVHBA + 'ohneGewaesserabstandslinie', wahr());
  return aus;
}
