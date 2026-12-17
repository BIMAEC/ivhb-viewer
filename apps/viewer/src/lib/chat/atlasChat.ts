/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The Atlas chat of the viewer: free questions on the building law of a parcel, asked to the Baurechtsbot through the same
 * relay as «Baurecht prüfen» (`/api/atlas-ivhb` with `prompt`). The API keeps no conversation: each question goes out with
 * the parcel, a short instruction and the earlier questions and answers (newest kept, older dropped to fit the limit).
 * Every question is one Atlas query.
 */

export interface ChatNachricht {
  rolle: 'frage' | 'antwort';
  text: string;
  /** Under an answer: model and state of the knowledge base. */
  meta?: string;
}

/** The relay accepts 12 000 characters; the Atlas chat 10 000. Some room left. */
export const MAX_PROMPT_ZEICHEN = 9_000;

const ANWEISUNG = [
  'Du beantwortest Fragen zum Baurecht für die genannte Parzelle (Bau- und Zonenordnung der Gemeinde, PBG und ABV des Kantons Zürich, IVHB).',
  'Antworte auf Deutsch, kurz und verständlich, als normaler Text (kein JSON, kein Code).',
  'Nenne bei jedem Wert, woher er stammt: Erlass und Artikel/Paragraf (z. B. «Art. 12 BZO», «§ 49 PBG»).',
  'Wenn du etwas nicht sicher weisst, sag das.',
].join('\n');

/** The parcel as the relay wants it: an EGRID found in the text, else the text as address. */
export function parzelleAus(text: string): { egrid?: string; address: string } {
  const egrid = text.match(/\bCH\d{12}\b/)?.[0];
  if (egrid) return { egrid, address: '' };
  return { address: text.trim() };
}

/** The prompt for a new question: instruction, parcel, as much of the conversation as fits, then the question. */
export function baueChatPrompt(parzelle: string, verlauf: readonly ChatNachricht[], frage: string, max = MAX_PROMPT_ZEICHEN): string {
  const kopf = `${ANWEISUNG}\n\nParzelle: ${parzelle.trim()}`;
  const schluss = `\n\nNeue Frage:\n${frage.trim()}`;
  const platz = max - kopf.length - schluss.length - 40;
  const teile: string[] = [];
  let laenge = 0;
  for (let i = verlauf.length - 1; i >= 0; i--) {
    const n = verlauf[i];
    const zeile = `${n.rolle === 'frage' ? 'Frage' : 'Antwort'}: ${n.text.trim()}`;
    if (laenge + zeile.length + 2 > platz) break;
    teile.unshift(zeile);
    laenge += zeile.length + 2;
  }
  const bisher = teile.length > 0 ? `\n\nBisheriges Gespräch:\n${teile.join('\n\n')}` : '';
  const prompt = `${kopf}${bisher}${schluss}`;
  return prompt.length > max ? prompt.slice(0, max) : prompt;
}
