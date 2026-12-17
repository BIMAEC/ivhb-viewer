/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * TS.V: schmale Typen des Prüfkerns @pruefung/baurecht (pakete/baurecht/src/index.ts im Repo pruefung, per Vite-Alias).
 * Bewusst nur das, was der Viewer braucht: tsc des Viewers prüft den Kern nicht mit, der Kern hat seine eigene tsc.
 */
declare module '@pruefung/baurecht' {
  export type GeodienstSchluessel = 'parzelle' | 'avGebaeude' | 'verkehrsbaulinien' | 'waldabstandslinien' | 'waldgrenzen'
    | 'gewaesserabstandslinien' | 'strassengebiet' | 'bodenflaechen';
  export interface Geodienst {
    wkt: string;
    merkmale?: { label?: string; bodenArt?: string; quelle?: string; strassenname?: string };
  }
  export interface Kontext {
    ifclite: unknown;
    rdf: { fabrik: unknown; Store: unknown };
    werkzeuge?: unknown;
    ontologie?: Array<{ name: string; turtle: string }>;
    /** REC.1: ontologie/erlasse.ttl als Text, nur für Label, Link und Stand von Urteil.rechtsgrundlage (nicht im Regelgraphen) */
    erlasse?: string;
    terrain?: (umrisse: string[]) => Promise<string>;
    /** K1b: Nachbargebäude zu den Umrissen der Baukörper des Kerns (nachbarnAusUmrissen) */
    nachbarn?: (umrisse: string[]) => Promise<NachbarAntwort>;
    geodienste?: Partial<Record<GeodienstSchluessel, Geodienst[]>>;
    /** Geodienste ohne Bodenbedeckung, je Schlüssel der Grund (Umgebung.leer); der Kern meldet die Urteile dann in r3 */
    leer?: Partial<Record<GeodienstSchluessel, string>>;
    /** API.1: Quellen, die auch nach einer Wiederholung nicht antworteten; der Kern macht daraus einen Hinweis und Pruefpaket.ausfaelle */
    ausfaelle?: QuellenStatus[];
    ohneWaldabstandslinie?: boolean;
    ohneGewaesserabstandslinie?: boolean;
    katasterFlaeche?: string;
    gruenflaeche?: string;
    zonen?: string;
    messwerte?: string;
    modell?: string;
    wasm?: unknown;
    /** Messen im Kern (MessWerkzeuge): engine, ox, geo3dTtl, netze */
    messen?: unknown;
  }
  export interface Urteil { mass: string; fokus: string; ist?: string; grenze?: string; verletzt?: boolean; [k: string]: unknown }
  export interface Pruefpaket {
    kopf: { paket: string; stand: string; messweg: string; messgraph: 'ts' | 'python' | 'keiner'; modell?: string };
    urteile: Urteil[];
    r3: Array<Record<string, unknown>>;
    hinweise: Array<Record<string, unknown>>;
    zustaende: Array<Record<string, unknown>>;
    shacl?: { conforms: boolean; meldungen: number };
    schritte: Record<string, { ms: number; tripel?: number }>;
    offen: string[];
    /** API.1: ausgefallene Quellen (nur bei einem Ausfall) */
    ausfaelle?: QuellenStatus[];
    /** Nur mit { mitGraph: true }; der Worker liest daraus die Werte der Rückmeldung und schickt das Paket ohne (TS.V10). */
    graph?: {
      regeln?: { getQuads(s: null, p: null, o: null, g: null): Array<{ subject: { value: string }; predicate: { value: string }; object: { value: string } }> };
    };
  }
  export function pruefe(ifc: Uint8Array, kontext: Kontext, optionen?: { mitGraph?: boolean }): Promise<Pruefpaket>;
  /** API.1: Stand einer Quelle des Kontexts (kontext/ausfall.ts) */
  export interface QuellenStatus { name: string; dienst: string; status: 'ok' | 'fehler' | 'zeitueberschreitung'; zeit: string; versuche: number; grund?: string }
  /** API.1: «Geodaten teilweise nicht geladen: … Betroffene Prüfungen sind als nicht prüfbar markiert.»; leer ohne Ausfall */
  export function ausfallText(ausfaelle: readonly QuellenStatus[]): string;
  /** API.1: Name je WFS-Ebene für die Anzeige («Baulinien») */
  export const EBENE_NAME: Record<keyof typeof EBENEN, string>;
  export function comunicaZahlenWieOxigraph(decimalLiteral: unknown): void;
  export function comunicaDoubleWieOxigraph(doubleLiteral: unknown): void;
  /** TS.I13: alle Angleichungen von Comunica in der Reihenfolge des Kerns, dann eine QueryEngine (src/browser.ts); nur in lib/baurecht-kern/comunicaMessen.ts */
  export function comunicaMitAngleichungen(t: { QueryEngine: new () => unknown; auswerter: unknown; traqula: unknown; pushdown: unknown;
    internal: unknown; algebra: unknown; gruppe: unknown; bindingsToString: unknown; fehler: unknown }): unknown;
  export function hatSollShapes(shapes: unknown): boolean;
  /** Prüfen B nach der Checkliste (src/soll/checkliste.ts, AP.2: Zonendatei in der Form des Skills zonenwert); nur in lib/atlas/atlasCheckliste.ts */
  export interface ChecklistenElement { id: string; thema?: string; [k: string]: unknown }
  export interface CheckAntwort { punkte: Array<{ punkt: string; ergebnis: string; [k: string]: unknown }>; [k: string]: unknown }
  export interface PromptParzelle { adresse: string; nummer: string | number; egrid: string; e: number | string; n: number | string; gemeinde: string; zone?: string; bez?: string; [k: string]: unknown }
  export interface TeilLauf { run_id: string; prompt_id: string; prompt_teil?: string | number | null; antwort: unknown }
  export interface ZonendateiAusTeilen {
    text: string; knoten: number; konflikte: Array<{ punkt: string; genommen: unknown; [k: string]: unknown }>; fremd: string[];
    fehlerantworten: Array<{ run_id: string; prompt_teil: string | number | null | undefined; fehler: string }>; warnungen: string[];
  }
  /** AP.2: Vermerk rd:quelle am Zonenknoten einer Zonendatei aus Atlas («Baurechtsbot (Atlas)») */
  export const ATLAS_QUELLE: string;
  export function leseCheckAntwort(antwort: unknown): CheckAntwort | null;
  export function rendernPlatzhalter(vorlage: { text: string; teil?: string | number | null; datei?: string }, p: PromptParzelle): string;
  export function zonendateiAusTeilen(zone: { gemeinde: string; zone: string; testfall_id?: string }, wiederholung: number, laeufe: readonly TeilLauf[],
    elemente: readonly ChecklistenElement[], teile?: Record<string, string[]> | null): ZonendateiAusTeilen;
  /** UI.31 (Zonen-Validator): Werte vergleichbar machen, Zellen zur Zonendatei, Prüfung und Freigabe; nur in lib/atlas/zonenErkunden.ts */
  export function normalisiereWert(w: unknown): string | null;
  export function nameTeil(s: string): string;
  export interface Zelle { punkt: string; mehrheit: { ergebnis: string; wert: unknown; wertRoh?: unknown; fundstelle?: string | null; zitat?: unknown } | null }
  export function zoneTtl(zone: { gemeinde: string; zone: string; testfall_id?: string }, zellen: readonly Zelle[], elemente: readonly ChecklistenElement[]): { text: string; knoten: number };
  export function zonenSchluessel(gemeinde: string | undefined, code: string | undefined): string;
  export interface ZonenMeldung { art: string; knoten: string; text: string }
  export interface ZonenBericht { fehler: ZonenMeldung[]; hinweise: ZonenMeldung[]; fehlendeBegriffe: Array<{ begriff: string; rolle: string; knoten: string[] }>; werte: number }
  export function ontologieIndex(ontologie: readonly string[], Parser: unknown): unknown;
  export function pruefeZonendatei(text: string, index: unknown, Parser: unknown): ZonenBericht;
  export function freigabeDateien(name: string, text: string, b: ZonenBericht): { zonendatei: { name: string; text: string }; begriffe: { name: string; text: string } };
  /** Regelmotor R0–R1 auf oxigraph (TS.I); ox: das initialisierte Modul oxigraph, n3: das Modul n3 */
  export function oxigraphMotor(ox: unknown, n3: unknown): unknown;

