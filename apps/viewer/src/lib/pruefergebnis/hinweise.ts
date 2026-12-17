/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * UI.1 (David 03.12.2026: «die hinweise sind nicht gut lesbar»): the Hinweise and the R3 reasons of a Prüfpaket, grouped for
 * reading. The texts stay as the package has them (they come from the ontology); only the layout changes:
 * - the same text at several places becomes one entry with a list of places;
 * - texts with the same topic (the head before the colon, without the numbers in brackets) become one group, e.g. the three
 *   «Grenzabstand unterschritten (… m statt … m)» of three sides;
 * - a long text is split into its sentences, one per line;
 * - Hinweise that only point to a rule the check does not cover, or only in part («nicht geprüft», «nicht Teil der Prüfung»,
 *   «nur Hinweis», «Geprüft wird nur der …»)
 *   go into their own list, apart from those about the model.
 * Nothing is judged here.
 */
import { ortText, type Pruefergebnis } from './pruefergebnis';
import { ohneNummern } from './klartext';

export interface HinweisZeile {
  /** The places (Seite, Gebäude, Element) that carry exactly this text. */
  orte: string[];
  /** Numbers or names from the brackets of the head, e.g. «5.131 m statt 8 m»; empty when the head has none. */
  detail: string;
}
export interface HinweisGruppe {
  /** The topic: the head of the text before the colon without the brackets, or the first sentence. */
  thema: string;
  /** The rest of the text, one sentence per line; the same for all rows of the group, else empty and each row keeps its own. */
  saetze: string[];
  zeilen: Array<HinweisZeile & { saetze: string[] }>;
  /** UI.1c: how many entries of the package the group holds (a text at several places, or the same text twice, counts each time). */
  anzahl: number;
}
export interface GegliederteHinweise {
  /** About this model: limits nearly reached, missing data, assumptions. */
  zumModell: HinweisGruppe[];
  /** Rules the check does not cover, only for information. */
  nichtGeprueft: HinweisGruppe[];
}

const NICHT_GEPRUEFT = /nicht geprüft|nicht Teil der Prüfung|nur Hinweis|Geprüft wird (nur )?der/i;

/** Sentences of a text: split after «.» that ends a word of at least two letters or a closing bracket, before a capital letter,
 *  «(» or «»; so «Abs. 3», «§ 270» and «z. B.» stay together. Not after «;»: the sentence goes on there. */
export function saetze(text: string): string[] {
  return text.split(/(?<=[\p{Ll}\p{Lu})\]0-9]{2}\.)\s+(?=[\p{Lu}«(])/u).map((s) => s.trim()).filter(Boolean);
}

/** Head and rest of a text: before and after the first colon when it comes early (≤ 90 characters), else the first sentence. */
export function kopfUndRest(text: string): { kopf: string; rest: string } {
  const t = text.trim();
  const i = t.indexOf(':');
  if (i > 0 && i <= 90) return { kopf: t.slice(0, i).trim(), rest: t.slice(i + 1).trim() };
  const s = saetze(t);
  return { kopf: s[0] ?? t, rest: s.slice(1).join(' ') };
}

/** Topic and detail of a head: the brackets go into the detail («Grenzabstand unterschritten», «5.131 m statt 8 m»). */
function themaUndDetail(kopf: string): { thema: string; detail: string } {
  const klammern = [...kopf.matchAll(/\(([^)]*)\)/g)].map((m) => m[1].trim());
  const thema = kopf.replace(/\s*\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
  return { thema: thema || kopf, detail: klammern.join(', ') };
}

/** Groups texts with a focus each (Hinweise or R3 reasons). `ort` names a focus (default: ortText of the package). */
export function gruppiere(eintraege: ReadonlyArray<{ fokus: string; text: string }>, ort: (fokus: string) => string): HinweisGruppe[] {
  const gruppen = new Map<string, Map<string, { kopf: string; rest: string; orte: string[] }>>();
  const anzahl = new Map<string, number>();
  for (const { fokus, text: roh } of eintraege) {
    const text = ohneNummern(roh);
    const { kopf, rest } = kopfUndRest(text);
    const { thema } = themaUndDetail(kopf);
    anzahl.set(thema, (anzahl.get(thema) ?? 0) + 1);
    const g = gruppen.get(thema) ?? new Map();
    gruppen.set(thema, g);
    const e = g.get(text) ?? { kopf, rest, orte: [] };
    g.set(text, e);
    const o = ort(fokus);
    if (!e.orte.includes(o)) e.orte.push(o);
  }
  return [...gruppen].map(([thema, texte]) => {
    const liste = [...texte.values()];
    const reste = new Set(liste.map((e) => e.rest));
    const gemeinsam = reste.size === 1;
    return {
      thema,
      saetze: gemeinsam ? saetze(liste[0].rest) : [],
      zeilen: liste.map((e) => ({ orte: e.orte, detail: themaUndDetail(e.kopf).detail, saetze: gemeinsam ? [] : saetze(e.rest) })),
      anzahl: anzahl.get(thema) ?? 0,
    };
  });
}

