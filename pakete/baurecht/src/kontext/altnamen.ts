/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Namensräume von vor dem Umzug nach w3id.org. Eine Eingabe (Kontext-Datei, Zonendatei), die sie noch nennt, passt
 * nicht zur Ontologie: ihre Grenzwerte fänden keine Prüfung, und es entstünde still «nichtGeregelt». Darum nur erkennen und abbrechen
 * (CLI und Skripte, Exit 3), nicht umschreiben. Kontexte kommen live.
 * `http://example.org/ivhb` deckt auch `ivhb-ableitung#` und `ivhb-zh`. Seit 07.12.2026 auch `regeldatei#` (Zonendateien, Grenzwerte)
 * und `messdienst#` (Messgraph): jetzt `https://w3id.org/ivhb/regeldatei#` und `…/messdienst#` (Namen, noch nicht veröffentlicht).
 */
export const ALTE_NAMENSRAEUME = [
  'http://example.org/ivhb', 'http://example.org/sia416', 'http://example.org/baukasten', 'http://example.org/erlasse',
  'http://example.org/regeldatei', 'http://example.org/messdienst',
] as const;

/** Die alten Namensräume, die der Text nennt (leer: passt). */
export function alteNamensraeume(text: string): string[] {
  return ALTE_NAMENSRAEUME.filter((ns) => text.includes(ns));
}

/** Docs/ont1.md: Namen, die umbenannt sind (alt -> neu); in jedem Namensraum, als ganzes Wort. */
export const ALTE_NAMEN: readonly [RegExp, string][] = [
  [/ivhb[:#]Ausnuetzungsziffer(?![\w-])/, 'ivhb:Ausnuetzungsziffer -> ivhb:ausnuetzungsziffer (N1)'],
  [/ivhb[:#]hoechstens(?![\w-])/, 'ivhb:hoechstens -> ivhb:grenzeOben (N2)'],
  [/ivhb[:#]mindestens(?![\w-])/, 'ivhb:mindestens -> ivhb:grenzeUnten (N2)'],
  [/example\.org\/ifc#/, 'https://example.org/ifc# -> ifcp: bzw. ivhba:hoeheWelt (N5)'],
  [/sia416[:#]Sanitaerraum(?![\w-])/, 'sia416:Sanitaerraum -> ivhb:Sanitaerraum (N9)'],
  [/ivhb[:#]ebene(?![\w-])/, 'ivhb:ebene -> ivhb:festgelegtIn (RN.7)'],
  [/ivhb[:#]Ebene(?:_Zone|_Kanton|_Plan)?(?![\w-])/, 'ivhb:Ebene_* -> ivhb:BauUndZonenordnung, KantonalesRecht, Sondernutzungsplan; ivhb:Ebene -> ivhb:Erlassart (RN.7)'],
  [/ivhb[:#]bedingung(?![\w-])/, 'ivhb:bedingung -> ivhb:auswahl oder ivhb:ausnahme (RN.8, ONT.3)'],
];

/** Alte Namensräume (U1) und alte Namen (P6), die der Text nennt (leer: passt). */
export function alteNamen(text: string): string[] {
  return [...alteNamensraeume(text), ...ALTE_NAMEN.filter(([re]) => re.test(text)).map(([, n]) => n)];
}
