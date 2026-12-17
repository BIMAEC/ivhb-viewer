/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * TS.R: Rezept-Läufer. Die Messrezepte (CONSTRUCT-Regeln an ivhba:geo3d/ivhba:regel/sh:construct) kommen unverändert aus der
 * Ontologie und laufen auf Comunica (`extensionFunctions`); die geo3d-Funktionen werden als Erweiterungsfunktionen
 * registriert. Gleicher Ablauf wie tools/dispatcher/geo3d.py `_oxigraph_lauf` und `onto_regeln` (Python bleibt die Referenz):
 *   1. Regeln ohne Terrain (in der Reihenfolge von ivhba:benoetigt), jedes Ergebnis kommt in den Store;
 *   2. ein Haken (z. B. das massgebende Terrain um die Baukörper, die erst die Regeln schreiben), aus dem Kontext;
 *   3. Regeln, die über ivhba:benoetigt das massgebende Terrain brauchen.
 * Keine Abhängigkeit im Paket: Engine, Store und DataFactory werden übergeben (RDF/JS-Schnittstellen, unten als kleine Typen).
 */
import type { Funktion, Wert } from '../geo3d.ts';

// ---------------------------------------------------------------------------------------------------- RDF/JS (Ausschnitt)
export interface Term { termType: string; value: string; datatype?: { value: string }; language?: string }
export interface Quad { subject: Term; predicate: Term; object: Term; graph: Term }
export interface Fabrik {
  namedNode(v: string): Term;
  literal(v: string, dt?: Term | string): Term;
  quad(s: Term, p: Term, o: Term, g?: Term): Quad;
}
/** N3.Store genügt: match als Iterable, addQuad, removeQuad. */
export interface Store {
  match(s?: Term | null, p?: Term | null, o?: Term | null, g?: Term | null): Iterable<Quad>;
  addQuad(q: Quad): unknown;
  removeQuad(q: Quad): unknown;
}
/** Comunica QueryEngine (queryQuads mit sources und extensionFunctions). */
export interface Engine {
  queryQuads(q: string, ctx: Record<string, unknown>): Promise<{ toArray(): Promise<Quad[]> }>;
}

export const IVHB = 'https://w3id.org/ivhb#';
export const IVHBA = 'https://w3id.org/ivhb/ableitung#';
export const SH = 'http://www.w3.org/ns/shacl#';
export const G3 = 'https://w3id.org/ivhb/geo3d#';
export const XSD = 'http://www.w3.org/2001/XMLSchema#';
export const WKT = 'http://www.opengis.net/ont/geosparql#wktLiteral';
const ZAHL = new Set(['double', 'decimal', 'integer', 'float'].map((t) => XSD + t));

// ---------------------------------------------------------------------------------------------------- Rezepte laden
export interface Regel {
  /** das Mass oder der Knoten mit ivhba:geo3d (z. B. https://w3id.org/ivhb#giebelseite) */
  knoten: string;
  /** true: braucht über ivhba:benoetigt das massgebende Terrain (läuft nach dem Haken) */
  terrain: boolean;
  /** der Text aus sh:construct, unverändert */
  rumpf: string;
  /** PREFIX-Zeilen + Rumpf, so läuft die Regel */
  text: string;
}

const objekte = (st: Store, s: string | Term, p: string): Term[] => {
  const out: Term[] = [];
  const subj = typeof s === 'string' ? { termType: 'NamedNode', value: s } : s;
  for (const q of st.match(subj, { termType: 'NamedNode', value: p }, null, null)) out.push(q.object);
  return out;
};
const nachWert = (a: Term, b: Term) => (a.value < b.value ? -1 : a.value > b.value ? 1 : 0);

/**
 * Die CONSTRUCT-Regeln der Ontologie wie geo3d.onto_regeln: Start = masse (Namen in ivhb:) oder alle Knoten mit ivhba:geo3d;
 * Tiefensuche über ivhba:benoetigt (sortiert), dann je Knoten seine Regeln. Python sortiert die Knoten und ivhba:geo3d-Objekte;
 * ivhba:regel und sh:construct sind in rdflib ungeordnet, hier nach Text sortiert. praefixe: PREFIX-Zeilen vor jedem Rumpf.
 */
