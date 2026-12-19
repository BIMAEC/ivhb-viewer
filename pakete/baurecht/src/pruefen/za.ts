/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Brücke Messgraph -> Prüfeingang -> Prüfpaket, 1:1 nach tools/zielbild/za-messwerte.mjs (python-referenz f2675e1).
 * `pruefEingang` wählt aus dem Messgraphen (Messwerte-Datei von messwerte_sparql.py, später der TS-Messgraph) die Tripel für die
 * Regeln R0–R3 aus und hängt Parzelle, Zone und Nenner der Ziffern an; `lesePaket` liest aus dem Graphen nach den Regeln die
 * Urteile, R3-Gründe, Zustände und Hinweise. Keine neue Bedeutung: Reihenfolge, Masse und Filter wie in za-messwerte.mjs.
 * Je Block steht die Zeile in za-messwerte.mjs (Stand python-referenz).
 */

export interface Term { termType: string; value: string; datatype?: Term; language?: string }
export interface Quad { subject: Term; predicate: Term; object: Term; graph?: Term }
export interface Fabrik { namedNode(v: string): Term; literal(v: string, dt?: string | Term): Term; quad(s: Term, p: Term, o: Term): Quad }
/** Ausschnitt aus N3.Store, den die Brücke braucht. */
export interface MusterStore {
  getQuads(s: Term | null, p: Term | null, o: Term | null, g: Term | null): Quad[];
  getObjects(s: Term | null, p: Term | null, g: Term | null): Term[];
  getSubjects(p: Term | null, o: Term | null, g: Term | null): Term[];
  has(q: Quad): boolean;
}

const RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type', BOT = 'https://w3id.org/bot#', IVHB = 'https://w3id.org/ivhb#';
const WKT = 'http://www.opengis.net/ont/geosparql#asWKT';
const MS = 'https://w3id.org/ivhb/messdienst#';
const IVHBA = 'https://w3id.org/ivhb/ableitung#', RDFS = 'http://www.w3.org/2000/01/rdf-schema#', LABEL = RDFS + 'label';
const XSD = 'http://www.w3.org/2001/XMLSchema#', RDFNS = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
const IFC43_FENSTER = 'https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcWindow';

/** Werte aus dem Kontext, die za-messwerte.mjs aus dem Viewer-Lauf oder der Messwerte-Datei nimmt. */
export interface ParzellenWerte {
  /** ivhb:katasterFlaeche aus dem Viewer-Lauf (Nenner der Ziffern) */
  katasterFlaeche?: string;
  /** Grünfläche aus dem Viewer-Lauf; die Messwerte (urn:parzelle:eigene ivhb:anrechenbareGruenflaeche) gehen vor */
  gruenflaeche?: string;
  /** Wald- oder Gewässerabstandslinien: Ebene da, keine Linie in Kraft; ohne Angabe gilt, was im Messgraphen steht */
  ohneWaldabstandslinie?: boolean;
  ohneGewaesserabstandslinie?: boolean;
}

/** Früher die Liste PRUEFEINGANG im Code; jetzt die Eigenschaften mit ivhba:imPruefeingang, je Knotenart.
 *  Der Knoten folgt aus ivhb:gemessenAn und rdfs:domain; nennt ein Mass Gebäude und Seite, geht der Wert der Seite.
 *  Keine Eigenschaft oder eine ohne Knoten ist ein Fehler: sonst fiele der Prüfeingang stumm leer oder zu weit aus.
 *  zahl: rdfs:range xsd:decimal, ein Wert als Dezimalzahl; die übrigen Tripel gehen unverändert. */
