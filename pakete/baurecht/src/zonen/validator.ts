/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// Zonen-Validator: prüft eine Zonendatei (Turtle, z. B. aus Atlas-Antworten erzeugt) gegen die Ontologie, bevor der Betrieb sie ablegt.
// Fehler (Freigeben gesperrt): Datei nicht lesbar; Grenzwert, Zuschlag oder Messparameter ohne Fundstelle mit Rechtsgrundlage und ohne
//   Begründung; Rechtsgrundlage, die in den Erlassen fehlt; Wert ausserhalb der Plausibilitätsgrenzen seiner Einheit.
// Hinweise: Begriffe, die die Ontologie nicht kennt (Auffanggefäss A, Liste zum Herunterladen); Punkte «nicht geregelt» und
//   «nicht validiert»; Werte, deren Prüfstand nicht «durchgesehen» ist (entwurf, fiktiv); Werte nur mit Begründung.
// Freigeben gibt zwei Dateien zurück (geprüfte Zonendatei, Liste fehlender Begriffe); Ablage und Freigabe macht der Betrieb.
// Der RDF-Parser wird übergeben (N3.Parser), das Paket bindet keine RDF-Bibliothek ein.

const IVHB = 'https://w3id.org/ivhb#';
const RD = 'https://w3id.org/ivhb/regeldatei#';
const ERL = 'https://w3id.org/ivhb/erlasse#';
const ABL = 'https://w3id.org/ivhb/ableitung#';
const RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';
const UNIT = 'http://qudt.org/vocab/unit/';
const HAS_UNIT = 'http://qudt.org/schema/qudt/hasUnit';

import { ALLE_DATEIEN } from '../dateien.ts';
/** Eigenschaften des Formats der Zonendatei (Namensraum regeldatei#), wie sie zoneTtl (soll/checkliste.ts) und die geprüften
 *  Zonendateien schreiben; dazu rd:fundstelle_<thema> und rd:anmerkung_<thema>. Sie sind Format, nicht Ontologie. */
const FORMAT = new Set(['pruefstand', 'punkt', 'quelle', 'folge', 'geprueftAm', 'geprueftVon', 'nichtGeregelt', 'nichtValidiert',
  'gemeinde', 'bzoFassung', 'anmerkung']);
const formatEigenschaft = (n: string) => FORMAT.has(n) || /^(fundstelle|anmerkung)_[a-z_]+$/.test(n);

/** Plausibilitätsgrenzen je Einheit des Masses (qudt:hasUnit in der Ontologie). Eigene Festlegung, keine Rechtsquelle: sie fangen
 *  Tipp- und Einheitenfehler (cm statt m, Prozent statt Anteil), nicht rechtlich unzulässige Werte. */
export const GRENZEN: Readonly<Record<string, readonly [number, number]>> = {
  M: [0, 150], M2: [0, 100000], M3: [0, 1000000], 'M3-PER-M2': [0, 20], DEG: [0, 360], NUM: [0, 30], UNITLESS: [0, 10],
};

type Term = { termType: string; value: string; datatype?: { value: string } };
type Quad = { subject: Term; predicate: Term; object: Term };
export interface N3Parser { new (optionen?: { format?: string }): { parse(text: string): Quad[] } }

export interface Meldung { art: string; knoten: string; text: string }
export interface FehlenderBegriff { begriff: string; rolle: string; knoten: string[] }
export interface Bericht {
  fehler: Meldung[];
  hinweise: Meldung[];
  /** Auffanggefäss A: Begriffe der Datei, die die Ontologie nicht kennt */
  fehlendeBegriffe: FehlenderBegriff[];
  /** Zahl der geprüften Werte (Grenzwerte, Zuschläge, Messparameter) */
  werte: number;
}

const kurz = (iri: string) => iri.replace(IVHB, 'ivhb:').replace(RD, 'rd:').replace(ERL, 'erl:').replace(ABL, 'ivhba:');
const eigeneNamen = (iri: string) => iri.startsWith(IVHB) || iri.startsWith(RD) || iri.startsWith(ERL) || iri.startsWith(ABL);

/** Kennt die Ontologie: alle Subjekte und alle Einheiten der Masse. ontologie = Turtle-Texte der Dateien (ohne Zonen). */
export function ontologieIndex(ontologie: readonly string[], Parser: N3Parser) {
  return indexAusQuads(ontologie.flatMap((t) => new Parser().parse(t)));
}

/** Derselbe Index aus schon gelesenen Tripeln (z. B. Ontologie.quads der Prüfung). */
export function indexAusQuads(quads: Iterable<Quad>) {
  const bekannt = new Set<string>();
  const einheit = new Map<string, string>();
  const massVonVorlage = new Map<string, string>();
  for (const q of quads) {
    if (q.subject.termType === 'NamedNode') bekannt.add(q.subject.value);
    if (q.predicate.value === HAS_UNIT && q.object.value.startsWith(UNIT)) einheit.set(q.subject.value, q.object.value.slice(UNIT.length));
    if (q.predicate.value === IVHB + 'fuerMass') massVonVorlage.set(q.subject.value, q.object.value);
  }
  return { bekannt, einheit, massVonVorlage };
}

