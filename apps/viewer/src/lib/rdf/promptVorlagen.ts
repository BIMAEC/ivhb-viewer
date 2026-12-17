/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The one source of the Atlas prompts (D-023 point 8): the Markdown files in `experiments/prompts/` are authoritative; the script
 * `tools/prompts-erzeugen.mjs` writes `promptVorlagen.generated.ts` from them (id, part, SHA-256, length, text). This module
 * picks a template, fills the parcel placeholders and records what was sent (`PromptNachweis`) for the comparison export,
 * the basis for a later replay. The hash belongs to the template; the finished text gets a hash of its own.
 */

import { PROMPT_VORLAGEN, type PromptVorlage } from './promptVorlagen.generated';
import { parcelLine, parzellenBezeichnung, type PromptParcelInfo } from './baurechtPrompts';

export type { PromptVorlage };

/** The versions the viewer sends unless told otherwise. They keep the behaviour of the viewer before the change to one source; David decides on others. */
export const PROMPT_STANDARD = {
  /** Variante A, Teil 1 und 2. */
  A: 'P1-v021',
  /** Variante B, Teil 1 und 2. */
  B: 'P2-v015',
  /** Variante C, Stufe 2 (Messwahl, mit der Lesung der BZO). */
  C: 'P4-v012',
  /** Variante C, Stufe 1 (Lesung der BZO). */
  C1: 'P4S1-v001',
  /** Variante D: Teil 1 und 2 der freien Regeln mit dem Feld ivhb:messwahl (D-023 Punkt 12). */
  D: 'P2-v016',
} as const;

export function holeVorlage(id: string, teil: number | null = null): PromptVorlage {
  const v = PROMPT_VORLAGEN.find((x) => x.id === id && x.teil === teil);
  if (!v) throw new Error(`Prompt-Vorlage ${id}${teil === null ? '' : ` Teil ${teil}`} fehlt in promptVorlagen.generated.ts (node tools/prompts-erzeugen.mjs).`);
  return v;
}

/** Variante A: the template with the placeholders {ADRESSE}, {PARZELLENZEILEN}, {ADRESSART}, {SCHREIBVARIANTEN} filled (same rules as the runner). */
export function fuelleAVorlage(vorlage: string, adresse: string, parcel?: PromptParcelInfo): string {
  const keineAdresse = adresse.trim() === '' && parzellenBezeichnung(parcel) !== '';
  const ziel = keineAdresse ? parzellenBezeichnung(parcel) : adresse;
  const zeilen = parcelLine(parcel, adresse, keineAdresse).trim();
  let t = vorlage;
  // Without parcel data the placeholder line is left out (the blank line before and after stays one).
  t = zeilen === '' ? t.split('\n{PARZELLENZEILEN}\n').join('') :t.split('{PARZELLENZEILEN}').join(zeilen);
  t = t.split('{ADRESSART}').join(keineAdresse ? 'Parzelle (es gibt keine Adresse)' : 'Adresse');
  t = t.split('{SCHREIBVARIANTEN}').join(keineAdresse ? '' : 'Findest du die Adresse nicht, versuche Schreibvarianten. ');
  return t.split('{ADRESSE}').join(ziel);
}

// ---- SHA-256 (synchronous, so the export stays a pure function; checked against node:crypto in the test)
const K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

export function sha256Hex(text: string): string {
  const bytes = new TextEncoder().encode(text);
  const laenge = bytes.length;
  const gesamt = (((laenge + 9 + 63) >> 6) << 6);
  const daten = new Uint8Array(gesamt);
  daten.set(bytes);
  daten[laenge] = 0x80;
  const ansicht = new DataView(daten.buffer);
  ansicht.setUint32(gesamt - 8, Math.floor((laenge * 8) / 0x100000000), false);
  ansicht.setUint32(gesamt - 4, (laenge * 8) >>> 0, false);
  const h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const w = new Uint32Array(64);
  const rotr = (x: number, n: number): number => (x >>> n) | (x << (32 - n));
  for (let block = 0; block < gesamt; block += 64) {
    for (let i = 0; i < 16; i++) w[i] = ansicht.getUint32(block + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0; h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0; h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + hh) >>> 0;
  }
  return h.map((x) => x.toString(16).padStart(8, '0')).join('');
}

// ---- What was sent, for the export
export type PromptVariante = 'A' | 'B' | 'C' | 'D';

export interface PromptNachweis {
  /** What the query is: «Teil 1», «Teil 2», «Stufe 1», «Stufe 2». */
  abfrage: string;
  promptId: string;
  /** SHA-256 of the template (as in the Markdown file and the generated file). */
  vorlagenHash: string;
  /** SHA-256 of the finished text, as sent. */
  textHash: string;
  zeichen: number;
  /** The finished prompt text, as sent. */
  text: string;
}

export interface PromptNachweisSatz {
  variante: PromptVariante;
  /** Commit of the fork the viewer was built from («+dirty»: uncommitted changes); `unbekannt` outside a build. */
  forkCommit: string;
  gesendet: string;
  prompts: PromptNachweis[];
}

export function forkCommit(): string {
  return typeof __FORK_COMMIT__ === 'string' ? __FORK_COMMIT__ : 'unbekannt';
}

export function baueNachweis(abfrage: string, vorlage: PromptVorlage, text: string): PromptNachweis {
  return { abfrage, promptId: vorlage.id, vorlagenHash: vorlage.sha256, textHash: sha256Hex(text), zeichen: [...text].length, text };
}

const gemerkt = new Map<PromptVariante, PromptNachweisSatz>();

/** Remembers what was last sent for a variant (a new query of the variant replaces it). */
export function merkePrompts(variante: PromptVariante, prompts: PromptNachweis[], jetzt: Date = new Date()): void {
  gemerkt.set(variante, { variante, forkCommit: forkCommit(), gesendet: jetzt.toISOString(), prompts });
}

export function gemerktePrompts(variante: PromptVariante): PromptNachweisSatz | null {
  return gemerkt.get(variante) ?? null;
}

export function vergissPrompts(): void {
  gemerkt.clear();
}

/** The prompts A sends: the two parts, from the template of `id`. */
export function baueAPrompts(adresse: string, parcel: PromptParcelInfo | undefined, id: string = PROMPT_STANDARD.A): { texte: [string, string]; nachweise: PromptNachweis[] } {
  const vorlagen = [holeVorlage(id, 1), holeVorlage(id, 2)] as const;
  const texte = vorlagen.map((v) => fuelleAVorlage(v.text, adresse, parcel)) as [string, string];
  return { texte, nachweise: texte.map((t, i) => baueNachweis(`Teil ${i + 1}`, vorlagen[i], t)) };
}