export interface Eingang { iri: string; zahl: boolean }
export interface PruefEigenschaften { gebaeude: Eingang[]; seite: Eingang[]; raum: Eingang[]; absturzsicherung: Eingang[] }
export function pruefEigenschaften(onto: readonly Quad[]): PruefEigenschaften {
  const werte = new Map<string, Set<string>>();
  for (const q of onto) {
    const p = q.predicate.value;
    if (p === IVHBA + 'imPruefeingang' && q.object.value === 'true') werte.set(q.subject.value, werte.get(q.subject.value) ?? new Set());
  }
  if (!werte.size) throw new Error('pruefEigenschaften: keine Eigenschaft mit ivhba:imPruefeingang in der Ontologie');
  const zahl = new Set<string>();
  for (const q of onto) {
    const w = werte.get(q.subject.value), p = q.predicate.value;
    if (w && (p === IVHB + 'gemessenAn' || p === RDFS + 'domain')) w.add(q.object.value);
    if (w && p === RDFS + 'range' && q.object.value === XSD + 'decimal') zahl.add(q.subject.value);
  }
  const aus: PruefEigenschaften = { gebaeude: [], seite: [], raum: [], absturzsicherung: [] };
  for (const [iri, w] of [...werte].sort(([x], [y]) => (x < y ? -1 : 1))) {
    const e = { iri, zahl: zahl.has(iri) }, seite = w.has(IVHB + 'Fassadenabschnitt');
    const raum = w.has(BOT + 'Space'), gebaeude = w.has(BOT + 'Building') && !seite, absturz = w.has(IVHB + 'Absturzsicherung');
    if (!seite && !gebaeude && !raum && !absturz) throw new Error(`pruefEigenschaften: ${iri} nennt weder Gebäude, Seite, Raum noch Absturzsicherung (ivhb:gemessenAn, rdfs:domain)`);
    if (seite) aus.seite.push(e);
    if (gebaeude) aus.gebaeude.push(e);
    if (raum) aus.raum.push(e);
    if (absturz) aus.absturzsicherung.push(e);
  }
  return aus;
}