export function regelnAusOntologie(onto: Store, praefixe: Record<string, string>, masse?: string[]): Regel[] {
  const start: string[] = masse ? masse.map((m) => IVHB + m) : (() => {
    const s = new Set<string>();
    for (const q of onto.match(null, { termType: 'NamedNode', value: IVHBA + 'geo3d' }, null, null)) s.add(q.subject.value);
    return [...s].sort();
  })();
  const folge: string[] = [], gesehen = new Set<string>();
  const tief = (x: string) => {
    if (gesehen.has(x)) return;
    gesehen.add(x);
    for (const v of objekte(onto, x, IVHBA + 'benoetigt').sort(nachWert)) tief(v.value);
    folge.push(x);
  };
  start.forEach(tief);
  const braucht = (x: string, weg: Set<string>): boolean => x === IVHB + 'MassgebendesTerrain'
    || objekte(onto, x, IVHBA + 'benoetigt').some((v) => !weg.has(v.value) && braucht(v.value, new Set([...weg, x])));
  const pf = Object.entries(praefixe).map(([p, n]) => `PREFIX ${p}: <${n}>\n`).join('');
  const out: Regel[] = [];
  for (const x of folge) {
    const terrain = braucht(x, new Set());
    for (const m of objekte(onto, x, IVHBA + 'geo3d').sort(nachWert)) {
      const ruempfe = objekte(onto, m, IVHBA + 'regel').flatMap((r) => objekte(onto, r, SH + 'construct'))
        .map((c) => c.value).sort();
      for (const rumpf of ruempfe) out.push({ knoten: x, terrain, rumpf, text: pf + rumpf });
    }
  }
  // Python: erst alle ohne Terrain, dann alle mit (onto_regeln(terrain=False), dann terrain=True), je in der Folge oben
  return [...out.filter((r) => !r.terrain), ...out.filter((r) => r.terrain)];
}

// ---------------------------------------------------------------------------------------------------- Funktionen registrieren
/** repr(float) von Python: kürzeste Ziffern, wissenschaftlich unter 1e-4 und ab 1e16, sonst mit «.0». */
export function pyRepr(x: number): string {
  if (Number.isNaN(x)) return 'nan';
  if (!Number.isFinite(x)) return x > 0 ? 'inf' : '-inf';
  if (x === 0) return Object.is(x, -0) ? '-0.0' : '0.0';
  const [m, e] = x.toExponential().split('e');
  const exp = Number(e), neg = m.startsWith('-'), d = m.replace('-', '').replace('.', '');
  const vz = neg ? '-' : '';
  if (exp < -4 || exp >= 16) {
    return vz + (d.length > 1 ? d[0] + '.' + d.slice(1) : d) + 'e' + (exp < 0 ? '-' : '+') + String(Math.abs(exp)).padStart(2, '0');
  }
  if (exp < 0) return vz + '0.' + '0'.repeat(-exp - 1) + d;
  return vz + (d.length <= exp + 1 ? d + '0'.repeat(exp + 1 - d.length) + '.0' : d.slice(0, exp + 1) + '.' + d.slice(exp + 1));
}

/** Argument wie in _oxigraph_funktionen: Zahl-Literal als Zahl, sonst der Text. */
export const argument = (t: Term): string | number =>
  t.termType === 'Literal' && t.datatype && ZAHL.has(t.datatype.value) ? Number(t.value) : t.value;

/** Ergebnis als Literal wie in _oxigraph_funktionen: boolean, xsd:double (Lexik wie repr), sonst geo:wktLiteral. */
export const ergebnis = (df: Fabrik, r: Wert): Term => typeof r === 'boolean'
  ? df.literal(r ? 'true' : 'false', df.namedNode(XSD + 'boolean'))
  : typeof r === 'number' ? df.literal(pyRepr(r), df.namedNode(XSD + 'double')) : df.literal(r, df.namedNode(WKT));

export interface Zaehler { aufrufe: Record<string, number>; fehler: Record<string, number>; ms: Record<string, number> }

