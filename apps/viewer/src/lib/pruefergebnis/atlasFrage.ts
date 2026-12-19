/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * UI.1 «Atlas fragen» (David 03.12.2026: «man soll atlas fragen zum prüfresultat stellen können. und nach weiteren elementen
 * etc. als prompt der mitgeschickt wird»). Pure: builds the context of a question from the Prüfpaket and the selected elements
 * and fills the prompt template P5-v002 (experiments/prompts/P5-v002.md; v001 until UI.2; placeholders {PARZELLE}, {PRUEFRESULTAT}, {AUSWAHL},
 * {FRAGE}). Atlas keeps no conversation, so every question carries the whole context. The answer changes no verdict.
 */
import { fassadenNamen } from '../baurecht-kern/atlasEntscheide';
import { ortText, rechtsgrundlagenAus, zaehle, type Pruefergebnis } from './pruefergebnis';
import { gegliederteHinweise, gegliederteR3, type HinweisGruppe } from './hinweise';
import type { KernDarstellung } from '../baurecht-kern/darstellung';

/** The prompt sent to Atlas, by ID (the template's hash goes with every query). A new version is a new file and a new ID. */
export const FRAGE_PROMPT_ID = 'P5-v005';

/** The relay takes 12 000 characters, the Atlas chat 10 000; the prompt stays below 9 000 (as the Atlas chat of the viewer). */
export const MAX_FRAGE_ZEICHEN = 9_800;
/** Selected elements sent along: at most this many, each at most this many characters. */
export const MAX_ELEMENTE = 5;
export const MAX_ELEMENT_ZEICHEN = 1_200;

export interface FrageKopf {
  /** «Parzelle 4042 (CH815107867706), Zone W2/30» from the run, if known. */
  parzelle?: string;
  egrid?: string;
  /** «Variante A · Zonendatei Elgg W2A». */
  quelle?: string;
  /** ATL.6: die Angaben des Kerns zur Hauptwohnseite (hauptwohnseiteZeilen); nie gekürzt. */
  hauptwohnseite?: string[];
  /** ATL.6: Einstufungen, Gründe, Zonenwerte, Messweisen (KernDarstellung.entscheide); gekürzt von hinten, erst nach den erfüllten Urteilen. */
  entscheide?: string[];
  /** ATL.6: Name je Seite («1:seite:4» → «Südfassade»), für die Ortsspalte der Urteile. */
  fassaden?: ReadonlyMap<string, string>;
  /** ATL.10: je Seite die Elemente der Vorsprünge (KernDarstellung.vorsprung), nur für die Links in der Antwort. */
  vorsprung?: Readonly<Record<string, readonly string[]>>;
  /** ATL.11: je Seite die Bauteile der Vorsprünge mit Namen (vorsprungZeilen), damit Atlas sie nennen kann; nie gekürzt */
  vorsprungZeilen?: string[];
}

const HWS_MERKMAL: Record<string, string> = {
  MA_Fensterflaeche: 'Fensterfläche der Hauptwohnräume', MA_LaengereSeite: 'längere Seite', MA_Richtung: 'Himmelsrichtung',
  MA_NurHinweis: 'ein weiteres Merkmal steht nur als Hinweis', MA_NichtAusModell: 'ein Merkmal ist nicht aus dem Modell ablesbar',
};

/**
 * ATL.6 (David 16.12.: die Fensterflächen «sollten ihm jeweils mitgeschickt werden»): Merkmal, Rechtsgrundlage, gewählte
 * Seite und je Seite die Werte des Kerns. Nur weitergereicht: keine Summen, keine Wahl.
 */
