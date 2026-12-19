/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * ATL.11: Atlas hängt an jede Antwort seine Standardangaben: die Parzellentabelle («Thema | Festlegung / Mass») und einen Block
 * «:::links … :::». Beides gehört nicht zur Antwort und wird nur in der Anzeige weggelassen (der Prompt P5-v005 bittet schon
 * darum; das Protokoll behält die Antwort, wie sie kam). ATL.14: dazu Abschnitte «Weitere …» / «… aus dem Kontext» samt ihren Tabellen
 * (bis zur nächsten Überschrift) und Tabellen mit «Zone» als erster Kopfzelle (Tabellen anderer Zonen), ausser die Frage nennt eine Tabelle.
 * Lieber zu viel weggelassen als Tabellen einer anderen Zone oder Parzelle.
 */
/**
 * Eine Tabelle, die in einer einzigen Zeile steht («| a | b | | --- | --- | | 1 | 2 |»), wieder in Zeilen: Die Trennzeile («---») sagt, wie
 * viele Spalten es sind; zwischen zwei Zeilen steht je eine leere Zelle («| |»). Nur Zeilen, die mit «|» beginnen und eine Trennzeile enthalten.
 */
export function tabellenZeilen(text: string): string {
  return text.split('\n').map((zeile) => {
    if (!/\|\s*:?-{3,}:?\s*\|/.test(zeile)) return zeile;
    const k = zeile.indexOf('|');
    if (zeile.slice(0, k).trim()) return `${zeile.slice(0, k).trim()}\n${tabellenZeilen(zeile.slice(k))}`;   // Text vor der Tabelle in derselben Zeile
    const z = zeile.trim();
    if (!z.startsWith('|')) return zeile;
    const t = z.split('|').slice(1, z.endsWith('|') ? -1 : undefined).map((x) => x.trim());
    const n = t.filter((x) => /^:?-{3,}:?$/.test(x)).length;
    if (n < 1 || t.length <= n) return zeile;
    const reihen: string[] = [];
    for (let i = 0; i < t.length; i += n + 1) reihen.push(`| ${t.slice(i, i + n).join(' | ')} |`);
    return reihen.length > 2 ? reihen.join('\n') : zeile;
  }).join('\n');
}

export function bereinigeAntwort(rohtext: string, frage?: string): string {
  const text = tabellenZeilen(rohtext);
  const fragtTabelle = /tabelle|grundmass/i.test(frage ?? '');
  const ohneLinks = abschnitteOhneKontext(text)
    .replace(/^[ \t]*:::[ \t]*links\b[^\n]*\n[\s\S]*?^[ \t]*:::[ \t]*$/gim, '')
    .replace(/^[ \t]*:::[ \t]*links\b[\s\S]*$/im, '');   // noch nicht abgeschlossen (Antwort im Aufbau)
  const zeilen = ohneLinks.split('\n');
  const aus: string[] = [];
  for (let i = 0; i < zeilen.length;) {
    if (!/^\s*\|/.test(zeilen[i]!)) { aus.push(zeilen[i]!); i += 1; continue; }
    let j = i;
    while (j < zeilen.length && /^\s*\|/.test(zeilen[j]!)) j += 1;
    const kopf = zeilen[i]!;
    const weg = /\|\s*Thema\s*\|\s*Festlegung/i.test(kopf) || (!fragtTabelle && /^\s*\|\s*\**\s*Zone\s*\**\s*\|/i.test(kopf));
    if (!weg) aus.push(...zeilen.slice(i, j));
    i = j;
  }
  return aus.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

const UEBERSCHRIFT = /^[ \t]*#{1,6}\s/;
/** «### Weitere Grundmasstabellen aus dem Kontext» (auch fett statt #): die Zeile und alles bis zur nächsten Überschrift. */
const KONTEXT_TITEL = /^[ \t]*(#{1,6}\s*)?\**\s*(Weitere\b.*|.*\baus dem Kontext\b.*)$/i;

function abschnitteOhneKontext(text: string): string {
  const zeilen = text.split('\n');
  const aus: string[] = [];
  for (let i = 0; i < zeilen.length;) {
    const z = zeilen[i]!;
    // nur Überschriften und reine Fettzeilen gelten als Titel, nicht ein Satz, der mit «Weitere» beginnt
    const titel = KONTEXT_TITEL.test(z) && (UEBERSCHRIFT.test(z) || /^[ \t]*\*\*[^*]+\*\*:?[ \t]*$/.test(z));
    if (!titel) { aus.push(z); i += 1; continue; }
    i += 1;
    while (i < zeilen.length && !UEBERSCHRIFT.test(zeilen[i]!)) i += 1;
  }
  return aus.join('\n');
}
