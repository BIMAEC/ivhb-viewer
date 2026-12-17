/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * pruefung TS.V8: was `pruefe_baurecht` und `pruefpaket_lesen` in Node (tools/baurecht.ts) und im Browser
 * (tools/baurecht-browser.ts) teilen: Schema, Kontextprüfung, Zusammenfassung, Prüfpakete je Modell und das Lesen daraus.
 * Ohne Node-Module, damit der Browser-Einstieg (browser.ts) es bündeln kann. Der Inhalt stammt unverändert aus baurecht.ts.
 */

import { READ_ONLY } from './annotations.js';
import type { Tool } from './types.js';
import type { LoadedModel, ToolContext } from '../context.js';
import { okResult, paginate, resolveModel } from './util.js';
import { ToolErrorCode, ToolExecutionError } from '../errors.js';
import type { CallToolResult } from '../protocol/index.js';

export interface Pruefpaket {
  kopf: Record<string, unknown>;
  urteile: Array<Record<string, unknown>>;
  r3: Array<Record<string, unknown>>;
  hinweise: Array<Record<string, unknown>>;
  zustaende: Array<Record<string, unknown>>;
  shacl?: { conforms: boolean; meldungen: number };
  schritte: Record<string, { ms: number; tripel?: number }>;
  offen: string[];
}

export const GEODIENSTE = ['parzelle', 'avGebaeude', 'verkehrsbaulinien', 'waldabstandslinien', 'waldgrenzen',
  'gewaesserabstandslinien', 'strassengebiet', 'bodenflaechen'] as const;
const TEXTE = ['zonen', 'messwerte', 'katasterFlaeche', 'gruenflaeche', 'modell'] as const;
const FLAGS = ['ohneWaldabstandslinie', 'ohneGewaesserabstandslinie'] as const;
const LIMIT_HOECHSTENS = 500;

export const ungueltig = (message: string) => new ToolExecutionError({ code: ToolErrorCode.INVALID_INPUT, message });

/** Höchstgrösse der Kontext- und Messwerte-Datei (Node: Dateigrösse; Browser: gewählte Datei oder Objekt, UTF-8-Bytes). */
export const DATEI_HOECHSTENS = 64 * 1024 * 1024;

/** Modellname für den Kern: der Dateiname ohne die Endung «.ifc» (nur genau diese, gross oder klein). */
export const modellName = (dateiname: string): string => dateiname.replace(/\.ifc$/i, '');

/** Text über DATEI_HOECHSTENS (UTF-8)? Dann INVALID_INPUT wie in Node. Kurze Texte ohne Kodieren (≤ 3 Bytes je UTF-16-Einheit). */
export function textBegrenzen(t: string, feld: string): string {
  if (t.length * 3 <= DATEI_HOECHSTENS) return t;
  const g = new TextEncoder().encode(t).byteLength;
  if (g > DATEI_HOECHSTENS) throw ungueltig(`${feld}: Datei zu gross (${g} Bytes, höchstens ${DATEI_HOECHSTENS}).`);
  return t;
}