/** ATL.11: je Fassade die Bauteile der Vorsprünge mit Namen («Vorsprung an der Ostfassade: Bauteile Bodenplatte; Geländer»). Nur weitergereicht. */
export function vorsprungZeilen(
  vorsprung: Readonly<Record<string, readonly string[]>> | undefined, fassaden: ReadonlyMap<string, string> | undefined, name: (guid: string) => string | undefined,
): string[] {
  return Object.entries(vorsprung ?? {}).flatMap(([seite, guids]) => {
    const namen = [...new Set(guids.map((g) => name(g)?.trim().slice(0, 40)).filter((n): n is string => !!n))];
    if (guids.length === 0) return [];
    const mehr = namen.length > 6 ? ` und ${namen.length - 6} weitere` : '';
    return [`Vorsprung an der ${fassaden?.get(seite) ?? 'Fassade'}: ${guids.length} ${guids.length === 1 ? 'Bauteil' : 'Bauteile'}${namen.length ? ` (${namen.slice(0, 6).join('; ')}${mehr})` : ''}`];
  });
}

export function hauptwohnseiteZeilen(d: Pick<KernDarstellung, 'seiten' | 'hws'>): string[] {
  if (!d.hws && !d.seiten.some((s) => s.hauptwohnseite)) return [];
  const de = (n: number) => String(n).replace('.', ',');
  const namen = fassadenNamen(d.seiten);
  const nr = (fokus: string) => namen.get(fokus) ?? `Seite ${fokus.split(':').at(-1)}`;
  const seiten = [...d.seiten].sort((a, b) => a.fokus.localeCompare(b.fokus, undefined, { numeric: true }));
  const gewaehlt = seiten.filter((s) => s.hauptwohnseite).map((s) => nr(s.fokus));
  return [
    'Hauptwohnseite (Angaben des Prüfkerns):',
    ...(d.hws?.merkmale.length ? [`Merkmal: ${d.hws.merkmale.map((m) => HWS_MERKMAL[m] ?? m).join('; ')}${d.hws.fundstellen.length ? ` (${d.hws.fundstellen.join('; ')})` : ''}`] : []),
    `Gewählt: ${gewaehlt.join(', ') || 'keine'}`,
    ...seiten.map((s) => [
      `- ${nr(s.fokus)}${s.hauptwohnseite ? ' (gewählt)' : ''}`,
      s.azimut !== undefined && `Azimut ${de(s.azimut)}°`,
      s.laenge !== undefined && `Länge ${de(s.laenge)} m`,
      s.hausseiteMit?.length && `eine Hausseite mit ${[...s.hausseiteMit].sort().map(nr).join(', ')}`,
      `Fenster an Hauptwohnräumen (m² je Fenster): ${s.fensterHauptwohnraum?.map(de).join('; ') ?? 'keine'}`,
    ].filter(Boolean).join(', ')),
  ];
}

export interface GewaehltesElement {
  guid: string;
  typ: string;
  name?: string;
  /** «Pset.Name» → value as text. */
  eigenschaften: Array<[string, string]>;
  /** «Qto.Name» → value with unit as text. */
  masse: Array<[string, string]>;
}

/** Rough tokens of a German text (about 3.5 characters a token); only for the size shown before sending. */
export const tokenSchaetzung = (text: string): number => Math.ceil(text.length / 3.5);

const zahl = (t?: string) => {
  if (t === undefined || t === '') return '–';
  const n = Number(t);
  return Number.isFinite(n) ? String(Math.round(n * 100) / 100) : t;
};

/** A line that can be cut and the number of cases of the package it stands for (UI.1c: the cut notes count cases, like the head). */
interface Posten { text: string; n: number }

function gruppenZeilen(gruppen: HinweisGruppe[]): Posten[] {
  return gruppen.map((g) => {
    // ATL.10: je Raum der Name (z. B. «Zimmer 0,26 m»), nicht nur die Spanne; sonst kann Atlas die Räume nicht nennen
    const orte = g.zeilen.map((z) => (z.je?.length ? z.je.join('; ') : z.detail ? `${z.orte.join(', ')}: ${z.detail}` : z.orte.join(', '))).join('; ');
    const saetze = [...g.saetze, ...g.zeilen.flatMap((z) => z.saetze)];
    return { text: `- ${g.thema}${orte ? ` (${orte})` : ''}${saetze.length > 0 ? `. ${saetze.join(' ')}` : ''}`, n: g.anzahl };
  });
}

