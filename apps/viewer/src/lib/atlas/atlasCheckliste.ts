/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * «Prüfen B (Atlas)»: Sollwerte einer Zone aus Atlas nach der Checkliste (AP.2: Checkliste v14, Form der Zonendatei wie der Skill zonenwert):
 *   - drei Anfragen je Parzelle: P2-v054 Teil 1, 2 und 3 (Vorlagen aus promptVorlagen.generated.ts), gefüllt mit rendernPlatzhalter des Kerns;
 *   - {NACHFRAGE} je Teil aus den Testfällen (pakete/baurecht/daten/checkliste-zonen-6.json, für alle Parzellen gleich);
 *   - Zusammenführung und Umwandler: zonendateiAusTeilen des Kerns mit der Checkliste (pakete/baurecht/daten/checkliste.json) und der
 *     Teile-Zuordnung pakete/baurecht/daten/checkliste-teile.json.
 * Die Dateien kommen aus dem Repo pruefung (Alias @pruefung/root), nicht als Kopie.
 */

import * as kern from '@pruefung/baurecht';
import checklisteText from '@pruefung/root/pakete/baurecht/daten/checkliste.json?raw';
import testfaelleText from '@pruefung/root/pakete/baurecht/daten/checkliste-zonen-6.json?raw';
import teileText from '@pruefung/root/pakete/baurecht/daten/checkliste-teile.json?raw';
import { holeVorlage, type PromptVorlage } from '@/lib/rdf/promptVorlagen';

/**
 * Die drei Teile: P2-v054 (ZV.12: P2-v052/1, P2-v052/2, P2-v050/3 mit vier Regeln mehr, davon das Zitat aus Tabellen als Markdown-Tabelle).
 * Seit ZV.10 (David 19.12.) fragen «Prüfen B» und der Zonen-Validator («Neue Zone erkunden», derselbe Vorlauf) beide damit; die älteren
 * Vorlagen (P2-v050, P2-v052, P2-v053) bleiben für alte Läufe in der Datei.
 */
export const B_TEILE = [
  { id: 'P2-v054', teil: 1 },
  { id: 'P2-v054', teil: 2 },
  { id: 'P2-v054', teil: 3 },
] as const;
export const B_SERIE = 'P2-v054';
export const B_CHECKLISTE = 'pakete/baurecht/daten/checkliste.json';
/** Version der Checkliste (Feld «version», erstes Wort), für die Quelle des Solls. */
export const B_CHECKLISTE_VERSION = String((JSON.parse(checklisteText) as { version?: string }).version ?? '').split(' ')[0];

const CHECKLISTE = JSON.parse(checklisteText) as { elemente: kern.ChecklistenElement[] };
const TEILE = JSON.parse(teileText) as Record<string, string[]>;

/** {NACHFRAGE} je Teil: Felder «nachfrage_teilN» der Testfälle; sie sind für alle Parzellen gleich (sonst Fehler beim Laden). */
export const NACHFRAGE: Readonly<Record<string, string>> = (() => {
  const parzellen = (JSON.parse(testfaelleText) as { parzellen: Array<Record<string, unknown>> }).parzellen;
  const aus: Record<string, string> = {};
  for (const { teil } of B_TEILE) {
    const werte = new Set(parzellen.map((p) => p[`nachfrage_teil${teil}`]));
    const [w] = werte;
    if (werte.size !== 1 || typeof w !== 'string' || !w) throw new Error(`Testfälle: nachfrage_teil${teil} nicht für alle Parzellen gleich`);
    aus[`nachfrage_teil${teil}`] = w;
  }
  return aus;
})();

/** Antwort lesbar (JSON mit punkte)? Aus dem Kern. */
export const leseCheckAntwort = kern.leseCheckAntwort;

/** Die Themen der Checkliste mit ihrer Überschrift, in der Reihenfolge der Datei (Feld «themen»). */
export const CHECK_THEMEN: ReadonlyArray<readonly [string, string]> = Object.entries((JSON.parse(checklisteText) as { themen?: Record<string, string> }).themen ?? {});
export function checklistenElemente(): readonly kern.ChecklistenElement[] { return CHECKLISTE.elemente; }

/** Die Parzelle wie ein Testfall (adresse, nummer, egrid, e, n, gemeinde, zone, bez). */
export interface BParzelle { adresse: string; nummer: string; egrid: string; e: number; n: number; gemeinde: string; zone: string; bez?: string }