/** Prüfeingang wie za-messwerte.mjs Zeilen 36–147: Zone, Parzelle, Gebäude, Seiten, Geschosse, Räume, Fenster, AV-Gebäude. */
/** linien: Eigenschaften der Ontologie zur Anzeige (ivhba:linieVon, ivhba:flaecheVon, ivhba:elementVon); keine Regel liest sie. */
export function pruefEingang(df: Fabrik, st: MusterStore, zonen: Quad[], modell: string, w: ParzellenWerte, eigenschaften: PruefEigenschaften, warnung: (t: string) => void = () => {}, linien: readonly string[] = []): Quad[] {
  const nn = (v: string) => df.namedNode(v), lit = df.literal.bind(df), quad = df.quad.bind(df);
  const DEC = nn(XSD + 'decimal');
  const zone = zonen.find((q) => q.predicate.value === RDF_TYPE && q.object.value === IVHB + 'Bauzone')?.subject;
  if (!zone) throw new Error('pruefEingang: keine ivhb:Bauzone in den Zonen');
  const o = (s: Term, p: string) => st.getObjects(s, nn(IVHB + p), null)[0]?.value;
  const P = nn(`urn:za:${modell}:parzelle`);
  const daten: Quad[] = [...zonen, quad(P, nn(RDF_TYPE), nn(IVHB + 'Grundstueck')), quad(P, nn(IVHB + 'massgebendeZone'), zone)];
  if (w.katasterFlaeche) daten.push(quad(P, nn(IVHB + 'anrechenbareGrundstuecksflaeche'), lit(w.katasterFlaeche, DEC)));
  // Die Parzelle des Messgraphen über die Klasse (urn:egrid:<EGRID>); ohne EGRID und im Messgraphen von Python urn:parzelle:eigene
  const pz = st.getSubjects(nn(RDF_TYPE), nn(IVHBA + 'AVParzelle'), null)[0] ?? nn('urn:parzelle:eigene');
  const gruen = st.getObjects(pz, nn(IVHB + 'anrechenbareGruenflaeche'), null)[0]?.value ?? w.gruenflaeche;
  if (gruen !== undefined) daten.push(quad(P, nn(IVHB + 'anrechenbareGruenflaeche'), lit(gruen, DEC)));
  // Hangneigung und Falllinie (messe.ts) ans Grundstück, wenn sie über die Bezugsfläche der Zone gemessen sind:
  // Ohne Angabe oder «grundstueck» über die ganze Parzelle; «bebaubarer_bereich» nur, wenn die Messung ms:bezugsflaeche
  // ivhb:BF_BebaubarerBereich trägt. Sonst (gemischt, nicht gemessen) fehlt der Wert, die Bedingung ist dann nicht erfüllt.
  const bezug = zonen.filter((q) => q.predicate.value === IVHB + 'fuerMessweise' && q.object.value === IVHB + 'Hangneigung_Messweise')
    .flatMap((m) => zonen.filter((q) => q.subject.value === m.subject.value && q.predicate.value === IVHB + 'parameter').map((q) => q.object.value));
  const ueberBB = st.getObjects(pz, nn(MS + 'messung'), null).some((m) => st.getObjects(m, nn(MS + 'groesse'), null).some((g) => g.value === IVHB + 'hangneigung')
    && st.getObjects(m, nn(MS + 'bezugsflaeche'), null).some((b) => b.value === IVHB + 'BF_BebaubarerBereich'));
  if (ueberBB ? bezug.length > 0 && bezug.every((b) => b === 'bebaubarer_bereich') : bezug.every((b) => b === 'grundstueck'))
    for (const p of ['hangneigung', 'falllinie']) { const v = o(pz, p); if (v !== undefined) daten.push(quad(P, nn(IVHB + p), lit(v, DEC))); }
  for (const p of linien) for (const q of st.getQuads(pz, nn(p), null, null)) daten.push(quad(P, q.predicate, q.object));
  const flag = (name: 'ohneWaldabstandslinie' | 'ohneGewaesserabstandslinie') => w[name]
    ?? st.getObjects(pz, nn(IVHBA + name), null)[0]?.value === 'true';
  for (const f of ['ohneWaldabstandslinie', 'ohneGewaesserabstandslinie'] as const)
    if (flag(f)) daten.push(quad(P, nn(IVHBA + f), lit('true', nn(XSD + 'boolean'))));
  const uebernehmen = (s: Term, liste: readonly Eingang[]) => {
    for (const e of liste) {
      const qs = st.getQuads(s, nn(e.iri), null, null);
      if (e.zahl) { if (qs.length) daten.push(quad(s, nn(e.iri), lit(qs[0].object.value, DEC))); } else daten.push(...qs);
    }
  };
  const gebaeude = new Set<string>();
  const gebaeudeDazu = (g: Term) => {
    if (gebaeude.has(g.value)) return;
    gebaeude.add(g.value);
    daten.push(quad(g, nn(RDF_TYPE), nn(BOT + 'Building')), quad(g, nn(IVHB + 'stehtAuf'), P));
    if (st.has(quad(g, nn(RDF_TYPE), nn(IVHB + 'Anbaute')))) daten.push(quad(g, nn(RDF_TYPE), nn(IVHB + 'Anbaute')));
    for (const q of st.getQuads(g, nn(IVHB + 'schraegdach'), null, null)) daten.push(q);
    for (const p of linien) daten.push(...st.getQuads(g, nn(p), null, null));
    for (const q of st.getQuads(g, nn(LABEL), null, null)) daten.push(q);
    for (const b of st.getSubjects(nn(BOT + 'hasElement'), g, null))
      if (st.getObjects(b, nn(BOT + 'hasElement'), null).length === 1 && !st.getQuads(g, nn(LABEL), null, null).length)
        for (const q of st.getQuads(b, nn(LABEL), null, null)) daten.push(quad(g, q.predicate, q.object));
    // Hat der Baukörper keine eigene Hülle, gilt die Hülle des IfcBuilding, dessen einziges Element er ist und das keine eigene
    // Gebäudelänge hat (wie Label oben und Geschosse unten); sonst fehlte sein Volumen in Rechnen_BMZ_Bauvolumen
    const hv = nn(IVHBA + 'huellvolumen');
    const h = st.getQuads(g, hv, null, null).length ? g : st.getSubjects(nn(BOT + 'hasElement'), g, null).find((b) => st.getQuads(b, hv, null, null).length
      && st.getObjects(b, nn(BOT + 'hasElement'), null).length === 1 && !st.getQuads(b, nn(IVHB + 'gebaeudeLaenge'), null, null).length) ?? g;
    for (const p of ['huellvolumen', 'volumenUmriss', 'volumenUmrissKoerper']) for (const q of st.getQuads(h, nn(IVHBA + p), null, null)) daten.push(quad(g, q.predicate, q.object));   // volumenUmriss; volumenUmrissKoerper (nur Darstellung)
    for (const t of st.getSubjects(nn(IVHBA + 'teilVon'), h, null))
      for (const p of [IVHBA + 'teilVon', IVHBA + 'umgrenzungsanteil', IVHBA + 'teilVolumen', IVHBA + 'teilFlaeche', WKT, IVHBA + 'imUmriss', IVHBA + 'abschlussAussen', IVHBA + 'teilVorSeite'])
        for (const q of st.getQuads(t, nn(p), null, null)) daten.push(p === IVHBA + 'teilVon' ? quad(t, q.predicate, g) : q);   // WKT: Darstellung
    uebernehmen(g, eigenschaften.gebaeude);
    daten.push(...st.getQuads(g, nn(IVHBA + 'hinweis'), null, null));   // Hinweis der Messung am Baukörper (Dachregel ohne LoadBearing)
    for (const n of st.getSubjects(nn(IVHBA + 'hinweisFokus'), g, null)) daten.push(...st.getQuads(n, null, null, null));   // HZU.1: seine Zuordnung
  };
  for (const g of st.getSubjects(nn(IVHB + 'gebaeudeLaenge'), null, null)) gebaeudeDazu(g);
  for (const q of st.getQuads(null, nn(IVHB + 'anrechenbareGebaeudeflaeche'), null, null))
    if (!gebaeude.has(q.subject.value)) {
      daten.push(quad(q.subject, nn(IVHB + 'stehtAuf'), P), quad(q.subject, q.predicate, lit(q.object.value, DEC)));
      for (const p of linien) daten.push(...st.getQuads(q.subject, nn(p), null, null));
    }
  for (const s of st.getSubjects(nn(RDF_TYPE), nn(IVHB + 'Fassadenabschnitt'), null)) {
    const ziel = st.getObjects(s, nn(IVHB + 'gebaeudeAbstandZu'), null)[0];
    if (o(s, 'anliegend') === 'true') continue;
    // KOR.6: der Traufteil einer giebelseitigen Seite hängt über ivhb:traufteilVon an ihr (Kontext und Zone über die Seite)
    const tv = st.getObjects(s, nn(IVHB + 'traufteilVon'), null)[0];
    if (tv) {
      daten.push(quad(s, nn(RDF_TYPE), nn(IVHB + 'Fassadenabschnitt')), quad(s, nn(IVHB + 'traufteilVon'), tv));
      uebernehmen(s, eigenschaften.seite);
      for (const p of linien) daten.push(...st.getQuads(s, nn(p), null, null));
      continue;
    }
    const g = st.getObjects(s, nn(IVHB + 'seiteVon'), null)[0];
    if (!g) { warnung(`Warnung ${modell}: Gebäudeseite ${s.value} ohne ivhb:seiteVon, übersprungen`); continue; }
    gebaeudeDazu(g);
    daten.push(quad(s, nn(RDF_TYPE), nn(IVHB + 'Fassadenabschnitt')), quad(s, nn(IVHB + 'seiteVon'), g), quad(g, nn(IVHB + 'hatSeite'), s));
    uebernehmen(s, eigenschaften.seite);
    if (ziel) daten.push(quad(s, nn(IVHB + 'gebaeudeAbstandZu'), ziel));
    for (const p of [...linien, WKT]) daten.push(...st.getQuads(s, nn(p), null, null));   // WKT der Seite: Darstellung
  }
  for (const q of st.getQuads(null, nn(BOT + 'hasStorey'), null, null)) {
    const el = st.getObjects(q.subject, nn(BOT + 'hasElement'), null);
    const g = gebaeude.has(q.subject.value) || el.length !== 1 || !gebaeude.has(el[0].value) ? q.subject : el[0];
    gebaeudeDazu(g);
    daten.push(quad(g, nn(BOT + 'hasStorey'), q.object), quad(q.object, nn(IVHB + 'geschossVon'), g));
    for (const x of st.getQuads(q.object, null, null, null)) if (x.object.termType !== 'BlankNode' && x.predicate.value !== BOT + 'hasSpace') daten.push(x);
    for (const r of st.getObjects(q.object, nn(BOT + 'hasSpace'), null)) {
      // HWS.4 (Prototyp): ein Raum im Umriss eines anderen Baukörpers (ivhba:raumImBaukoerper, messen/messe.ts) hängt an einem Geschoss dieses Baukörpers
      const bk = st.getObjects(r, nn(IVHBA + 'raumImBaukoerper'), null)[0];
      if (bk) {
        const gk = nn(`${bk.value}:geschoss:${q.object.value.slice(q.object.value.lastIndexOf(':') + 1)}`);
        gebaeudeDazu(bk);
        daten.push(quad(bk, nn(BOT + 'hasStorey'), gk), quad(gk, nn(IVHB + 'geschossVon'), bk), quad(gk, nn(RDF_TYPE), nn(BOT + 'Storey')),
          quad(gk, nn(BOT + 'hasSpace'), r), quad(r, nn(RDF_TYPE), nn(BOT + 'Space')));
        uebernehmen(r, eigenschaften.raum);
        continue;
      }
      daten.push(quad(q.object, nn(BOT + 'hasSpace'), r), quad(r, nn(RDF_TYPE), nn(BOT + 'Space')));
      uebernehmen(r, eigenschaften.raum);
    }
  }
  const frei = new Set(daten.filter((q) => q.predicate.value === IVHB + 'seiteVon' || q.predicate.value === IVHB + 'traufteilVon').map((q) => q.subject.value));
  for (const a of st.getSubjects(nn(RDFNS + 'predicate'), nn(IVHB + 'gebaeudeAbstandZu'), null))
    if (st.getObjects(a, nn(RDFNS + 'subject'), null).some((s) => frei.has(s.value))) daten.push(...st.getQuads(a, null, null, null));
  for (const f of st.getSubjects(nn(IVHB + 'anSeite'), null, null)) {
    const s = st.getObjects(f, nn(IVHB + 'anSeite'), null)[0];
    if (!frei.has(s.value)) continue;
    daten.push(quad(f, nn(IVHB + 'anSeite'), s));
    daten.push(...st.getQuads(f, nn(LABEL), null, null));   // Name der Öffnung für Hinweis_UnterniveaubauteOeffnungen
    // Der Hauptwohnraum braucht ein Fenster (ivhb:HatElementInKlasse ifc43:IfcWindow, recht-zh.ttl): Typ mitgeben
    daten.push(...st.getQuads(f, nn(RDF_TYPE), nn(IFC43_FENSTER), null));
    const a = o(f, 'fensterflaeche');
    if (a !== undefined) daten.push(quad(f, nn(IVHB + 'fensterflaeche'), lit(a, DEC)));
    for (const r of st.getSubjects(nn(BOT + 'adjacentElement'), f, null)) {
      daten.push(quad(r, nn(RDF_TYPE), nn(BOT + 'Space')), quad(r, nn(BOT + 'adjacentElement'), f));
      for (const q of [...st.getQuads(r, nn(LABEL), null, null), ...st.getQuads(r, nn(IVHB + 'raumName'), null, null)]) daten.push(q);
    }
  }
  // Türen und Innenwände der Räume (Zugang R0zg, Wandanteile R1n1g)
  for (const [klasse, flaeche] of [[IVHBA + 'Tuer', false], [IVHB + 'Innenwand', true]] as const)
    for (const e of st.getSubjects(nn(RDF_TYPE), nn(klasse), null)) {
      daten.push(quad(e, nn(RDF_TYPE), nn(klasse)));
      const a = flaeche ? o(e, 'wandGrundflaeche') : undefined;
      if (a !== undefined) daten.push(quad(e, nn(IVHB + 'wandGrundflaeche'), lit(a, DEC)));
      for (const r of st.getSubjects(nn(BOT + 'adjacentElement'), e, null)) daten.push(quad(r, nn(BOT + 'adjacentElement'), e));
    }
  // Wände der Dachaufbauten an den Seiten, mit Name (Hinweis_DachaufbautenWaende)
  for (const p of [IVHBA + 'dachaufbauWand', IVHBA + 'dachaufbauAusgenommen', IVHBA + 'dachaufbauPruefen', IVHBA + 'vorsprungElement'])   // dazu die Elemente der Vorsprünge (Hinweis «zählt ganz»)
    for (const q of st.getQuads(null, nn(p), null, null))
      if (frei.has(q.subject.value)) daten.push(q, ...st.getQuads(q.object, nn(LABEL), null, null));
  // Geländer und Brüstungen mit Name und Ganzem (das Geschoss nennt sie über bot:containsElement): Hinweis_UnterirdischeBauteAusgenommen
  // BRS.1: dazu die Messwerte mit ivhba:imPruefeingang an der Absturzsicherung (Seite, Rückversatz, Oberkante; Ermitteln_FassadenhoeheBisBruestung)
  for (const e of st.getSubjects(nn(RDF_TYPE), nn(IVHB + 'Absturzsicherung'), null)) {
    daten.push(quad(e, nn(RDF_TYPE), nn(IVHB + 'Absturzsicherung')), ...st.getQuads(e, nn(LABEL), null, null), ...st.getQuads(null, nn(BOT + 'hasSubElement'), e, null));
    uebernehmen(e, eigenschaften.absturzsicherung);
  }
  for (const n of st.getSubjects(nn(RDF_TYPE), nn(IVHBA + 'AVGebaeude'), null)) daten.push(quad(n, nn(RDF_TYPE), nn(IVHBA + 'AVGebaeude')));
  for (const n of st.getSubjects(nn(RDF_TYPE), nn(IVHBA + 'Strassengebiet'), null)) daten.push(quad(n, nn(RDF_TYPE), nn(IVHBA + 'Strassengebiet')));
  return daten;
}