/**
 * Die Funktionen als extensionFunctions für Comunica. Schlüssel: Name (geo3d:Name) oder volle IRI (geof:distance). Ein Fehler
 * heisst «ungebunden» (Comunica lässt den Wert in BIND ungebunden, FILTER wird falsch), wie in Oxigraph.
 */
/** F: geo3d-Funktionen je Name; eine Funktion darf auch ein Promise geben (z. B. eine Brücke zu Python im Test) */
export function extensionFunctions(df: Fabrik, F: Record<string, (...a: any[]) => ReturnType<Funktion> | Promise<ReturnType<Funktion>>>, z?: Zaehler) {
  const out: Record<string, (args: Term[]) => Promise<Term>> = {};
  for (const [name, fn] of Object.entries(F)) {
    const iri = name.startsWith('http') ? name : G3 + name;
    out[iri] = async (args: Term[]) => {
      const t = performance.now();
      if (z) z.aufrufe[name] = (z.aufrufe[name] ?? 0) + 1;
      try {
        return ergebnis(df, await fn(...args.map(argument)));
      } catch (e) {
        if (z) z.fehler[name] = (z.fehler[name] ?? 0) + 1;
        throw e;
      } finally {
        if (z) z.ms[name] = (z.ms[name] ?? 0) + performance.now() - t;
      }
    };
  }
  return out;
}

/**
 * Fehler einer geo3d-Funktion = ungebunden, wie in Oxigraph (BIND lässt den Wert leer, FILTER wird falsch). Comunica 5.4.1 packt
 * jeden Fehler einer Erweiterungsfunktion in ExtensionFunctionError (NamedExtension.js), das nicht von ExpressionError erbt; dann
 * bricht die ganze Abfrage ab. Hier wird ExtensionFunctionError einmal als ExpressionError eingehängt (nur die Prototypkette, keine
 * Datei geändert). evaluator = das Modul @comunica/utils-expression-evaluator, dieselbe Instanz, die die Engine lädt.
 */
export function fehlerUngebunden(evaluator: { ExtensionFunctionError: { prototype: object }; ExpressionError: { prototype: object } }): void {
  const p = evaluator.ExtensionFunctionError.prototype;
  if (!(Object.create(p) instanceof (evaluator.ExpressionError as any))) Object.setPrototypeOf(p, evaluator.ExpressionError.prototype);
}

/**
 * Comunica 5.4.1 baut bei jedem Ausdrucksfehler in BIND und FILTER den Text einer Warnung mit bindingsToString (JSON aller
 * Bindungen), auch ohne Logger (ActorQueryOperationExtend.js:48). Mit WKT von mehreren MB kostet das Minuten: M0, Regel
 * ivhba:UeberdeckterTeil, 1086 Fehler von geo3d:teil (Comunica rechnet die BINDs vor dem FILTER) = 82 s von 91 s. Hier wird
 * der Text ausgelassen; das Ergebnis ändert sich nicht. modul = @comunica/utils-bindings-factory/lib/bindingsToString.js, dieselbe
 * Instanz, die die Engine lädt (index.js liest die Funktion bei jedem Aufruf über einen Getter).
 */
export function warnungenOhneBindungen(modul: { bindingsToString: unknown }): void {
  modul.bindingsToString = () => '(Bindungen ausgelassen, TS.R)';
}

/**
 * @traqula/algebra-transformations-1-1 1.4.0 (von Comunica 5.4.1 für SPARQL → Algebra benutzt): translateQuery setzt die
 * Hilfsvariablen (`variables`, `varCount`, toAlgebra.js:12-13) bei jedem Aufruf zurück, auch für eine Teilabfrage (SELECT im
 * WHERE, patterns.js:72). Pfade danach (z. B. `?rd ivhba:toleranz/ivhb:wert ?tol` und `?d geo:hasGeometry/geo:asWKT ?dw`)
 * bekommen dann dieselbe Hilfsvariable `?var3`, und zwei unabhängige Pfade werden verknüpft. M4 Bassersdorf, Regel
 * geo3d:nebenbauWand: 0 statt 4 Treffer, danach die ganze Kette der Baukörper. Hier setzt nur der äussere Aufruf zurück; die
 * Teilabfrage zählt mit demselben Zähler weiter. Sonst gleicher Ablauf wie das Original. modul = der Index von
 * @traqula/algebra-transformations-1-1, dieselbe Instanz, die Comunica lädt; einmal vor der ersten Abfrage aufrufen.
 */
