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
import teileText from '@pruefung/root/pakete/baurecht/daten/checkliste-teile.json?raw';
import { checklistenElemente, leseCheckAntwort } from './atlasCheckliste';

const TEILE = JSON.parse(teileText) as Record<string, string[]>;

/** Anzahl Läufe, die der Mensch auslöst (David: «3 x abfragen»). */
export const LAEUFE = 3;

/** Eine Frage an Atlas: der Text der Antwort (JSON mit `punkte`, auch mit Text drumherum). Wirft bei Fehlern. `info` nur für Anzeige und Tests. */
export type AtlasAbfrage = (prompt: string, info: { lauf: number; teil: number }) => Promise<string>;

export interface LaufTeil { teil: number; antwort?: string; fehler?: string }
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
        const antwort = await abfrage(p.text, { lauf: l, teil: p.teil });
        const gelesen = leseCheckAntwort(antwort);
        lauf.teile.push({ teil: p.teil, antwort });
        if (!gelesen) { lauf.gelesen = false; lauf.grund = `Teil ${p.teil}: keine lesbare Antwort`; break; }
        if (!gelesen.punkte.length) { lauf.gelesen = false; lauf.grund = `Teil ${p.teil}: keine Punkte (${String(gelesen.fehler ?? '').slice(0, 100) || 'Fehlerantwort'})`; break; }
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

export type Klasse = 'einig' | 'mehrheit' | 'uneinig';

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
  /** je gelesenem Lauf */
  laeufe: LaufZelle[];
  klasse: Klasse;
  /** Anzahl Läufe mit dem häufigsten Wert, von wie vielen gelesenen Läufen */
  anzahl: number;
  von: number;
  /** der häufigste Wert; bei «uneinig» der erste unter den gleich häufigen */
  mehrheit: LaufZelle;
  fundstellen: string[];
}

interface Element { id: string; art?: string; thema?: string; typ?: string; einheit?: string; mass?: string; messweise?: string; frage?: string; vorlage?: string }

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

/** Die Antworten eines Laufs (Teile) → ein Eintrag je Punkt; nennen zwei Teile einen Punkt, gilt der Teil, dem er zugeteilt ist. */
function zellenJeLauf(lauf: Lauf, elemente: readonly Element[]): Map<string, LaufZelle> {
  const thema = new Map(elemente.map((e) => [e.id, e.thema]));
  const teilVon = (punkt: string) => Object.keys(TEILE).find((k) => TEILE[k].includes(punkt) || TEILE[k].includes(String(thema.get(punkt))));
  const aus = new Map<string, { teil: number; zelle: LaufZelle }>();
  for (const t of lauf.teile) {
    const a = t.antwort === undefined ? null : leseCheckAntwort(t.antwort);
    for (const p of a?.punkte ?? []) {
      const alt = aus.get(p.punkt);
      if (alt && teilVon(p.punkt) !== String(t.teil)) continue;
      aus.set(p.punkt, { teil: t.teil, zelle: zelleVon(p) });
    }
  }
  return new Map([...aus].map(([k, v]) => [k, v.zelle]));
}

/**
 * Je Punkt der Checkliste die Antworten der gelesenen Läufe und ihre Übereinstimmung: alle gleich = einig (n/n), mehr als die Hälfte
 * gleich = Mehrheit, sonst uneinig. «nicht geregelt» und «fehlt» zählen als eigene Werte. Zuerst die Zeilen, die nicht einig sind.
 */
export function vergleiche(laeufe: readonly Lauf[], elemente: readonly Element[] = checklistenElemente() as unknown as Element[]): Zeile[] {
  const gelesen = laeufe.filter((l) => l.gelesen).map((l) => zellenJeLauf(l, elemente));
  const von = gelesen.length;
  const zeilen = elemente.map((e): Zeile => {
    const zellen = gelesen.map((m) => m.get(e.id) ?? FEHLT);
    const zaehler = new Map<string, LaufZelle[]>();
    for (const z of zellen) zaehler.set(z.schluessel, [...(zaehler.get(z.schluessel) ?? []), z]);
    const gruppen = [...zaehler.values()].sort((a, b) => b.length - a.length);
    const spitze = gruppen[0] ?? [FEHLT];
    const anzahl = spitze.length;
    const klasse: Klasse = von === 0 || anzahl === von ? 'einig' : anzahl * 2 > von ? 'mehrheit' : 'uneinig';
    return {
      punkt: e.id, thema: e.thema, typ: e.typ, einheit: e.einheit, mass: e.mass, messweise: e.messweise, vorlage: e.vorlage, art: e.art, frage: e.frage,
      laeufe: zellen, klasse, anzahl, von, mehrheit: spitze[0],
      fundstellen: [...new Set(zellen.map((z) => z.fundstelle).filter((f): f is string => !!f))],
    };
  });
  const rang: Record<Klasse, number> = { uneinig: 0, mehrheit: 1, einig: 2 };
  return zeilen.map((z, i) => ({ z, i })).sort((a, b) => rang[a.z.klasse] - rang[b.z.klasse] || a.i - b.i).map((x) => x.z);
}

export interface Zaehlung { punkte: number; einig: number; mehrheit: number; uneinig: number; gelesen: number; laeufe: number }
export function zaehle(zeilen: readonly Zeile[], laeufe: readonly Lauf[]): Zaehlung {
  return {
    punkte: zeilen.length, einig: zeilen.filter((z) => z.klasse === 'einig').length, mehrheit: zeilen.filter((z) => z.klasse === 'mehrheit').length,
    uneinig: zeilen.filter((z) => z.klasse === 'uneinig').length, gelesen: laeufe.filter((l) => l.gelesen).length, laeufe: laeufe.length,
  };
}

// ------------------------------------------------------------------------------------------------ Bestätigen

export type Wahl = 'richtig' | 'anders' | 'nicht_geregelt';
export interface Bestaetigung { wahl: Wahl; /** bei «anders»: der Wert (Zahl, oder Wörter mit Komma) */ wert?: string; bemerkung?: string; fundstelle?: string }

/** «richtig» gibt es nur, wo die Läufe einen Wert mehrheitlich nennen. */
export const richtigMoeglich = (z: Zeile): boolean => z.klasse !== 'uneinig' && z.mehrheit.schluessel !== 'fehlt' && z.mehrheit.schluessel !== 'unklar';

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
    if (b.wahl === 'nicht_geregelt') return { punkt: z.punkt, mehrheit: { ergebnis: 'nicht_geregelt', wert: 'nicht_geregelt' } };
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
  const text = z.text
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
