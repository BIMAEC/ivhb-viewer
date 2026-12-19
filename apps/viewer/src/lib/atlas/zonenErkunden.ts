/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * UI.31 «Neue Zone erkunden» (Fahrplan Schritt 3, Plan pb1): für eine Zone ohne Zonendatei dreimal Atlas fragen (je Lauf die drei Teile
 * der Checkliste), je Punkt die Übereinstimmung der Läufe zeigen, einen Menschen je Punkt bestätigen lassen und mit «Freigeben» eine
 * Zonendatei mit Prüfstand «durchgesehen» erzeugen. Ohne Netz und ohne Viewer-Zustand: die Abfrage (`AtlasAbfrage`) kommt von aussen,
 * im Test aus gespeicherten Antworten. Gemessen wird hier nichts; die Werte sind die von Atlas, bestätigt von einem Menschen.
 */

import * as kern from '@pruefung/baurecht';
import type { Quelle } from './chatApi';
import teileText from '@pruefung/root/pakete/baurecht/daten/checkliste-teile.json?raw';
import { B_TEILE, checklistenElemente, leseCheckAntwort } from './atlasCheckliste';

const TEILE = JSON.parse(teileText) as Record<string, string[]>;

/** Anzahl Läufe, die der Mensch auslöst (David: «3 x abfragen»). */
export const LAEUFE = 3;

/** Eine Frage an Atlas: der Text der Antwort (JSON mit `punkte`, auch mit Text drumherum). Wirft bei Fehlern. `info` nur für Anzeige und Tests. */
export type AtlasAbfrage = (prompt: string, info: { lauf: number; teil: number }) => Promise<string | { text: string; quellen?: readonly Quelle[] }>;

export interface LaufTeil { teil: number; antwort?: string; fehler?: string; /** ATL.13: die Dokumente, die Atlas für diese Antwort benutzt hat */ quellen?: readonly Quelle[] }
export interface Lauf {
  lauf: number;
  teile: LaufTeil[];
  /** alle Teile lesbar und mit Punkten; nur solche Läufe zählen für die Übereinstimmung */
  gelesen: boolean;
  /** warum nicht gelesen */
  grund?: string;
}

const fehlerText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Die Läufe nacheinander (nie parallel; das Limit teilt sich das Konto). Ein Teil ohne lesbare Antwort oder mit Fehler macht den Lauf
 * zum fehlgeschlagenen, die übrigen Teile dieses Laufs werden dann nicht mehr gefragt, und er wird nicht wiederholt. `abbruch` stoppt
 * zwischen zwei Fragen.
 */
export async function frageLaeufe(
  prompts: ReadonlyArray<{ teil: number; text: string }>,
  abfrage: AtlasAbfrage,
  optionen: { laeufe?: number; stand?: (s: string) => void; abbruch?: AbortSignal } = {},
): Promise<Lauf[]> {
  const n = optionen.laeufe ?? LAEUFE;
  const aus: Lauf[] = [];
  for (let l = 1; l <= n; l++) {
    const lauf: Lauf = { lauf: l, teile: [], gelesen: true };
    for (const p of prompts) {
      if (optionen.abbruch?.aborted) throw new Error('Abgebrochen.');
      optionen.stand?.(`Lauf ${l} von ${n}, Teil ${p.teil} von ${prompts.length} …`);
      try {
        const roh = await abfrage(p.text, { lauf: l, teil: p.teil });
        const antwort = typeof roh === 'string' ? roh : roh.text;
        const quellen = typeof roh === 'string' ? undefined : roh.quellen;
        const gelesen = leseCheckAntwort(antwort);
        lauf.teile.push({ teil: p.teil, antwort, ...(quellen?.length ? { quellen } : {}) });
        if (!gelesen) { lauf.gelesen = false; lauf.grund = `Teil ${p.teil}: keine lesbare Antwort`; break; }
        if (!gelesen.punkte.length) { lauf.gelesen = false; lauf.grund = `Teil ${p.teil}: keine Punkte (${String(gelesen.fehler ?? '') || 'Fehlerantwort'})`; break; }
      } catch (e) {
        if (optionen.abbruch?.aborted) throw e;
        lauf.teile.push({ teil: p.teil, fehler: fehlerText(e) });
        lauf.gelesen = false;
        lauf.grund = `Teil ${p.teil}: ${fehlerText(e)}`;
        break;
      }
    }
    aus.push(lauf);
  }
  return aus;
}

// ------------------------------------------------------------------------------------------------ Übereinstimmung

/** «ohne» = kein Lauf hat den Teil des Punkts beantwortet (nichts gesagt, nichts abgeglichen): nie «einig». */
/** «unklar» = kein konkreter Wert (nur «?»), oder nur ein einziger Lauf nennt einen: bitte an der Quelle prüfen. */
export type Klasse = 'einig' | 'mehrheit' | 'uneinig' | 'ohne' | 'unklar';

/** Der Eintrag eines Laufs zu einem Punkt. `schluessel` ist die vergleichbare Form («fehlt» = der Punkt stand nicht in der Antwort). */
export interface LaufZelle {
  schluessel: string;
  ergebnis: string;
  /** wie angezeigt: «2», «n.g.», «–» */
  anzeige: string;
  wertRoh?: unknown;
  fundstelle?: string | null;
  zitat?: string;
}