/** The Hinweise of a package, grouped (UI.1). `name`: an optional better name for a GUID (e.g. the name of the IfcBuilding). */
export function gegliederteHinweise(p: Pruefergebnis, name?: (guid: string) => string | undefined, punktTitel?: readonly string[]): GegliederteHinweise {
  const ort = ortVon(p, name);
  // KOR.4, nur für die Anzeige (mit punktTitel): ohne Höhenbezug, ohne die Hinweise, die bei ihrer Prüfung stehen, ohne Kennungen
  const hinweise = punktTitel === undefined ? p.hinweise
    : p.hinweise.filter((h) => !HINWEIS_WEG.test(h.text) && pruefungZuHinweis(h.text, punktTitel) === undefined)
      .map((h) => ({ ...h, text: ohneKennungen(h.text, name) }));
  const zumModell = hinweise.filter((h) => !NICHT_GEPRUEFT.test(h.text));
  const nichtGeprueft = hinweise.filter((h) => NICHT_GEPRUEFT.test(h.text));
  return { zumModell: gruppiere(zumModell, ort), nichtGeprueft: gruppiere(nichtGeprueft, ort) };
}

/** The R3 reasons (nicht prüfbar) of a package, grouped like the Hinweise. */
export function gegliederteR3(p: Pruefergebnis, name?: (guid: string) => string | undefined): HinweisGruppe[] {
  return gruppiere(p.r3.map((r) => ({ fokus: r.fokus, text: r.grund })), ortVon(p, name));
}

function ortVon(p: Pruefergebnis, name?: (guid: string) => string | undefined): (fokus: string) => string {
  return (fokus) => {
    const t = ortText(p, fokus);
    return t === fokus ? (name?.(fokus) ?? fokus) : t;
  };
}

/** KOR.4 (David 11.12.): Hinweise, die nicht gezeigt werden (der Höhenbezug ist eine Annahme des Kerns, keine Aussage zum Modell). */
export const HINWEIS_WEG = /^Höhenbezug\b/;

/** KOR.4: welcher Hinweis zu welcher Prüfung gehört: Thema des Hinweises → Titel der Prüfung (die erste passende gewinnt). */
const ZU_PRUEFUNG: ReadonlyArray<readonly [RegExp, RegExp]> = [
  [/^Dachaufbauten/, /^Dachaufbauten/],
  // KOR.4 (David 11.12.): Näherbaurecht bei der Prüfung, die es betrifft
  [/^Gebäudeabstand.*(Näherbau|nachbarliche Vereinbarung)/, /^Gebäudeabstand/],
  [/Näherbau|nachbarliche Vereinbarung/, /^Grenzabstand/],
  [/^Vorspringender Gebäudeteil/, /^(Grenzabstand|Gebäudeabstand)/],
  [/^Kniestock/, /Kniestock/],
  [/^Kniestock/, /Dach- und Attikageschoss/],
  [/^Dach- und Attikageschosse|deutet auf (Dach|Attika)geschoss/, /Dach- und Attikageschoss/],
  [/zulässigen Nutzungen|Wohnanteil|^Gewerbe/, /^Gewerbeanteil/],
];

/** Der Titel der Prüfung, zu der ein Hinweis gehört, unter den gegebenen Titeln; undefined: ein allgemeiner Hinweis. */
export function pruefungZuHinweis(text: string, titel: readonly string[]): string | undefined {
  for (const [hinweis, pruefung] of ZU_PRUEFUNG) {
    if (!hinweis.test(text)) continue;
    const t = titel.find((x) => pruefung.test(x));
    if (t) return t;
  }
  return undefined;
}

/** KOR.4: keine technischen Kennungen im Text: «(urn:ifc:…)» fällt weg, eine alleinstehende Kennung wird zum Namen
 *  (`name`), ohne Namen «Raum ohne Namen». */
export function ohneKennungen(text: string, name?: (guid: string) => string | undefined): string {
  return text
    .replace(/\s*\(urn:(?:ifc|baukoerper):[^)]*\)/g, '')
    .replace(/urn:ifc:([0-9A-Za-z_$]{22})/g, (_, g: string) => name?.(g) ?? 'Raum ohne Namen');
}
