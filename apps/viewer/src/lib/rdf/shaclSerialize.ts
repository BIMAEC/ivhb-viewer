/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Turtle and JSON-LD (de)serialization for the Baurecht Soll-Graph (the
 * SHACL shapes `lib/rdf/baurechtCompliance.ts` builds) — backs the
 * `SollGraphEditorDialog`, where a user can view the shapes in either
 * syntax and edit them back into the live check.
 *
 * Turtle uses the real `n3` library (Writer/Parser) for a spec-correct
 * round-trip of arbitrary Turtle a user might type. JSON-LD is deliberately
 * NOT a general JSON-LD processor (no `@context` term-coercion, containers,
 * framing, etc.) — it only understands the one shape this app's SHACL
 * shapes ever take: an `sh:NodeShape` with `sh:targetClass` and one or more
 * `sh:property` blank nodes carrying `sh:path` / `sh:minInclusive` or
 * `sh:maxInclusive` / `sh:message`. That is enough to view, hand-edit, and
 * add shapes of the same kind, without pulling in a full JSON-LD engine
 * for a few dozen triples with a fixed shape.
 */

import { Parser as TurtleParser, Writer as TurtleWriter } from 'n3';
import type { DatasetCore, Quad, Term } from '@rdfjs/types';
import rdf from '@zazuko/env/web.js';

const RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';
const SH = 'http://www.w3.org/ns/shacl#';
const XSD = 'http://www.w3.org/2001/XMLSchema#';

/** Default prefix -> namespace map for both Turtle and JSON-LD — the same
 *  vocabulary `lib/rdf/graphLayout.ts`'s `PREFIXES` table compacts labels
 *  with, just keyed the other way round (prefix first) for expansion. */
export const SHACL_NAMESPACES: Record<string, string> = {
  sh: SH,
  ivhb: 'http://example.org/ivhb#',
  bot: 'https://w3id.org/bot#',
  rdf: RDF_TYPE.slice(0, -'type'.length),
  xsd: XSD,
};

/** German notes on the prefixes of an answer's `@context` that differ from the app's namespaces or that the app does not
 *  know (both are ignored when reading). Empty where the context is missing or agrees. */
export function kontextAbweichungen(kontext: unknown): string[] {
  if (!kontext || typeof kontext !== 'object' || Array.isArray(kontext)) return [];
  const out: string[] = [];
  for (const [prefix, wert] of Object.entries(kontext as Record<string, unknown>)) {
    const eigen = SHACL_NAMESPACES[prefix];
    if (eigen === undefined) out.push(`Unbekanntes Präfix «${prefix}» im @context der Antwort wird ignoriert.`);
    else if (wert !== eigen) out.push(`Präfix «${prefix}» im @context der Antwort weicht ab (${String(wert)}); es gilt ${eigen}.`);
  }
  return out;
}

function compact(uri: string, namespaces: Record<string, string> = SHACL_NAMESPACES): string {
  for (const [prefix, ns] of Object.entries(namespaces)) {
    if (uri.startsWith(ns) && uri.length > ns.length) return `${prefix}:${uri.slice(ns.length)}`;
  }
  return uri;
}

/** Expands a `"prefix:local"` CURIE using `namespaces`; a string whose
 *  prefix isn't in the map (this includes `http:`/`https:`) is assumed to
 *  already be an absolute IRI and is returned unchanged. */
function expand(curie: string, namespaces: Record<string, string>): string {
  const idx = curie.indexOf(':');
  if (idx === -1) return curie;
  const ns = namespaces[curie.slice(0, idx)];
  return ns ? ns + curie.slice(idx + 1) : curie;
}

// ─── Turtle ──────────────────────────────────────────────────────────────

/** Serializes `shapes` as pretty-printed Turtle with the standard prefixes
 *  bound, so numeric/message literals read the way a person would write
 *  them by hand (bare `6`, not `"6"^^xsd:integer`). */