export interface Zeile {
  punkt: string;
  thema?: string;
  typ?: string;
  einheit?: string;
  mass?: string;
  messweise?: string;
  vorlage?: string;
  art?: string;
  /** die Frage der Checkliste, für den Menschen */
  frage?: string;
  /** je Lauf (L1, L2, L3); «fehlt», wo der Lauf den Teil des Punkts nicht beantwortet hat */
  laeufe: LaufZelle[];
  klasse: Klasse;
  /** Läufe dieser Abfrage insgesamt (der Nenner), und der Teil der Checkliste, zu dem der Punkt gehört */
  gesamt: number;
  teil?: string;
  /** Anzahl Läufe mit dem häufigsten Wert, von wie vielen Läufen, die den Teil des Punkts beantwortet haben */
  anzahl: number;
  von: number;
  /** der häufigste Wert; bei «uneinig» der erste unter den gleich häufigen */
  mehrheit: LaufZelle;
  /** kein gezählter Lauf nennt Wert oder Zitat zum Punkt: vermutlich nicht geregelt (David 18.12.: «kein Zitat heisst, dass es das vermutlich nicht hat») */
  keinZitat?: boolean;
  fundstellen: string[];
}

interface Element { id: string; art?: string; thema?: string; typ?: string; einheit?: string; mass?: string; messweise?: string; frage?: string; vorlage?: string }

/** keine Werte: «?» (unklar), «–» (keine Antwort), «n.g.» (nicht geregelt) */
const KEIN_WERT = new Set(['fehlt', 'unklar', 'nicht_geregelt']);
const FEHLT: LaufZelle = { schluessel: 'fehlt', ergebnis: 'fehlt', anzeige: '–' };

function zelleVon(p: { ergebnis: string; wert?: unknown; fundstelle?: string | null; zitat?: unknown }): LaufZelle {
  const zitat = typeof p.zitat === 'string' && p.zitat.trim() ? p.zitat.trim() : undefined;
  const basis = { ergebnis: p.ergebnis, wertRoh: p.wert, fundstelle: p.fundstelle ?? null, ...(zitat ? { zitat } : {}) };
  if (p.ergebnis === 'wert') {
    const s = kern.normalisiereWert(p.wert);
    if (s === null) return { ...basis, schluessel: 'unklar', anzeige: '?' };
    return { ...basis, schluessel: s, anzeige: Array.isArray(p.wert) ? p.wert.join(', ') : String(p.wert) };
  }
  if (p.ergebnis === 'nicht_geregelt') return { ...basis, schluessel: 'nicht_geregelt', anzeige: 'n.g.' };
  if (p.ergebnis === 'ausdruecklich_nicht_begrenzt') return { ...basis, schluessel: 'ausdruecklich_nicht_begrenzt', anzeige: 'unbegrenzt' };
  return { ...basis, schluessel: 'unklar', anzeige: '?' };
}

/** Punktname wie in der Checkliste: Atlas schreibt manchmal die Bezeichnung («Fassadenhöhe») statt der Kennung («fassadenhoehe»). */
export const punktKennung = (p: unknown): string => String(p ?? '').trim().toLowerCase()
  .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[\s-]+/g, '_');

const teilDesPunkts = (punkt: string, thema: string | undefined) => Object.keys(TEILE).find((k) => TEILE[k].includes(punkt) || TEILE[k].includes(String(thema)));

/** Die Teile, zu denen der Lauf eine lesbare Antwort mit Punkten hat. */
function beantworteteTeile(lauf: Lauf): Set<string> {
  return new Set(lauf.teile.filter((t) => t.antwort !== undefined && leseCheckAntwort(t.antwort)?.punkte.length).map((t) => String(t.teil)));
}

/** Die Antworten eines Laufs (Teile) → ein Eintrag je Punkt; nennen zwei Teile einen Punkt, gilt der Teil, dem er zugeteilt ist. */
function zellenJeLauf(lauf: Lauf, elemente: readonly Element[]): Map<string, LaufZelle> {
  const thema = new Map(elemente.map((e) => [e.id, e.thema]));
  const teilVon = (punkt: string) => teilDesPunkts(punkt, thema.get(punkt));
  const aus = new Map<string, { teil: number; zelle: LaufZelle }>();
  for (const t of lauf.teile) {
    const a = t.antwort === undefined ? null : leseCheckAntwort(t.antwort);
    for (const p of a?.punkte ?? []) {
      const punkt = punktKennung(p.punkt);
      const alt = aus.get(punkt);
      if (alt && teilVon(punkt) !== String(t.teil)) continue;
      aus.set(punkt, { teil: t.teil, zelle: zelleVon(p) });
    }
  }
  return new Map([...aus].map(([k, v]) => [k, v.zelle]));
}

/**
 * Je Punkt der Checkliste die Antworten der Läufe, die den Teil des Punkts beantwortet haben, und ihre Übereinstimmung: alle gleich =
 * einig (n/n, mindestens 2), mehr als die Hälfte gleich = Mehrheit, sonst uneinig; kein Lauf hat etwas gesagt = ohne. «nicht geregelt» und «fehlt»
 * zählen als eigene Werte. Zuerst die Zeilen, die nicht einig sind.
 */
