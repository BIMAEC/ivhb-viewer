/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// Erzeugt eine IDS 1.0 aus der Ontologie. Eingabe sind die Tripel von
// ontologie/werkzeug/erkennung.ttl (ivhba:IdsSpezifikation als Sicht auf eine ivhba:Erkennung; jede Anforderung zeigt auf eine
// ivhba:Abbildung, aus der Facette, Attribut, Merkmal, Pset, Beziehung und System kommen), merkmale.ttl (Pset- und Merkmalsnamen) und
// zuerich.ttl (Werte der Messparameter, ivhba:werteAus; MP_Nutzung_*).
// Dieselben Abbildungen führt fakten.ts aus (src/fakten/erkennung.ts). Klasse+PredefinedType kommen aus der lokalen bSDD-Kopie
// (ifc43.ts). Reine Funktion: gleiche Tripel in gleicher Reihenfolge und gleiche Angaben = gleiche Datei. Kein Einfluss auf Urteile.
// IDS.4: Form wie ids-editor.com (Einrückung je Element, Kopfkommentar), damit die Datei dort ohne Änderung weiterbearbeitet werden kann.
// IDS.5 (David 17.12.2026): Kopf, Texte und Reihenfolge wie die finale IDS aus dem ids-editor (IDS_KOPF, IDS_KOMMENTAR); Werte aus
// Messparametern als Aufzählung in der Schreibweise der Parameter (die IDS darf strenger sein; der Kern liest ohne Rücksicht darauf).
// Reihenfolge: Spezifikationen und Anforderungen nach ivhba:reihe; Werte (ivhba:wert, ivhba:propertySet, ivhba:werteAus, ivhba:nurFuer)
// wie in der Turtle-Datei; Klassen ohne ivhba:nurFuer alphabetisch. partOf ohne cardinality (IDS-Vorgabe: Teil von gilt immer);
// ohne ivhba:pflicht an der Anforderung keine cardinality (IDS 1.0: dann «required»).
// Eigene Psets: verlangt wird Ivhb_<Thema>; der alte Name (dct:replaces) ist im Übergang ebenfalls erlaubt (Aufzählung).
import { IFC43, IFC43_OBER } from '../fakten/ifc43.ts';
export { IFC43_SHA256 } from '../fakten/ifc43.ts';

/** Ein Tripel als RDF/JS-ähnliche Terme (n3, oxigraph) */
export interface IdsTerm { termType: string; value: string }
export interface IdsQuad { subject: IdsTerm; predicate: IdsTerm; object: IdsTerm }
export interface IdsInfo { title: string; version: string; date: string; description?: string; purpose?: string; milestone?: string; copyright?: string;
  /** Kopfkommentar, Vorgabe IDS_KOMMENTAR */ kommentar?: string;
  /** IDS ifcVersion, Vorgabe «IFC4 IFC4X3_ADD2» (Konzept Frage 4 offen) */ ifcVersion?: string }

const IV = 'https://w3id.org/ivhb/ableitung#', RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';
const IVHB = 'https://w3id.org/ivhb#', RDFS = 'http://www.w3.org/2000/01/rdf-schema#', DCT = 'http://purl.org/dc/terms/';
/** Kopf der IDS (ohne Version und Datum), wie die finale IDS aus dem ids-editor */
export const IDS_KOPF = {
  title: 'IDS Baurechtsvorprüfung',
  description: 'Erzeugt aus ontologie/erkennung.ttl (ivhba:IdsSpezifikation) und merkmale.ttl, Stand ids4; Klassen aus bSDD IFC 4.3 (lokale Kopie, sha256 3a55b75ce6abb29de721264dcb010d6f645a2d1961f273c9964da9d7aa80ec1f). Grenzwerte kommen aus der Zonendatei und werden hier nicht geprüft. Eigene Psets heissen Ivhb_<Thema> (D25); der alte Name CustomPset_<Thema> ist im Übergang ebenfalls erlaubt. Pflicht oder optional: David 24.11.; «(optional)» = minOccurs 0.',
  purpose: 'Eingabevertrag für die automatisierte Baurechtsprüfung nach IVHB und PBG Zürich',
  milestone: 'Baugesuch',
};
/** Kopfkommentar der Datei, wie der ids-editor ihn schreibt */
export const IDS_KOMMENTAR = 'Created with ids-editor.com';
const IFCP = 'https://w3id.org/ivhb/ifcp/', BSDDP = 'https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/prop/';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** XML-Knoten: Tag, Attribute in fester Reihenfolge, Kinder oder Text */
interface Knoten { t: string; a?: [string, string | undefined][]; k?: Knoten[]; x?: string }
const K = (t: string, a: [string, string | undefined][] = [], k: Knoten[] = []): Knoten => ({ t, a, k });
function schreibe(n: Knoten, ein: string): string {
  const at = (n.a ?? []).filter(([, v]) => v !== undefined).map(([k, v]) => ` ${k}="${esc(v as string)}"`).join('');
  if (n.x !== undefined) return `${ein}<${n.t}${at}>${esc(n.x)}</${n.t}>\n`;
  if (!n.k?.length) return `${ein}<${n.t}${at}/>\n`;
  return `${ein}<${n.t}${at}>\n${n.k.map((c) => schreibe(c, ein + '  ')).join('')}${ein}</${n.t}>\n`;
}