/** The parts of a prompt that can be cut, in the order they are cut (UI.1b): first what is least needed to judge, the verdicts last. */
export const KUERZ_REIHENFOLGE = ['nichtGeprueft', 'zustaende', 'hinweise', 'auswahl', 'erfuellt', 'entscheide', 'r3', 'verletzt'] as const;
export type Kuerzbar = (typeof KUERZ_REIHENFOLGE)[number];
type Weg = Record<Kuerzbar, number>;
const KEIN_WEG = (): Weg => ({ nichtGeprueft: 0, zustaende: 0, hinweise: 0, auswahl: 0, erfuellt: 0, entscheide: 0, r3: 0, verletzt: 0 });

/** The Prüfresultat in parts, each a list of lines (one item each that can be left out). */
interface Bausteine {
  kopf: string[];
  verletzt: string[];
  erfuellt: string[];
  /** ATL.6: wie viele Urteile in jeder Zeile von erfuellt stehen */
  erfuelltJe: number[];
  entscheide: string[];
  r3: Posten[];
  hinweise: Posten[];
  zustaende: Posten[];
  nichtGeprueft: Posten[];
}

/**
 * UI.2 (P5-v002): the legal basis of a verdict as the Prüfpaket has it, word for word (field `fundstelle`, the Fundstelle of the
 * limit); nothing computed or looked up. The only place that reads it: when the package brings a richer field later (REC.1
 * `rechtsgrundlage` with label, link or reason), only this function changes; the template P5-v002 asks Atlas for «die Fundstelle
 * aus dem Prüfresultat» and to name an Annahme or Entscheid as such, so a label with link or reason fits it without a new prompt.
 */
export function rechtsgrundlageText(u: Pruefergebnis['urteile'][number]): string | undefined {
  // REC.1: with the field `rechtsgrundlage`: the labels of the Stellen joined with «; », then each reason as «Begründung: …»;
  // no links (long, of no use to Atlas). Without it, the Fundstelle as before (P5-v002 unchanged).
  const rg = rechtsgrundlagenAus(u.rechtsgrundlage);
  const stellen = rg.flatMap((r) => (r.art === 'stelle' ? [r.label] : []));
  const gruende = rg.flatMap((r) => (r.art === 'begruendung' ? [`Begründung: ${r.text}`] : []));
  const text = [...(stellen.length ? [stellen.join('; ')] : []), ...gruende].join('; ');
  return text || u.fundstelle?.trim() || undefined;
}