export interface BPrompt { vorlage: PromptVorlage; text: string }

/** Die drei Prompts für eine Parzelle mit diesen Feldern. */
export function bPrompts(p: BParzelle): BPrompt[] {
  return B_TEILE.map(({ id, teil }) => {
    const vorlage = holeVorlage(id, teil);
    return { vorlage, text: kern.rendernPlatzhalter({ text: vorlage.text, teil: String(teil), datei: vorlage.datei }, { ...p, ...NACHFRAGE }) };
  });
}

/** Vergleichsform: Gross/klein, Umlaute (ä = ae) und Satzzeichen egal. */
export function vergleichsform(t: string): string {
  return t.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]/g, '');
}

/** Bezeichnung → Kennung, aus der Checkliste selbst: die erste «…» der Frage und die Kennung; mehrdeutige Bezeichnungen entfallen. */
const KENNUNG_AUS_NAME: ReadonlyMap<string, string> = (() => {
  const m = new Map<string, string | null>();
  const setze = (name: string, id: string) => {
    const k = vergleichsform(name);
    if (k === '') return;
    m.set(k, m.has(k) && m.get(k) !== id ? null : id);
  };
  for (const e of CHECKLISTE.elemente) {
    setze(e.id, e.id);
    const name = typeof e.frage === 'string' ? e.frage.match(/«([^»]+)»/)?.[1] : undefined;
    if (name) setze(name, e.id);
  }
  return new Map([...m].filter((x): x is [string, string] => x[1] !== null));
})();

/**
 * ATL.3b: nennt Atlas statt der Kennung eines Punkts seine Bezeichnung (z. B. «Fassadenhöhe»), wird sie auf die Kennung
 * abgebildet; nur bei exakter Übereinstimmung der Vergleichsform, nie nach Ähnlichkeit. Gibt den Text (ggf. neu geschrieben) und die Hinweise zurück.
 */
export function kennungenZuordnen(antwort: string): { text: string; hinweise: string[] } {
  let j: unknown;
  try { j = JSON.parse(antwort); } catch { return { text: antwort, hinweise: [] }; }
  const punkte = (j as { punkte?: unknown } | null)?.punkte;
  if (!Array.isArray(punkte)) return { text: antwort, hinweise: [] };
  const bekannt = new Set(CHECKLISTE.elemente.map((e) => e.id));
  const hinweise: string[] = [];
  for (const p of punkte as Array<{ punkt?: unknown }>) {
    if (typeof p?.punkt !== 'string' || bekannt.has(p.punkt)) continue;
    const id = KENNUNG_AUS_NAME.get(vergleichsform(p.punkt));
    if (!id) continue;
    hinweise.push(`Atlas nannte ‹${p.punkt}› statt ‹${id}›, zugeordnet`);
    p.punkt = id;
  }
  return hinweise.length ? { text: JSON.stringify(j), hinweise } : { text: antwort, hinweise: [] };
}

/** Eine Antwort je Teil (Rohtext von Atlas) → Zonendatei einer Zone und Wiederholung (Form wie der Skill zonenwert). */
export function bZonendatei(zone: { gemeinde: string; zone: string; testfall_id?: string }, antworten: ReadonlyArray<{ teil: number; run_id: string; antwort: string }>,
  wiederholung = 1): kern.ZonendateiAusTeilen {
  const zugeordnet: string[] = [];
  const laeufe = antworten.map((a) => {
    const t = B_TEILE.find((x) => x.teil === a.teil);
    if (!t) throw new Error(`Teil ${a.teil} gehört nicht zu ${B_SERIE}`);
    const z = kennungenZuordnen(a.antwort);
    zugeordnet.push(...z.hinweise);
    return { run_id: a.run_id, prompt_id: t.id, prompt_teil: String(a.teil), antwort: z.text };
  });
  const erg = kern.zonendateiAusTeilen(zone, wiederholung, laeufe, CHECKLISTE.elemente, TEILE);
  // Fehlertext von Atlas ({"punkte":[],"fehler":…}) als Hinweis «Atlas: …», kein Abbruch; die Punkte bleiben leer
  const atlasFehler = erg.fehlerantworten.map((f) => `Atlas (Teil ${f.prompt_teil ?? '?'}): ${f.fehler}`);
  const warnungen = [...erg.warnungen.filter((w) => !/Fehlerantwort/.test(w)), ...atlasFehler, ...zugeordnet];
  return { ...erg, warnungen };
}