/** Kontext prüfen; das Terrain bleibt Text (der Browser-Kern nimmt es so). kontextPruefen macht daraus den Rückruf für Node. */
export function kontextDaten(roh: unknown): Record<string, unknown> {
  if (roh === undefined) return {};
  if (!roh || typeof roh !== 'object' || Array.isArray(roh)) throw ungueltig('kontext muss ein Objekt sein.');
  const k = roh as Record<string, unknown>;
  const aus: Record<string, unknown> = {};
  for (const s of TEXTE) {
    if (k[s] === undefined || k[s] === null) continue;
    if (typeof k[s] !== 'string') throw ungueltig(`kontext.${s} muss Text sein.`);
    aus[s] = k[s];
  }
  for (const s of FLAGS) {
    if (k[s] === undefined || k[s] === null) continue;
    if (typeof k[s] !== 'boolean') throw ungueltig(`kontext.${s} muss true oder false sein.`);
    aus[s] = k[s];
  }
  if (k.terrain !== undefined && k.terrain !== null) {
    if (typeof k.terrain !== 'string') throw ungueltig('kontext.terrain muss ein TIN Z als WKT-Text sein.');
    aus.terrain = k.terrain;
  }
  if (k.geodienste !== undefined && k.geodienste !== null) {
    if (typeof k.geodienste !== 'object' || Array.isArray(k.geodienste)) throw ungueltig('kontext.geodienste muss ein Objekt sein.');
    const g: Record<string, unknown[]> = {};
    for (const [s, v] of Object.entries(k.geodienste as Record<string, unknown>)) {
      if (!(GEODIENSTE as readonly string[]).includes(s)) throw ungueltig(`kontext.geodienste.${s}: unbekannter Schlüssel (${GEODIENSTE.join(', ')}).`);
      if (!Array.isArray(v)) throw ungueltig(`kontext.geodienste.${s} muss eine Liste sein.`);
      g[s] = v.map((e, i) => {
        if (typeof e === 'string') return { wkt: e };
        if (e && typeof e === 'object' && typeof (e as { wkt?: unknown }).wkt === 'string') return e;
        throw ungueltig(`kontext.geodienste.${s}[${i}] muss WKT-Text oder {wkt, merkmale} sein.`);
      });
    }
    aus.geodienste = g;
  }
  return aus;
}

/** Kontext prüfen und in die Form von Kontext (src/index.ts) bringen. Geodienst-Einträge dürfen WKT-Texte oder {wkt, merkmale} sein. */
export function kontextPruefen(roh: unknown): Record<string, unknown> {
  const aus = kontextDaten(roh);
  if (typeof aus.terrain === 'string') {
    const tin = aus.terrain;
    aus.terrain = async () => tin;   // MCP: das mitgegebene TIN, unabhängig von den Umrissen
  }
  return aus;
}

/** Kontext aus `kontext` oder `kontext_pfad`, dazu `messwerte_pfad`; `lies` liest eine Datei (Node: Platte, Browser: vom Nutzer gewählt). */
export async function kontextAusEingabe(input: Record<string, unknown>, lies: (pfad: string, feld: string) => Promise<string>): Promise<Record<string, unknown>> {
  let roh: unknown = input.kontext;
  if (roh === undefined && typeof input.kontext_pfad === 'string') {
    const text = await lies(input.kontext_pfad, 'kontext_pfad');
    try { roh = JSON.parse(text); } catch (e) {
      throw ungueltig(`kontext_pfad: kein gültiges JSON (${e instanceof Error ? e.message : String(e)}).`);
    }
  }
  const k = kontextDaten(roh);
  if (typeof input.messwerte_pfad === 'string') {
    if (k.messwerte !== undefined) throw ungueltig('messwerte steht schon im Kontext; messwerte_pfad nur ohne kontext.messwerte.');
    k.messwerte = await lies(input.messwerte_pfad, 'messwerte_pfad');
  }
  return k;
}

/** zonen und messwerte müssen Turtle sein (vor der Prüfung, damit der Fehler INVALID_INPUT ist). */
export function turtlePruefen(kontext: Record<string, unknown>, Parser?: new () => { parse(t: string): unknown }): void {
  for (const feld of ['zonen', 'messwerte'] as const) {
    if (typeof kontext[feld] !== 'string' || !Parser) continue;
    try { new Parser().parse(kontext[feld] as string); } catch (e) {
      throw ungueltig(`kontext.${feld}: kein gültiges Turtle (${e instanceof Error ? e.message : String(e)}).`);
    }
  }
}

/** Fehler des Kerns als Werkzeugfehler: Kontext ohne Bauzone ist eine Eingabe, alles andere intern. */
export function pruefFehler(e: unknown): ToolExecutionError {
  if (e instanceof ToolExecutionError) return e;
  const text = e instanceof Error ? e.message : String(e);
  if (/Bauzone/.test(text)) return ungueltig(`Kontext passt nicht: ${text}`);   // za.ts: keine ivhb:Bauzone in den Sollwerten
  return new ToolExecutionError({ code: ToolErrorCode.INTERNAL_ERROR, message: `Prüfung fehlgeschlagen: ${text}` });
}