function bausteine(p: Pruefergebnis, kopf: FrageKopf, name?: (guid: string) => string | undefined): Bausteine {
  const z = zaehle(p);
  const ort = (fokus: string) => {
    const f = p.fokus[fokus];
    return f?.art === 'element' ? (name?.(f.guid) ?? f.guid) : (kopf.fassaden?.get(/\d+:seite:\d+$/.exec(fokus)?.[0] ?? '') ?? ortText(p, fokus));
  };
  // ATL.6: gleiche Räume mit gleichem Ist, Grenzwert und Urteil in einer Zeile (Länge)
  const zusammen = (l: Pruefergebnis['urteile']) => {
    if (!kopf.entscheide) return { zeilen: l.map(zeile), je: l.map(() => 1) };
    const je = new Map<string, string[]>();
    for (const u of l) {
      const [mass, o, ...rest] = zeile(u).split(' | ');
      const k = [mass, ...rest].join(' | ');
      (je.get(k) ?? je.set(k, []).get(k)!).push(o!);
    }
    return { zeilen: [...je].map(([k, orte]) => { const [mass, ...rest] = k.split(' | '); return [mass, orte.join(', '), ...rest].join(' | '); }), je: [...je.values()].map((o) => o.length) };
  };
  const zeile = (u: Pruefergebnis['urteile'][number]) => {
    const f = rechtsgrundlageText(u);
    return `${u.mass} | ${ort(u.fokus)} | ${zahl(u.ist)} | ${zahl(u.grenze)} | ${u.verletzt ? 'verletzt' : 'erfüllt'}${f ? ` (Fundstelle: ${f})` : ''}`;
  };
  const erfuellt = zusammen(p.urteile.filter((u) => !u.verletzt));
  const h = gegliederteHinweise(p, name);
  const zs = p.zustaende ?? [];
  const namen = (art: string) => [...new Set(zs.filter((s) => s.zustand === art).map((s) => s.mass))].join(', ');
  const posten = (art: string, titel: string): Posten[] => (namen(art) ? [{ text: `${titel}: ${namen(art)}`, n: zs.filter((s) => s.zustand === art).length }] : []);
  return {
    kopf: [
      `Modell: ${p.kopf.modell}${kopf.quelle ? `; Prüfung: ${kopf.quelle}` : ''}; geprüft ${p.kopf.zeit}`,
      ...(kopf.hauptwohnseite ?? []),
      ...(kopf.vorsprungZeilen ?? []),
      `Zählung: ${z.pruefknoten} Urteile (${z.verletzt} verletzt, ${z.erfuellt} erfüllt), ${z.nichtPruefbar} nicht prüfbar, ${z.nichtGeregelt} nicht geregelt, ${z.nichtAnwendbar} nicht anwendbar, ${z.hinweise} Hinweise`,
    ],
    verletzt: p.urteile.filter((u) => u.verletzt).map(zeile),
    erfuellt: erfuellt.zeilen,
    erfuelltJe: erfuellt.je,
    entscheide: (kopf.entscheide ?? []).map((t) => `- ${t}`),
    r3: gruppenZeilen(gegliederteR3(p, name)),
    hinweise: gruppenZeilen(h.zumModell),
    zustaende: [
      ...posten('nichtGeregelt', 'Nicht geregelt (kein Grenzwert in Zone und Kanton)'),
      ...posten('nichtAnwendbar', 'Nicht anwendbar'),
      ...posten('keineLinie', 'Keine Linie vorhanden'),
    ],
    nichtGeprueft: h.nichtGeprueft.length > 0
      ? [{ text: `Nicht geprüft (Vorschriften ausserhalb der Prüfung): ${h.nichtGeprueft.map((g) => g.thema).join('; ')}`, n: h.nichtGeprueft.reduce((s, g) => s + g.anzahl, 0) }]
      : [],
  };
}

/** What is left of a list after cutting `n` items from its end. */
const ohne = <T>(l: T[], n: number): T[] => l.slice(0, Math.max(0, l.length - n));
/** The texts of the lines left, and the cases of the lines cut. */
const texte = (l: Posten[], n: number) => ohne(l, n).map((x) => x.text);
const faelleWeg = (l: Posten[], n: number) => l.slice(l.length - Math.min(n, l.length)).reduce((s, x) => s + x.n, 0);

/**
 * The Prüfresultat as text. Cut items are never left out silently: verdicts and R3 reasons left out are counted right where they
 * would stand (the counts in the head always cover all), the other parts in one line at the end. UI.1c: counted are cases of the
 * package, as in the head, not lines (a line of Hinweise or R3 reasons is a group that can hold several).
 */