export function shapesToTurtle(shapes: DatasetCore): Promise<string> {
  return new Promise((resolve, reject) => {
    const writer = new TurtleWriter({ prefixes: SHACL_NAMESPACES });
    writer.addQuads([...shapes]);
    writer.end((error, result) => (error ? reject(error) : resolve(result)));
  });
}

/** Parses hand-edited Turtle back into a shapes dataset. Throws (with n3's
 *  own line/column-annotated message) on malformed syntax — the caller
 *  surfaces that directly to the user rather than guessing at a fix. */
export function shapesFromTurtle(text: string): DatasetCore {
  const quads = new TurtleParser().parse(text);
  return rdf.dataset(quads);
}

// ─── JSON-LD (scoped to this app's one shape pattern) ───────────────────

interface JsonLdPropertyShape {
  'sh:path': string;
  'sh:minInclusive'?: number;
  'sh:maxInclusive'?: number;
  'sh:message'?: string;
}

interface JsonLdNodeShape {
  '@id': string;
  '@type': 'sh:NodeShape';
  'sh:targetClass': string | string[];
  'sh:property': JsonLdPropertyShape | JsonLdPropertyShape[];
}

/** A plain data node alongside the SHACL shapes in the same pasted
 *  document — not a shape, just literal properties on some `@type`'d
 *  subject. Used for the handful of values a check needs that aren't
 *  thresholds at all (`grundstuecksflaeche`, `untergeschossAngerechnet`),
 *  so the SAME bot answer that gives the Soll-Graph can also give the
 *  "Baurecht prüfen" dialog everything it needs — see
 *  `extractAuxiliaryInputData`, the only thing that ever reads these back
 *  out (the SHACL validator itself just ignores non-NodeShape subjects). */
interface JsonLdDataNode {
  '@id': string;
  '@type': string;
  [key: string]: unknown;
}

interface JsonLdDocument {
  '@context': Record<string, string>;
  '@graph': (JsonLdNodeShape | JsonLdDataNode)[];
}

const AUXILIARY_DATA_NODE_ID = 'http://example.org/ivhb#Eingabedaten';
const AUX_ADRESSE = 'http://example.org/ivhb#adresse';
const AUX_GRUNDSTUECKSFLAECHE = 'http://example.org/ivhb#grundstuecksflaeche';
const AUX_ZONE = 'http://example.org/ivhb#zone';
const AUX_RECHTSGRUNDLAGE = 'http://example.org/ivhb#rechtsgrundlage';
const AUX_OHNE_GRENZWERT = 'http://example.org/ivhb#ohneGrenzwert';
/** Where a limit comes from when it is not the municipality's: «Grösse: Kanton (§ …)» / «Grösse: Bund (Art. …)». */
const AUX_EBENE = 'http://example.org/ivhb#ebene';
/** The special rules of the zone («Thema: Regel (Artikel)»), display only. */
const AUX_SONDERSACHEN = 'http://example.org/ivhb#sondersachen';
const AUX_UNTERGESCHOSS_ANGERECHNET = 'http://example.org/ivhb#untergeschossAngerechnet';
/** Former name of the same flag, still sent by the Atlas API and by older chat answers. */
const AUX_KELLERGESCHOSS_ANGERECHNET_LEGACY = 'http://example.org/ivhb#kellergeschossAngerechnet';

function literalValue(term: Term): number {
  const n = Number(term.value);
  if (Number.isNaN(n)) throw new Error(`Erwartete Zahl, erhalten "${term.value}".`);
  return n;
}

/** Groups `shapes`' quads by subject so a NodeShape's `sh:property` blank
 *  node can be looked up and inlined rather than listed as its own
 *  top-level graph entry. */