/** fundstelle: ivhb:fundstelle des Grenzwerts, auf dem die Prüfung steht (ivhb:grundwert), mehrere sortiert mit «; »; fehlt, wenn
 *  er keine hat. Hat die Grenze einen Zuschlag (ivhb:zuschlagSumme > 0), folgen die Fundstellen der Zuschläge, die am Fokus für dieses
 *  Mass gelten (z. B. § 280 Abs. 2 PBG zum Attikazuschlag); der Text kann auch eine Annahme oder einen Entscheid nennen. */
export interface Urteil { mass: string; fokus: string; ist: string; grenze: string | undefined; operator?: 'min' | 'max'; verletzt: boolean; fundstelle?: string; rechtsgrundlage?: Rechtsgrundlage[] }
/** Rechtsgrundlage des Grundwerts, aus ivhb:rechtsgrundlage (Gesetzesstelle) und ivhb:begruendung am Grenzwert.
 *  Stelle: IRI, label, link und stand aus ontologie/erlasse.ttl (Kontext.erlasse, nicht im Regelgraphen); ohne erlasse.ttl ist
 *  label der lokale Name der IRI. link: rdfs:seeAlso der Stelle, sonst des Erlasses (dct:isPartOf). stand: dct:date der Stelle.
 *  Den Wortlaut gibt das Paket nicht mit; die Anzeige liest ihn über die IRI aus erlasse.ttl. Reihenfolge fest: Stellen nach IRI, dann
 *  Begründungen nach Text. Fehlt beides, fehlt das Feld. */