export function teilabfragenEigeneVariablen(modul: Record<string, any>): void {
  const r = modul.translateQuery as { fun: unknown; __teilabfrage?: boolean };
  if (!r || r.__teilabfrage) return;
  const m = modul;
  r.fun = ({ SUBRULE }: { SUBRULE: (rule: unknown, ...a: unknown[]) => any }) =>
    (c: any, sparql: any, quads?: boolean, blankToVariable?: boolean) => {
      const F = c.astFactory;
      const aussen = !c.__inAbfrage;
      if (aussen) { c.variables = new Set(); c.varCount = 0; }
      c.useQuads = quads ?? false;
      c.__inAbfrage = true;
      try {
        let result;
        SUBRULE(m.findAllVariables, sparql);
        if (F.isQuery(sparql)) {
          SUBRULE(m.registerContextDefinitions, sparql.context);
          const group = sparql.where ?? F.patternGroup([], F.gen());
          result = SUBRULE(m.translateGraphPattern, group);
          result = SUBRULE(m.translateAggregates, sparql, result);
        } else {
          result = SUBRULE(m.translateUpdate, sparql);
        }
        if (blankToVariable) result = SUBRULE(m.translateBlankNodesToVariables, result);
        return result;
      } finally {
        if (aussen) c.__inAbfrage = false;
      }
    };
  r.__teilabfrage = true;
}

/**
 * Zwei Fehler von Comunica 5.4.1 bei EXISTS mit Variablen von aussen (SPARQL 1.1, 18.6: Substitution der Bindung in das Muster):
 * (1) actor-optimize-query-operation-filter-pushdown optimiert das Muster im EXISTS wie eine eigene Abfrage. Ein FILTER auf eine
 *     Variable, die nur aussen gebunden ist, gilt dort als wirkungslos und fällt weg; FILTER(?o = "a" && ?ww = "y") wird zu
 *     VALUES ?ww {"y"}. Hier sieht der Pushdown das Muster im EXISTS nicht: Platzhalter (VALUES mit denselben Variablen) während
 *     run, danach wieder das Original.
 * (2) materializeOperation (utils-query-operation) setzt die Bindung nur in FILTER mit Operator oder EXISTS ein, nicht in einen
 *     FILTER, dessen Ausdruck eine Erweiterungsfunktion ist (subType named); die Funktion bekommt eine ungebundene Variable und
 *     wird nie aufgerufen. Hier wird FILTER(f(..)) im EXISTS vor dem Einsetzen zu FILTER(f(..) && true): gleicher Wahrheitswert
 *     (EBV), Fehler bleibt Fehler.
 * M4 Bassersdorf, Regel geo3d:nebenbauKandidat: EXISTS { ?wd geo3d:nebenbauWand true … FILTER(geo3d:getragen(?w, …)) } war
 * immer falsch, 0 statt 2 Treffer. m = die Module derselben Instanz, die die Engine lädt; einmal vor der ersten Abfrage aufrufen.
 */