  // TS.K1 (D17): Live-Kontext im Kern (pakete/baurecht/src/kontext), gleich für Viewer und CLI. Die Typen bleiben in den Viewer-Dateien,
  // die die Funktionen weiterreichen (lib/geo/*, lib/baurecht-kern/umgebung.ts, kontext.ts); hier nur die Signaturen.
  type Pt = import('@/lib/geo/grenzabstand-geometry').Pt;
  type WfsGeo = ReadonlyArray<{ geometry?: { type?: string; coordinates?: unknown }; properties?: Record<string, unknown> }>;
  type ZoneFeature = import('@/lib/geo/nutzungsplanung').ZoneFeature;
  type ZoneInfo = import('@/lib/geo/nutzungsplanung').ZoneInfo;
  type ParcelZones = import('@/lib/geo/nutzungsplanung').ParcelZones;
  type ParcelZone = import('@/lib/geo/nutzungsplanung').ParcelZone;
  type ZoneQueryOptions = import('@/lib/geo/nutzungsplanung').ZoneQueryOptions;
  type BodenArt = import('@/lib/geo/av-bodenbedeckung').BodenArt;
  type BodenFlaeche = import('@/lib/geo/av-bodenbedeckung').BodenFlaeche;
  type Nachbargebaeude = import('@/lib/geo/av-bodenbedeckung').Nachbargebaeude;
  type Flaechenanteil = import('@/lib/geo/av-bodenbedeckung').Flaechenanteil;
  type BodenbedeckungOptions = import('@/lib/geo/av-bodenbedeckung').BodenbedeckungOptions;
  type RawCadastralParcel = import('@/lib/geo/cadastral-fetch').RawCadastralParcel;
  type Poly = ReadonlyArray<ReadonlyArray<readonly [number, number]>>;
  type KachelBild = import('@/lib/baurecht-kern/kontext').KachelBild;
  // geometrie2d.ts (grenzabstand-geometry)
  export function closestPointOnSegment2D(p: Pt, a: Pt, b: Pt): Pt;
  export function pointSegmentDistance(p: Pt, a: Pt, b: Pt): number;
  export function pointSegmentOrthogonalDistance(p: Pt, a: Pt, b: Pt): number | null;
  export function ringToSegments(ring: Pt[]): [Pt, Pt][];
  // nutzungsplanung.ts
  export const NUTZUNGSPLAN_WFS_URL: string;
  export const NUTZUNGSPLAN_LAYER: string;
  export const NUTZUNGSPLAN_SOURCE_LABEL: string;
  export function ringArea(ring: readonly Pt[]): number;
  export function computeZoneShares(parcelRing: readonly Pt[], zones: readonly ZoneFeature[]): ParcelZones;
  export function parseZoneFeatures(features: WfsGeo): ZoneFeature[];
  export function fetchZonesForRing(ring: readonly Pt[], options?: ZoneQueryOptions): Promise<ParcelZones | null>;
  export function clearZoneCache(): void;
  export function istBauzone(zone: Pick<ZoneInfo, 'code' | 'bezeichnung' | 'kategorie'>): boolean;
  export function bauzonenAnteil(zones: ParcelZones | null | undefined): number;
  export function mainZone(zones: ParcelZones | null | undefined): ParcelZone | undefined;
  export function zoneMatchesText(zone: Pick<ZoneInfo, 'code' | 'bezeichnung'>, botZoneText: string): boolean;
  // bodenbedeckung.ts (av-bodenbedeckung)
  export const BODENBEDECKUNG_WFS_URL: string;
  export const BODENBEDECKUNG_LAYER: string;
  export const BODENBEDECKUNG_SOURCE_LABEL: string;
  export function bodenArtVon(art: string, artzh: string): BodenArt;
  export function parseBodenbedeckung(features: WfsGeo): BodenFlaeche[];
  export function abstandZwischenUmrissen(a: readonly Pt[], b: readonly Pt[]): number;
  export function nachbargebaeude(flaechen: readonly BodenFlaeche[], eigener: readonly Pt[], suchradiusM?: number): Nachbargebaeude[];
  export function strassenanteilDerParzelle(parzelle: readonly Pt[], flaechen: readonly BodenFlaeche[]): Flaechenanteil | null;
  export function fetchBodenbedeckung(punkte: readonly Pt[], options?: BodenbedeckungOptions): Promise<BodenFlaeche[] | null>;
  export function clearBodenbedeckungCache(): void;
  // umgebung.ts
  export const WFS_GISZH: string;
  export const RAND_M: number;
  export const EBENEN: {
    readonly liegenschaften: 'ms:ogd-0404_arv_basis_avzh_liegenschaften_f';
    readonly bodenbedeckung: 'ms:ogd-0401_arv_basis_avzh_bodenbedeckung_f';
    readonly strassenachsen: 'ms:ogd-0476_arv_basis_avzh_strassenachsen_l';
    readonly verkehrsbaulinien: 'ms:ogd-0158_arv_basis_abstandslinie_baulinie_l';
    readonly waldabstandslinien: 'ms:ogd-0152_arv_basis_abstandslinie_wald_l';
    readonly gewaesserabstandslinien: 'ms:ogd-0153_arv_basis_abstandslinie_gewaesser_l';
    readonly waldgrenzen: 'ms:ogd-0150_arv_basis_abstandslinie_waldgrenze_l';
  };
  export const wfsAbfrage: import('@/lib/baurecht-kern/umgebung').WfsAbfrage;
  // UMG.7: GEO.1-Abrufprotokoll für die Abfragen der Anzeige (kontext/umgebung.ts, kontext/protokoll.ts)
  export const QUELLE_EBENE: Record<import('@/lib/baurecht-kern/umgebung').Ebene, string>;
  export function wfsAbfrageMit(fetchJe: (ebene: import('@/lib/baurecht-kern/umgebung').Ebene) => typeof fetch): import('@/lib/baurecht-kern/umgebung').WfsAbfrage;
  export interface Abruf { quelle: string; url: string; zeit: string; status?: number; bytes?: number; sha256?: string; pruefsumme?: string; fehler?: string }
  export function protokollFetch(abrufe: Abruf[], quelle: string, basis?: typeof fetch): typeof fetch;
  export function anteilStrasse(ps: readonly Poly[], strassenFlaechen: readonly Poly[]): number | null;
  export function innererPunkt(ring: ReadonlyArray<readonly [number, number]>): readonly [number, number];
  /** ERS.1: weggelassenes AV-Gebäude auf der eigenen Parzelle (Umriss LV95) */
  export interface ErsetztesGebaeude { bezeichnung: string; umriss: Array<readonly [number, number]>; egid?: string }
  export interface NachbarAntwort { avGebaeude: Geodienst[]; leer?: boolean; grund?: string; nachbarn?: Nachbargebaeude[]; fehler?: string[]; ersetzt?: ErsetztesGebaeude[]; hinweise?: string[] }
  export function nachbarnAusUmrissen(umrisse: readonly string[], parzelle: readonly Pt[]): Promise<NachbarAntwort>;
  /** UMG.1: Ringe (x, y) aus WKT-Polygonen */
  export function ringeAusWkt(wkt: string): Pt[][];
  export function avGebaeudeEintraege(nachbarn: readonly import('@/lib/baurecht-kern/umgebung').Nachbar[]): Geodienst[];
  export function umgebungHolen(parzelle: ReadonlyArray<readonly [number, number]>, nachbarn?: readonly import('@/lib/baurecht-kern/umgebung').Nachbar[], wfs?: import('@/lib/baurecht-kern/umgebung').WfsAbfrage): Promise<import('@/lib/baurecht-kern/umgebung').Umgebung>;
  // parzelle.ts (cadastral-fetch, parcel-geojson)
  export const CADASTRAL_NEIGHBOR_BUFFER_M: number;
  export const ANGRENZEND_TOLERANZ_M: number;
  export function queryParcelsInEnvelope(e: number, n: number, bufferM: number): Promise<RawCadastralParcel[]>;
  export function ringeGrenzenAn(a: readonly Pt[], b: readonly Pt[], toleranzM?: number): boolean;
  export function nurAngrenzende(target: RawCadastralParcel, candidates: readonly RawCadastralParcel[]): RawCadastralParcel[];
  export function buildParcelGeoJsonText(target: RawCadastralParcel, neighbors: RawCadastralParcel[]): string;
  export function fetchParcelGeoJsonText(pointLv95: { e: number; n: number }): Promise<string>;
  export function suchfeldUmParzelle(ring: readonly [number, number][]): { e: number; n: number; halbM: number };
  export function extractExteriorRing(geometry: unknown): Pt[] | null;
  // terrain.ts
  export const LV95_PROJ4: string;
  export const TERRAIN_TIMEOUT_MS: number;
  export function kastenUm(umrisse: readonly string[]): [number, number, number, number];
  export function rasterAlsTin(e0: number, n1: number, breite: number, hoehe: number, z: ArrayLike<number>): string;
  export function erlaubteKachel(href: string): boolean;
  export function kachelnUm(kasten: readonly [number, number, number, number]): Array<[number, number]>;
  export function rasterAusKacheln(kasten: readonly [number, number, number, number], hole: (ek: number, nk: number) => Promise<KachelBild>):
    Promise<{ e0: number; n1: number; breite: number; hoehe: number; z: Float64Array }>;
  export function hrefJeKachel(features: ReadonlyArray<{ id: string; assets: Record<string, { href: string }> }>, ek: number, nk: number): string | undefined;
  export function aufZentimeter(z: ArrayLike<number>): number[];
  export function terrainStac(umrisse: string[], w: { nachWgs84: (e: number, n: number) => number[]; geotiff: unknown }): Promise<string>;
  /** API.1: STAC und Kacheln um den Kasten vorab holen und merken; wirft nie */
  export function terrainVorwaermen(kasten: readonly [number, number, number, number], w: { nachWgs84: (e: number, n: number) => number[]; geotiff: unknown }): Promise<void>;
  // zonendatei.ts
  export function zonendateiFuer(dateien: ReadonlyArray<readonly [string, string, string] | string>, gemeinde: string | undefined, code: string | undefined):
    { gemeinde: string; code: string; text: string } | undefined;
  // kontext/zuordnung.ts (GEO.1/GEO.2): Zuordnung Ebene -> Rohfakt aus kontext.ttl, Vorgabe ohne die Datei
  export interface Kontextebene { schluessel: string; klasse: string; stamm: string; reihenfolge: number; kennung?: 'egrid' | 'egid' | 'objid'; ebene?: string; begriff?: string; quelle?: string }
  export const ZUORDNUNG_VORGABE: readonly Kontextebene[];
  export function zuordnungAusQuads(quads: readonly unknown[]): Kontextebene[];
}