function resultatText(b: Bausteine, weg: Weg): string {
  const zeilen = [...b.kopf, 'Urteile (Mass | Ort | Ist | Grenzwert | Urteil):', ...ohne(b.verletzt, weg.verletzt), ...ohne(b.erfuellt, weg.erfuellt)];
  const wegErfuellt = weg.erfuellt ? b.erfuelltJe.slice(b.erfuelltJe.length - weg.erfuellt).reduce((a, n) => a + n, 0) : 0;
  if (weg.verletzt + weg.erfuellt > 0) {
    zeilen.push(`(${weg.verletzt + wegErfuellt} Urteile wegen der Länge nicht aufgeführt: ${weg.verletzt} verletzt, ${wegErfuellt} erfüllt; die Zählung oben gilt für alle)`);
  }
  const entscheide = ohne(b.entscheide, weg.entscheide);
  if (entscheide.length > 0) zeilen.push('Einstufungen und Gründe des Prüfkerns:', ...entscheide);
  if (weg.entscheide > 0) zeilen.push(`(${weg.entscheide} Zeilen Einstufungen wegen der Länge nicht aufgeführt)`);
  if (b.r3.length > 0) {
    zeilen.push('Nicht prüfbar (es fehlt etwas im Modell oder in den Daten):', ...texte(b.r3, weg.r3));
    if (weg.r3 > 0) zeilen.push(`(${faelleWeg(b.r3, weg.r3)} von ${faelleWeg(b.r3, b.r3.length)} Fällen «nicht prüfbar» wegen der Länge nicht aufgeführt)`);
  }
  const hinweise = texte(b.hinweise, weg.hinweise);
  if (hinweise.length > 0) zeilen.push('Hinweise zum Modell:', ...hinweise);
  zeilen.push(...texte(b.zustaende, weg.zustaende), ...texte(b.nichtGeprueft, weg.nichtGeprueft));
  const hw = faelleWeg(b.hinweise, weg.hinweise), zw = faelleWeg(b.zustaende, weg.zustaende), nw = faelleWeg(b.nichtGeprueft, weg.nichtGeprueft);
  const sonst = [
    weg.hinweise && `${hw} ${hw === 1 ? 'Hinweis' : 'Hinweise'} zum Modell`,
    weg.zustaende && `${zw} ${zw === 1 ? 'Fall' : 'Fälle'} «nicht geregelt», «nicht anwendbar» oder «keine Linie»`,
    weg.nichtGeprueft && `die Liste der nicht geprüften Vorschriften (${nw} ${nw === 1 ? 'Hinweis' : 'Hinweise'})`,
  ].filter(Boolean);
  if (sonst.length > 0) zeilen.push(`(gekürzt wegen der Länge: ${sonst.join(', ')} nicht aufgeführt)`);
  return zeilen.join('\n');
}

/** Cuts one more item from the first part that still has one (in KUERZ_REIHENFOLGE); false when nothing is left to cut. */
function kuerzeEins(weg: Weg, anzahl: Record<Kuerzbar, number>, teile: readonly Kuerzbar[]): boolean {
  const k = teile.find((t) => weg[t] < anzahl[t]);
  if (!k) return false;
  weg[k] += 1;
  return true;
}

/**
 * The Prüfresultat as text, at most `max` characters: counts, the violated verdicts, the fulfilled ones, nicht prüfbar, Hinweise,
 * the masses not regulated or not applicable (names only), the rules not checked (topics only). Too long, it is cut in
 * KUERZ_REIHENFOLGE (the selection aside): the verdicts last, and what is cut is counted in the text.
 */
export function kontextPruefresultat(p: Pruefergebnis, kopf: FrageKopf, max: number, name?: (guid: string) => string | undefined): string {
  const b = bausteine(p, kopf, name);
  const anzahl = { ...KEIN_WEG(), verletzt: b.verletzt.length, erfuellt: b.erfuellt.length, entscheide: b.entscheide.length, r3: b.r3.length, hinweise: b.hinweise.length, zustaende: b.zustaende.length, nichtGeprueft: b.nichtGeprueft.length };
  const weg = KEIN_WEG();
  let text = resultatText(b, weg);
  while (text.length > max && kuerzeEins(weg, anzahl, KUERZ_REIHENFOLGE.filter((t) => t !== 'auswahl'))) text = resultatText(b, weg);
  return text;
}

/** One selected element as text: type, name, GUID, then properties and quantities, cut at MAX_ELEMENT_ZEICHEN. */
function elementText(e: GewaehltesElement): string {
  const kopf = `${e.typ}${e.name ? ` «${e.name}»` : ''}, GUID ${e.guid}`;
  const eig = e.eigenschaften.map(([k, v]) => `${k} = ${v}`).join('; ');
  const masse = e.masse.map(([k, v]) => `${k} = ${v}`).join('; ');
  const text = [`- ${kopf}`, eig && `  Eigenschaften: ${eig}`, masse && `  Mengen: ${masse}`].filter(Boolean).join('\n');
  return text.length > MAX_ELEMENT_ZEICHEN ? `${text.slice(0, MAX_ELEMENT_ZEICHEN - 12)} (gekürzt)` : text;
}