export function existsMitBindungen(m: {
  pushdown: { ActorOptimizeQueryOperationFilterPushdown: { prototype: any } };
  auswerter: { InternalEvaluator: { prototype: any } };
  algebra: { AlgebraFactory: new (df: unknown) => any; algebraUtils: { mapOperation: (op: any, h: any) => any; inScopeVariables: (op: any) => any[] } };
}): void {
  const P = m.pushdown.ActorOptimizeQueryOperationFilterPushdown.prototype;
  const istExists = (x: any) => x && typeof x === 'object' && x.type === 'expression' && x.subType === 'existence' && x.input;
  const besuche = (x: any, f: (o: any) => void, gesehen = new Set<any>()) => {
    if (!x || typeof x !== 'object' || gesehen.has(x)) return;
    gesehen.add(x); f(x);
    for (const k of Object.keys(x)) if (k !== 'term' && k !== 'metadata') besuche(x[k], f, gesehen);
  };
  if (!P.__existsVersteckt) {
    const lauf = P.run;
    P.run = async function (this: any, action: any) {
      const versteck: { e: any; input: any }[] = [];
      besuche(action.operation, (o) => {
        if (!istExists(o) || o.input.__tsrVersteck !== undefined) return;
        const input = o.input;
        o.input = { type: 'values', variables: m.algebra.algebraUtils.inScopeVariables(input), bindings: [{}], __tsrVersteck: versteck.length };
        versteck.push({ e: o, input });
      });
      try {
        const r = await lauf.call(this, action);
        besuche(r.operation, (o) => { if (istExists(o) && o.input.__tsrVersteck !== undefined) o.input = versteck[o.input.__tsrVersteck].input; });
        return r;
      } finally {
        for (const v of versteck) v.e.input = v.input;
      }
    };
    P.__existsVersteckt = true;
  }
  const E = m.auswerter.InternalEvaluator.prototype;
  if (!E.__existsNamed) {
    const ev = E.evalExistence;
    E.evalExistence = function (this: any, expr: any, mapping: any) {
      const df = this.context.getSafe({ name: '@comunica/actor-init-query:dataFactory' });
      const F = new m.algebra.AlgebraFactory(df);
      const wahr = F.createTermExpression(df.literal('true', df.namedNode('http://www.w3.org/2001/XMLSchema#boolean')));
      const input = m.algebra.algebraUtils.mapOperation(expr.expression.input, {
        filter: { transform: (f: any) => (f.expression?.subType === 'named' ? F.createFilter(f.input, F.createOperatorExpression('&&', [f.expression, wahr])) : f) },
      });
      return ev.call(this, { ...expr, expression: { ...expr.expression, input } }, mapping);
    };
    E.__existsNamed = true;
  }
}

/**
 * actor-query-operation-group (Comunica 5.4.1) gibt als Metadaten die der Eingabe weiter (ActorQueryOperationGroup.js:70). Ein Aggregat
 * ohne GROUP BY über leerer Eingabe hat dann «genau 0 Zeilen», gibt aber eine Zeile (SPARQL 1.1, 18.5: COUNT 0, GROUP_CONCAT "").
 * In einem Join wählt Comunica damit actor-rdf-join-inner-multi-empty und liefert für die ganze Abfrage 0 Zeilen, Oxigraph eine je
 * Treffer. Beispiel { SELECT (GROUP_CONCAT(...) AS ?linien) WHERE { ?l a ivhba:Verkehrsbaulinie … } } in einem Modell ohne
 * Verkehrsbaulinien: M0 Embrach, Firstrichtung, winkelZu und grenzeAnStrasse fehlten. Hier meldet ein GROUP ohne Gruppenvariablen
 * genau 1 Zeile; mit Gruppenvariablen bleibt alles, wie es ist. m = das Modul derselben Instanz, die die Engine lädt.
 */
export function leereAggregateEineZeile(m: { ActorQueryOperationGroup: { prototype: any } }): void {
  const P = m.ActorQueryOperationGroup.prototype;
  if (P.__aggregatEineZeile) return;
  const lauf = P.runOperation;
  P.runOperation = async function (this: any, operation: any, context: any) {
    const out = await lauf.call(this, operation, context);
    if (operation.variables?.length) return out;
    const meta = out.metadata;
    return { ...out, metadata: async () => ({ ...await meta(), cardinality: { type: 'exact', value: 1 } }) };
  };
  P.__aggregatEineZeile = true;
}

/**
 * TS.MG4, nur Zeit: Comunica 5.4.1 wertet EXISTS für jede Bindung als eigene Abfrage aus (InternalEvaluator.evalExistence:
 * Einsetzen, Mediatoren, Join-Wahl), rund 1.2 ms je Aufruf; M0 Embrach, Regel ivhba:giebelseite, 206 EXISTS = 256 von 277 ms.
 * Hier wird das Ergebnis je Abfrage gemerkt (Schlüssel: queryTimestamp, ein Objekt je Abfrage; die Quelle ändert sich in der
 * Abfrage nicht), und zwar je Text des EXISTS-Ausdrucks (nach dem Einsetzen der äusseren Bindungen, so wie er hier ankommt) und je
 * Werte seiner Variablen (nur diese setzt materializeOperation ein). Gleicher Text und gleiche Werte = gleiches Muster = gleiches
 * Ergebnis. Ausdrücke mit RAND, UUID, STRUUID oder BNODE werden nie gemerkt. Wirkt vor allem bei EXISTS in EXISTS (giebelseite:
 * FILTER NOT EXISTS je Schicht und Name). m = das Modul InternalEvaluator derselben Instanz; nach existsMitBindungen aufrufen
 * (wickelt jenes ein). z zählt Treffer und neue Auswertungen (für Messungen).
 */
