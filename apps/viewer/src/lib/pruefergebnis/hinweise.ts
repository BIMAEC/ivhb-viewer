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
  /** GUIDs der Bauteile dieser Zeile (Klick: im 3D hervorheben). */
  guids?: string[];
  /** HZU.1: Bauteile mit Namen (Links im Text) und Einzelheiten zum Aufklappen. */
  elemente?: { id: string; name: string }[];
  details?: string[];
  /** ATL.10: je Bauteil eine kurze Angabe («Zimmer 0,26 m»), nur für «Atlas fragen» */
  je?: string[];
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
  // David 18.12.: «(Ausblick)» (Mass noch nicht geprüft) wird nirgends angezeigt
  const klammern = [...kopf.matchAll(/\(([^)]*)\)/g)].map((m) => m[1].trim()).filter((k) => !/^Ausblick$/i.test(k));
  const thema = kopf.replace(/\s*\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
  return { thema: thema || kopf, detail: klammern.join(', ') };
}

/** Groups texts with a focus each (Hinweise or R3 reasons). `ort` names a focus (default: ortText of the package). */
export function gruppiere(eintraege: ReadonlyArray<{ fokus: string; text: string; roh?: string; elemente?: { id: string; name: string }[]; details?: string[] }>, ort: (fokus: string) => string): HinweisGruppe[] {
  const gruppen = new Map<string, Map<string, { kopf: string; rest: string; orte: string[]; guids: Set<string>; elemente: Map<string, string>; details: Set<string> }>>();
  const anzahl = new Map<string, number>();
  for (const { fokus, text: t, roh = t, elemente = [], details = [] } of eintraege) {
    const text = ohneNummern(t);
    const { kopf, rest } = kopfUndRest(text);
    const { thema } = themaUndDetail(kopf);
    anzahl.set(thema, (anzahl.get(thema) ?? 0) + 1);
    const g = gruppen.get(thema) ?? new Map();
    gruppen.set(thema, g);
    const e = g.get(text) ?? { kopf, rest, orte: [], guids: new Set<string>(), elemente: new Map<string, string>(), details: new Set<string>() };
    g.set(text, e);
    for (const x of elemente) { e.elemente.set(x.id, x.name); e.guids.add(x.id); }
    for (const d of details) e.details.add(d);
    // der Kern kürzt «urn:ifc:» vom Fokus: ein Fokus aus 22 Zeichen ist selbst die GUID
    if (/^[0-9A-Za-z_$]{22}$/.test(fokus)) e.guids.add(fokus);
    for (const m of roh.matchAll(/urn:ifc:([0-9A-Za-z_$]{22})/g)) e.guids.add(m[1]!);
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
      zeilen: liste.map((e) => ({ orte: e.orte, guids: [...e.guids], ...(e.elemente.size ? { elemente: [...e.elemente].map(([id, name]) => ({ id, name })) } : {}), ...(e.details.size ? { details: [...e.details] } : {}), detail: themaUndDetail(e.kopf).detail, saetze: gemeinsam ? [] : saetze(e.rest) })),
      anzahl: anzahl.get(thema) ?? 0,
    };
  });
}

/** The Hinweise of a package, grouped (UI.1). `name`: an optional better name for a GUID (e.g. the name of the IfcBuilding). */
export function gegliederteHinweise(p: Pruefergebnis, name?: (guid: string) => string | undefined, punktTitel?: readonly string[]): GegliederteHinweise {
  const ort = ortVon(p, name);
  // KOR.4, nur für die Anzeige (mit punktTitel): ohne Höhenbezug, ohne die Hinweise, die bei ihrer Prüfung stehen, ohne Kennungen
  const hinweise = punktTitel === undefined ? p.hinweise
    : p.hinweise.filter((h) => !HINWEIS_WEG.test(h.text) && pruefungZuHinweis(h, punktTitel).length === 0)
      // `roh` behält die Kennungen: daraus kommen die Bauteile für den Klick ins 3D
      .map((h) => ({ ...h, roh: h.text, text: ohneKennungen(h.text, name) }));
  const zumModell = hinweise.filter((h) => !NICHT_GEPRUEFT.test(h.text));
  const nichtGeprueft = hinweise.filter((h) => NICHT_GEPRUEFT.test(h.text));
  const unter = zumModell.filter((h) => UNTER_DECKE.test(h.text));
  return { zumModell: [...gruppiere(zumModell.filter((h) => !unter.includes(h)), ort), ...unterDecke(unter, (g) => name?.(g))], nichtGeprueft: gruppiere(nichtGeprueft, ort) };
}