/** GEO.2: Liste der Ontologie-Dateien der CLI (nur im Test, gegen lib/rdf/ontologieOnline.ts). */
declare module '@pruefung/root/pakete/baurecht/cli/umgebung.mjs' {
  export const ONTO_DATEIEN: string[];
  export const ONTO_VORGABE: string;
  export const KONTEXT_DATEIEN: string[];
}

/** TS.H3: nur das Terrain des Kerns (pakete/baurecht/src/kontext/terrain.ts, ohne Importe), für lib/geo/swissalti3d.ts. */
declare module '@pruefung/baurecht/terrain' {
  export const LV95_PROJ4: string;
  export interface GeotiffModul { readonly __geotiff?: never }
  export interface TerrainWerkzeuge { nachWgs84: (e: number, n: number) => number[]; geotiff: GeotiffModul }
  export interface TerrainRaster { e0: number; n1: number; breite: number; hoehe: number; z: ArrayLike<number>; kacheln: string[] }
  export function terrainRasterStac(kasten: readonly [number, number, number, number], w: TerrainWerkzeuge, hinweis?: (text: string) => void): Promise<TerrainRaster>;
  export function hoeheImRaster(r: Pick<TerrainRaster, 'e0' | 'n1' | 'breite' | 'hoehe' | 'z'>, e: number, n: number): number | undefined;
  export function rasterAlsTin(e0: number, n1: number, breite: number, hoehe: number, z: ArrayLike<number>): string;
}

/** TS.B51: Dateien des Repos pruefung (Checkliste, Testfälle, Teile-Zuordnung), als Text (Vite-Alias @pruefung/root) */
declare module '@pruefung/root/*?raw' {
  const text: string;
  export default text;
}

/** TS.V2: geo3d.ttl aus ontologie (Vite-Alias, als Text) */
declare module '@pruefung/ontologie/geo3d.ttl?raw' {
  const text: string;
  export default text;
}

/** REC.1: erlasse.ttl aus ontologie (Gesetzesstellen: Label, Link, Stand, Wortlaut), als Text */
declare module '@pruefung/ontologie/erlasse.ttl?raw' {
  const text: string;
  export default text;
}