export function existsZwischenspeicher(m: { InternalEvaluator: { prototype: any } }, z?: { treffer: number; neu: number }): void {
  const E = m.InternalEvaluator.prototype;
  if (E.__existsSpeicher) return;
  const ev = E.evalExistence;
  const UNSICHER = new Set(['rand', 'uuid', 'struuid', 'bnode']);
  const term = (t: any) => `${t.termType} ${t.value} ${t.datatype?.value ?? ''} ${t.language ?? ''}`;
  const info = new WeakMap<object, { vs: string[]; text: string } | null>();
  const lies = (ex: any) => {
    if (info.has(ex)) return info.get(ex)!;
    const vs = new Set<string>(), teile: string[] = [], gesehen = new Set<any>();
    let sicher = true;
    const geh = (x: any): void => {
      if (x === null || x === undefined) { teile.push('~'); return; }
      if (typeof x !== 'object') { if (typeof x !== 'function') teile.push(JSON.stringify(x)); return; }
      if (gesehen.has(x)) { teile.push('^'); return; }
      gesehen.add(x);
      if (x.termType === 'Variable') { vs.add(x.value); teile.push('?' + x.value); return; }
      if (x.termType && x.termType !== 'Quad') { teile.push(term(x)); return; } // Muster sind Quad-Terme
      if (typeof x.operator === 'string' && UNSICHER.has(x.operator.toLowerCase())) sicher = false;
      if (Array.isArray(x)) { teile.push('['); for (const y of x) geh(y); teile.push(']'); return; }
      teile.push('{');
      for (const k of Object.keys(x).sort()) if (k !== 'metadata') { teile.push(k + ':'); geh(x[k]); }
      teile.push('}');
    };
    geh(ex);
    const r = sicher ? { vs: [...vs].sort(), text: teile.join('') } : null;
    info.set(ex, r);
    return r;
  };
  const speicher = new WeakMap<object, Map<string, Promise<unknown>>>();
  E.evalExistence = function (this: any, expr: any, mapping: any) {
    const ex = lies(expr.expression);
    if (!ex) return ev.call(this, expr, mapping);
    const df = this.context.getSafe({ name: '@comunica/actor-init-query:dataFactory' });
    const k = ex.text + '' + ex.vs.map((v) => { const t = mapping.get(df.variable(v)); return t ? term(t) : ''; }).join('');
    const abfrage = this.context.get({ name: '@comunica/actor-init-query:queryTimestamp' }) ?? this;
    let mp = speicher.get(abfrage);
    if (!mp) { mp = new Map(); speicher.set(abfrage, mp); }
    let r = mp.get(k);
    if (r) { if (z) z.treffer++; return r; }
    if (z) z.neu++;
    const neu: Promise<unknown> = ev.call(this, expr, mapping);
    mp.set(k, neu);
    return neu;
  };
  E.__existsSpeicher = true;
}

