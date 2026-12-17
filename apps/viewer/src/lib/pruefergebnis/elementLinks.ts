/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * HZU.1-Nachtrag (David 16.12.: «anstatt GUID einfach mit Link zum Bauteil»): die Namen der Bauteile eines Hinweises im Text
 * finden. Ohne Namen steht im Text «ohne Namen»; daraus wird «ohne Namen im Geschoss «Geschoss»» (IDS.5, David 17.12.: der Name in Klammern las sich wie der Raumname).
 * RN.1 (David 17.12.: «die Räume haben einen Namen, das ist ein Darstellungsfehler»): der Kern kennt den Namen nur bei Räumen mit
 * Fenster; fehlt er, kommt er aus dem Modell (`raumName`, LongName vor Name): «Raum «Attika Wohnen» im Geschoss «Attika»».
 */
export interface HinweisElement { id: string; name: string }
export interface TextTeil { text: string; id?: string }

/** Der Text in Stücken; ein Stück mit `id` ist der Link zu diesem Bauteil. Jedes Bauteil höchstens einmal; namenlose, die
 *  im Text nicht vorkommen, hängen hinten an. */
export function textTeile(text: string, elemente: readonly HinweisElement[], geschoss: (id: string) => string | undefined = () => undefined,
  raumName: (id: string) => string | undefined = () => undefined): TextTeil[] {
  const ohne = (id: string) => {
    const g = geschoss(id), n = raumName(id), wer = n ? `«${n}»` : 'ohne Namen';
    return g ? `${wer} im Geschoss «${g}»` : wer;
  };
  const treffer: Array<{ von: number; bis: number; text: string; id: string }> = [];
  const rest: TextTeil[] = [];
  // längere Namen zuerst, damit «Zimmer 2» nicht an «Zimmer» verloren geht
  for (const e of [...elemente].sort((a, b) => b.name.length - a.name.length)) {
    const such = e.name || 'ohne Namen';
    let i = text.indexOf(such);
    while (i >= 0 && treffer.some((t) => i < t.bis && i + such.length > t.von)) i = text.indexOf(such, i + 1);
    if (i >= 0) treffer.push({ von: i, bis: i + such.length, text: e.name || ohne(e.id), id: e.id });
    else if (!e.name) rest.push({ text: ' ' }, { text: `Raum ${ohne(e.id)}`, id: e.id });
  }
  const aus: TextTeil[] = [];
  let pos = 0;
  for (const t of treffer.sort((a, b) => a.von - b.von)) {
    if (t.von > pos) aus.push({ text: text.slice(pos, t.von) });
    aus.push({ text: t.text, id: t.id });
    pos = t.bis;
  }
  if (pos < text.length) aus.push({ text: text.slice(pos) });
  return [...aus, ...rest];
}