export function shapesToJsonLd(shapes: DatasetCore): string {
  const bySubject = new Map<string, Quad[]>();
  for (const quad of shapes) {
    const key = quad.subject.value;
    const list = bySubject.get(key);
    if (list) list.push(quad);
    else bySubject.set(key, [quad]);
  }

  function buildPropertyShape(subjectId: string): JsonLdPropertyShape {
    const quads = bySubject.get(subjectId) ?? [];
    const prop: Partial<JsonLdPropertyShape> = {};
    for (const q of quads) {
      const predicate = q.predicate.value;
      if (predicate === `${SH}path`) prop['sh:path'] = compact(q.object.value);
      else if (predicate === `${SH}minInclusive`) prop['sh:minInclusive'] = literalValue(q.object);
      else if (predicate === `${SH}maxInclusive`) prop['sh:maxInclusive'] = literalValue(q.object);
      else if (predicate === `${SH}message`) prop['sh:message'] = q.object.value;
    }
    if (!prop['sh:path']) throw new Error(`Property-Shape ${subjectId} hat keinen sh:path.`);
    return prop as JsonLdPropertyShape;
  }

  const graph: JsonLdNodeShape[] = [];
  for (const [subjectId, quads] of bySubject) {
    const isNodeShape = quads.some((q) => q.predicate.value === RDF_TYPE && q.object.value === `${SH}NodeShape`);
    if (!isNodeShape) continue; // property-shape blank nodes are inlined below, not listed here

    const targetClasses = quads.filter((q) => q.predicate.value === `${SH}targetClass`).map((q) => compact(q.object.value));
    const propertyIds = quads.filter((q) => q.predicate.value === `${SH}property`).map((q) => q.object.value);
    if (targetClasses.length === 0) throw new Error(`${subjectId} hat kein sh:targetClass.`);
    if (propertyIds.length === 0) throw new Error(`${subjectId} hat kein sh:property.`);

    const properties = propertyIds.map(buildPropertyShape);
    graph.push({
      '@id': compact(subjectId),
      '@type': 'sh:NodeShape',
      'sh:targetClass': targetClasses.length === 1 ? targetClasses[0] : targetClasses,
      'sh:property': properties.length === 1 ? properties[0] : properties,
    });
  }

  const doc: JsonLdDocument = { '@context': SHACL_NAMESPACES, '@graph': graph };
  return JSON.stringify(doc, null, 2);
}

/** Chooses `xsd:integer` only for the one genuinely integer-typed property
 *  in this vocabulary (`ivhb:vollgeschossZahl`); everything else — including
 *  any custom path a user adds — is `xsd:decimal`, matching
 *  `addMaxInclusiveShape`/`addMinInclusiveShape`'s own defaults in
 *  `baurechtCompliance.ts`. SHACL's numeric comparison is defined across
 *  compatible xsd numeric types, so this choice never changes a validation
 *  outcome — it only affects how the literal reads in Turtle/N-Triples. */
function datatypeFor(pathUri: string): 'integer' | 'decimal' {
  return pathUri === 'http://example.org/ivhb#vollgeschossZahl' ? 'integer' : 'decimal';
}

function decimals(value: number): number {
  const s = String(value);
  const dot = s.indexOf('.');
  return dot === -1 ? 0 : s.length - dot - 1;
}

/** Reads a single shape's numeric threshold (whichever of min/maxInclusive
 *  is present on its one property shape) straight out of a shapes dataset —
 *  used to keep the panel's displayed "soll" numbers in sync after the
 *  Soll-Graph editor changes a threshold (the checkmarks already come from
 *  real re-validation; without this the number next to them would keep
 *  showing the original pasted JSON-LD's value). `shapeLocalName` is the
 *  shape's local name under the `ivhb:` namespace, e.g. `"GesamtHoeheShape"`. */