/**
 * TS.MG4, nur Zeit: Comunica 5.4.1 schiebt einen FILTER mit Erweiterungsfunktion nicht nach unten (filter-pushdown ohne
 * aggressivePushdown); er bleibt über der ganzen Gruppe. M0 Embrach, Regel geo3d:umriss: FILTER(?nr <= geo3d:anzahlTeile(?aussen))
 * steht über OPTIONAL, Join mit den Massparametern und den BINDs ?k, ?u0, ?u; alle 300 Nummern aus VALUES laufen da durch
 * (rund 300 ms statt 30 ms). aggressivePushdown gibt in anderen Regeln andere Ergebnisse (anSeite 1 statt 13 Zeilen), darum hier
 * nur drei Schritte, die nach der SPARQL-Algebra gleich sind (F = Menge aller Variablen im FILTER, auch in EXISTS darin):
 *   Filter(F, Extend(X, v, e))     = Extend(Filter(F, X), v, e)         wenn v nicht in F
 *   Filter(F, LeftJoin(A, B, e))   = LeftJoin(Filter(F, A), B, e)       wenn keine Variable von F irgendwo in B vorkommt
 *   Filter(F, Join(A1..An))        = Join(.., Filter(F, Ai), ..)         wenn Variablen von F nur in Ai vorkommen
 * «Vorkommt» zählt jede Variable im Teilbaum (auch in Teilabfragen und nicht projiziert), also eher zu viele: dann bleibt der
 * FILTER, wo er ist. Läuft nach dem Optimierer (und nach existsMitBindungen, das EXISTS dann wieder sichtbar hat).
 * m = das Modul filter-pushdown derselben Instanz; nach existsMitBindungen aufrufen. z zählt verschobene Schritte.
 */
export function filterUeberBind(m: { ActorOptimizeQueryOperationFilterPushdown: { prototype: any } }, z?: { verschoben: number }): void {
  const P = m.ActorOptimizeQueryOperationFilterPushdown.prototype;
  if (P.__filterUeberBind) return;
  const lauf = P.run;
  const variablen = (x: any, s = new Set<string>(), g = new Set<any>()): Set<string> => {
    if (!x || typeof x !== 'object' || g.has(x)) return s;
    g.add(x);
    if (x.termType === 'Variable') { s.add(x.value); return s; }
    if (x.termType && x.termType !== 'Quad') return s;
    for (const k of Object.keys(x)) if (k !== 'metadata') variablen(x[k], s, g);
    return s;
  };
  const getrennt = (a: Set<string>, b: Set<string>) => { for (const v of a) if (b.has(v)) return false; return true; };
  const sinke = (f: any): any => {
    const x = f.input, fv = variablen(f.expression);
    if (!x || typeof x !== 'object') return f;
    if (x.type === 'extend' && x.variable?.termType === 'Variable' && !fv.has(x.variable.value) && x.input && !Array.isArray(x.input)) {
      if (z) z.verschoben++;
      return { ...x, input: sinke({ ...f, input: x.input }) };
    }
    if (x.type === 'leftjoin' && Array.isArray(x.input) && x.input.length === 2 && getrennt(fv, variablen(x.input[1]))) {
      if (z) z.verschoben++;
      return { ...x, input: [sinke({ ...f, input: x.input[0] }), x.input[1]] };
    }
    if (x.type === 'join' && Array.isArray(x.input) && x.input.length >= 2) {
      const mit = x.input.map((i: any, n: number) => (getrennt(fv, variablen(i)) ? -1 : n)).filter((n: number) => n >= 0);
      if (mit.length === 1) {
        if (z) z.verschoben++;
        return { ...x, input: x.input.map((i: any, n: number) => (n === mit[0] ? sinke({ ...f, input: i }) : i)) };
      }
    }
    return f;
  };
  const geh = (o: any): any => {
    if (!o || typeof o !== 'object' || o.termType) return o;
    if (Array.isArray(o)) { let neu = false; const r = o.map((y) => { const w = geh(y); if (w !== y) neu = true; return w; }); return neu ? r : o; }
    let r = o;
    for (const k of Object.keys(o)) {
      if (k === 'metadata') continue;
      const w = geh(o[k]);
      if (w !== o[k]) { if (r === o) r = { ...o }; r[k] = w; }
    }
    return r.type === 'filter' && r.input && !Array.isArray(r.input) ? sinke(r) : r;
  };
  P.run = async function (this: any, action: any) {
    const r = await lauf.call(this, action);
    return { ...r, operation: geh(r.operation) };
  };
  P.__filterUeberBind = true;
}