export const PRUEFE_BAURECHT_BESCHREIBUNG = 'Baurechtsprüfung (IVHB, Kanton Zürich) eines geladenen Modells mit @pruefung/baurecht: Fakten, Prüfeingang, '
  + 'Regeln R0–R1, SHACL R2/R3. Kontext: Terrain (TIN Z, EPSG:2056), Geodienst-Antworten je Schlüssel, Sollwerte der Zone '
  + '(Turtle), Parzellenwerte. Ohne Messgraph misst der Kern selbst (Netze des geladenen Modells, geo3d.ttl); '
  + 'mit messwerte oder messwerte_pfad nimmt er stattdessen den Messgraphen von Python. '
  + 'Gibt die Zusammenfassung zurück; Einzelheiten mit pruefpaket_lesen. Liest das Modell nur.';

export const PRUEFE_BAURECHT_SCHEMA: Tool['inputSchema'] = {
  type: 'object',
  properties: {
    model_id: { type: 'string', description: 'Model identifier. Optional when only one model is loaded.' },
    kontext: {
      type: 'object',
      description: `Kontext: { terrain?: string, geodienste?: { ${GEODIENSTE.join(', ')}: Array<string | {wkt, merkmale}> }, `
        + 'zonen?: string, messwerte?: string, modell?: string, katasterFlaeche?: string, gruenflaeche?: string, '
        + 'ohneWaldabstandslinie?: boolean, ohneGewaesserabstandslinie?: boolean }',
    },
    kontext_pfad: { type: 'string', description: 'Statt kontext: Pfad zu einer Kontext-JSON (test/kette/kontext_py.py).' },
    messwerte_pfad: { type: 'string', description: 'Wahlweise: Messgraph als Turtle-Datei (Messwerte von messwerte_sparql.py) statt des Messens im Kern.' },
  },
  additionalProperties: false,
};

/** Prüfpakete je Modell; mit dem Store, damit ein neu geladenes Modell gleicher ID nicht das alte Paket zeigt. */
export type PaketSpeicher = Map<string, { store: unknown; paket: Pruefpaket }>;

/**
 * Nach der Prüfung: Kopf ergänzen, Paket merken, Zusammenfassung als Werkzeugantwort. `kontext` ist der geprüfte Kontext
 * (Terrain als Text oder Rückruf), `messen` true, wenn der Kern selbst gemessen hat.
 */
export function zusammenfassen(m: LoadedModel, paket: Pruefpaket, kontext: Record<string, unknown>, ms: number,
  messen: { geo3dSha256: string } | undefined, pakete: PaketSpeicher): CallToolResult {
  paket.kopf = { ...paket.kopf, modell: m.name, model_id: m.id, ms: Math.round(ms * 10) / 10,
    ...(messen ? { geo3dSha256: messen.geo3dSha256 } : {}) };
  pakete.set(m.id, { store: m.store, paket });
  const geo = (kontext.geodienste ?? {}) as Record<string, unknown[]>;
  const zusammenfassung = {
    kopf: paket.kopf,
    urteile: paket.urteile.length,
    verletzt: paket.urteile.filter((u) => u.verletzt === true).length,
    r3: paket.r3.length,
    hinweise: paket.hinweise.length,
    zustaende: paket.zustaende.length,
    shacl: paket.shacl ?? null,
    schritte: paket.schritte,
    offen: paket.offen,
    kontext: {
      // Terrain und Geodienste braucht erst das Messen; solange «messen» offen ist, gehen sie nicht ins Urteil ein
      ungenutzt_bis_messen: paket.offen.includes('messen'),
      terrain: typeof kontext.terrain === 'function' || typeof kontext.terrain === 'string',
      geodienste: Object.fromEntries(Object.entries(geo).map(([s, v]) => [s, v.length])),
      zonen: typeof kontext.zonen === 'string' ? kontext.zonen.length : 0,
      messwerte: typeof kontext.messwerte === 'string' ? kontext.messwerte.length : 0,
      // TS.V5: «ts» = der Kern hat selbst gemessen (Netze des geladenen Modells, geo3d.ttl mit sha256 im kopf)
      messen: messen ? 'ts' : (kontext.messwerte !== undefined ? 'messwerte' : 'fehlt'),
    },
  };
  const ungenutzt = paket.offen.includes('messen') && (zusammenfassung.kontext.terrain || Object.keys(geo).length)
    ? ' (Terrain und Geodienste ungenutzt, solange messen offen)' : '';
  const text = `Baurecht '${m.name}': ${zusammenfassung.urteile} Urteile (${zusammenfassung.verletzt} verletzt), `
    + `R3 ${zusammenfassung.r3}, Hinweise ${zusammenfassung.hinweise}, Fakten ${paket.schritte.fakten?.tripel ?? '-'} Tripel, `
    + `Messgraph ${paket.kopf.messgraph ?? '-'}, offen: ${paket.offen.join(', ') || '-'}${ungenutzt}, ${paket.kopf.ms} ms`;
  return okResult(text, zusammenfassung);
}