export function vergleiche(laeufe: readonly Lauf[], elemente: readonly Element[] = checklistenElemente() as unknown as Element[]): Zeile[] {
  const jeLauf = laeufe.map((l) => ({ zellen: zellenJeLauf(l, elemente), teile: beantworteteTeile(l), voll: l.gelesen }));
  // zu welchem Teil ein Punkt gehört: die Zuteilung (nur Ausnahmen), sonst der Teil, in dem ihn irgendein Lauf genannt hat
  const genanntIn = new Map(laeufe.flatMap((l) => l.teile.flatMap((t) => (t.antwort === undefined ? [] : leseCheckAntwort(t.antwort)?.punkte ?? []).map((p) => [punktKennung(p.punkt), String(t.teil)] as const))));
  const zeilen = elemente.map((e): Zeile => {
    const teilRoh = teilDesPunkts(e.id, e.thema) ?? genanntIn.get(e.id);
    const teil = teilRoh === undefined ? undefined : String(teilRoh);
    const zellen = jeLauf.map((l) => l.zellen.get(e.id) ?? FEHLT);
    const gezaehlt = zellen.filter((_, i) => jeLauf[i].voll || (teil !== undefined && jeLauf[i].teile.has(teil)) || jeLauf[i].zellen.has(e.id));
    const von = gezaehlt.length;
    // ZV.7 (David 18.12.): nur konkrete Werte zählen für die Übereinstimmung; «?», «–» und «n.g.» sind keine Werte
    const konkret = gezaehlt.filter((z) => !KEIN_WERT.has(z.schluessel));
    const zaehler = new Map<string, LaufZelle[]>();
    for (const z of konkret) zaehler.set(z.schluessel, [...(zaehler.get(z.schluessel) ?? []), z]);
    const gruppen = [...zaehler.values()].sort((a, b) => b.length - a.length);
    const hatUnklar = gezaehlt.some((z) => z.schluessel === 'unklar');
    const ng = gezaehlt.find((z) => z.schluessel === 'nicht_geregelt');
    let klasse: Klasse; let spitze: LaufZelle[]; let keinZitat = false;
    if (von === 0) { klasse = 'ohne'; spitze = [FEHLT]; }
    else if (!konkret.length) {
      if (hatUnklar || von < 2) { klasse = 'unklar'; const u = gezaehlt.filter((z) => z.schluessel === 'unklar'); spitze = u.length ? u : [ng ?? FEHLT]; }
      else { klasse = 'einig'; spitze = ng ? gezaehlt.filter((z) => z.schluessel === 'nicht_geregelt') : [FEHLT]; keinZitat = gezaehlt.some((z) => z.schluessel === 'fehlt'); }
    } else {
      spitze = gruppen[0]!;
      klasse = gruppen.length === 1 ? (spitze.length >= 2 ? 'einig' : 'unklar') : spitze.length * 2 > konkret.length ? 'mehrheit' : 'uneinig';   // ein einziger Lauf ist nie «einig»
    }
    const anzahl = keinZitat || (spitze[0] === FEHLT || spitze[0].schluessel === 'nicht_geregelt') ? von : spitze.length;
    return {
      punkt: e.id, thema: e.thema, typ: e.typ, einheit: e.einheit, mass: e.mass, messweise: e.messweise, vorlage: e.vorlage, art: e.art, frage: e.frage,
      laeufe: zellen, klasse, anzahl, von, gesamt: laeufe.length, teil, mehrheit: spitze[0], ...(keinZitat ? { keinZitat } : {}),
      fundstellen: [...new Set(zellen.map((z) => z.fundstelle).filter((f): f is string => !!f))],
    };
  });
  const rang: Record<Klasse, number> = { uneinig: 0, mehrheit: 1, unklar: 2, ohne: 3, einig: 4 };
  return zeilen.map((z, i) => ({ z, i })).sort((a, b) => rang[a.z.klasse] - rang[b.z.klasse] || a.i - b.i).map((x) => x.z);
}

/**
 * Der Zusatz, der Punkte mit gleichem Namen unterscheidet (Parameter derselben Vorlage): aus dem Wortlaut der Frage der Checkliste
 * («Schwelle: ab welcher Fassadenlänge», «Anteil: welcher Teil der Mehrlänge», «Höchstwert des Zuschlags»).
 */