/** David 16.12.: «Raum … endet x m unter der Decke» je Raum zu EINER Zeile mit allen Räumen. */
const UNTER_DECKE = /^Raum(?: «[^»]*»| ohne Namen(?: \([^)]*\))?)? endet (\d+[.,]\d+) m unter der Decke\.\s*/;
function unterDecke(hs: ReadonlyArray<{ fokus: string; text: string; elemente?: { id: string; name: string }[] }>, name: (guid: string) => string | undefined = () => undefined): HinweisGruppe[] {
  if (hs.length === 0) return [];
  const m = hs.map((h) => Number(UNTER_DECKE.exec(h.text)![1]!.replace(',', '.'))).sort((a, b) => a - b);
  const z = (v: number) => v.toFixed(2).replace('.', ',');
  const lo = z(m[0]!), hi = z(m[m.length - 1]!);
  return [{
    thema: hs.length === 1 ? 'Raum endet unter der Decke' : `${hs.length} Räume enden unter der Decke`,
    saetze: saetze(ohneNummern(hs[0]!.text.replace(UNTER_DECKE, ''))),
    zeilen: [{ orte: [], elemente: hs.flatMap((h) => h.elemente ?? []), detail: lo === hi ? `${lo} m` : `${lo}–${hi} m`, guids: hs.map((h) => h.fokus), saetze: [], je: hs.slice(0, 15).map((h) => `${/«([^»]*)»/.exec(h.text)?.[1] ?? h.elemente?.[0]?.name ?? name(h.fokus) ?? 'Raum ohne Namen'} ${UNTER_DECKE.exec(h.text)![1]} m`).concat(hs.length > 15 ? [`… und ${hs.length - 15} weitere`] : []) }],
    anzahl: hs.length,
  }];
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

/** UGV.1: die Begründung der Einstufung als Untergeschoss (Fokus: das Geschoss). */
export const UG_HINWEIS = /^Geschoss(?: «[^»]*»)? (ist Untergeschoss|zählt als Vollgeschoss, nicht als Untergeschoss):/;

/** HZU.1: Prüfgrösse (ivhba:hinweisZu im Paket) → Titel ihrer Zeile im Panel. */
const TITEL_ZU: Readonly<Record<string, RegExp>> = {
  grenzAbstand: /^Grenzabstand/,
  gebaeudeAbstandGebaeude: /^Gebäudeabstand/,
  ausnuetzungsziffer: /^Ausnützungs/,
  lichteHoehe: /^Lichte Höhe/,
  lichteHoeheHalbeFlaeche: /^Lichte Höhe/,
  untergeschossZahl: /^Untergeschosse/,
  vollgeschossZahl: /^Vollgeschosse/,
  dachgeschossZahl: /Dach- und Attikageschoss|Dachgeschoss/,
  dachUndAttikageschossZahl: /Dach- und Attikageschoss|Dachgeschoss/,
  dachaufbautenAnteil: /^(Dachaufbauten|Flachdach)/,
  flachdachAufbautenAnteil: /^(Dachaufbauten|Flachdach)/,
  fassadenHoehe: /Fassadenhöhe/,
};

/** Die Titel der Prüfungen, bei denen ein Hinweis steht, unter den gegebenen Titeln; leer: ein allgemeiner Hinweis. */
export function pruefungZuHinweis(h: { zu?: readonly string[] }, titel: readonly string[]): string[] {
  return titel.filter((x) => h.zu?.some((z) => TITEL_ZU[z]?.test(x)));
}

/** KOR.4: keine technischen Kennungen im Text: «(urn:ifc:…)» fällt weg, eine alleinstehende Kennung wird zum Namen
 *  (`name`), ohne Namen «Raum ohne Namen». */
export function ohneKennungen(text: string, name?: (guid: string) => string | undefined): string {
  return text
    .replace(/\s*\(urn:(?:ifc|baukoerper):[^)]*\)/g, '')
    .replace(/urn:ifc:([0-9A-Za-z_$]{22})/g, (_, g: string) => name?.(g) ?? 'Raum ohne Namen');
}