/** ifc43-Code -> IDS-Entität und PredefinedType (z. B. IfcSlabROOF -> IFCSLAB, ROOF), aus der bSDD-Kopie */
/** Erlaubte Werte von partOf/@relation in IDS 1.0 (ids.xsd, simpleType relations). */
export const IDS_RELATIONEN = ['IFCRELAGGREGATES', 'IFCRELASSIGNSTOGROUP', 'IFCRELCONTAINEDINSPATIALSTRUCTURE', 'IFCRELNESTS', 'IFCRELVOIDSELEMENT IFCRELFILLSELEMENT'];
const IDS_FUELLT = 'IFCRELVOIDSELEMENT IFCRELFILLSELEMENT';
/** Bauteile, in deren Öffnung ein Fenster oder eine Tür sitzt (Ganzes des Paars IFCRELVOIDSELEMENT IFCRELFILLSELEMENT); mit Dach, damit
 *  Dachfenster nicht durchfallen. Wie die IDS des Revit-Add-ins (BG-08). */
export const IDS_WIRTE = ['IFCCURTAINWALL', 'IFCROOF', 'IFCSLAB', 'IFCWALL'];

export function idsEntitaet(code: string): { name: string; predefinedType?: string } {
  const ober = IFC43_OBER[code];
  if (ober && code.startsWith(ober) && /^[A-Z][A-Z0-9_]*$/.test(code.slice(ober.length))) return { name: ober.toUpperCase(), predefinedType: code.slice(ober.length) };
  if (!(code in IFC43_OBER)) throw new Error(`IDS: ${code} fehlt in der lokalen bSDD-Kopie`);
  return { name: code.toUpperCase() };
}