/**
 * TS.MG4, nur Zeit: Comunica 5.4.1 baut für jede ungebundene Variable ein UnboundVariableError (mit Stack und JSON des Namens)
 * und für jeden Fehler einer Erweiterungsfunktion ein ExtensionFunctionError, dessen Text den ganzen Stack des Fehlers enthält
 * (Errors.js:193, formatiert den Stack). Beide fängt der Auswerter als ExpressionError und verwirft sie (BIND leer, FILTER falsch);
 * M0 Embrach, Regel ivhba:umriss: rund 0.6 + 0.5 s CPU in fünf Läufen. Hier entstehen beide ohne Stack (Object.create, gleiche
 * Klasse, instanceof bleibt), UnboundVariableError mit gleichem Text, ExtensionFunctionError ohne den angehängten Stack.
 * Das Ergebnis ändert sich nicht. modul = lib/util/Errors.js von @comunica/utils-expression-evaluator, dieselbe Instanz (der Index
 * liest die Klassen über Getter); nach fehlerUngebunden aufrufen.
 */
export function billigeFehler(modul: Record<string, any>): void {
  if (modul.__billig) return;
  const U = modul.UnboundVariableError, X = modul.ExtensionFunctionError;
  function Ungebunden(variable: unknown, bindings: unknown) {
    const e = Object.create(U.prototype);
    e.message = `Unbound variable '${JSON.stringify(variable)}'`; e.variable = variable; e.bindings = bindings;
    return e;
  }
  function Erweiterung(name: string, fehler: unknown) {
    const e = Object.create(X.prototype);
    e.message = fehler instanceof Error ? `Error thrown in ${name}: ${fehler.message}` : `Error thrown in ${name}`;
    return e;
  }
  Ungebunden.prototype = U.prototype; Erweiterung.prototype = X.prototype;
  modul.UnboundVariableError = Ungebunden; modul.ExtensionFunctionError = Erweiterung;
  modul.__billig = true;
}

// ---------------------------------------------------------------------------------------------------- Messwerte schreiben
export interface RegelErgebnis { regel: Regel; quads: Quad[]; ms: number; fehler?: string }

/** Blank Nodes im Ergebnis werden zu IRIs (Comunica benennt Blank Nodes der Quelle in jeder Abfrage neu, vgl. regeln.mjs). */
const skolem = (df: Fabrik, i: number, t: Term): Term => (t.termType === 'BlankNode' ? df.namedNode(`urn:skolem:regel${i}:${t.value}`) : t);

/**
 * Führt die Regeln aus und schreibt jedes Ergebnis in den Store (wie s.extend in Python). haken läuft zwischen den Regeln ohne
 * und mit Terrain. Eine Regel, die nicht läuft (Parser- oder Engine-Fehler), wird gemeldet und übersprungen.
 */
export async function laufe(o: {
  engine: Engine; store: Store; df: Fabrik; regeln: Regel[];
  funktionen: Record<string, (args: Term[]) => Promise<Term>>;
  haken?: (store: Store) => void | Promise<void>;
}): Promise<RegelErgebnis[]> {
  const out: RegelErgebnis[] = [];
  let hakenGelaufen = false;
  for (const [i, regel] of o.regeln.entries()) {
    if (regel.terrain && !hakenGelaufen) { await o.haken?.(o.store); hakenGelaufen = true; }
    const t = performance.now();
    try {
      const quads = await (await o.engine.queryQuads(regel.text, { sources: [o.store], extensionFunctions: o.funktionen })).toArray();
      // CONSTRUCT ergibt einen Graphen (eine Menge): Comunica gibt ein Tripel je Lösung aus, Oxigraph jedes nur einmal
      const gesehen = new Set<string>(), neu: Quad[] = [];
      for (const q of quads) {
        const x = o.df.quad(skolem(o.df, i, q.subject), q.predicate, skolem(o.df, i, q.object));
        const k = `${x.subject.value}\u0000${x.predicate.value}\u0000${x.object.termType}\u0000${x.object.value}\u0000${x.object.datatype?.value ?? ''}\u0000${x.object.language ?? ''}`;
        if (!gesehen.has(k)) { gesehen.add(k); neu.push(x); }
      }
      for (const q of neu) o.store.addQuad(q);
      out.push({ regel, quads: neu, ms: performance.now() - t });
    } catch (e) {
      out.push({ regel, quads: [], ms: performance.now() - t, fehler: String((e as Error).message ?? e).slice(0, 300) });
    }
  }
  if (!hakenGelaufen) await o.haken?.(o.store);
  return out;
}