/** Auffanggefäss B: je Begriff der Zonendatei, den die Ontologie nicht kennt, ein Hinweis fürs Prüfpaket (kein Urteil).
 *  Andere Befunde des Validators bleiben aussen vor; eine unlesbare Datei gibt keinen Hinweis (das meldet das Lesen der Zonen). */
export function begriffHinweise(zonen: string, index: ReturnType<typeof indexAusQuads>, Parser: N3Parser): { fokus: string; text: string }[] {
  return pruefeZonendatei(zonen, index, Parser).fehlendeBegriffe.map((f) => ({ fokus: f.knoten.join(', '), text: `Begriff fehlt in der Ontologie: ${f.begriff}` }));
}

/** Prüft den Text einer Zonendatei. index aus ontologieIndex. */
export function pruefeZonendatei(text: string, index: ReturnType<typeof ontologieIndex>, Parser: N3Parser): Bericht {
  const fehler: Meldung[] = [], hinweise: Meldung[] = [];
  let quads: Quad[];
  try { quads = new Parser().parse(text); } catch (e) {
    return { fehler: [{ art: 'lesbar', knoten: '–', text: `Datei nicht lesbar: ${e instanceof Error ? e.message : String(e)}` }], hinweise, fehlendeBegriffe: [], werte: 0 };
  }
  const lokal = new Set(quads.filter((q) => q.subject.termType === 'NamedNode').map((q) => q.subject.value));
  const knotenName = (t: Term) => (t.termType === 'NamedNode' ? kurz(t.value) : '[ ]');
  // eingebettete Knoten ([ … ]) zeigen auf den benannten Knoten, an dem sie hängen
  const elter = new Map<string, Term>();
  for (const q of quads) if (q.object.termType === 'BlankNode') elter.set(q.object.value, q.subject);
  const sichtbar = (t: Term): string => { let x = t; for (let i = 0; i < 5 && x.termType === 'BlankNode' && elter.has(x.value); i++) x = elter.get(x.value)!; return knotenName(x); };

  // 1. Begriffe: Eigenschaften, Klassen und Objekte in den eigenen Namensräumen müssen die Ontologie (oder die Datei selbst) kennen
  const fehlend = new Map<string, FehlenderBegriff>();
  const melde = (iri: string, rolle: string, knoten: string) => {
    const f = fehlend.get(iri) ?? { begriff: kurz(iri), rolle, knoten: [] };
    if (!f.knoten.includes(knoten)) f.knoten.push(knoten);
    fehlend.set(iri, f);
  };
  for (const q of quads) {
    const p = q.predicate.value, k = sichtbar(q.subject);
    if (p.startsWith(RD)) { if (!formatEigenschaft(p.slice(RD.length))) melde(p, 'Eigenschaft (Format)', k); }
    else if (eigeneNamen(p) && !index.bekannt.has(p)) melde(p, 'Eigenschaft', k);
    const o = q.object;
    if (o.termType !== 'NamedNode' || !eigeneNamen(o.value) || lokal.has(o.value) || index.bekannt.has(o.value)) continue;
    if (o.value.startsWith(ERL)) fehler.push({ art: 'rechtsgrundlage', knoten: k, text: `Rechtsgrundlage ${kurz(o.value)} fehlt in den Erlassen` });
    else melde(o.value, p === RDF_TYPE ? 'Klasse' : 'Wert', k);
  }
  for (const f of fehlend.values()) hinweise.push({ art: 'begriff', knoten: f.knoten.join(', '), text: `Begriff ${f.begriff} (${f.rolle}) fehlt in der Ontologie` });

  // 2. und 3. Werte: Fundstelle mit Rechtsgrundlage oder Begründung; Wert in den Grenzen der Einheit
  const von = (s: string, p: string) => quads.filter((q) => q.subject.value === s && q.predicate.value === IVHB + p).map((q) => q.object);
  const arten = new Set([IVHB + 'Grenzwert', IVHB + 'Zuschlag', IVHB + 'Messparameter']);
  const wertKnoten = [...new Set(quads.filter((q) => q.predicate.value === RDF_TYPE && arten.has(q.object.value)).map((q) => q.subject.value))];
  for (const s of wertKnoten) {
    const k = kurz(s);
    const entfaellt = von(s, 'entfaellt').some((o) => o.value === 'true');
    const fs = von(s, 'fundstelle').length > 0, rg = von(s, 'rechtsgrundlage').length > 0, bg = von(s, 'begruendung').length > 0;
    if (!((fs && rg) || bg)) fehler.push({ art: 'fundstelle', knoten: k, text: fs && !rg ? 'Fundstelle ohne Rechtsgrundlage (ivhb:rechtsgrundlage)' : rg && !fs ? 'Rechtsgrundlage ohne Fundstelle (ivhb:fundstelle)' : 'weder Fundstelle mit Rechtsgrundlage noch Begründung' });
    if (entfaellt) continue;
    const mass = von(s, 'fuerMass')[0]?.value ?? index.massVonVorlage.get(von(s, 'vorlage')[0]?.value ?? '');
    const e = mass ? index.einheit.get(mass) : undefined;
    const g = e ? GRENZEN[e] : undefined;
    for (const w of von(s, 'wert')) {
      const z = Number(w.value);
      if (w.termType !== 'Literal' || !Number.isFinite(z)) { fehler.push({ art: 'wert', knoten: k, text: `Wert «${w.value}» ist keine Zahl` }); continue; }
      if (g && (z < g[0] || z > g[1])) fehler.push({ art: 'wert', knoten: k, text: `Wert ${z} ausserhalb ${g[0]}–${g[1]} (${e}, ${kurz(mass!)})` });
      if (e === 'NUM' && !Number.isInteger(z)) fehler.push({ art: 'wert', knoten: k, text: `Wert ${z} ist keine ganze Zahl (${kurz(mass!)})` });
    }
  }

  // 4. Status: nicht geregelt, nicht validiert, Prüfstand «entwurf»
  for (const [p, wort] of [['nichtGeregelt', 'nicht geregelt'], ['nichtValidiert', 'nicht validiert']] as const) {
    for (const q of quads.filter((x) => x.predicate.value === RD + p)) {
      const punkt = quads.find((x) => x.subject.value === q.object.value && x.predicate.value === RD + 'punkt')?.object.value ?? '?';
      hinweise.push({ art: p, knoten: sichtbar(q.subject), text: `${punkt}: ${wort}` });
    }
  }
  const stand = new Map<string, string[]>();
  for (const s of wertKnoten) {
    const p = quads.find((q) => q.subject.value === s && q.predicate.value === RD + 'pruefstand')?.object.value ?? 'ohne';
    if (p !== 'durchgesehen') stand.set(p, [...(stand.get(p) ?? []), kurz(s)]);
  }
  for (const [p, ks] of stand) hinweise.push({ art: 'pruefstand', knoten: ks.join(', '), text: `${ks.length} von ${wertKnoten.length} Werten im Prüfstand «${p}», nicht «durchgesehen» (nicht fachlich bestätigt)` });
  const nurBegruendung = wertKnoten.filter((s) => von(s, 'begruendung').length && !von(s, 'rechtsgrundlage').length).map(kurz);
  if (nurBegruendung.length) hinweise.push({ art: 'begruendung', knoten: nurBegruendung.join(', '), text: `${nurBegruendung.length} von ${wertKnoten.length} Werten nur mit Begründung, ohne Rechtsgrundlage` });

  return { fehler, hinweise, fehlendeBegriffe: [...fehlend.values()], werte: wertKnoten.length };
}