/** IDS 1.0 als XML-Text */
export function erzeugeIds(quads: IdsQuad[], info: IdsInfo): { xml: string; anzahl: { spezifikationen: number; anforderungen: number } } {
  const je = new Map<string, Map<string, IdsTerm[]>>();
  for (const q of quads) {
    const s = q.subject.value; let m = je.get(s); if (!m) je.set(s, (m = new Map()));
    const l = m.get(q.predicate.value) ?? []; l.push(q.object); m.set(q.predicate.value, l);
  }
  const alle = (s: string, p: string) => je.get(s)?.get(p) ?? [];
  const eins = (s: string, p: string) => alle(s, p)[0]?.value;
  // Werte in der Reihenfolge der Turtle-Datei (n3 liest in Dateireihenfolge)
  const werte = (s: string, p: string) => [...new Set(alle(s, p).map((o) => o.value))];
  const pflicht = (s: string) => eins(s, IV + 'pflicht');
  const wahr = (s: string) => eins(s, IV + 'pflicht') === 'true';
  const reihe = (s: string) => Number(eins(s, IV + 'reihe') ?? 0);

  const aufz = (vs: string[]) => K('xs:restriction', [['base', 'xs:string']], vs.map((v) => K('xs:enumeration', [['value', v]])));
  const wertXml = (vs: string[], muster?: string, tag = 'value', immerAufz = false): Knoten[] => {
    if (muster !== undefined) return [K(`ids:${tag}`, [], [K('xs:restriction', [['base', 'xs:string']], [K('xs:pattern', [['value', muster]])])])];
    if (!vs.length) return [];
    if (vs.length === 1 && !immerAufz) return [K(`ids:${tag}`, [], [{ t: 'ids:simpleValue', x: vs[0] }])];
    return [K(`ids:${tag}`, [], [aufz(vs)])];
  };
  const code = (k: string) => { if (!k.startsWith(IFC43)) throw new Error(`IDS: Klasse ${k} ist nicht ifc43:`); return k.slice(IFC43.length); };
  const unter = (k: string, o: string) => { for (let x: string | null = k; x; x = IFC43_OBER[x] ?? null) if (x === o) return true; return false; };
  // Klassen einer Regel (s) bzw. des Ganzen einer partOf-Abbildung; enger: die gemeinsame ivhba:nurFuer der Abbildungen (nur), je Paar
  // die speziellere Klasse (Aussenwand IfcWall ∪ IfcCurtainWall, nurFuer IfcWall -> IfcWall)
  const klassenVon = (s: string, nur: string[]) => {
    const ks = werte(s, IV + 'klasse').map(code);
    if (!nur.length) return ks.sort();
    // Reihenfolge der ivhba:nurFuer
    return [...new Set(nur.flatMap((n) => ks.flatMap((k) => (unter(n, k) ? [n] : unter(k, n) ? [k] : []))))];
  };
  // Anwendbarkeit (Regel s, eingeschränkt) oder partOf (Abbildung s): Klassen (ifc43:) und/oder ivhba:entitaet, dazu ivhba:predefinedType
  const entitaetXml = (s: string, nur: string[] = [], nurPts: string[] = []) => {
    const klassen = klassenVon(s, nur).map(idsEntitaet);
    if (nur.length && !klassen.length) throw new Error(`IDS: ${s} und ivhba:nurFuer ${nur} haben keine gemeinsame Klasse`);
    const namen = [...new Set([...klassen.map((k) => k.name), ...werte(s, IV + 'entitaet')])];
    // nurPts: ivhba:predefinedType an der Spezifikation, enger als die Regel (z. B. nur USERDEFINED)
    const pts = nurPts.length ? nurPts : [...new Set([...klassen.map((k) => k.predefinedType).filter((x): x is string => !!x), ...werte(s, IV + 'predefinedType')])];
    if (!namen.length) throw new Error(`IDS: ${s} ohne Klasse`);
    if (klassen.some((k) => k.predefinedType) && klassen.length > 1) throw new Error(`IDS: ${s} mischt Klassen mit PredefinedType`);
    return K('ids:entity', [], [...wertXml(namen, undefined, 'name'), ...wertXml(pts, undefined, 'predefinedType', true)]);
  };
  const card = (s: string): [string, string | undefined] => ['cardinality', pflicht(s) === undefined ? undefined : wahr(s) ? 'required' : 'optional'];
  // Bedingung einer Abbildung: Klassifikation mit Wert in der Anwendbarkeit, z. B. nur Räume mit SIA 416 = HNF
  const bedingungXml = (s: string): Knoten[] => werte(s, IV + 'bedingung').map((b) => {
    const k = eins(b, IV + 'abbildung') ?? '';
    if (eins(k, IV + 'facette') !== 'classification' || !werte(b, IV + 'wert').length) throw new Error(`IDS: Bedingung an ${s} ist keine Klassifikation mit Wert`);
    return K('ids:classification', [], [...wertXml(werte(b, IV + 'wert')), ...wertXml(werte(k, IV + 'system'), undefined, 'system')]);
  });
  let anforderungen = 0;
  // Anforderung a zeigt auf eine Abbildung b: an a nur die Pflicht (Spezifikation als dünne Gruppierung);
  // Facette, Attribut, Merkmal, Pset, Datentyp, Beziehung und erlaubte Werte stehen an der Abbildung b.
  const anforderung = (a: string): Knoten => {
    anforderungen++;
    const b = eins(a, IV + 'abbildung');
    if (!b || !je.has(b)) throw new Error(`IDS: Anforderung ohne Abbildung (${a})`);
    const ab = (p: string) => eins(b, p), abs = (p: string) => werte(b, p);
    // ivhba:werteAus: Werte stehen an Messparametern (ivhb:parameter); in der IDS als Aufzählung in der Schreibweise der Parameter
    // (IDS.5). Der Kern liest ohne Rücksicht auf Gross- und Kleinschreibung.
    const ausParametern = abs(IV + 'werteAus').map((p) => {
      const w = eins(p, IVHB + 'parameter');
      if (w === undefined) throw new Error(`IDS: ${p} ohne ivhb:parameter (zuerich.ttl geladen?)`);
      return w;
    });
    const werteXml = () => (ausParametern.length ? wertXml([...new Set(ausParametern)], undefined, 'value', true) : wertXml(abs(IV + 'wert'), ab(IV + 'muster')));
    const f = eins(b, IV + 'facette');
    if (f === 'attribute') return K('ids:attribute', [card(a)], [...wertXml([eins(b, IV + 'name') as string], undefined, 'name'), ...werteXml()]);
    if (f === 'material') return K('ids:material', [card(a)]);
    if (f === 'classification') return K('ids:classification', [card(a)], [...werteXml(), ...wertXml(abs(IV + 'system'), undefined, 'system')]);
    if (f === 'partOf') {
      // Mehrere ivhba:beziehung sind Alternativen (Teil oder enthalten, über die Öffnung). IDS 1.0 kennt kein
      // «oder» zweier Beziehungen; ohne relation gelten alle Beziehungen, rekursiv und gemischt (User Manual partOf). Darum: genau eine
      // Beziehung -> relation, mehrere oder keine -> ohne relation.
      const rels = abs(IV + 'beziehung');
      // IDS 1.0 kennt IFCRELFILLSELEMENT nur im Paar mit IFCRELVOIDSELEMENT; das Ganze ist dann das Bauteil mit der Öffnung (Wirt),
      // nicht die Öffnung. Darum: Paar und die Wirtsbauteile statt IfcOpeningElement.
      if (rels.length === 1 && rels[0] === 'IFCRELFILLSELEMENT') {
        return K('ids:partOf', [['relation', IDS_FUELLT]], [K('ids:entity', [], wertXml(IDS_WIRTE, undefined, 'name'))]);
      }
      if (rels.length === 1 && !IDS_RELATIONEN.includes(rels[0])) throw new Error(`IDS: Beziehung ${rels[0]} an ${b} ist in IDS 1.0 nicht erlaubt`);
      return K('ids:partOf', [['relation', rels.length === 1 ? rels[0] : undefined]], [entitaetXml(b)]);
    }
    if (f === 'property') {
      const m = eins(b, IV + 'merkmal') as string;
      let psets: string[], name: string, uri: string | undefined;
      if (m.startsWith(BSDDP)) {
        name = decodeURIComponent(m.slice(BSDDP.length)); psets = abs(IV + 'propertySet'); uri = m;
        if (!psets.length) throw new Error(`IDS: ${m} ohne ivhba:propertySet`);
      } else if (m.startsWith(IFCP)) {
        const ps = eins(m, IFCP + 'pset'), n = eins(m, IFCP + 'ifcName');
        const roh = decodeURIComponent(m.slice(IFCP.length)), i = roh.indexOf('.');
        psets = [ps ?? roh.slice(0, i)]; name = n ?? roh.slice(i + 1);
        // Übergang: der alte Pset-Name (dct:replaces) ist ebenfalls erlaubt
        for (const alt of werte(m, DCT + 'replaces')) { const r = decodeURIComponent(alt.slice(IFCP.length)); psets.push(r.slice(0, r.indexOf('.'))); }
        psets = [...new Set(psets)];
      } else throw new Error(`IDS: Merkmal ${m} weder bsddp: noch ifcp:`);
      // ivhba:schreibweise: weitere Schreibweise des Namens (z. B. IFC4X3), in der IDS als Aufzählung
      const dt = ab(IV + 'datentyp');
      return K('ids:property', [['dataType', dt], ['uri', uri], card(a)], [...wertXml(psets, undefined, 'propertySet'), ...wertXml([...new Set([name, ...abs(IV + 'schreibweise')])], undefined, 'baseName'), ...werteXml()]);
    }
    throw new Error(`IDS: Facette ${f} unbekannt (${b})`);
  };
  // Anforderungen mit gleichem Merkmal (gleicher Name, Datentyp, Pflicht) und verschiedenem Pset werden eine, die Psets als Aufzählung
  // (z. B. IsExternal an Wand und Vorhangfassade: Pset_WallCommon|Pset_CurtainWallCommon)
  const zusammen = (ns: Knoten[]): Knoten[] => {
    const aus: Knoten[] = [], je2 = new Map<string, Knoten>();
    const werteVon = (n: Knoten | undefined): string[] => {
      const k = (n?.k ?? [])[0];
      if (!k) return [];
      if (k.t === 'ids:simpleValue') return [k.x ?? ''];
      return (k.k ?? []).map((e) => (e.a ?? []).find(([x]) => x === 'value')?.[1] ?? '');
    };
    for (const n of ns) {
      if (n.t !== 'ids:property') { aus.push(n); continue; }
      const kinder = n.k ?? [], ps = kinder.find((k) => k.t === 'ids:propertySet'), rest = kinder.filter((k) => k !== ps);
      const schluessel = JSON.stringify([n.a, rest]);
      const da = je2.get(schluessel);
      if (!da) { je2.set(schluessel, n); aus.push(n); continue; }
      const alle = [...new Set([...werteVon((da.k ?? []).find((k) => k.t === 'ids:propertySet')), ...werteVon(ps)])];
      anforderungen--;
      da.k = [K('ids:propertySet', [], [aufz(alle)]), ...(da.k ?? []).filter((k) => k.t !== 'ids:propertySet')];
    }
    return aus;
  };
  const bedarfe = [...je.keys()].filter((s) => alle(s, RDF_TYPE).some((o) => o.value === IV + 'IdsSpezifikation'))
    .sort((x, y) => reihe(x) - reihe(y) || x.localeCompare(y));
  const iv = info.ifcVersion ?? 'IFC4 IFC4X3_ADD2';
  const specs = bedarfe.map((s) => {
    const id = eins(s, DCT + 'identifier') ?? s, label = eins(s, RDFS + 'label') ?? '';
    const anf = alle(s, IV + 'anforderung').map((o) => o.value).sort((x, y) => reihe(x) - reihe(y) || x.localeCompare(y));
    const regel = eins(s, IV + 'regel');
    if (!regel || !alle(regel, RDF_TYPE).some((o) => o.value === IV + 'Erkennung')) throw new Error(`IDS: ${id} ohne Erkennungsregel (ivhba:regel)`);
    const nur = [...new Set(anf.flatMap((a) => werte(eins(a, IV + 'abbildung') ?? '', IV + 'nurFuer').map(code)))];
    return K('ids:specification', [['ifcVersion', iv], ['name', `${id} ${label}`], ['identifier', id],
      ['description', eins(s, RDFS + 'comment')], ['instructions', eins(s, IV + 'anleitung')]], [
      K('ids:applicability', [['minOccurs', wahr(s) ? '1' : '0'], ['maxOccurs', 'unbounded']],
        [entitaetXml(regel, nur, werte(s, IV + 'predefinedType')), ...anf.flatMap((a) => bedingungXml(eins(a, IV + 'abbildung') ?? ''))]),
      K('ids:requirements', [], zusammen(anf.map(anforderung)))]);
  });
  const text = (t: string, v?: string): Knoten[] => (v ? [{ t: `ids:${t}`, x: v }] : []);
  const wurzel = K('ids:ids', [['xmlns:ids', 'http://standards.buildingsmart.org/IDS'], ['xmlns:xs', 'http://www.w3.org/2001/XMLSchema'],
    ['xmlns:xsi', 'http://www.w3.org/2001/XMLSchema-instance'], ['xsi:schemaLocation', 'http://standards.buildingsmart.org/IDS http://standards.buildingsmart.org/IDS/1.0/ids.xsd']], [
    K('ids:info', [], [...text('title', info.title), ...text('copyright', info.copyright), ...text('version', info.version), ...text('description', info.description), ...text('date', info.date),
      ...text('purpose', info.purpose), ...text('milestone', info.milestone)]),
    K('ids:specifications', [], specs)]);
  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<!--${info.kommentar ?? IDS_KOMMENTAR}-->\n` + schreibe(wurzel, '');
  return { xml, anzahl: { spezifikationen: specs.length, anforderungen } };
}