export function extractShapeThreshold(shapes: DatasetCore, shapeLocalName: string): number | undefined {
  const shapeUri = `${SHACL_NAMESPACES.ivhb}${shapeLocalName}`;
  let propertyId: string | undefined;
  for (const quad of shapes) {
    if (quad.subject.value === shapeUri && quad.predicate.value === `${SH}property`) {
      propertyId = quad.object.value;
      break;
    }
  }
  if (!propertyId) return undefined;
  for (const quad of shapes) {
    if (quad.subject.value !== propertyId) continue;
    if (quad.predicate.value === `${SH}minInclusive` || quad.predicate.value === `${SH}maxInclusive`) {
      const n = Number(quad.object.value);
      return Number.isNaN(n) ? undefined : n;
    }
  }
  return undefined;
}

/** Pulls the handful of non-threshold input values a check needs — but
 *  which don't belong in a SHACL shape at all — out of a pasted Soll-Graph
 *  document, if the bot included the `ivhb:Eingabedaten` auxiliary data
 *  node the "Direkt als Turtle/JSON-LD" prompt asks for (see
 *  the prompts in experiments/prompts; the dialog of iteration 1 is removed, ONT.2). Absent fields are `undefined`, same
 *  convention as `BaurechtInput` itself — the caller (`BaurechtCheckDialog`)
 *  only fills in what's missing, never overrides an explicit classic
 *  JSON-LD value. Works for both Turtle and JSON-LD, since both parse into
 *  the same generic `DatasetCore` — this just reads plain triples off it,
 *  no shape-specific handling. */
export function extractAuxiliaryInputData(graph: DatasetCore): {
  adresse?: string;
  grundstuecksflaeche?: number;
  untergeschossAngerechnet?: boolean;
  zone?: string;
  rechtsgrundlage?: string;
  ohneGrenzwert?: string;
  ebene?: string;
  sondersachen?: string;
} {
  const result: {
    adresse?: string;
    grundstuecksflaeche?: number;
    untergeschossAngerechnet?: boolean;
    zone?: string;
    rechtsgrundlage?: string;
    ohneGrenzwert?: string;
    ebene?: string;
    sondersachen?: string;
  } = {};
  for (const quad of graph) {
    if (quad.subject.value !== AUXILIARY_DATA_NODE_ID) continue;
    if (quad.predicate.value === AUX_ADRESSE) {
      result.adresse = quad.object.value;
    } else if (quad.predicate.value === AUX_ZONE) {
      result.zone = quad.object.value;
    } else if (quad.predicate.value === AUX_RECHTSGRUNDLAGE) {
      result.rechtsgrundlage = quad.object.value;
    } else if (quad.predicate.value === AUX_OHNE_GRENZWERT) {
      result.ohneGrenzwert = quad.object.value.trim() || undefined;
    } else if (quad.predicate.value === AUX_EBENE) {
      result.ebene = quad.object.value.trim() || undefined;
    } else if (quad.predicate.value === AUX_SONDERSACHEN) {
      result.sondersachen = quad.object.value.trim() || undefined;
    } else if (quad.predicate.value === AUX_GRUNDSTUECKSFLAECHE) {
      const n = Number(quad.object.value);
      if (!Number.isNaN(n)) result.grundstuecksflaeche = n;
    } else if (
      quad.predicate.value === AUX_UNTERGESCHOSS_ANGERECHNET
      || quad.predicate.value === AUX_KELLERGESCHOSS_ANGERECHNET_LEGACY
    ) {
      result.untergeschossAngerechnet = quad.object.value === 'true';
    }
  }
  return result;
}

/**
 * Removes closing brackets that close nothing (`..."}}]}` instead of `..."}]}`): the Baurechtsbot
 * now and then ends the object `ivhb:Eingabedaten` with one brace too many. Nothing else is touched;
 * `undefined` when the text holds no such bracket.
 */