const ARTEN = ['urteile', 'r3', 'hinweise', 'zustaende'] as const;

/** `pruefpaket_lesen` über einen Paketspeicher (Node und Browser haben je ihren). */
export function pruefpaketLesenWerkzeug(pakete: PaketSpeicher): Tool {
  return {
    name: 'pruefpaket_lesen', title: 'Read check package', annotations: READ_ONLY,
    description: 'Liest aus dem letzten Prüfpaket (pruefe_baurecht) eines Modells Urteile, R3-Gründe, Hinweise oder Zustände, '
      + 'gefiltert nach Mass, Fokus und verletzt.',
    scope: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        model_id: { type: 'string', description: 'Model identifier. Optional when only one model is loaded.' },
        art: { type: 'string', enum: [...ARTEN], description: 'Was gelesen wird (Vorgabe urteile).' },
        mass: { type: 'string', description: 'Nur dieses Mass, z. B. grenzabstand.' },
        fokus: { type: 'string', description: 'Nur dieser Fokus (IRI), Teiltreffer genügt.' },
        nur_verletzt: { type: 'boolean', description: 'Nur verletzte Urteile.' },
        limit: { type: 'number', description: `Höchstens so viele Einträge (Vorgabe 50, höchstens ${LIMIT_HOECHSTENS}).` },
        offset: { type: 'number', description: 'Ab diesem Eintrag.' },
      },
      additionalProperties: false,
    },
    handler(input, ctx: ToolContext) {
      const m = resolveModel(ctx, input.model_id as string | undefined);
      const e = pakete.get(m.id);
      if (!e || e.store !== m.store) {
        if (e) pakete.delete(m.id);
        throw ungueltig(`Für '${m.id}' gibt es ${e ? 'nur ein Prüfpaket eines früher geladenen Modells' : 'noch kein Prüfpaket'}. Zuerst pruefe_baurecht aufrufen.`);
      }
      const paket = e.paket;
      const art = (input.art as typeof ARTEN[number] | undefined) ?? 'urteile';
      if (!ARTEN.includes(art)) throw ungueltig(`art muss eines von ${ARTEN.join(', ')} sein.`);
      let liste = (paket[art] ?? []) as Array<Record<string, unknown>>;
      if (typeof input.mass === 'string') liste = liste.filter((x) => x.mass === input.mass);
      if (typeof input.fokus === 'string') liste = liste.filter((x) => String(x.fokus ?? '').includes(input.fokus as string));
      if (input.nur_verletzt === true) liste = liste.filter((x) => x.verletzt === true);
      const limit = typeof input.limit === 'number' && input.limit > 0 ? Math.min(Math.floor(input.limit), LIMIT_HOECHSTENS) : 50;
      const offset = typeof input.offset === 'number' && input.offset > 0 ? Math.floor(input.offset) : 0;
      const seite = paginate(liste, limit, offset);
      const offenHier = paket.offen.filter((o) => o === 'regeln' || o === 'shacl');
      const text = `${art} '${m.name}': ${seite.items.length} von ${seite.total}`
        + (offenHier.length ? ` (noch offen: ${offenHier.join(', ')})` : '');
      return okResult(text, { art, eintraege: seite.items, total: seite.total, truncated: seite.truncated, offen: paket.offen, kopf: paket.kopf });
    },
  };
}