export type Rechtsgrundlage =
  | { art: 'stelle'; stelle: string; label: string; link?: string; stand?: string }
  | { art: 'begruendung'; text: string };
/** mass: nur bei R3 des Kerns (Geodienst lieferte keine Bodenbedeckung, K1b); die Regeln nennen das Mass im Grund */
export interface R3 { fokus: string; grund: string; mass?: string }
/** zu (HZU.1): die Prüfgrössen, bei denen die Anzeige den Hinweis zeigt (ivhba:hinweisZu); ohne zu: allgemeine Liste. */
export interface Hinweis { fokus: string; text: string; zu?: string[]; elemente?: { id: string; name: string }[]; details?: string[] }

/** Prüfer 03.12.: erlasse.ttl lesen. Ist der Text kein gültiges Turtle, bricht die Prüfung nicht ab: es gibt keinen Store
 *  (die Stellen tragen dann als Label den lokalen Namen, ohne Link und Stand) und einen Hinweis fürs Paket. Die Urteile bleiben gleich. */
export function leseErlasse(n3: { Store: new (q: unknown[]) => unknown; Parser: new () => { parse(t: string): unknown[] } }, text: string): { erlasse?: MusterStore; hinweis?: Hinweis } {
  try {
    return { erlasse: new n3.Store(new n3.Parser().parse(text)) as unknown as MusterStore };
  } catch (e) {
    const grund = String((e as Error)?.message ?? e).replace(/\s+/g, ' ').slice(0, 160);
    return { hinweis: { fokus: '', text: `Rechtsgrundlagen ohne Label und Link: erlasse.ttl ist nicht lesbar (${grund}). Die Urteile sind davon nicht betroffen.` } };
  }
}
export interface Zustand { zustand: 'nichtGeregelt' | 'nichtAnwendbar' | 'keineLinie'; fokus: string; mass: string; grund?: string }
export interface Ergebnisse { urteile: Urteil[]; r3: R3[]; hinweise: Hinweis[]; zustaende: Zustand[] }