export function repairSurplusClosers(text: string): string | undefined {
  const stack: string[] = [];
  let out = '';
  let inString = false;
  let escaped = false;
  let removed = 0;
  for (const ch of text) {
    if (inString) {
      out += ch;
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{' || ch === '[') stack.push(ch);
    else if (ch === '}' || ch === ']') {
      const open = ch === '}' ? '{' : '[';
      if (stack[stack.length - 1] !== open) {
        removed++;
        continue;
      }
      stack.pop();
    }
    out += ch;
  }
  return removed > 0 ? out : undefined;
}

/**
 * Whether a pasted answer is a Soll-Graph (SHACL shapes of the `ivhb:` pattern, or its `ivhb:Eingabedaten` node)
 * and not the classic `baurecht:` JSON-LD. Decided on the text, not on a successful parse: an answer with a
 * broken bracket is still a Soll-Graph.
 */
export function looksLikeSollGraph(text: string): boolean {
  return /sh:NodeShape|ivhb:Eingabedaten|www\.w3\.org\/ns\/shacl#/.test(text);
}

/** Auto-detects Turtle vs. JSON-LD (tries `JSON.parse` first — a Turtle
 *  document is essentially never also valid JSON) and parses accordingly.
 *  Used where the user pastes a Soll-Graph directly into "Baurecht
 *  prüfen" without picking a format first (unlike `SollGraphEditorDialog`,
 *  which has an explicit toggle). */
export function parseShapesAutoDetect(text: string): DatasetCore {
  const trimmed = text.trim();
  // Only `JSON.parse` decides the format branch — once we know it's JSON,
  // any error `shapesFromJsonLd` throws (e.g. a missing "@graph") must
  // propagate as-is, not get masked by a confusing "invalid Turtle" retry.
  let isJson = true;
  try {
    JSON.parse(trimmed);
  } catch {
    // A broken JSON document is still JSON: `shapesFromJsonLd` repairs or reports it.
    isJson = trimmed.startsWith('{');
  }
  return isJson ? shapesFromJsonLd(trimmed) : shapesFromTurtle(trimmed);
}

export function shapesFromJsonLd(text: string): DatasetCore {
  let doc: JsonLdDocument;
  try {
    doc = JSON.parse(text);
  } catch (err) {
    const repaired = repairSurplusClosers(text);
    try {
      if (repaired === undefined) throw err;
      doc = JSON.parse(repaired);
    } catch {
      throw new Error(`Ungültiges JSON: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  if (!doc || !Array.isArray(doc['@graph'])) {
    throw new Error('Erwartet ein Objekt mit einem "@graph"-Array von sh:NodeShape-Einträgen.');
  }
  // The namespaces are the app's own: the `@context` of an answer is never taken over (the ontology is the only source;
  // a slip such as `xsd` without «2001/» must not change what a prefix means). See `kontextAbweichungen`.
  const namespaces = SHACL_NAMESPACES;
  const dataset = rdf.dataset();
  const RDF_TYPE_NODE = rdf.namedNode(RDF_TYPE);
  const SH_NODE_SHAPE = rdf.namedNode(`${SH}NodeShape`);

  doc['@graph'].forEach((entry, i) => {
    if (!entry['@id']) throw new Error(`Eintrag #${i + 1} hat keine "@id".`);
    // Not a SHACL shape (e.g. the auxiliary "Eingabedaten" data node) —
    // parse it generically instead: rdf:type + one literal triple per
    // other key. The SHACL validator ignores non-NodeShape subjects in the
    // shapes graph, so mixing this into the same dataset is harmless;
    // `extractAuxiliaryInputData` is the only thing that reads it back.
    if (entry['@type'] !== 'sh:NodeShape') {
      const node = rdf.namedNode(expand(entry['@id'], namespaces));
      dataset.add(rdf.quad(node, RDF_TYPE_NODE, rdf.namedNode(expand(entry['@type'], namespaces))));
      for (const [key, value] of Object.entries(entry)) {
        if (key === '@id' || key === '@type' || value === undefined || value === null) continue;
        const predicate = rdf.namedNode(expand(key, namespaces));
        const literal =
          typeof value === 'number'
            ? rdf.literal(String(value), rdf.namedNode(`${XSD}decimal`))
            : typeof value === 'boolean'
              ? rdf.literal(String(value), rdf.namedNode(`${XSD}boolean`))
              : rdf.literal(String(value));
        dataset.add(rdf.quad(node, predicate, literal));
      }
      return;
    }

    const shape = entry as JsonLdNodeShape;
    const shapeNode = rdf.namedNode(expand(shape['@id'], namespaces));
    dataset.add(rdf.quad(shapeNode, RDF_TYPE_NODE, SH_NODE_SHAPE));

    const targetClasses = Array.isArray(shape['sh:targetClass']) ? shape['sh:targetClass'] : [shape['sh:targetClass']];
    for (const tc of targetClasses) {
      if (!tc) throw new Error(`Shape "${shape['@id']}" hat kein "sh:targetClass".`);
      dataset.add(rdf.quad(shapeNode, rdf.namedNode(`${SH}targetClass`), rdf.namedNode(expand(tc, namespaces))));
    }

    const properties = Array.isArray(shape['sh:property']) ? shape['sh:property'] : [shape['sh:property']];
    for (const prop of properties) {
      if (!prop || !prop['sh:path']) throw new Error(`Shape "${shape['@id']}" hat ein sh:property ohne sh:path.`);
      const propNode = rdf.blankNode();
      dataset.add(rdf.quad(shapeNode, rdf.namedNode(`${SH}property`), propNode));
      const pathUri = expand(prop['sh:path'], namespaces);
      dataset.add(rdf.quad(propNode, rdf.namedNode(`${SH}path`), rdf.namedNode(pathUri)));
      const dt = datatypeFor(pathUri);
      const xsdType = rdf.namedNode(`${XSD}${dt}`);
      if (prop['sh:minInclusive'] !== undefined) {
        const v = prop['sh:minInclusive'];
        dataset.add(rdf.quad(propNode, rdf.namedNode(`${SH}minInclusive`), rdf.literal(dt === 'integer' ? String(v) : v.toFixed(Math.max(decimals(v), 2)), xsdType)));
      }
      if (prop['sh:maxInclusive'] !== undefined) {
        const v = prop['sh:maxInclusive'];
        dataset.add(rdf.quad(propNode, rdf.namedNode(`${SH}maxInclusive`), rdf.literal(dt === 'integer' ? String(v) : v.toFixed(Math.max(decimals(v), 2)), xsdType)));
      }
      if (prop['sh:minInclusive'] === undefined && prop['sh:maxInclusive'] === undefined) {
        throw new Error(`sh:property von "${shape['@id']}" braucht sh:minInclusive oder sh:maxInclusive.`);
      }
      dataset.add(rdf.quad(propNode, rdf.namedNode(`${SH}message`), rdf.literal(prop['sh:message'] ?? '')));
    }

    // Where the shape came from: the ID of the rule Atlas wrote and the Messwahl it names (variant D shows both in the Prüfpfad).
    const herkunft = shape as unknown as Record<string, unknown>;
    if (typeof herkunft['ivhb:regelId'] === 'string') dataset.add(rdf.quad(shapeNode, rdf.namedNode(expand('ivhb:regelId', namespaces)), rdf.literal(herkunft['ivhb:regelId'])));
    const messwahl = herkunft['ivhb:messwahl'];
    const messwahlId = typeof messwahl === 'string' ? messwahl : typeof messwahl === 'object' && messwahl !== null ? (messwahl as { '@id'?: string })['@id'] : undefined;
    if (typeof messwahlId === 'string') dataset.add(rdf.quad(shapeNode, rdf.namedNode(expand('ivhb:messwahl', namespaces)), rdf.namedNode(expand(messwahlId, namespaces))));
  });

  return dataset;
}