function auswahlText(bloecke: string[], gesamt: number, weg: number): string {
  if (gesamt === 0) return 'keine';
  const teile = ohne(bloecke, weg);
  const fehlen = gesamt - teile.length;
  if (fehlen > 0) teile.push(`(${fehlen} weitere gewählte Bauteile nicht mitgeschickt${weg > 0 ? `, davon ${weg} wegen der Länge` : ''})`);
  return teile.join('\n');
}

/** The selected elements as text (at most MAX_ELEMENTE; `gesamt`: how many are selected in all). */
export function kontextAuswahl(elemente: readonly GewaehltesElement[], gesamt = elemente.length): string {
  return auswahlText(elemente.slice(0, MAX_ELEMENTE).map(elementText), elemente.length === 0 ? 0 : gesamt, 0);
}

export interface FrageEingabe {
  kopf: FrageKopf;
  paket: Pruefergebnis;
  elemente: readonly GewaehltesElement[];
  /** How many elements are selected in all (more than are sent). */
  gewaehltGesamt?: number;
  frage: string;
  name?: (guid: string) => string | undefined;
}

/**
 * The filled template, at most `max` characters. The parcel and the question go whole; when too long, parts are cut in
 * KUERZ_REIHENFOLGE: the rules not checked, the masses not regulated, the Hinweise, the selected elements, then the fulfilled
 * verdicts, the R3 reasons and the violated verdicts last. Every cut is named in the text.
 */
export function baueFragePrompt(vorlage: string, e: FrageEingabe, max = MAX_FRAGE_ZEICHEN): string {
  const parzelle = [e.kopf.parzelle, e.kopf.egrid && !e.kopf.parzelle?.includes(e.kopf.egrid) ? `EGRID ${e.kopf.egrid}` : '']
    .filter(Boolean).join(', ') || 'unbekannt';
  const b = bausteine(e.paket, e.kopf, e.name);
  const bloecke = e.elemente.slice(0, MAX_ELEMENTE).map(elementText);
  const gesamt = e.elemente.length === 0 ? 0 : (e.gewaehltGesamt ?? e.elemente.length);
  const anzahl: Record<Kuerzbar, number> = { verletzt: b.verletzt.length, erfuellt: b.erfuellt.length, entscheide: b.entscheide.length, r3: b.r3.length, hinweise: b.hinweise.length, zustaende: b.zustaende.length, nichtGeprueft: b.nichtGeprueft.length, auswahl: bloecke.length };
  const weg = KEIN_WEG();
  const fuelle = () => vorlage
    .replace('{PARZELLE}', () => parzelle)
    .replace('{PRUEFRESULTAT}', () => resultatText(b, weg))
    .replace('{AUSWAHL}', () => auswahlText(bloecke, gesamt, weg.auswahl))
    .replace('{FRAGE}', () => e.frage.trim())
    // trimmed as the relay sends it, so the logged hash is that of the text Atlas gets
    .trim();
  let prompt = fuelle();
  while (prompt.length > max && kuerzeEins(weg, anzahl, KUERZ_REIHENFOLGE)) prompt = fuelle();
  // only a question longer than the limit itself still overflows: then the end is cut (the relay would refuse it)
  return prompt.length > max ? prompt.slice(0, max).trim() : prompt;
}

/** One line of the query log (UI.1: prompt ID and hash with every query). */
export interface FrageProtokoll {
  zeit: string;
  promptId: string;
  /** SHA-256 of the template (body_sha256 of the prompt file). */
  promptSha256: string;
  /** SHA-256 of the prompt as sent. */
  gesendetSha256: string;
  zeichen: number;
  modell: string;
  egrid?: string;
  elemente: number;
  frage: string;
  ergebnis: 'ok' | 'fehler';
  http?: number;
  fehler?: string;
  requestId?: string;
  atlasPromptVersion?: string;
  dauerMs?: number;
}