/** Freigeben: nur ohne Fehler. Gibt die zwei Dateien zum Herunterladen zurück: die geprüfte Zonendatei (Text unverändert, oben
 *  eine Zeile mit dem Prüfergebnis) und die Liste fehlender Begriffe (Auffanggefäss A, CSV mit Semikolon). */
export function freigabeDateien(name: string, text: string, b: Bericht): { zonendatei: { name: string; text: string }; begriffe: { name: string; text: string } } {
  if (b.fehler.length) throw new Error(`Freigeben gesperrt: ${b.fehler.length} Fehler`);
  const kopf = `# Zonen-Validator: 0 Fehler, ${b.hinweise.length} Hinweise, ${b.fehlendeBegriffe.length} fehlende Begriffe (Liste ${name}.fehlende-begriffe.csv), ${b.werte} Werte geprüft.\n`;
  const csv = ['begriff;rolle;knoten', ...b.fehlendeBegriffe.map((f) => [f.begriff, f.rolle, f.knoten.join(' ')].join(';'))].join('\n') + '\n';
  return { zonendatei: { name: `${name}.ttl`, text: kopf + text }, begriffe: { name: `${name}.fehlende-begriffe.csv`, text: csv } };
}

/** Texte der Ontologie für ontologieIndex: alle Dateien aus dateien.ts (ohne Zonen und extern/), EA.2. fs, path aus Node. */
export function ontologieTexte(ordner: string, fs: { readdirSync(p: string): string[]; readFileSync(p: string, k: 'utf8'): string }, path: { join(...p: string[]): string }): string[] {
  return [...ALLE_DATEIEN].sort().map((d) => fs.readFileSync(path.join(ordner, d), 'utf8'));
}