const ZUSATZ: Readonly<Record<string, string>> = {
  grundabstand_herabsetzung: 'Änderung je weggelassenes Vollgeschoss',
  grundabstand_herabsetzung_grenze: 'Grenze der Änderung je weggelassenes Vollgeschoss',
  mehrlaenge_klein_schwelle: 'ab Fassadenlänge', mehrlaenge_klein_anteil: 'Anteil der Mehrlänge', mehrlaenge_klein_hoechst: 'Zuschlag höchstens', grundabstand_klein_hoechst: 'Grundabstand samt Zuschlag höchstens',
  mehrlaenge_gross_schwelle: 'ab Fassadenlänge', mehrlaenge_gross_anteil: 'Anteil der Mehrlänge', mehrlaenge_gross_hoechst: 'Zuschlag höchstens',
  hws_zweifel: 'wer im Zweifel entscheidet', laenge_kleinbauten: 'zählen Klein- und Anbauten mit', gewerbeanteil_bezug: 'Bezug des Anteils',
  zusammenrechnen_gebaeudelaenge: 'Gebäude zusammenrechnen unter Abstand', zusammenrechnen_mehrlaenge: 'Gebäude zusammenrechnen unter Abstand',
};
const OHNE_NAME: Readonly<Record<string, string>> = { hws_zweifel: 'Hauptwohnseite', laenge_kleinbauten: 'Gebäudelänge', gewerbeanteil_bezug: 'Gewerbeanteil', zusammenrechnen_gebaeudelaenge: 'Gebäudelänge', zusammenrechnen_mehrlaenge: 'Fassadenlänge für den Mehrlängenzuschlag' };

/**
 * ZV.13: was mit dem Punkt gemeint ist, wo Checkliste und Ontologie die Punkte nicht klar trennen: eine feste Ergänzung, nur Anzeige.
 * Sonst gilt die Frage der Checkliste (ohne Namen und Operator) und, wo es sie gibt, die Definition aus der Ontologie.
 */
const GEMEINT: Readonly<Record<string, string>> = {
  hws_seite: 'Auf welcher Gebäudeseite der grosse Grundabstand gilt. Gewählt wird das Merkmal, das die BZO nennt, z. B. Hauptwohnseite, besonnte oder längere Seite; «sonstige» nur, wenn keines passt.',
  dach_attika_geschosse: 'Höchstzahl der Dach- und Attikageschosse zusammen, wenn die BZO sie zusammen begrenzt.',
  dachgeschosse: 'Höchstzahl nur der Dachgeschosse. Zählt die BZO Dach- und Attikageschosse nur zusammen, steht hier «nicht geregelt».',
  attikageschosse: 'Höchstzahl nur der Attikageschosse. Zählt die BZO Dach- und Attikageschosse nur zusammen, steht hier «nicht geregelt».',
};
export const gemeint = (z: Pick<Zeile, 'frage' | 'punkt'>): string =>
  GEMEINT[z.punkt] ?? (z.frage ?? '').replace(/[«»]/g, '').replace(/, [≥≤=].*$/, '').trim();

/** ZV.15: bei Punkten mit Auswahl steht das erste «…» der Frage für ein Wort der Auswahl, nicht für den Namen: fester Name, nur Anzeige. */
const FESTER_NAME: Readonly<Record<string, string>> = {
  hws_seite: 'Seite des grossen Grundabstands (Hauptwohnseite)',
  dachaufbauten_nur_attika: 'Dachaufbauten: Anteil nur bei Attikageschossen',
};

/** ZV.15: ein kurzes Beispiel, wo das Wort allein nicht reicht; nur aus den Auswahlwörtern der Checkliste abgeleitet, keine Rechtswerte. */
const BEISPIEL: Readonly<Record<string, string>> = {
  hws_seite: 'Beispiel: Die BZO sagt «gegenüber der Hauptwohnseite» → hauptwohnseite; nennt sie die besonnte Seite → besonnte_seite; passt kein Wort → sonstige (nie zusätzlich).',
  hws_zweifel: 'Beispiel: Die BZO sagt, im Zweifel bestimme die Behörde die Seite → behoerde; sagt sie dazu nichts → keiner.',
  laenge_kleinbauten: 'Beispiel: Die BZO sagt, Klein- und Anbauten zählen bei der Gebäudelänge mit → zaehlen_mit; sagt sie, sie zählen nicht mit → zaehlen_nicht_mit.',
  gewerbeanteil_bezug: 'Beispiel: «… der gebauten Geschossfläche» → realisiert; «… der zulässigen Geschossfläche» → zulaessig.',
  dachaufbauten_nur_attika: 'Beispiel: «Bei Attikageschossen …» → ja; gilt der Anteil für Schrägdächer, Dachgeschosse oder ohne Einschränkung → nein.',
  zusammenrechnen_gebaeudelaenge: 'Beispiel: Die BZO sagt, Gebäude unter einem gegenseitigen Abstand von X m zählen für die Gebäudelänge als ein Gebäude → X.',
  zusammenrechnen_mehrlaenge: 'Beispiel: Die BZO sagt, Fassaden unter einem gegenseitigen Abstand von X m werden für den Mehrlängenzuschlag zusammengerechnet → X.',
  dach_attika_geschosse: 'Beispiel: «höchstens N Dach- oder Attikageschosse» zusammen → N; Dachgeschosse und Attikageschosse einzeln stehen dann auf «nicht geregelt».',
  dachgeschosse: 'Beispiel: «Dachgeschosse: höchstens N» → N; nennt die BZO nur die Summe aus Dach- und Attikageschossen → nicht geregelt.',
  attikageschosse: 'Beispiel: «Attikageschosse: höchstens N» → N; nennt die BZO nur die Summe aus Dach- und Attikageschossen → nicht geregelt.',
};
export const beispiel = (punkt: string): string | undefined => BEISPIEL[punkt];