/** Prüfbericht 01.12.2026 Teil 2: die Masse, die ein Urteil tragen, sind die ivhb:Pruefgroesse der Ontologie im Graphen
 *  (vorher eine feste Liste von 26 der 30 Prüfgrössen; za-messwerte.mjs ist überholt). Sortiert, damit die Reihenfolge nicht vom Store abhängt. */
export function urteilsMasse(df: Fabrik, store: MusterStore): string[] {
  return store.getSubjects(df.namedNode(RDF_TYPE), df.namedNode(IVHB + 'Pruefgroesse'), null)
    .map((t) => t.value).filter((v) => v.startsWith(IVHB)).map((v) => v.slice(IVHB.length)).sort();
}

/** Urteile, R3, Zustände und Hinweise aus dem Graphen nach den Regeln (za-messwerte.mjs Zeilen 153–176); verletzt = Fokus in SHACL. */
export function lesePaket(df: Fabrik, store: MusterStore, verletzteFokusse: Iterable<string>, erlasse?: MusterStore): Ergebnisse {
  const nn = (v: string) => df.namedNode(v), quad = df.quad.bind(df);
  const RDFS = 'http://www.w3.org/2000/01/rdf-schema#', DCT = 'http://purl.org/dc/terms/';
  // Stelle → { label, link, stand } aus erlasse.ttl (einmal je Stelle)
  const stellen = new Map<string, Rechtsgrundlage>();
  const stelle = (iri: string): Rechtsgrundlage => {
    let s = stellen.get(iri);
    if (!s) {
      const e = (subj: string, p: string) => erlasse?.getObjects(nn(subj), nn(p), null)[0]?.value;
      const erlass = e(iri, DCT + 'isPartOf');
      const label = e(iri, RDFS + 'label') ?? iri.replace(/^.*[#/]/, '');
      const link = e(iri, RDFS + 'seeAlso') ?? (erlass ? e(erlass, RDFS + 'seeAlso') : undefined);
      const stand = e(iri, DCT + 'date');
      s = { art: 'stelle', stelle: iri, label, ...(link ? { link } : {}), ...(stand ? { stand } : {}) };
      stellen.set(iri, s);
    }
    return s;
  };
  const rechtsgrundlage = (gw: { value: string; termType: string }): Rechtsgrundlage[] => {
    const iris = [...new Set(store.getObjects(gw as never, nn(IVHB + 'rechtsgrundlage'), null).map((o) => o.value))].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const texte = [...new Set(store.getObjects(gw as never, nn(IVHB + 'begruendung'), null).map((o) => o.value))].sort((a, b) => a.localeCompare(b, 'de', { numeric: true }));
    return [...iris.map(stelle), ...texte.map((text): Rechtsgrundlage => ({ art: 'begruendung', text }))];
  };
  const verletzt = new Set(verletzteFokusse);
  const kurz = (v: string) => v.replace(/^urn:(baukoerper|ifc):/, '');
  const urteile: Urteil[] = [], r3: R3[] = [], hinweise: Hinweis[] = [], zustaende: Zustand[] = [];
  for (const mass of urteilsMasse(df, store)) {
    for (const m of store.getSubjects(nn(IVHB + 'fuerMass'), nn(IVHB + mass), null)) {
      if (!store.has(quad(m, nn(RDF_TYPE), nn(IVHB + 'Pruefung')))) continue;
      const w = (p: string) => store.getObjects(m, nn(IVHB + p), null)[0]?.value;
      const ist = w('ist');
      if (ist === undefined) continue;
      const gw = store.getObjects(m, nn(IVHB + 'grundwert'), null)[0];
      // Durchsicht: mehrere ivhb:fundstelle am Grundwert alle, sortiert und je einmal, mit «; » (nicht still die erste)
      const fundstellen = (n: { value: string; termType: string }) => [...new Set(store.getObjects(n as never, nn(IVHB + 'fundstelle'), null).map((o) => o.value))].sort((a, b) => a.localeCompare(b, 'de', { numeric: true }));
      // TXT1 (F2): die Zuschläge, die am Fokus für dieses Mass gelten, wenn die Grenze einen Zuschlag enthält (ohne Anrechnung: sie ändert den Istwert);
      //   Fundstelle und Rechtsgrundlage des Zuschlags, sonst die seiner Vorlage (Zuschlag der Zone nach § 280 PBG)
      const fokusKnoten = store.getObjects(m, nn(IVHB + 'fokus'), null)[0];
      const zuschlaege = fokusKnoten && Number(w('zuschlagSumme') ?? 0) > 0
        ? store.getObjects(fokusKnoten, nn(IVHB + 'gilt'), null).filter((z) => store.has(quad(z as never, nn(RDF_TYPE), nn(IVHB + 'Zuschlag')))
            && store.has(quad(z as never, nn(IVHB + 'fuerMass'), nn(IVHB + mass))) && !store.has(quad(z as never, nn(IVHB + 'betragsart'), nn(IVHB + 'Anrechnung')))
            && store.getObjects(z, nn(IVHB + 'entfaellt'), null).every((o) => o.value !== 'true')).sort((a, b) => (a.value < b.value ? -1 : a.value > b.value ? 1 : 0))
        : [];
      const zuschlagQuellen = zuschlaege.flatMap((z) => [z, ...store.getObjects(z, nn(IVHB + 'vorlage'), null)]);
      const fundstelle = [...new Set([...(gw ? fundstellen(gw) : []), ...zuschlagQuellen.flatMap(fundstellen)])].join('; ') || undefined;
      const rg = [...new Map([...(gw ? rechtsgrundlage(gw) : []), ...zuschlagQuellen.flatMap(rechtsgrundlage)]
        .map((r): [string, Rechtsgrundlage] => [r.art === 'stelle' ? r.stelle : 'b:' + r.text, r])).values()];
      // TF.3: Richtung der Grenze dieser Prüfung (z. B. Mindestdichte «min» bei einer Ziffer, die sonst «max» ist)
      const op = w('operator'), operator = op === IVHB + 'Mindestens' ? 'min' as const : op === IVHB + 'Hoechstens' ? 'max' as const : undefined;
      urteile.push({ mass, fokus: kurz(w('fokus') ?? ''), ist, grenze: w('grenze'), ...(operator ? { operator } : {}), verletzt: verletzt.has(m.value), ...(fundstelle ? { fundstelle } : {}),
        ...(rg.length ? { rechtsgrundlage: rg } : {}) });
    }
  }
  for (const q of store.getQuads(null, nn(IVHB + 'nichtPruefbar'), null, null)) r3.push({ fokus: kurz(q.subject.value), grund: q.object.value });
  const gruende = new Map<string, { r: number; t: string[] }>();
  for (const q of store.getQuads(null, nn(IVHB + 'grundText'), null, null)) {
    const f = store.getObjects(q.subject, nn(IVHB + 'grundFokus'), null)[0]?.value, p = store.getObjects(q.subject, nn(IVHB + 'grundMass'), null)[0]?.value;
    const r = Number(store.getObjects(q.subject, nn(IVHB + 'grundRang'), null)[0]?.value ?? 9), k = f + '|' + p, alt = gruende.get(k);
    if (!alt || r < alt.r) gruende.set(k, { r, t: [q.object.value] }); else if (r === alt.r && !alt.t.includes(q.object.value)) alt.t.push(q.object.value);
  }
  for (const z of ['nichtGeregelt', 'nichtAnwendbar', 'keineLinie'] as const)
    for (const q of store.getQuads(null, nn(IVHB + z), null, null))
      zustaende.push({ zustand: z, fokus: kurz(q.subject.value), mass: q.object.value.replace(IVHB, ''),
        grund: (gruende.get(q.subject.value + '|' + q.object.value)?.t ?? []).sort().join('; ') || undefined });
  // HZU.1: je Fokus und Text aus den Knoten ivhba:hinweisFokus / hinweisText: Zuordnung (hinweisZu), Bauteile (hinweisElement, mit Namen
  // für den Link der Anzeige) und Einzelheiten (hinweisDetail)
  const je = new Map<string, { zu: Set<string>; el: Map<string, string>; de: Set<string> }>();
  const name = (e: Term) => {
    const l = store.getObjects(e, nn(IVHB + 'raumName'), null)[0]?.value ?? store.getObjects(e, nn(LABEL), null)[0]?.value ?? '';
    return l.includes(':') ? l.slice(0, l.indexOf(':')) : l;
  };
  for (const n of store.getSubjects(nn(IVHBA + 'hinweisFokus'), null, null)) {
    const f = store.getObjects(n, nn(IVHBA + 'hinweisFokus'), null)[0]?.value, t = store.getObjects(n, nn(IVHBA + 'hinweisText'), null)[0]?.value;
    if (f === undefined || t === undefined) continue;
    const k = f + '\u0000' + t, x = je.get(k) ?? je.set(k, { zu: new Set(), el: new Map(), de: new Set() }).get(k)!;
    for (const o of store.getObjects(n, nn(IVHBA + 'hinweisZu'), null)) x.zu.add(o.value.replace(IVHB, ''));
    for (const o of store.getObjects(n, nn(IVHBA + 'hinweisElement'), null)) x.el.set(kurz(o.value), name(o));
    for (const o of store.getObjects(n, nn(IVHBA + 'hinweisDetail'), null)) x.de.add(o.value);
  }
  for (const q of store.getQuads(null, nn(IVHBA + 'hinweis'), null, null).filter((x) => x.object.termType === 'Literal' && x.subject.value.startsWith('urn:'))) {
    const x = je.get(q.subject.value + '\u0000' + q.object.value);
    const zu = [...(x?.zu ?? [])].sort(), details = [...(x?.de ?? [])].sort();
    const elemente = [...(x?.el ?? [])].map(([id, n]) => ({ id, name: n })).sort((a, b) => a.name.localeCompare(b.name, 'de') || a.id.localeCompare(b.id));
    hinweise.push({ fokus: kurz(q.subject.value), text: q.object.value, ...(zu.length ? { zu } : {}), ...(elemente.length ? { elemente } : {}), ...(details.length ? { details } : {}) });
  }
  const sortiert = <T>(a: T[]) => a.sort((x, y) => JSON.stringify(x).localeCompare(JSON.stringify(y), 'de', { numeric: true }));
  return { urteile: sortiert(urteile), r3: sortiert(r3), hinweise: sortiert(hinweise), zustaende: sortiert(zustaende) };
}