/** Nur die lesbare Bezeichnung («Fassadenhöhe»), ohne Anführungszeichen, Synonyme, Mass und Bezugsobjekt; Punkte derselben Vorlage mit Zusatz («…: Anteil der Mehrlänge»). */
export const bezeichnung = (z: Pick<Zeile, 'frage' | 'punkt'>): string => {
  const name = FESTER_NAME[z.punkt] ?? (/«([^»]+)»/.exec(z.frage ?? '')?.[1]?.trim() || OHNE_NAME[z.punkt] || z.punkt);
  return ZUSATZ[z.punkt] ? `${name}: ${ZUSATZ[z.punkt]}` : name;
};

/** 0.33333 → «1/3» (Nenner bis 12, auf 4 Stellen genau); sonst die Zahl. */
export function bruchText(zahl: number): string {
  if (!Number.isFinite(zahl) || Number.isInteger(zahl) || zahl <= 0 || zahl >= 1) return String(zahl);
  for (let n = 2; n <= 12; n++) { const k = Math.round(zahl * n); if (k > 0 && Math.abs(k / n - zahl) < 1e-4) return `${k}/${n}`; }
  return String(zahl);
}

/** Zitate von Atlas: LaTeX-Brüche («$\frac{1}{3}$») als «1/3», ohne $-Zeichen. */
// ZV.12: Zeilenumbrüche bleiben (Zitat aus einer Tabelle als Markdown-Tabelle, P2-v054); Leerraum je Zeile zusammengefasst, leere Zeilen weg
export const zitatLesbar = (t: string): string => t.replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, '$1/$2').replace(/\$/g, '')
  .split(/\r?\n/).map((z) => z.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');

/** ZV.12: ist das Zitat eine Markdown-Tabelle (Zeile mit «|» und Trennzeile «| --- |»)? Dann ohne «» zeigen, sonst bricht die Tabelle. */
export const istTabelle = (t: string): boolean => {
  const z = t.split('\n');
  return z.length >= 2 && z.some((x) => /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?$/.test(x)) && z.some((x) => x.includes('|') && /[^|\s:-]/.test(x));
};

/** Die Zitate einer Zeile, einmal je Text (auch wenn ein Zitat im anderen enthalten ist). */
export function zitateEinmal(z: Pick<Zeile, 'laeufe'>): string[] {
  const alle = [...new Set(z.laeufe.map((x) => x.zitat).filter((x): x is string => !!x).map(zitatLesbar).filter(Boolean))];
  return alle.filter((t, i) => !alle.some((u, j) => j !== i && (u.length > t.length || (u.length === t.length && j < i)) && u.includes(t)));
}

/** Der vorgeschlagene Wert wie er in der Zeile steht. */
export function wertAnzeige(z: Zeile): string {
  if (z.klasse === 'ohne') return 'nicht gefunden';
  if (z.keinZitat) return 'nicht geregelt';
  if (z.klasse === 'uneinig') return [...new Set(z.laeufe.filter((x) => !KEIN_WERT.has(x.schluessel)).map((x) => x.anzeige))].join(' / ') || 'nicht gefunden';
  if (z.klasse === 'unklar') return KEIN_WERT.has(z.mehrheit.schluessel) ? 'unklar: bitte an der Quelle prüfen' : `${z.mehrheit.anzeige}${z.einheit && z.einheit !== 'Zahl' ? ` ${z.einheit}` : ''} (unsicher: nur ${z.anzahl} von ${z.gesamt} Läufen)`;
  const m = z.mehrheit;
  if (m.ergebnis === 'nicht_geregelt') return 'nicht geregelt';
  if (m.ergebnis === 'ausdruecklich_nicht_begrenzt') return 'nicht begrenzt';
  if (m.ergebnis === 'wert') {
    const n = typeof m.wertRoh === 'number' ? m.wertRoh : Number(m.wertRoh);
    if (z.punkt === 'grundabstand_herabsetzung' && Number.isFinite(n)) return n < 0 ? `kleiner um ${-n} m je weggelassenes Vollgeschoss` : `grösser um ${n} m je weggelassenes Vollgeschoss`;
    if (z.einheit === 'Anteil' && Number.isFinite(n)) return `${bruchText(n)} (Anteil)`;
    return `${m.anzeige}${z.einheit && z.einheit !== 'Zahl' ? ` ${z.einheit}` : ''}`;
  }
  return 'unklar: bitte an der Quelle prüfen';
}

/** Die Punkte nach Thema der Checkliste, in deren Reihenfolge; Punkte ohne bekanntes Thema am Schluss unter «Weitere Punkte». */
export function nachThema<T extends { thema?: string }>(zeilen: readonly T[], themen: ReadonlyArray<readonly [string, string]>): Array<{ thema: string; titel: string; zeilen: T[] }> {
  const aus = themen.map(([k, titel]) => ({ thema: k, titel, zeilen: zeilen.filter((z) => z.thema === k) })).filter((g) => g.zeilen.length);
  const rest = zeilen.filter((z) => !themen.some(([k]) => k === z.thema));
  return rest.length ? [...aus, { thema: '', titel: 'Weitere Punkte', zeilen: rest }] : aus;
}

/** Ein Dokument der Zone, wie viele Läufe es genannt haben (ATL.13). */
export interface QuellenZeile { titel: string; stelle: string[]; url?: string; laeufe: number; teile: number[]; auszug?: string }

/**
 * Die Dokumente, die Atlas in den Läufen benutzt hat, ohne Doppelte (gleiche Bezeichnung, Abschnitt, Seite und Adresse), die am
 * häufigsten genannten zuerst. Je Teil der Checkliste, nicht je Punkt: Atlas sagt nicht, welcher Punkt aus welcher Quelle stammt.
 */
export function sammleQuellen(laeufe: readonly Lauf[]): QuellenZeile[] {
  const m = new Map<string, QuellenZeile & { l: Set<number>; t: Set<number> }>();
  for (const l of laeufe) for (const t of l.teile) for (const q of t.quellen ?? []) {
    const titel = q.reference ?? q.law ?? q.url ?? 'Quelle';
    const stelle = [q.section ? `Abschnitt ${q.section}` : '', q.printed_page !== undefined ? `Seite ${q.printed_page}` : ''].filter(Boolean);
    const k = [titel, ...stelle, q.url ?? ''].join('|');
    const z = m.get(k) ?? { titel, stelle, ...(q.url ? { url: q.url } : {}), ...(q.excerpt ? { auszug: q.excerpt } : {}), laeufe: 0, teile: [], l: new Set<number>(), t: new Set<number>() };
    z.l.add(l.lauf); z.t.add(t.teil); m.set(k, z);
  }
  return [...m.values()].map(({ l, t, ...z }) => ({ ...z, laeufe: l.size, teile: [...t].sort((a, b) => a - b) })).sort((a, b) => b.laeufe - a.laeufe || a.titel.localeCompare(b.titel));
}

/** Das BZO-Dokument unter den Quellen von Atlas (mit Adresse), sonst keines. */
export const bzoQuelle = (quellen: readonly QuellenZeile[]): QuellenZeile | undefined => quellen.find((q) => q.url && /BZO|Bau- und Zonenordnung|Bauordnung/i.test(`${q.titel} ${q.auszug ?? ''}`));

/**
 * Die Quelle zu einer Fundstelle («Art. 29 Abs. 1 BZO»): eine, die denselben Artikel nennt (Bezeichnung, Abschnitt oder Auszug), sonst das
 * BZO-Dokument der Gemeinde (`genau: false`). Ohne Adresse in den Quellen: keine (kein geratener Link).
 */
export function quelleZuFundstelle(fundstellen: readonly string[], quellen: readonly QuellenZeile[]): { titel: string; url: string; genau: boolean } | undefined {
  for (const f of fundstellen) {
    const nr = /(?:Art\.|§)\s*(\d+[a-z]?)\b/i.exec(f)?.[1];
    const q = quellen.find((x) => x.url && (x.titel.includes(f) || (nr && new RegExp(`(?:Art\\.|§|Artikel)\\s*${nr}\\b`, 'i').test(`${x.titel} ${x.stelle.join(' ')} ${x.auszug ?? ''}`))));
    if (q) return { titel: q.titel, url: q.url!, genau: true };
  }
  const b = bzoQuelle(quellen);
  return b ? { titel: b.titel, url: b.url!, genau: false } : undefined;
}

export interface Zaehlung {
  punkte: number; einig: number; mehrheit: number; uneinig: number; ohne: number; unklar: number; gelesen: number; laeufe: number;
  /** von den einigen: mit Wert (auch «unbegrenzt»), «nicht geregelt», ohne Zitat (vermutlich nicht geregelt) bzw. unklar */
  einigWert: number; einigNichtGeregelt: number; einigKeinZitat: number; einigUnklar: number;
}
export function zaehle(zeilen: readonly Zeile[], laeufe: readonly Lauf[]): Zaehlung {
  const einig = zeilen.filter((z) => z.klasse === 'einig');
  return {
    punkte: zeilen.length, einig: einig.length, mehrheit: zeilen.filter((z) => z.klasse === 'mehrheit').length,
    uneinig: zeilen.filter((z) => z.klasse === 'uneinig').length, ohne: zeilen.filter((z) => z.klasse === 'ohne').length, unklar: zeilen.filter((z) => z.klasse === 'unklar').length,
    einigWert: einig.filter((z) => z.mehrheit.ergebnis === 'wert' || z.mehrheit.ergebnis === 'ausdruecklich_nicht_begrenzt').length,
    einigNichtGeregelt: einig.filter((z) => z.mehrheit.ergebnis === 'nicht_geregelt').length,
    einigKeinZitat: einig.filter((z) => z.keinZitat).length,
    einigUnklar: einig.filter((z) => !z.keinZitat && z.mehrheit.ergebnis !== 'wert' && z.mehrheit.ergebnis !== 'ausdruecklich_nicht_begrenzt' && z.mehrheit.ergebnis !== 'nicht_geregelt').length,
    gelesen: laeufe.filter((l) => l.gelesen).length, laeufe: laeufe.length,
  };
}

/** «Teil 3 in allen Läufen ohne Antwort · Teil 2 in einzelnen Läufen ohne Antwort»; leer, wenn jeder Lauf alle Teile beantwortet hat. */
export function fehlendeTeile(laeufe: readonly Lauf[]): string {
  const jeLauf = laeufe.map(beantworteteTeile);
  const ohne = B_TEILE.map(({ teil }) => String(teil)).map((t) => ({ t, n: jeLauf.filter((s) => !s.has(t)).length }));
  return [['allen', ohne.filter((o) => o.n > 0 && o.n === laeufe.length)], ['einzelnen', ohne.filter((o) => o.n > 0 && o.n < laeufe.length)]]
    .flatMap(([wo, liste]) => (liste.length ? [`Teil ${(liste as typeof ohne).map((o) => o.t).join('/')} in ${wo as string} Läufen ohne Antwort`] : []))
    .join(' · ');
}

/** Der Grund eines nicht gelesenen Laufs in voller Länge (aus der Antwort: früher gespeicherte Gründe sind nach 100 Zeichen abgeschnitten). */
export function grundVon(lauf: Lauf): string {
  const t = lauf.teile[lauf.teile.length - 1];
  const a = t?.antwort === undefined ? null : leseCheckAntwort(t.antwort);
  return a && !a.punkte.length && a.fehler ? `Teil ${t.teil}: ${String(a.fehler)}` : lauf.grund ?? '';
}

/** Sagt Atlas in einer Antwort, dass ihm die BZO nur teilweise vorliegt? */
export function bzoUnvollstaendig(laeufe: readonly Lauf[]): boolean {
  return laeufe.some((l) => l.teile.some((t) => t.antwort !== undefined
    && /auszugsweise|unvollständig|nur teilweise|nicht (aber )?(die )?vollständig/i.test(String(leseCheckAntwort(t.antwort)?.fehler ?? ''))));
}

// ------------------------------------------------------------------------------------------------ Bestätigen

export type Wahl = 'richtig' | 'anders' | 'nicht_geregelt';
export interface Bestaetigung { wahl: Wahl; /** bei «anders»: der Wert (Zahl, oder Wörter mit Komma) */ wert?: string; bemerkung?: string; fundstelle?: string }

/** «richtig» gibt es nur, wo die Läufe einen Wert mehrheitlich nennen. */
export const richtigMoeglich = (z: Zeile): boolean => z.klasse !== 'uneinig' && z.klasse !== 'ohne' && z.klasse !== 'unklar' && (!!z.keinZitat || (z.mehrheit.schluessel !== 'fehlt' && z.mehrheit.schluessel !== 'unklar'));

const ZAHL = /^\s*(-?\d+(?:[.,]\d+)?)\s*(?:m|m2|m²|m3|m³\/m²|%|anteil|zahl)?\s*$/i;

/** Der Wert, den der Mensch eingibt, in die Form des Punkts (Zahl oder Wörter); undefined, wenn er nicht passt. */
export function wertVonEingabe(typ: string | undefined, eingabe: string | undefined): number | string | string[] | undefined {
  const s = (eingabe ?? '').trim();
  if (!s) return undefined;
  if (typ === 'zahl') { const m = ZAHL.exec(s); return m ? Number(m[1].replace(',', '.')) : undefined; }
  const w = [...new Set(s.split(/[,;]+/).map((x) => x.trim()).filter(Boolean))];
  if (!w.length) return undefined;
  return typ === 'wahl' ? w[0] : w;
}

/** Ist die Antwort zu dieser Zeile vollständig und gültig? */
export function beantwortet(z: Zeile, b: Bestaetigung | undefined): boolean {
  if (!b) return false;
  if (b.wahl === 'richtig') return richtigMoeglich(z);
  if (b.wahl === 'anders') return wertVonEingabe(z.typ, b.wert) !== undefined;
  return b.wahl === 'nicht_geregelt';
}

export function zaehleBestaetigt(zeilen: readonly Zeile[], b: Readonly<Record<string, Bestaetigung>>): number {
  return zeilen.filter((z) => beantwortet(z, b[z.punkt])).length;
}

/** «Freigeben» ist aktiv, wenn jede Zeile beantwortet ist (und mindestens ein Lauf gelesen wurde). */
export function freigabeMoeglich(zeilen: readonly Zeile[], b: Readonly<Record<string, Bestaetigung>>): boolean {
  return zeilen.length > 0 && zeilen.every((z) => z.von > 0 && beantwortet(z, b[z.punkt]));
}

// ------------------------------------------------------------------------------------------------ Freigeben

export interface Freigabe {
  /** Dateiname wie die bestehenden: Gemeinde-Zone.ttl */
  name: string;
  /** die Zonendatei mit rd:pruefstand «durchgesehen» (oben die Zeile des Validators) */
  text: string;
  knoten: number;
  bericht: ReturnType<typeof kern.pruefeZonendatei>;
}

/** Prüft den Text einer Zonendatei wie cli/zone-pruefen.mjs (Ontologie und Parser kommen von aussen). */
export type ZonenPruefung = (text: string) => ReturnType<typeof kern.pruefeZonendatei>;

/**
 * Aus den Bestätigungen die Zonendatei: «richtig» der häufigste Wert, «anders» der eingegebene, «nicht geregelt» rd:nichtGeregelt.
 * Wirft, wenn eine Zeile unbeantwortet ist oder die Prüfung Fehler meldet (dann gibt es nichts zum Herunterladen).
 */
export function freigeben(
  zone: { gemeinde: string; zone: string },
  zeilen: readonly Zeile[],
  bestaetigungen: Readonly<Record<string, Bestaetigung>>,
  pruefung: ZonenPruefung,
  datum = new Date().toISOString().slice(0, 10),
): Freigabe {
  const offen = zeilen.filter((z) => !beantwortet(z, bestaetigungen[z.punkt]));
  if (offen.length) throw new Error(`Freigeben gesperrt: ${offen.length} Punkte nicht beantwortet`);
  const zellen: kern.Zelle[] = zeilen.map((z) => {
    const b = bestaetigungen[z.punkt];
    const fundstelle = b.fundstelle?.trim() || (z.fundstellen.length === 1 ? z.fundstellen[0] : z.mehrheit.fundstelle ?? null);
    if (b.wahl === 'nicht_geregelt' || (b.wahl === 'richtig' && z.keinZitat)) return { punkt: z.punkt, mehrheit: { ergebnis: 'nicht_geregelt', wert: 'nicht_geregelt' } };
    if (b.wahl === 'richtig') {
      const m = z.mehrheit;
      return { punkt: z.punkt, mehrheit: { ergebnis: m.ergebnis, wert: m.ergebnis === 'wert' ? m.schluessel : m.ergebnis, wertRoh: m.wertRoh, fundstelle, zitat: m.zitat } };
    }
    const roh = wertVonEingabe(z.typ, b.wert)!;
    return { punkt: z.punkt, mehrheit: { ergebnis: 'wert', wert: kern.normalisiereWert(roh), wertRoh: roh, fundstelle } };
  });
  const z = kern.zoneTtl({ gemeinde: zone.gemeinde, zone: zone.zone, testfall_id: 'Neue Zone erkunden' }, zellen, checklistenElemente());
  // Rechtsgrundlage und Wortlaut einer neuen Gemeinde stehen nicht in erlasse.ttl: jeder Wert trägt eine Begründung (der Validator verlangt Fundstelle mit Rechtsgrundlage oder Begründung)
  const begruendung = `ivhb:begruendung ${JSON.stringify(`BZO ${zone.gemeinde}, Zone ${zone.zone}: Wert von Atlas genannt und von einem Menschen gegen die BZO gelesen; Rechtsgrundlage in erlasse.ttl nicht eingetragen`)}@de ;`;
  // «richtig» ohne Zitat: im Ergebnis sichtbar als «aus Atlas, vermutlich nicht geregelt»
  const ohneZitat = new Set(zeilen.filter((x) => x.keinZitat && bestaetigungen[x.punkt]?.wahl === 'richtig').map((x) => x.punkt));
  const text = z.text
    .replace(/(rd:nichtGeregelt \[ rd:punkt "([^"]+)" ; rd:quelle )"[^"]*"/g, (a, kopf: string, punkt: string) => (ohneZitat.has(punkt) ? `${kopf}"aus Atlas, vermutlich nicht geregelt (in keinem Lauf ein Wert oder Zitat)"` : a))
    .replace(/;\n  rd:punkt /g, `;\n  ${begruendung}\n  rd:punkt `)
    .replace(/^# .*Entwurf, nicht gegen die BZO geprüft\.$/m, `# ${zone.gemeinde} ${zone.zone}: Werte aus ${LAEUFE} Läufen von Atlas, je Punkt von einem Menschen gegen die BZO gelesen und bestätigt (${datum}).`)
    .replace(/rd:pruefstand "entwurf"/g, 'rd:pruefstand "durchgesehen"');
  const bericht = pruefung(text);
  if (bericht.fehler.length) throw new Error(`Zonendatei hat ${bericht.fehler.length} Fehler: ${bericht.fehler.slice(0, 3).map((m) => `${m.knoten}: ${m.text}`).join('; ')}`);
  const f = kern.freigabeDateien(`${kern.nameTeil(zone.gemeinde)}-${kern.nameTeil(zone.zone)}`, text, bericht);
  return { name: f.zonendatei.name, text: f.zonendatei.text, knoten: z.knoten, bericht };
}

/** Die Antworten zum Herunterladen: Rohantworten aller Läufe, Vergleich und Bestätigungen (Beleg; Zahlen nur aus Rohdaten). */
export function antwortenJson(zone: { gemeinde: string; zone: string }, laeufe: readonly Lauf[], zeilen: readonly Zeile[], b: Readonly<Record<string, Bestaetigung>>, datum = new Date().toISOString()): string {
  return JSON.stringify({
    zone, datum, laeufe,
    zeilen: zeilen.map((z) => ({ punkt: z.punkt, klasse: z.klasse, anzahl: z.anzahl, von: z.von, werte: z.laeufe.map((x) => x.anzeige), bestaetigung: b[z.punkt] ?? null })),
  }, null, 2);
}
