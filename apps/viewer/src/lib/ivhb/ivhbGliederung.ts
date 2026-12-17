/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The result of the Baurecht check ordered like the IVHB (Anhang 1: Begriffe und Messweisen, chapters 1 to 8). Each point
 * carries its IVHB number, the verdict, the measured value against the limit and a «Kontrolle»: what the reader can look at
 * to check the measurement (a drawing in the panel, or the elements in the 3D view).
 *
 * ALT.1/D42: a pure function of the Prüfpaket of a kern run alone (`baueIvhbAusPaket`); the viewer's own check and with it
 * chapters 1 to 3 are gone. No viewer state. The panel is `components/viewer/IvhbRueckmeldung.tsx`.
 */

import type { Herkunft } from './grenzwertHerkunft';
import { massName } from './massNamen';
import { ohneNummern } from '../pruefergebnis/klartext';
import type { Urteil } from '@/lib/rdf/klartext';
import type { HoehenschemaDaten } from '@/lib/geo/hoehenSchemaSvg';
import type { GrenzabstandPlanDaten } from '@/lib/geo/grenzabstandPlanSvg';
import type { KernDarstellung, KernFlaeche, KernOrt, LinienPunkt } from '@/lib/baurecht-kern/darstellung';
import { ohneFundstelle, rechtsgrundlagenAus, type PaketRechtsgrundlage } from '@/lib/pruefergebnis/pruefergebnis';

/** Elements of the model to show in 3D, by IFC GlobalId. */
export interface Bauteilziel {
  guid: string;
  typ: 'IfcBuildingStorey' | 'IfcSpace' | 'IfcBuilding';
  label: string;
  urteil?: Urteil;
}

export type Kontrolle =
  | { art: 'hoehenschema'; daten: HoehenschemaDaten }
  | { art: 'lageplan'; plan: GrenzabstandPlanDaten; titel?: string }
  | { art: 'geschossschnitt'; geschosse: Array<{ name: string; boden: number; art: string; zaehlt: boolean }>; bezug: 'terrain' | 'modell' }
  | { art: 'raumhoehen'; mindest: number; raeume: Array<{ name: string; hoeheM: number; ok: boolean }> }
  | { art: 'grundriss'; laenge: number; breite: number; laengeSoll?: number; breiteSoll?: number }
  | { art: 'ziffer'; name: string; ist: number; soll?: number; einheit: string; erklaerung: string }
  | { art: 'abstand'; ist: number; soll: number; nachbar: string };

export type MasslinieArt = 'laenge' | 'breite' | 'gesamthoehe' | 'fassadenhoehe' | 'giebelhoehe' | 'lichteHoehe' | 'grenzabstand' | 'ausnuetzung' | 'vollgeschosse'
  // DAR.1: lines of any other Mass, areas, elements, Seiten, and rooms by their share of Gewerbe
  | 'messlinie' | 'flaeche' | 'bauteil' | 'seite' | 'raeume';

/** A line of the kern with the Urteil it belongs to: value, limit and whether it is kept (LV95; heights LN02). */
/** KOR.4: Zahl mit zwei Stellen und Komma */
const zahl2 = (v: number) => v.toFixed(2).replace('.', ',');
export interface PunktMesslinie { /** David 17.12.: Fassadenhöhe bis Oberkante Brüstung: der Kern liefert Wert und Seite, keine Linie */ bisBruestung?: true; /** David 16.12.: nur beim Klick auf die Zeile zeichnen, nicht in der Übersicht */ nurListe?: true; /** David 16.12.: eigene Beschriftung der Zeile im Panel (Kleinbauten) */ zeile?: string; /** UI.4: die Linie der Ecke (grenzAbstandEcke), nicht einer Seite */ ecke?: true; /** KOR.4: Zusammensetzung der Grenze, z. B. «4,00 + 3,50» */ zusammen?: string; fokus: string; von: LinienPunkt; nach: LinienPunkt; laenge: number; soll?: number; /** KOR.4: max oder min vor dem Grenzwert */ op?: 'max' | 'min'; ok: boolean; text?: string; /** DAR.8: no Urteil (grey), e.g. «nicht geregelt» */ zustand?: string; /** UI.26: die lotrechte Messung der Seite (Grenzabstand), für den Fall, dass die Linie des Urteils mit der einer anderen zusammenfällt */ lotrecht?: { von: LinienPunkt; nach: LinienPunkt; laenge: number } }

export interface IvhbPunkt {
  /** abl:vorsprungBegruendung des Kerns, grau unter den Hinweisen */
  vorsprungGrau?: string[];
  /** KOR.4 (David 12.12.): bei 6.3 der Kniestock mit seiner Messlinie aus dem Kern (eigene 3D-Ansicht) */
  kniestock?: IvhbPunkt;
  /** ATT.1: die Messlinie des Rücksprungs je Attikageschoss, als eigene Ansicht an 6.3 */
  ruecksprung?: IvhbPunkt;
  /** UGV.1: Sätze des Kerns unter der Zeile (Einstufung als Untergeschoss). */
  begruendung?: string[];
  /** KOR.4 (David 11.12.): die Hinweise des Prüfpakets zu dieser Prüfung, ohne Kennungen, mit dem Ort davor. */
  hinweise?: Array<{ text: string; /** die Elemente, die der Hinweis nennt (GUIDs, nicht angezeigt) */ guids: string[]; elemente?: { id: string; name: string }[]; /** KOR.4: die Seite (z. B. 1:seite:4) */ seite?: string }>;
  /** IVHB number, e.g. «5.2». */
  nr: string;
  titel: string;
  urteil: Urteil;
  /** Measured value with unit, ready to show. */
  ist?: string;
  /** Limit with unit, ready to show. */
  soll?: string;
  /** One or two sentences: how it was measured, what to note. */
  text?: string;
  kontrolle?: Kontrolle;
  /** Elements to show in 3D for this point. */
  ziele?: Bauteilziel[];
  /**
   * Draw a dimension line in the 3D view: the long side (Länge) or the short side (Breite) of the footprint rectangle, or a
   * height (Gesamthöhe, Fassadenhöhe trauf- or giebelseitig, lichte Höhe of one room).
   */
  masslinie?: MasslinieArt;
  /** Why the 3D line of this point cannot be drawn (e.g. the Prüfpaket has no line): the button stays, greyed, with this text. */
  masslinieFehlt?: string;
  /** The lines of the kern that are not drawn because their length is not the Istwert, with the values (some of the others are drawn). */
  masslinieVerworfen?: string;
  /** The lines the kern measured the Urteile of this point on (4.1, 4.2, 5.1, 5.2, 7.1), from the Prüfpaket. */
  messlinien?: PunktMesslinie[];
  /** DAR.1: the areas of the kern (Ziffern), the elements measured on, and the Seiten of the Urteile without a line (only the place). */
  flaechen?: Array<KernFlaeche & { ok: boolean }>;
  /** KOR.4: je Seite mit Dachaufbauten: Wände (GUIDs), Breite, Anteil, Grenze; im 3D die Wände gefärbt und die Breite an der Traufe */
  /** KOR.4: Zwischenfeld, wird an den Text gehängt */
  textDazu?: string;
  dachaufbauten?: Array<{ fokus: string; guids: string[]; breite?: number; laenge?: number; seite?: [LinienPunkt, LinienPunkt]; anteil: number; grenze?: number; op?: 'max' | 'min'; ok: boolean }>;
  bauteile?: Array<{ guid: string; ok: boolean; zustand?: string }>;
  /** DAR.7: `zustand`: a Seite without Urteil (e.g. «nicht anwendbar»), drawn grey with the Zustand as its label. */
  orte?: Array<KernOrt & { ok: boolean; text: string; zustand?: string }>;
  /** KOR.4 (David 11.12.): Grenzabstand: die Hauptwohnseite (grosser Abstand, z. B. «1:seite:4») und, ohne Urteil dort, warum */
  grenzAbstandGross?: { seite?: string; text?: string };
  /**
   * DAR.7: the point has no Urteil, only Zustände or R3 of the Prüfpaket (this text, e.g. «nicht geregelt»): its 3D view is
   * grey and says the Zustand; no Istwert is shown.
   */
  zustand?: string;
  /** The measured value of a height in metres (the vertical line is drawn this long, as the check measured it). */
  masslinieWert?: number;
  /** GlobalId of the room that decides the lichte Höhe (5.4): the view starts in it. */
  masslinieRaum?: string;
  /** Ausnützungsziffer (8.2): the storeys (order and names) for the 3D view of the counted rooms. */
  azGeschosse?: Array<{ guid: string; name: string; art: string }>;
  /** Where the limit comes from (level, article, source) with links to the documents. */
  herkunft?: Herkunft;
  /** UI.1: why some Fassaden of this point have no measured line (shown with the 3D view). */
  ohneLinie?: string;
  /** UI.2: the Fundstellen of the limits of this point's Urteile, each once, as the Prüfpaket has them (ivhb:fundstelle). */
  fundstellen?: string[];
  /** REC.1: the Rechtsgrundlagen of these limits (Stelle with label and link, or reason), each once in the order of the Urteile. */
  rechtsgrundlagen?: PaketRechtsgrundlage[];
  /** Geschosszahlen (6.1 to 6.3 and the others): the storeys with their kind, whether they count, the reason and their height (to sort them). */
  /** S2 (David 16.12.): je Geschoss eine Zeile im Panel (Name, Art, Begründung des Kerns), von oben nach unten */
  geschossZeilen?: Array<{ guid: string; name: string; art: string; grund?: string }>;
  vgGeschosse?: Array<{ guid: string; name: string; art: string; zaehlt: boolean; grund: string; hoehe: number; /** KOR.4 (David 11.12.): Geschoss dieser Art, das ohne anrechenbaren Raum nicht mitzählt */ nichtAnrechenbar?: true }>;
  /** All rooms with a measured lichte Höhe (5.4), the deciding one first: each gets its own line. */
  masslinieRaeume?: Array<{ guid: string; name: string; hoeheM: number; ok: boolean; zustand?: string; zusatz?: string }>;
}

export interface IvhbKapitel {
  nr: string;
  titel: string;
  punkte: IvhbPunkt[];
  /** Worst verdict of the points that have one (violated > knapp > ok > offen). */
  urteil: Urteil;
}

/** `Bauteilziel.guid` meaning «every element of that type». */
export const ALLE = '*';

const RANG: Record<Urteil, number> = { verletzt: 3, knapp: 2, ok: 1, offen: 0 };

export function schlechtestes(urteile: readonly Urteil[]): Urteil {
  return urteile.reduce<Urteil>((a, b) => (RANG[b] > RANG[a] ? b : a), 'offen');
}

/** Verdict of a measure: a missing limit or verdict is «offen». */
export function urteilVon(conforming: boolean | undefined, knapp?: boolean): Urteil {
  if (knapp) return 'knapp';
  if (conforming === undefined) return 'offen';
  return conforming ? 'ok' : 'verletzt';
}

const zahl = (v: number, stellen = 2): string => v.toFixed(stellen).replace('.', ',');
const mass = (v: number | undefined, einheit: string, stellen = 2): string | undefined =>
  v === undefined || !Number.isFinite(v) ? undefined : `${zahl(v, stellen)} ${einheit}`.trim();

/** The Ausnützungsziffer of the Prüfpaket (the kern leads, TS.V10): what the feedback shows at 8.1 and 8.2. */
export interface PruefpaketAz {
  ist: number;
  grenze?: number;
  verletzt: boolean;
  /** DAR.9: the Geschossfläche R1n2 divides (ivhb:anrechenbareGeschossflaeche of the rule graph of the run), m²; not summed here */
  flaecheM2?: number;
  /** ivhb:anrechenbareGrundstuecksflaeche, m² */
  grundstueckM2?: number;
}

/**
 * The Ausnützungsziffer from the Urteile of a Prüfpaket, `undefined` without one; with several limits the worst verdict.
 * `darstellung` (the values of the rule graph, `lib/baurecht-kern/darstellung.ts`) adds the areas the quotient is made of.
 */
export function azAusPruefpaket(
  urteile: ReadonlyArray<{ mass?: unknown; ist?: unknown; grenze?: unknown; verletzt?: unknown }> | undefined,
  darstellung?: { grundstueckM2?: number; azFlaecheM2?: number },
): PruefpaketAz | undefined {
  const az = (urteile ?? []).filter((u) => u.mass === 'ausnuetzungsziffer' && Number.isFinite(Number(u.ist)));
  if (az.length === 0) return undefined;
  const u = az.find((x) => x.verletzt === true) ?? az[0];
  return {
    ist: Number(u.ist),
    grenze: Number.isFinite(Number(u.grenze)) ? Number(u.grenze) : undefined,
    verletzt: u.verletzt === true,
    ...(darstellung?.azFlaecheM2 !== undefined ? { flaecheM2: darstellung.azFlaecheM2 } : {}),
    ...(darstellung?.grundstueckM2 !== undefined ? { grundstueckM2: darstellung.grundstueckM2 } : {}),
  };
}

/** One Urteil of the Prüfpaket, as the feedback reads it (TS.V10b). */
export interface PaketUrteil {
  mass: string;
  fokus: string;
  ist: number;
  grenze?: number;
  /** TF.3: Richtung dieser Grenze aus dem Urteil des Kerns; eine Grösse kann min und max haben. */
  operator?: 'min' | 'max';
  verletzt: boolean;
  /** UI.2: ivhb:fundstelle of the limit the Urteil stands on, as the Prüfpaket has it. */
  fundstelle?: string;
  /** REC.1: Urteil.rechtsgrundlage of the Prüfpaket (only well-formed entries). */
  rechtsgrundlage?: PaketRechtsgrundlage[];
}

/**
 * What the feedback takes from a kern run (TS.V10b): the Urteile of the Prüfpaket and the values of its graphs
 * (`lib/baurecht-kern/darstellung.ts`). With it, chapters 4 to 8 show only these; what is not in them is «nicht im Prüfpaket».
 */
export interface PaketWerte {
  urteile: PaketUrteil[];
  darstellung?: KernDarstellung;
  /** DAR.7: the Zustände and the R3 of the Prüfpaket that are shown (grey, no Urteil); see `ohneUrteilAus`. */
  ohneUrteil?: PaketOhneUrteil[];
}

/** DAR.7: a Mass at a fokus without Urteil, as the Prüfpaket says it: its Zustand, or an R3 (not prüfbar), as text. */
export interface PaketOhneUrteil { mass: string; fokus: string; zustand: string; grund?: string }

/** DAR.7: the texts of the Zustände of the Prüfpaket (as `lib/pruefergebnis`). */
const ZUSTAND_TEXT: Record<string, string> = { nichtGeregelt: 'nicht geregelt', nichtAnwendbar: 'nicht anwendbar', keineLinie: 'keine Linie vorhanden' };
/** DAR.7: R3 carry no Mass; the one shown is found by the start of its reason (as DAR.2 abdeckung.cjs). */
const R3_MASS: ReadonlyArray<[RegExp, string]> = [
  [/^Zahl der anrechenbaren Untergeschosse/, 'untergeschossZahl'],
  // DAR.8: at the building; shown on its Seiten (ivhb:seiteVon)
  [/^Hauptwohnseite:/, 'grenzAbstand'],
  [/^Kleinbaute:/, 'gebaeudeAbstandKleinbaute'],
];
export const R3_TEXT = 'nicht prüfbar';

/** DAR.7: the Zustände and the R3 of a Prüfpaket, with the Mass they are about; R3 without a known Mass are left out. */
export function ohneUrteilAus(
  zustaende: ReadonlyArray<{ mass?: unknown; fokus?: unknown; zustand?: unknown; grund?: unknown }> | undefined,
  r3: ReadonlyArray<{ mass?: unknown; fokus?: unknown; grund?: unknown }> | undefined,
): PaketOhneUrteil[] {
  const grundVon = (g: unknown) => (typeof g === 'string' && g.trim() ? { grund: g.trim() } : {});
  return [
    ...(zustaende ?? []).flatMap((z) => (typeof z.mass === 'string' && typeof z.zustand === 'string' && ZUSTAND_TEXT[z.zustand]
      ? [{ mass: z.mass, fokus: String(z.fokus ?? ''), zustand: ZUSTAND_TEXT[z.zustand], ...grundVon(z.grund) }] : [])),
    ...(r3 ?? []).flatMap((r) => {
      const grund = typeof r.grund === 'string' ? r.grund : '';
      const mass = typeof r.mass === 'string' ? r.mass : R3_MASS.find(([re]) => re.test(grund))?.[1];
      return mass ? [{ mass, fokus: String(r.fokus ?? ''), zustand: R3_TEXT, ...grundVon(grund) }] : [];
    }),
  ];
}

/** The Urteile of a Prüfpaket with a numeric `ist`, for `baueIvhbGliederung`; DAR.7: with its Zustände and R3 (`ohneUrteilAus`). */
export function paketWerteAus(
  urteile: ReadonlyArray<{ mass?: unknown; fokus?: unknown; ist?: unknown; grenze?: unknown; operator?: unknown; verletzt?: unknown; fundstelle?: unknown; rechtsgrundlage?: unknown }> | undefined,
  darstellung?: KernDarstellung,
  ohne?: { zustaende?: Parameters<typeof ohneUrteilAus>[0]; r3?: Parameters<typeof ohneUrteilAus>[1] },
): PaketWerte {
  const ohneUrteil = ohne ? ohneUrteilAus(ohne.zustaende, ohne.r3) : [];
  return {
    ...(ohneUrteil.length > 0 ? { ohneUrteil } : {}),
    urteile: (urteile ?? [])
      .filter((u) => typeof u.mass === 'string' && Number.isFinite(Number(u.ist)))
      .map((u) => ({
        mass: String(u.mass),
        fokus: String(u.fokus ?? ''),
        ist: Number(u.ist),
        ...(Number.isFinite(Number(u.grenze)) && u.grenze !== undefined && u.grenze !== null ? { grenze: Number(u.grenze) } : {}),
        ...(u.operator === 'min' || u.operator === 'max' ? { operator: u.operator } : {}),
        verletzt: u.verletzt === true,
        ...(typeof u.fundstelle === 'string' && u.fundstelle.trim() ? { fundstelle: u.fundstelle.trim() } : {}),
        ...((r) => (r.length ? { rechtsgrundlage: r } : {}))(rechtsgrundlagenAus(u.rechtsgrundlage)),
      })),
    ...(darstellung ? { darstellung } : {}),
  };
}

/** Text for a value the Prüfpaket does not have. */
export const NICHT_IM_PAKET = 'nicht im Prüfpaket';

const seiteVon = (fokus: string): number | undefined => {
  const m = /seite:(\d+)$/.exec(fokus);
  return m ? Number(m[1]) : undefined;
};

/** The deciding Urteil: a violated one first, then the one nearest to its limit (`obergrenze`: the limit is a maximum). */
function massgebend(us: readonly PaketUrteil[], obergrenze: boolean): PaketUrteil | undefined {
  const marge = (u: PaketUrteil) => (u.grenze === undefined ? Infinity : (u.operator ? u.operator === 'max' : obergrenze) ? u.grenze - u.ist : u.ist - u.grenze);
  return [...us].sort((a, b) => Number(b.verletzt) - Number(a.verletzt) || marge(a) - marge(b))[0];
}

/** UI.2: the Fundstellen of the Urteile, each once in the order of the Urteile (none: no field). Nothing is added or guessed. */
export const fundstellenVon = (us: readonly PaketUrteil[]): { fundstellen?: string[]; rechtsgrundlagen?: PaketRechtsgrundlage[] } => {
  const f = [...new Set(us.flatMap((u) => (u.fundstelle ? [u.fundstelle] : [])))];
  // REC.1: each Stelle (by IRI) and each reason (by text) once, in the order of the Urteile
  const gesehen = new Set<string>();
  // a reason equal to one of the Fundstellen shown above it is not repeated (ohneFundstelle)
  const rg = ohneFundstelle(us.flatMap((u) => u.rechtsgrundlage ?? []), f).filter((r) => {
    const k = r.art === 'stelle' ? 's:' + r.stelle : 'b:' + r.text;
    return !gesehen.has(k) && !!gesehen.add(k);
  });
  return { ...(f.length > 0 ? { fundstellen: f } : {}), ...(rg.length > 0 ? { rechtsgrundlagen: rg } : {}) };
};

const urteilAus = (us: readonly PaketUrteil[]): Urteil => (us.length === 0 ? 'offen' : us.some((u) => u.verletzt) ? 'verletzt' : 'ok');

/** The limits of several Urteile, each once, small to large. */
/** KOR.4 (David 11.12.): «min» oder «max» vor jedem Grenzwert, nie «verlangt» oder «erlaubt»; aus ivhb:operator des Kerns. */
let OPS: Readonly<Record<string, string>> | undefined;
/** TF.3: die Richtung des Urteils; ohne sie die der Prüfgrösse. */
const opDes = (u: Pick<PaketUrteil, 'mass' | 'operator'>): 'min' | 'max' | undefined => {
  const o = u.operator ?? OPS?.[u.mass];
  return o === 'min' || o === 'max' ? o : undefined;
};
const opVor = (u: Pick<PaketUrteil, 'mass' | 'operator'> | undefined) => { const o = u ? opDes(u) : undefined; return o ? `${o} ` : ''; };
const grenzenText = (us: readonly PaketUrteil[], einheit: string, stellen = 2): string | undefined => {
  const jeOp = new Map<string, number[]>();
  for (const u of us) {
    if (u.grenze === undefined) continue;
    const g = jeOp.get(opVor(u)) ?? (jeOp.set(opVor(u), []), jeOp.get(opVor(u))!);
    if (!g.includes(u.grenze)) g.push(u.grenze);
  }
  return jeOp.size === 0 ? undefined : [...jeOp].sort(([a], [b]) => b.localeCompare(a)).map(([o, g]) => `${o}${g.sort((a, b) => a - b).map((x) => mass(x, einheit, stellen)).join(' / ')}`).join(', ');
};
/** TF.3: zwei Grenzen einer Grösse (Ziffer mit Höchstmass und Mindestdichte): je Grenze eine Zeile mit Fundstelle. */
const zweiGrenzen = (us: readonly PaketUrteil[], einheit: string): string[] | undefined => {
  if (new Set(us.filter((u) => u.grenze !== undefined).map((u) => `${opVor(u)}${u.grenze}`)).size < 2) return undefined;
  return [...new Set(us.filter((u) => u.grenze !== undefined).map((u) => {
    const dazu = [opDes(u) === 'min' ? 'Mindestdichte' : '', u.fundstelle ?? ''].filter(Boolean).join(', ');
    return `${opVor(u)}${mass(u.grenze!, einheit)}${dazu ? ` (${dazu})` : ''}${u.verletzt ? ': nicht eingehalten' : ''}`;
  }))];
};

/**
 * UI.32 C (David 15.12.): ein Grenzwert «höchstens 0» (Überschreitung, Überschneidung) ist als «12 m² (max 0 m²)» verwirrend; stattdessen ein Satz:
 * «überschreitet die Baulinie um 1,2 m (nicht zulässig, § … PBG)» bzw. «überschreitet die Baulinie nicht». Gilt für alle Urteile eines Punkts mit Grenzwert 0;
 * sonst undefined (der Punkt zeigt Wert und Grenze wie bisher). Der Satz für ein Mass steht in NULL_SAETZE; ohne Eintrag ein allgemeiner. Die Fundstelle
 * steht im Satz nur als Text (der Link kommt aus den Fundstellen des Punkts).
 */
const NULL_SAETZE: Readonly<Record<string, { mit: (x: string) => string; ohne: string }>> = {
  baulinienUeberschreitung: { mit: (x) => `überschreitet die Baulinie um ${x}`, ohne: 'überschreitet die Baulinie nicht' },
  gewaesserraumUeberschneidung: { mit: (x) => `ragt ${x} in den Gewässerraum`, ohne: 'ragt nicht in den Gewässerraum' },
  gewaesserabstandslinienUeberschreitung: { mit: (x) => `überschreitet die Gewässerabstandslinie um ${x}`, ohne: 'überschreitet die Gewässerabstandslinie nicht' },
  waldabstandslinienUeberschreitung: { mit: (x) => `überschreitet die Waldabstandslinie um ${x}`, ohne: 'überschreitet die Waldabstandslinie nicht' },
};
export function nullGrenzeText(us: readonly PaketUrteil[], einheit: string, stellen = 2): { ist: string; urteilVerletzt: boolean } | undefined {
  if (us.length === 0 || us.some((u) => u.grenze !== 0)) return undefined;
  const schlimmste = us.reduce((a, b) => (b.ist > a.ist ? b : a));
  const verletzt = us.some((u) => u.verletzt);
  const satz = NULL_SAETZE[schlimmste.mass];
  if (!verletzt) return { ist: satz?.ohne ?? 'ohne Überschreitung', urteilVerletzt: false };
  const x = mass(schlimmste.ist, einheit, stellen) ?? '';
  const stelle = us.find((u) => u.verletzt && u.fundstelle)?.fundstelle;
  return { ist: `${satz?.mit(x) ?? `${x} über der Grenze`} (nicht zulässig${stelle ? `, ${stelle}` : ''})`, urteilVerletzt: true };
}

/** Überschreitung einer Abstandslinie (Bau-, Wald-, Gewässerabstandslinie), Grenze 0. */
const ABSTANDSLINIE = /(baulinien|abstandslinien)Ueberschreitung$/;
const linienName = (m: string) => (m.startsWith('wald') ? 'Waldabstandslinie' : m.startsWith('gewaesser') ? 'Gewässerabstandslinie' : 'Baulinie');

/** David 16.12.: je Abstandslinie nur EINE Messlinie: die grösste Überschreitung, ohne Überschreitung der kleinste Abstand. */
function eineJeAbstandslinie(us: readonly PaketUrteil[], linien: PunktMesslinie[]): PunktMesslinie[] {
  // David 16.12.: beim Waldabstand (min) ebenso: die kürzeste, eine verletzte zuerst
  if (linien.length > 1 && us.every((u) => u.mass === 'waldAbstand')) {
    const zuNah = linien.filter((l) => !l.ok);
    return [(zuNah.length ? zuNah : linien).reduce((a, b) => (b.laenge < a.laenge ? b : a))];
  }
  if (linien.length < 2 || !us.every((u) => ABSTANDSLINIE.test(u.mass))) return linien;
  const zuViel = linien.filter((l) => !l.ok);
  return [zuViel.length ? zuViel.reduce((a, b) => (b.laenge > a.laenge ? b : a)) : linien.reduce((a, b) => (b.laenge < a.laenge ? b : a))];
}

/** Ohne Überschreitung sagt der Kopf auch, wie nah: «… nicht (0,45 m bis Baulinie)». */
function mitAbstand(n: { ist: string; urteilVerletzt: boolean }, p: Partial<IvhbPunkt>): string {
  const l = p.messlinien?.length === 1 ? p.messlinien[0] : undefined;
  const bis = !n.urteilVerletzt && l?.text ? /^(.*? bis \S+)/.exec(l.text)?.[1] : undefined;
  return bis ? `${n.ist} (${bis})` : n.ist;
}

/** UI.1: «zwei» for 2, as in «an zwei Fassaden». */
const anzahlWort = (n: number) => ['einer', 'zwei', 'drei', 'vier', 'fünf', 'sechs'][n - 1] ?? String(n);

/** UI.1: the reason of a «nicht anwendbar» that the reader needs (§ 264 Abs. 1 PBG: towards a Verkehrsbaulinie the line counts). */
const kurzGrund = (z: PaketOhneUrteil): string | undefined => (/Verkehrsbaulinie vor der Seite/.test(z.grund ?? '')
  ? 'Seite hinter Verkehrsbaulinie: Strassenabstand/Baulinie massgebend, kein Grenzabstand (§ 264 PBG)' : undefined);

/** UI.1: the Fassaden of a point summed up, without side numbers: «an zwei Fassaden verletzt: 10,25 m und 9,71 m, zulässig 8,10 m». */
function jeSeite(us: readonly PaketUrteil[], einheit: string, wort = 'zulässig', nomen: [string, string] = ['Fassade', 'Fassaden']): string {
  const gruppen = new Map<string, PaketUrteil[]>();
  for (const u of [...us].sort((a, b) => (seiteVon(a.fokus) ?? 0) - (seiteVon(b.fokus) ?? 0))) {
    const k = `${u.verletzt}|${u.grenze ?? ''}`;
    gruppen.set(k, [...(gruppen.get(k) ?? []), u]);
  }
  const satz = [...gruppen.values()].sort((a, b) => Number(b[0].verletzt) - Number(a[0].verletzt)).map((g) => {
    const werte = g.map((u) => mass(u.ist, einheit) ?? '–');
    const liste = werte.length > 1 ? `${werte.slice(0, -1).join(', ')} und ${werte.at(-1)}` : werte[0];
    return `an ${anzahlWort(g.length)} ${g.length === 1 ? nomen[0] : nomen[1]} ${g[0].verletzt ? 'verletzt' : 'eingehalten'}: ${liste}${g[0].grenze !== undefined ? `, ${opVor(g[0]).trim() || wort} ${mass(g[0].grenze, einheit)}` : ''}`;
  }).join('; ');
  return satz.charAt(0).toUpperCase() + satz.slice(1);
}

/**
 * Chapters 4 to 8 from the Prüfpaket (TS.V10b, David 27.11.: the kern leads, the feedback only shows its values). A point is
 * there where the Prüfpaket has its Urteil (Länge/Breite and 6.1 also without one: then «nicht im Prüfpaket»).
 */
function kapitelAusPaket(
  k: (nr: string) => IvhbPunkt[],
  paket: PaketWerte,
  gebaeudeZiele: Bauteilziel[],
): void {
  const alle = (...m: string[]) => paket.urteile.filter((u) => m.includes(u.mass));
  const d = paket.darstellung;
  OPS = d?.operator;
  const seiten = d?.seiten ?? [];
  /** KOR.4: Himmelsrichtung einer Seite (von der Mitte aller Seiten zu ihrer Mitte, LV95: Norden = +n); sonst «Seite n» */
  const seitenRichtung = (fokus: string): string => {
    const mitte = new Map<string, [number, number]>();
    for (const x of seiten) if (x.von && x.nach) mitte.set(x.fokus, [(x.von[0] + x.nach[0]) / 2, (x.von[1] + x.nach[1]) / 2]);
    for (const o of d?.orte ?? []) if (!mitte.has(o.seite)) mitte.set(o.seite, [(o.von[0] + o.nach[0]) / 2, (o.von[1] + o.nach[1]) / 2]);
    for (const f of d?.flaechen ?? []) if (f.fokus === fokus && !mitte.has(fokus) && f.ringe[0]?.length) mitte.set(fokus, [f.ringe[0].reduce((a, q) => a + q[0], 0) / f.ringe[0].length, f.ringe[0].reduce((a, q) => a + q[1], 0) / f.ringe[0].length]);
    const m = mitte.get(fokus), alle = [...mitte.values()];
    const nr = fokus.match(/seite:(\d+)$/)?.[1];
    if (!m || alle.length < 3) return nr ? `(Seite ${nr})` : `(${fokus})`;
    const c = [alle.reduce((a, q) => a + q[0], 0) / alle.length, alle.reduce((a, q) => a + q[1], 0) / alle.length];
    const w = (Math.atan2(m[0] - c[0], m[1] - c[1]) * 180) / Math.PI;   // 0 = Nord, 90 = Ost
    return ['Nord', 'Nordost', 'Ost', 'Südost', 'Süd', 'Südwest', 'West', 'Nordwest'][((Math.round(w / 45) % 8) + 8) % 8];
  };
  /** DAR.7: the Zustände and R3 of these Masse (no Urteil). */
  const ohne = (...m: string[]) => (paket.ohneUrteil ?? []).filter((z) => m.includes(z.mass));
  /** DAR.7: their texts, each once («nicht geregelt, nicht prüfbar (R3)»). */
  const zustandText = (zs: readonly PaketOhneUrteil[]) => [...new Set(zs.map((z) => z.zustand))].join(', ');
  /** DAR.7: the Seiten of Zustände (e.g. Grenzabstand «nicht anwendbar»), grey, with the Zustand as label; only Seiten with a line. */
  const zustandOrte = (zs: readonly PaketOhneUrteil[]): NonNullable<IvhbPunkt['orte']> =>
    zs.flatMap((z) => {
      const s = seiten.find((x) => x.fokus === z.fokus);
      return s?.von && s.nach ? [{ mass: z.mass, fokus: z.fokus, seite: z.fokus, von: s.von, nach: s.nach, ok: true, text: kurzGrund(z) ? 'hinter Verkehrsbaulinie' : z.zustand, zustand: z.zustand }] : [];
    });
  /** DAR.7: «Einzelne Seiten: nicht anwendbar.» (UI.1: no side numbers on the Abstände, the 3D view shows them) */
  const zustandSeitenText = (alle: readonly PaketOhneUrteil[]) => {
    // David 15.12.: «nicht prüfbar» je Prüfgrösse höchstens eine Zeile: n Stellen und der Grund
    const r3 = alle.filter((z) => z.zustand === R3_TEXT);
    const zs = alle.filter((z) => z.zustand !== R3_TEXT);
    const gruende = [...new Set(r3.flatMap((z) => (z.grund ? [z.grund.replace(/\.$/, '')] : [])))];
    const nR3 = new Set(r3.map((z) => z.fokus)).size;
    const r3Zeile = r3.length ? `${nR3} ${nR3 === 1 ? 'Stelle' : 'Stellen'} nicht prüfbar${gruende.length ? `: ${gruende.join('; ')}` : ''}.` : '';
    return [...new Set(zs.map((z) => `${z.zustand}|${kurzGrund(z) ?? ''}`))].map((k) => {
      const [t, grund] = k.split('|');
      if (!grund) return `Einzelne Fassaden: ${t}.`;
      const n = new Set(zs.filter((z) => z.zustand === t && kurzGrund(z) === grund).map((z) => z.fokus)).size;
      return `An ${anzahlWort(n)} ${n === 1 ? 'Fassade' : 'Fassaden'} ${t}: ${grund}.`;
    }).concat(r3Zeile ? [r3Zeile] : []).join(' ');
  };
  /** DAR.8: an R3 at a building (Hauptwohnseite, Kleinbaute) as one per Seite of the building (ivhb:seiteVon), with its reason. */
  const r3Seiten = (m: string): PaketOhneUrteil[] =>
    ohne(m).filter((z) => z.zustand === R3_TEXT).flatMap((z) => seiten.filter((s) => s.gebaeude === z.fokus).map((s) => ({ ...z, fokus: s.fokus })));
  /** DAR.7: a point of Urteile with the grey Seiten of the Zustände of its Mass added; without Urteile a point of its own. */
  const mitZustandSeiten = (k7: IvhbPunkt[], nr: string, titel: string, zs: readonly PaketOhneUrteil[]) => {
    const zo = zustandOrte(zs);
    if (zo.length === 0) return;
    // DAR.8: the reasons of the R3, each once
    const i = k7.findIndex((p) => p.nr === nr);
    const mitGrund = zs.filter((z) => kurzGrund(z));
    const ohneLinie = mitGrund.length > 0 ? { ohneLinie: zustandSeitenText(mitGrund) } : {};
    if (i < 0) {
      k7.push({ nr, titel, urteil: 'offen', zustand: zustandText(zs), ist: zustandText(zs), text: zustandSeitenText(zs), masslinie: 'seite', orte: zo, ...ohneLinie });
      return;
    }
    const { masslinieFehlt: _fehlt, ...p } = k7[i];
    k7[i] = { ...p, text: `${zustandSeitenText(zs)} ${p.text ?? ''}`.trim(), orte: [...(p.orte ?? []), ...zo], masslinie: p.masslinie ?? 'seite', ...ohneLinie };
  };
  // LIN.1: the lines of the Urteile come only from the Prüfpaket; nothing is placed or measured here (D42).
  const linien = (us: readonly PaketUrteil[]): PunktMesslinie[] => eineJeAbstandslinie(us, alleLinienVon(us));
  const alleLinienVon = (us: readonly PaketUrteil[]): PunktMesslinie[] =>
    us.flatMap((u): PunktMesslinie[] => {
      const l = d?.messlinien?.find((x) => x.mass === u.mass && x.fokus === u.fokus);
      const s = !l && u.mass === 'fassadenHoehe' ? seiten.find((x) => x.fokus === u.fokus && x.bruestung === true) : undefined;
      if (s?.von && s.nach) {
        const opB = opDes(u);
        const zb = d?.zusammensetzung?.[`${u.mass} ${u.fokus}`];   // David 17.12.: den Zuschlag auch an den Brüstungsseiten nennen
        return [{ ...(zb ? { zusammen: `Zuschlag ${zahl2(zb.zuschlag)} + Grundwert ${zahl2(zb.basis)}` } : {}), fokus: u.fokus, von: s.von, nach: s.nach, laenge: u.ist, ...(u.grenze !== undefined ? { soll: u.grenze } : {}), ...(opB ? { op: opB } : {}), ok: !u.verletzt, bisBruestung: true, text: `${mass(u.ist, 'm')} bis Oberkante Brüstung${u.grenze !== undefined ? ` (${opB ?? 'max'} ${mass(u.grenze, 'm')})` : ''}` }];
      }
      if (!l) return [];
      // an Überschreitung of 0 has no line of its own: the Abstand of the nearest Seite, said so
      if (l.abstand !== undefined) return [{ fokus: u.fokus, von: l.von, nach: l.nach, laenge: l.abstand, ok: !u.verletzt, text: `${mass(l.abstand, 'm')} bis ${linienName(u.mass)} (${u.verletzt ? 'nicht eingehalten' : 'eingehalten'})` }];
      if (ABSTANDSLINIE.test(u.mass) && u.ist > 0) return [{ fokus: u.fokus, von: l.von, nach: l.nach, laenge: u.ist, ok: !u.verletzt, text: `überschreitet die ${linienName(u.mass)} um ${mass(u.ist, 'm')}` }];   // TF.5 N10 (David 16.12.): der Satz wie im Panel statt «Abstand»
      // KOR.4 (David 11.12.): je Seite nur die Linie des Urteils; die lotrechte Messung ohne Urteil wird nicht gezeichnet
      const op = opDes(u);
      const zs = d?.zusammensetzung?.[`${u.mass} ${u.fokus}`];
      return [{ ...(zs ? { zusammen: `Zuschlag ${zahl2(zs.zuschlag)} + Grundwert ${zahl2(zs.basis)}` } : {}), fokus: u.fokus, von: l.von, nach: l.nach, laenge: u.ist, ...(u.grenze !== undefined ? { soll: u.grenze } : {}), ...(op ? { op } : {}), ok: !u.verletzt, ...(u.mass === 'grenzAbstandEcke' ? { ecke: true as const } : {}), ...(l.lotrecht ? { lotrecht: l.lotrecht } : {}) }];
    });
  /** DAR.1: the Seiten of the Urteile that have no line. */
  const orte = (us: readonly PaketUrteil[]): IvhbPunkt['orte'] =>
    us.flatMap((u) => {
      if (d?.messlinien?.some((x) => x.mass === u.mass && x.fokus === u.fokus)) return [];
      if (u.mass === 'fassadenHoehe' && seiten.some((x) => x.fokus === u.fokus && x.bruestung === true && x.von && x.nach)) return [];
      // David 16.12.: Seiten ohne Dachaufbauten (Anteil 0) zeigen im 3D nichts
      if (/(dachaufbautenAnteil|flachdachAufbautenAnteil)$/.test(u.mass) && u.ist === 0) return [];
      return (d?.orte ?? []).filter((x) => x.mass === u.mass && x.fokus === u.fokus)
        // David 16.12.: bei den Abstandslinien nur der Wert als Etikett, nicht «(max 0)»; die Fläche zeigt, wo nicht gebaut werden darf
        .map((x) => ({ ...x, ok: !u.verletzt, text: u.grenze === 0 && ABSTANDSLINIE.test(u.mass) ? (u.verletzt ? `überschreitet um ${zahl(u.ist)} m` : '') : `${zahl(u.ist)}${u.grenze !== undefined ? ` (${opDes(u) ?? 'max'} ${zahl(u.grenze)})` : ''}` }));
    });
  /** The button with its lines, or greyed with the reason. */
  const mitLinie = (art: MasslinieArt, us: readonly PaketUrteil[]): Partial<IvhbPunkt> => {
    const l = linien(us);
    const ort = orte(us) ?? [];
    const bruestung = (x: { mass: string; fokus: string }) => x.mass === 'fassadenHoehe' && seiten.some((s) => s.fokus === x.fokus && s.bruestung === true && !(s.von && s.nach));
    const ABSTURZ = 'Massgebend ist eine Absturzsicherung, dafür liefert der Kern keine Linie';
    // David 16.12.: eine vom Kern verworfene Linie (Länge ≠ Istwert) wird ohne Satz weggelassen
    const warum = ort.some(bruestung) ? ABSTURZ : undefined;
    if (l.length > 0) return { masslinie: art, messlinien: l, ...(ort.length > 0 ? { orte: ort } : {}), ...(warum ? { masslinieVerworfen: warum } : {}) };
    if (ort.length > 0) return { masslinie: 'seite', orte: ort, ...(warum ? { masslinieVerworfen: warum } : {}) };
    const grund = us.every(bruestung) ? ABSTURZ : NICHT_IM_PAKET;
    return { masslinieFehlt: `Messlinie im 3D: ${grund}.` };
  };
  /** DAR.1: what the kern gives for a Mass without an own view: the lines, else the areas, the elements, or the Seiten. */
  const mitBild = (us: readonly PaketUrteil[]): Partial<IvhbPunkt> => {
    const zu = <T extends { mass: string; fokus: string }>(liste: readonly T[] | undefined): Array<T & { ok: boolean }> => {
      const verletzt = new Map<string, boolean>();
      for (const u of us) verletzt.set(`${u.mass}|${u.fokus}`, u.verletzt || (verletzt.get(`${u.mass}|${u.fokus}`) ?? false));
      return (liste ?? []).flatMap((x) => { const v = verletzt.get(`${x.mass}|${x.fokus}`); return v === undefined ? [] : [{ ...x, ok: !v }]; });
    };
    // KOR.4 (David 11.12.): Dachaufbauten: nur die Seiten mit Aufbauten, ihre Wände und die Breite; keine Seite «keine Dachaufbauten»
    if (us.length > 0 && us.every((u) => /(dachaufbautenAnteil|flachdachAufbautenAnteil)$/.test(u.mass)) && (d?.dachaufbau || us.every((u) => u.ist === 0))) {
      const mit = us.filter((u) => u.ist > 0);
      const prozent = (v: number) => `${Math.round(v * 100)} %`;
      const opText = (u: PaketUrteil) => opDes(u) ?? 'max';
      const satz = mit.length === 0 ? 'Keine Dachaufbauten erkannt.' : mit.map((u) => `Dachaufbauten auf der ${u.mass === 'flachdachAufbautenAnteil' ? 'Seite' : 'Traufseite'} ${seitenRichtung(u.fokus)}: ${prozent(u.ist)} der Fassadenlänge${u.grenze !== undefined ? `, ${opText(u)} ${prozent(u.grenze)}` : ''}.`).join(' ');
      // Breite und Fassadenlänge nur aus dem Kern (David 15.12.: der Viewer rechnet nicht)
      const dachaufbauten = mit.flatMap((u) => { const a = d?.dachaufbau?.[u.fokus]; const L = a?.fassadenLaenge; const breite = a?.breite; const sx = seiten.find((q) => q.fokus === u.fokus); return a && (a.waende.length || breite) ? [{ fokus: u.fokus, guids: a.waende, ...(breite ? { breite } : {}), ...(L ? { laenge: L } : {}), ...(sx?.von && sx.nach ? { seite: [sx.von, sx.nach] as [LinienPunkt, LinienPunkt] } : {}), anteil: u.ist, ...(u.grenze !== undefined ? { grenze: u.grenze } : {}), ...(d?.operator?.[u.mass] ? { op: d.operator[u.mass] } : {}), ok: !u.verletzt }] : []; });
      const fl = zu(d?.flaechen).filter((f) => mit.some((u) => u.fokus === f.fokus));
      if (mit.length === 0) return { textDazu: satz };
      if (dachaufbauten.length === 0) return { textDazu: satz, masslinieFehlt: 'Breite der Dachaufbauten: nicht im Prüfpaket.' };
      return { textDazu: satz, masslinie: 'flaeche', flaechen: fl, dachaufbauten };
    }
    if (linien(us).length > 0) return mitLinie('messlinie', us);
    const flaechen = zu(d?.flaechen);
    const ort = orte(us) ?? [];
    if (flaechen.length > 0) return { masslinie: 'flaeche', flaechen, ...(ort.length > 0 ? { orte: ort } : {}) };
    const bauteile = zu(d?.bauteile).flatMap((b) => b.guids.map((guid) => ({ guid, ok: b.ok })));
    if (bauteile.length > 0) return { masslinie: 'bauteil', bauteile };
    return mitLinie('messlinie', us);
  };
  /** DAR.1: the storeys, those the Mass counts (ivhb:zaehlt) marked. */
  const mitGeschossen = (m: string): Partial<IvhbPunkt> => {
    const arten = d?.zaehlt?.[m] ?? (m === 'vollgeschossZahl' ? ['Vollgeschoss'] : []);
    if (kernGeschosse.length === 0 || arten.length === 0) return {};
    const nurMit = d?.zaehltNurMit?.[m];
    return {
      masslinie: 'vollgeschosse',
      vgGeschosse: kernGeschosse.map((g, i) => {
        const ohne = arten.includes(g.art!) && nurMit !== undefined && !nurMit.includes(g.guid);
        return { guid: g.guid, name: g.name ?? g.guid, art: g.art!, zaehlt: arten.includes(g.art!) && !ohne, grund: `${g.art}${ohne ? ' ohne anrechenbaren Raum' : ''}`, hoehe: i, ...(ohne ? { nichtAnrechenbar: true as const } : {}) };
      }),
    };
  };
  /** DAR.7: a point of Geschosse without Urteil: its Zustand (with the reason of an R3), the storeys grey; no number shown. */
  const zustandGeschosse = (nr: string, titel: string, zs: readonly PaketOhneUrteil[], ziele: Bauteilziel[], g: Partial<IvhbPunkt>): IvhbPunkt => {
    const gruende = [...new Set(zs.flatMap((z) => (z.zustand === R3_TEXT && z.grund ? [z.grund] : [])))];
    return {
      nr, titel, urteil: 'offen', zustand: zustandText(zs), ist: zustandText(zs),
      text: gruende.map((g) => g.replace(/\.?$/, '.')).join(' '),
      ziele, ...g,
    };
  };
  const nichtDa = (nr: string, titel: string, kap: string, extra: Partial<IvhbPunkt> = {}) =>
    k(kap).push({ nr, titel, urteil: 'offen', ist: NICHT_IM_PAKET, ...extra });
  /**
   * DAR.8 (David 04.12.): a Mass «nicht geregelt» without Urteil, with the Istwert the kern wrote at its fokus (darstellung.ts):
   * taken as Urteile without Grenzwert only to find its geometry here; they never go into the Prüfpaket or an Urteil.
   */
  const NG = ZUSTAND_TEXT.nichtGeregelt;
  const ngAls = (m: string): PaketUrteil[] =>
    paket.urteile.some((u) => u.mass === m) || !ohne(m).some((z) => z.zustand === NG) ? []
      : (d?.nichtGeregelt ?? []).filter((x) => x.mass === m && ohne(m).some((z) => z.fokus === x.fokus && z.zustand === NG)).map((x) => ({ mass: x.mass, fokus: x.fokus, ist: x.ist, verletzt: false }));
  /** DAR.8: its point: grey, the Zustand and the Istwert in the label («nicht geregelt, Ist 10,47 m»), no Grenzwert; undefined without geometry. */
  // ATT.1 (David 16.12.): Rücksprung nur bei Attikageschossen (andere Geschosse haben auch eine Linie)
  const ruecksprungPunkt = (): Partial<IvhbPunkt> => {
    const p = attikaRuecksprung(d, kernGeschosse.filter((g) => g.art === 'Attikageschoss').map((g) => g.guid));
    return p ? { ruecksprung: p } : {};
  };
  // KOR.4 (David 12.12.): der Kniestock (Wert und Linie aus dem Kern) als eigene Ansicht an 6.3
  const kniestockPunkt = (): Partial<IvhbPunkt> => {
    const kn = d?.kniestock;
    if (!kn) return {};
    const text = `Kniestock ${mass(kn.ist, 'm')}`;
    return { kniestock: { nr: '6.3', titel: 'Kniestock', urteil: 'offen', masslinie: 'messlinie', messlinien: [{ fokus: kn.fokus, von: kn.von, nach: kn.nach, laenge: kn.ist, ok: true, text }],
      text: `${text}: lotrecht von der Oberkante der Geschossplatte bis zur Oberkante der Dachkonstruktion in der Fassadenflucht.` } };
  };
  const ngPunkt = (nr: string, titel: string, m: string, einheit: string, bild: (us: readonly PaketUrteil[]) => Partial<IvhbPunkt>, extra: Partial<IvhbPunkt> = {}): IvhbPunkt | undefined => {
    const us = ngAls(m);
    if (us.length === 0) return undefined;
    const g = bild(us);
    if (!g.masslinie) return undefined;
    const ist = (v: number, e = einheit) => `${NG}, Ist ${mass(v, e) ?? zahl(v)}`;
    const werte = [...new Set([...us].sort((a, b) => b.ist - a.ist).map((u) => mass(u.ist, einheit) ?? zahl(u.ist)))];
    return {
      nr, titel, urteil: 'offen', zustand: NG,
      ist: `${NG}, Ist ${werte.join('; ')}`,
      text: `Kein Grenzwert in der Zone.${titel === 'Gesamthöhe' ? ' Linie am höchsten Punkt des Dachs.' : ''}`,
      ...extra,
      ...g,
      ...(g.messlinien ? { messlinien: g.messlinien.map((l) => ({ ...l, ok: true, zustand: NG, text: ist(l.laenge, 'm') })) } : {}),
      ...(g.flaechen ? { flaechen: g.flaechen.map((f) => ({ ...f, ok: true })) } : {}),
      ...(g.bauteile ? { bauteile: g.bauteile.map((b) => ({ ...b, ok: true, zustand: NG })) } : {}),
      ...(g.orte ? { orte: g.orte.map((o) => ({ ...o, ok: true, zustand: NG, text: `${NG}, Ist ${o.text}` })) } : {}),
    };
  };

  // 4 Längenmasse: Länge and Breite where the Prüfpaket has them, else «nicht im Prüfpaket».
  const laengen = [
    ['4.1', 'Gebäudelänge', 'Länge des Gebäudes.', alle('gebaeudeLaenge'), 'laenge'],
    ['4.2', 'Gebäudebreite', 'Breite des Gebäudes.', alle('gebaeudeBreite'), 'breite'],
  ] as const;
  const laengeDa = laengen.some(([, , , us]) => us.length > 0);
  for (const [nr, titel, , us, art] of laengen) {
    const m = massgebend(us, true);
    if (!m) {
      const p = ngPunkt(nr, titel, art === 'laenge' ? 'gebaeudeLaenge' : 'gebaeudeBreite', 'm', (x) => mitLinie(art, x), { ziele: gebaeudeZiele }); // DAR.8
      if (p) k('4').push(p);
      else if (laengeDa) nichtDa(nr, titel, '4', { ziele: gebaeudeZiele });
      continue;
    }
    k('4').push({
      nr,
      titel,
      urteil: urteilAus(us), ...fundstellenVon(us),
      ist: mass(m.ist, 'm'),
      soll: m.grenze !== undefined ? `${opVor(m)}${mass(m.grenze, 'm')}` : undefined,
      text: '',
      ziele: gebaeudeZiele,
      ...mitLinie(art, us),
      masslinieWert: m.ist,
    });
  }

  // 5 Höhenmasse
  const gh = alle('gesamtHoehe');
  const mgh = massgebend(gh, true);
  if (mgh) {
    k('5').push({
      nr: '5.1',
      titel: 'Gesamthöhe',
      urteil: urteilAus(gh), ...fundstellenVon(gh),
      ist: mass(mgh.ist, 'm'),
      soll: mgh.grenze !== undefined ? `${opVor(mgh)}${mass(mgh.grenze, 'm')}` : undefined,
      text: `Höchster Punkt über dem Terrain.`,
      ziele: gebaeudeZiele,
      ...mitLinie('gesamthoehe', gh),
      masslinieWert: mgh.ist,
    });
  } else {
    const p = ngPunkt('5.1', 'Gesamthöhe', 'gesamtHoehe', 'm', (x) => mitLinie('gesamthoehe', x), { ziele: gebaeudeZiele }); // DAR.8
    if (p) k('5').push(p);
  }
  const fh = alle('fassadenHoehe');
  if (fh.length > 0) {
    // Trauf- and giebelseitig only as the kern says (ivhb:giebelseite of the Seite). A Seite without it is not taken as
    // traufseitig: its point says that trauf or giebel is «nicht im Prüfpaket» and draws no line.
    const giebel = (u: PaketUrteil) => seiten.find((s) => s.fokus === u.fokus)?.giebelseite;
    const gruppen: Array<[string, PaketUrteil[], MasslinieArt | undefined]> = [
      ['Fassadenhöhe', fh.filter((u) => giebel(u) === false), 'fassadenhoehe'],
      ['Fassadenhöhe giebelseitig', fh.filter((u) => giebel(u) === true), 'giebelhoehe'],
      [`Fassadenhöhe (trauf- oder giebelseitig: ${NICHT_IM_PAKET})`, fh.filter((u) => giebel(u) === undefined), undefined],
    ];
    for (const [titel, us, art] of gruppen) {
      const m = massgebend(us, true);
      if (!m) continue;
      k('5').push({
        nr: '5.2',
        titel,
        urteil: urteilAus(us), ...fundstellenVon(us),
        ist: mass(m.ist, 'm'),
        soll: m.grenze !== undefined ? `${opVor(m)}${mass(m.grenze, 'm')}` : undefined,
        text: `${jeSeite(us, 'm')}.${art ? '' : ` Ob trauf- oder giebelseitig: ${NICHT_IM_PAKET}.`}`,
        ziele: gebaeudeZiele,
        ...(art ? { ...mitLinie(art, us), masslinieWert: m.ist } : {}),
      });
    }
  }
  const lh = alle('lichteHoehe', 'lichteHoeheHalbeFlaeche');
  // DAR.7: the rooms where the lichte Höhe is «nicht anwendbar» (no Urteil), each once and only if it has no Urteil: grey
  const lhOhne = ohne('lichteHoehe', 'lichteHoeheHalbeFlaeche').filter((z) => z.zustand === ZUSTAND_TEXT.nichtAnwendbar && !lh.some((u) => u.fokus === z.fokus));
  const nameVon = new Map<string, string>([
    ...(d?.raeume ?? []).filter((x) => x.name).map((x) => [x.guid, x.name!] as [string, string]),
  ]);
  // UI.1: a room without a name (or named by its IFC id) is «Raum ohne Namen n», numbered in the order they come
  const namenlos = new Map<string, string>();
  const raumName = (fokus: string): string => {
    const n = nameVon.get(fokus);
    if (n && !/^[0-9A-Za-z_$]{22}$/.test(n)) return n;
    if (!namenlos.has(fokus)) namenlos.set(fokus, `Raum ohne Namen ${namenlos.size + 1}`);
    return namenlos.get(fokus)!;
  };
  const graueRaeume = [...new Map(lhOhne.map((z) => [z.fokus, { guid: z.fokus, name: raumName(z.fokus), hoeheM: 0, ok: true, zustand: z.zustand }])).values()];
  if (lh.length === 0 && graueRaeume.length > 0) {
    k('5').push({
      nr: '5.4',
      titel: 'Lichte Höhe',
      urteil: 'offen',
      zustand: ZUSTAND_TEXT.nichtAnwendbar,
      ist: `${graueRaeume.length} Räume: ${ZUSTAND_TEXT.nichtAnwendbar}`,
      text: `In ${graueRaeume.length} ${graueRaeume.length === 1 ? 'Raum' : 'Räumen'} ${ZUSTAND_TEXT.nichtAnwendbar}.`,
      ziele: graueRaeume.map((x) => ({ guid: x.guid, typ: 'IfcSpace' as const, label: x.name, urteil: 'offen' as const })),
      masslinie: 'lichteHoehe',
      masslinieRaum: graueRaeume[0].guid,
      masslinieRaeume: graueRaeume,
    });
  }
  const zusatzVon = (u: { mass: string; fokus: string }): { zusatz?: string } => {
    const anderes = u.mass === 'lichteHoehe' ? 'lichteHoeheHalbeFlaeche' : 'lichteHoehe';
    const z = ohne(anderes).find((x) => x.fokus === u.fokus && x.zustand === ZUSTAND_TEXT.nichtAnwendbar);
    return z ? { zusatz: `${anderes === 'lichteHoehe' ? 'lichte Höhe' : 'halbe Fläche'}: ${z.zustand}` } : {};
  };
  if (lh.length > 0) {
    const raeume = lh.map((u) => ({
      guid: u.fokus,
      name: `${raumName(u.fokus)}${u.mass === 'lichteHoeheHalbeFlaeche' ? ' (über der halben Fläche)' : ''}`,
      hoeheM: u.ist,
      ok: !u.verletzt,
      // DAR.7: the other lichte-Höhe Mass of the same room «nicht anwendbar»: said in the label of the line (display only)
      ...zusatzVon(u),
    }));
    const zuTief = lh.filter((u) => u.verletzt).length;
    const mindest = lh.find((u) => u.grenze !== undefined)?.grenze;
    const sortiert = [...raeume].sort((a, b) => Number(a.ok) - Number(b.ok) || a.hoeheM - b.hoeheM);
    k('5').push({
      nr: '5.4',
      titel: 'Lichte Höhe',
      urteil: urteilAus(lh), ...fundstellenVon(lh),
      ist: `${lh.length - zuTief} von ${lh.length} Räumen ≥ Mindestmass`,
      soll: grenzenText(lh, 'm'),
      text: `${zuTief ? `${zuTief} Räume zu niedrig.` : ''}${graueRaeume.length > 0 ? ` In ${graueRaeume.length} ${graueRaeume.length === 1 ? 'Raum' : 'Räumen'} ${ZUSTAND_TEXT.nichtAnwendbar}.` : ''}`,
      ...(mindest !== undefined ? { kontrolle: { art: 'raumhoehen' as const, mindest, raeume: raeume.map((x) => ({ name: x.name, hoeheM: x.hoeheM, ok: x.ok })) } } : {}),
      ziele: raeume.map((x) => ({ guid: x.guid, typ: 'IfcSpace' as const, label: x.name, urteil: x.ok ? ('ok' as const) : ('verletzt' as const) })),
      masslinie: 'lichteHoehe',
      masslinieWert: sortiert[0].hoeheM,
      masslinieRaum: sortiert[0].guid,
      // DAR.7: the rooms «nicht anwendbar» after those with an Urteil
      masslinieRaeume: [...sortiert, ...graueRaeume],
    });
  }

  // 6 Geschosse: the numbers of the Prüfpaket; the storeys and their kind as the kern has them.
  const kernGeschosse = (d?.geschosse ?? []).filter((g) => g.art);
  const geschossZiele = (art: (a: string) => boolean): Bauteilziel[] =>
    kernGeschosse
      .filter((g) => art(g.art!))
      .map((g) => ({ guid: g.guid, typ: 'IfcBuildingStorey' as const, label: g.name ?? g.guid, urteil: g.art === 'Vollgeschoss' ? 'ok' : 'offen' }));
  for (const [nr, titel, m, art] of [
    ['6.1', 'Vollgeschosse', 'vollgeschossZahl', () => true],
    ['6.2', 'Untergeschosse', 'untergeschossZahl', (a: string) => a === 'Untergeschoss'],
    ['6.3', 'Dach- und Attikageschosse', 'dachUndAttikageschossZahl', (a: string) => a === 'Dachgeschoss' || a === 'Attikageschoss'],
  ] as const) {
    const us = alle(m);
    const u = massgebend(us, true);
    if (!u) {
      // DAR.7: no Urteil, but a Zustand or an R3: the storeys grey, the Zustand said
      const zs = ohne(m).filter((z) => z.zustand !== ZUSTAND_TEXT.keineLinie);
      const g = zs.length > 0 ? mitGeschossen(m) : {};
      if (g.masslinie) k('6').push(zustandGeschosse(nr, titel, zs, geschossZiele(art), g));
      else if (nr === '6.1') nichtDa(nr, titel, '6');
      continue;
    }
    k('6').push({
      nr,
      titel,
      urteil: urteilAus(us), ...fundstellenVon(us),
      ist: String(u.ist),
      soll: u.grenze !== undefined ? `${opVor(u)}${u.grenze}` : undefined,
      ziele: geschossZiele(art),
      // The 3D view colours the rooms of each storey: green where the Mass counts it.
      ...mitGeschossen(m),
      ...(nr === '6.3' ? { ...kniestockPunkt(), ...ruecksprungPunkt() } : {}),
    });
  }

  // 7 Abstände: per Seite of the Prüfpaket.
  // David 16.12.: Grenzabstand nur aus dem lotrechten Urteil (grenzAbstand); die Ecken (grenzAbstandEcke) werden hier nicht gezeigt
  const ga = alle('grenzAbstand');
  const mg = massgebend(ga, false);
  if (mg) {
    // Since ALT.1 there is no site plan (its parcel and outline came from the viewer's own check): the lines are drawn in 3D
    // only, and without a line from the kern the 3D button stays greyed.
    const mitLinien = linien(ga).length > 0;
    // UI.5 (David 16.12.): Abstand 0 und der Kern liefert die Überschreitung (abl:grenzUeberschreitung): «überschreitet die Grenze um y m» statt «0,00 m (min x)»
    const ueber = mg.ist < 0.005 ? Math.max(0, ...ga.filter((u) => u.ist < 0.005).flatMap((u) => Object.entries(d?.grenzUeberschreitung ?? {}).filter(([s]) => s === u.fokus || s.endsWith(`:${u.fokus}`)).map(([, v]) => v))) : 0;
    k('7').push({
      nr: '7.1',
      titel: 'Grenzabstand',
      urteil: urteilAus(ga), ...fundstellenVon(ga),
      ist: ueber > 0 ? `überschreitet die Grenze um ${mass(ueber, 'm')}` : mass(mg.ist, 'm'),
      ...(ueber > 0 ? {} : { soll: grenzenText(ga, 'm') }),
      text: `${jeSeite(ga, 'm', 'min')}.${mitLinien ? '' : ` Messlinien im Plan: ${NICHT_IM_PAKET}.`}`,
      ziele: gebaeudeZiele,
      ...mitLinie('grenzabstand', ga),
    });
  }
  // DAR.7: the Seiten where the Grenzabstand is «nicht anwendbar», grey
  // DAR.8: and the Seiten of a building whose Hauptwohnseite is not determinable (R3)
  mitZustandSeiten(k('7'), '7.1', 'Grenzabstand', [...ohne('grenzAbstand').filter((z) => z.zustand === ZUSTAND_TEXT.nichtAnwendbar), ...r3Seiten('grenzAbstand')]);
  const gabAlle = alle('gebaeudeAbstandGebaeude');
  // S4 (David 16.12.): je Gebäudepaar (eigener Baukörper und Ziel) nur der kürzeste Abstand (Linie und Satz); das Urteil aus allen
  const nachbarVon = (u: PaketUrteil) => d?.messlinien?.find((x) => x.mass === u.mass && x.fokus === u.fokus)?.ziel ?? d?.abstandZu?.[u.fokus];
  const paarVon = (u: PaketUrteil) => `${u.fokus.split(':')[0]}|${nachbarVon(u) ?? u.fokus}`;
  const nachbarName = (u: PaketUrteil) => { const n = nachbarVon(u); return n?.startsWith('EGID') ? `Nachbar ${n}` : 'Gebäude im Modell'; };
  const kuerzeste = new Map<string, PaketUrteil>();
  for (const u of gabAlle) { const n = paarVon(u); const x = kuerzeste.get(n); if (!x || u.ist < x.ist) kuerzeste.set(n, u); }
  const gab = d?.abstandZu ? [...kuerzeste.values()] : gabAlle;
  const mgab = massgebend(gab, false);
  if (mgab) {
    k('7').push({
      nr: '7.2',
      titel: 'Gebäudeabstand',
      urteil: urteilAus(gabAlle), ...fundstellenVon(gab),
      ist: mass(mgab.ist, 'm'),
      soll: grenzenText(gab, 'm'),
      text: d?.abstandZu ? `${gab.map((u) => `${nachbarName(u)}: ${mass(u.ist, 'm')}${u.verletzt ? ' (nicht eingehalten)' : ''}`).join('; ')}.` : `${jeSeite(gab, 'm', 'verlangt')}.`,
      kontrolle: mgab.grenze !== undefined ? { art: 'abstand', ist: mgab.ist, soll: mgab.grenze, nachbar: 'nächstes Gebäude' } : undefined,
      ziele: gebaeudeZiele,
      ...mitBild(gab),
    });
  }
  // David 15.12.: beim Gebäudeabstand keine Baulinien (weder Satz noch Schild)
  mitZustandSeiten(k('7'), '7.2', 'Gebäudeabstand', ohne('gebaeudeAbstandGebaeude').filter((z) => z.zustand === ZUSTAND_TEXT.nichtAnwendbar && !kurzGrund(z)));
  // 7.3: baulinienAbstand is no Prüfgrösse (its point never showed); the Urteil is the Überschreitung (DAR.1)
  const bl = alle('baulinienUeberschreitung');
  const mbl = massgebend(bl, true);
  if (mbl) {
    k('7').push({
      nr: '7.3',
      titel: 'Baulinien (Überschreitung)',
      urteil: urteilAus(bl), ...fundstellenVon(bl),
      ...(nullGrenzeText(bl, 'm') ? { ist: mitAbstand(nullGrenzeText(bl, 'm')!, mitBild(bl)) } : { ist: mass(mbl.ist, 'm'), soll: grenzenText(bl, 'm') }),
      text: `${bl.length > 1 ? `${bl.length} Urteile, ${bl.filter((u) => u.verletzt).length} verletzt. ` : ''}`,
      ...mitBild(bl),
    });
  }

  // 7.4 (UI.32, ERS.2): Gewässerraum, Fläche im Gewässerraum (m²), Grenze 0; ohne Urteil (kein Gewässerraum bei der Parzelle) kein Punkt
  const gw = alle('gewaesserraumUeberschneidung');
  const mgw = massgebend(gw, true);
  if (mgw) {
    const satz = nullGrenzeText(gw, 'm²');
    k('7').push({
      nr: '7.4',
      titel: 'Gewässerraum (Überschneidung)',
      urteil: urteilAus(gw), ...fundstellenVon(gw),
      ...(satz ? { ist: satz.ist } : { ist: mass(mgw.ist, 'm²'), soll: grenzenText(gw, 'm²') }),
      text: '',
      ...((bild) => {
        const fl = (d?.flaechen ?? []).filter((f) => f.mass === 'gewaesserraumUeberschneidung').map((f) => ({ ...f, ok: !gw.some((u) => u.verletzt) }));
        return fl.length ? { ...bild, masslinie: bild.masslinie ?? ('flaeche' as const), masslinieFehlt: undefined, flaechen: fl } : bild;
      })(mitBild(gw)),
    });
  }

  // 8 Nutzungsziffern
  const az = azAusPruefpaket(paket.urteile, d);
  const bmz = alle('baumassenziffer');
  // UI.16 (David 12.12.): «8.1 Anrechenbare Grundstücksfläche» wird nicht mehr als eigener Punkt gezeigt; die Fläche steht in der Rechnung der Ausnützungsziffer (8.2). Die Nummern der übrigen Punkte bleiben.
  if (az) {
    const flaeche = az.flaecheM2;
    const grundstueck = az.grundstueckM2;
    k('8').push({
      nr: '8.2',
      titel: 'Ausnützungs-/Geschossflächenziffer',
      urteil: az.verletzt ? 'verletzt' : 'ok', ...fundstellenVon(alle('ausnuetzungsziffer')),
      ist: zahl(az.ist),
      ...(zweiGrenzen(alle('ausnuetzungsziffer'), '') ? { begruendung: zweiGrenzen(alle('ausnuetzungsziffer'), '') } : {}),
      soll: zweiGrenzen(alle('ausnuetzungsziffer'), '') ? grenzenText(alle('ausnuetzungsziffer'), '') : az.grenze !== undefined ? `${opVor(alle('ausnuetzungsziffer').find((u) => u.grenze === az.grenze) ?? { mass: 'ausnuetzungsziffer' })}${zahl(az.grenze)}` : undefined,
      text: flaeche !== undefined && grundstueck !== undefined
        ? `AZ = ${mass(flaeche, 'm²', 1)} ÷ ${mass(grundstueck, 'm²', 2)} = ${zahl(az.ist)}${az.grenze !== undefined ? ` (${opVor(alle('ausnuetzungsziffer').find((u) => u.grenze === az.grenze) ?? { mass: 'ausnuetzungsziffer' })}${zahl(az.grenze)})` : ''}`
        : `${flaeche !== undefined ? `Anrechenbare Geschossfläche ${mass(flaeche, 'm²', 1)}` : `Anrechenbare Geschossfläche (${NICHT_IM_PAKET})`} geteilt durch die Grundstücksfläche${grundstueck !== undefined ? ` ${mass(grundstueck, 'm²', 2)}` : ''}.`,
      kontrolle: {
        art: 'ziffer', name: 'Ausnützungsziffer', ist: az.ist, soll: az.grenze, einheit: '',
        erklaerung: flaeche !== undefined && grundstueck !== undefined ? `${zahl(flaeche, 1)} m² ÷ ${zahl(grundstueck, 2)} m²` : NICHT_IM_PAKET,
      },
      ziele: geschossZiele((a) => a !== 'Untergeschoss'),
      // The 3D view shows the rooms the kern counted, each with its area (`IvhbRueckmeldung.tsx`, from the kern run).
      masslinie: 'ausnuetzung',
      azGeschosse: kernGeschosse.map((g) => ({ guid: g.guid, name: g.name ?? g.guid, art: g.art! })),
    });
  }
  // DAR.7: no Urteil of the Ausnützungsziffer, but «nicht geregelt»: the rooms of the Prüfpaket grey, no value
  const azOhne = ohne('ausnuetzungsziffer').filter((z) => z.zustand === ZUSTAND_TEXT.nichtGeregelt);
  if (!az && azOhne.length > 0 && (d?.raeume.length ?? 0) > 0) {
    k('8').push({
      nr: '8.2', titel: 'Ausnützungs-/Geschossflächenziffer', urteil: 'offen', zustand: zustandText(azOhne), ist: zustandText(azOhne),
      text: '',
      masslinie: 'ausnuetzung', azGeschosse: kernGeschosse.map((g) => ({ guid: g.guid, name: g.name ?? g.guid, art: g.art! })),
    });
  }
  const mb = massgebend(bmz, true);
  if (mb) {
    k('8').push({
      nr: '8.3',
      titel: 'Baumassenziffer',
      urteil: urteilAus(bmz), ...fundstellenVon(bmz),
      ist: `${zahl(mb.ist)} m³/m²`,
      soll: grenzenText(bmz, 'm³/m²'),
      // DAR.9: the Baumasse R1n4 divides, as the kern gives it (ivhb:bauvolumenUeberTerrainGrundstueck); nothing summed here
      text: `${d?.baumasseM3 !== undefined ? `Baumasse über dem Terrain ${mass(d.baumasseM3, 'm³', 1)}` : `Baumasse über dem Terrain (${NICHT_IM_PAKET})`} geteilt durch die Grundstücksfläche${d?.grundstueckM2 !== undefined ? ` ${mass(d.grundstueckM2, 'm²', 2)}` : ''}.`,
      ...(zweiGrenzen(bmz, 'm³/m²') ? { begruendung: zweiGrenzen(bmz, 'm³/m²') } : {}),
      kontrolle: zweiGrenzen(bmz, 'm³/m²') ? undefined : { art: 'ziffer', name: 'Baumassenziffer', ist: mb.ist, soll: mb.grenze, einheit: 'm³/m²',
        erklaerung: d?.baumasseM3 !== undefined && d?.grundstueckM2 !== undefined ? `${zahl(d.baumasseM3, 1)} m³ ÷ ${zahl(d.grundstueckM2, 2)} m²` : NICHT_IM_PAKET },
      ziele: gebaeudeZiele,
      ...mitBild(bmz),
    });
  } else {
    const p = ngPunkt('8.3', 'Baumassenziffer', 'baumassenziffer', 'm³/m²', mitBild, { ziele: gebaeudeZiele }); // DAR.8
    if (p) k('8').push(p);
  }

  /** Je Kleinbaute (Ziel der Linie des Kerns) das Urteil mit dem kleinsten Abstand; benannt nach Länge × Breite, sonst nummeriert. */
  const jeKleinbaute = (us: readonly PaketUrteil[]) => {
    const zielVon = (u: PaketUrteil) => d?.messlinien?.find((x) => x.mass === u.mass && x.fokus === u.fokus)?.ziel ?? d?.abstandZu?.[u.fokus] ?? u.fokus;
    const beste = new Map<string, PaketUrteil>();
    for (const u of us) { const z = zielVon(u), alt = beste.get(z); if (!alt || Number(u.verletzt) > Number(alt.verletzt) || (u.verletzt === alt.verletzt && u.ist < alt.ist)) beste.set(z, u); }
    const wert = (m: string, z: string) => paket.urteile.find((u) => u.mass === m && u.fokus === z)?.ist ?? d?.nichtGeregelt?.find((x) => x.mass === m && x.fokus === z)?.ist;
    return [...beste].sort(([a], [b]) => a.localeCompare(b, 'de', { numeric: true })).map(([z, u], n) => {
      const l = wert('gebaeudeLaenge', z), b = wert('gebaeudeBreite', z);
      const name = z.startsWith('EGID') ? `Kleinbaute ${z}` : l !== undefined && b !== undefined ? `Kleinbaute ${zahl(l, 1)} × ${zahl(b, 1)} m` : beste.size > 1 ? `Kleinbaute ${n + 1}` : 'Kleinbaute';
      return { u, name, ziel: z, eigen: seiten.find((s) => s.fokus === u.fokus)?.gebaeude };
    });
  };
  // 9 every other Urteil of the Prüfpaket, with what the kern gives to show it (DAR.1)
  const weitere = new Map<string, PaketUrteil[]>();
  for (const u of paket.urteile) if (!IVHB_MASSE.has(u.mass)) weitere.set(u.mass, [...(weitere.get(u.mass) ?? []), u]);
  let i = 0;
  for (const [m, alleUs] of weitere) {
    // David 16.12.: je Kleinbaute nur der kleinste Abstand (verletzt zuerst)
    const je = m === 'gebaeudeAbstandKleinbaute' ? jeKleinbaute(alleUs) : undefined;
    const us = je ? je.map((x) => x.u) : alleUs;
    // der Kopf zeigt das massgebende Urteil: bei min das kleinste, bei max das grösste
    const g = massgebend(us, d?.operator?.[m] !== 'min');
    k('9').push({
      nr: `9.${++i}`,
      titel: massName(m),
      urteil: urteilAus(us), ...fundstellenVon(us),
      // KOR.4 (David 11.12.): Anteile der Dachaufbauten in Prozent, die Grenze mit max oder min
      ...(/achaufbautenAnteil$|achAufbautenAnteil$/.test(m) && g
        ? { ist: `${Math.round(g.ist * 100)} %`, soll: g.grenze !== undefined ? `${opDes(g) ?? 'max'} ${Math.round(g.grenze * 100)} %` : undefined }
        : { ist: g ? zahl(g.ist) : undefined, soll: grenzenText(us, '') }),
      text: `${!je && us.length > 1 ? `${us.length} Urteile, ${us.filter((u) => u.verletzt).length} verletzt. ` : ''}`,
      ...(RAUM_MASSE.has(m) ? { masslinie: 'raeume' as const } : d?.zaehlt?.[m] ? mitGeschossen(m) : mitBild(us)),
    });
    const neu = k('9').at(-1) as IvhbPunkt;
    if (je && neu.messlinien) {
      // David 16.12.: im 3D hat eine Kleinbaute EINE Linie: eine eingehaltene entfällt, wenn eines ihrer Enden schon eine kürzere hat (Zeile bleibt)
      const kleinbauten = new Set(je.map((x) => x.ziel)), verbunden = new Set<string>(), imBild = new Set<string>();
      for (const x of [...je].sort((a, b) => Number(b.u.verletzt) - Number(a.u.verletzt) || a.u.ist - b.u.ist)) {
        const enden = [x.ziel, x.eigen].filter((e): e is string => !!e && kleinbauten.has(e));
        if (!x.u.verletzt && enden.some((e) => verbunden.has(e))) continue;
        enden.forEach((e) => verbunden.add(e)); imBild.add(x.u.fokus);
      }
      neu.messlinien = neu.messlinien.map((l) => {
        const x = je.find((y) => y.u.fokus === l.fokus);
        return x ? { ...l, ...(imBild.has(l.fokus) ? {} : { nurListe: true as const }), zeile: `${x.name}: ${mass(x.u.ist, 'm')}${x.u.grenze !== undefined ? ` (min ${mass(x.u.grenze, 'm')})` : ''}${x.u.verletzt ? ', nicht eingehalten' : ''}` } : l;
      });
    }
    if (ABSTANDSLINIE.test(m)) { const n = nullGrenzeText(us, 'm'); if (n) Object.assign(neu, { ist: mitAbstand(n, neu), soll: undefined }); }
    // KOR.4: der Satz je Traufseite (Dachaufbauten) hinter dem Zähler
    const zuletzt = k('9').at(-1) as IvhbPunkt & { textDazu?: string };
    if (zuletzt.textDazu) { zuletzt.text = `${zuletzt.text ?? ''}${zuletzt.textDazu}`; delete zuletzt.textDazu; }
  }
  // DAR.7: the other Masse without Urteil whose view needs no value: the Geschosszahlen (storeys) and the shares (rooms), grey
  const ohneUrteil = new Map<string, PaketOhneUrteil[]>();
  for (const z of paket.ohneUrteil ?? []) {
    if (IVHB_MASSE.has(z.mass) || weitere.has(z.mass) || z.zustand === ZUSTAND_TEXT.keineLinie) continue;
    if (!RAUM_MASSE.has(z.mass) && !d?.zaehlt?.[z.mass]) continue;
    // KOR.4 (David 11.12.): regelt die Zone nur die Summe (Dach- und Attikageschosse geprüft), stehen Dach- und Attikageschosse nicht einzeln da
    if (EINZELN_IN_SUMME.has(z.mass) && paket.urteile.some((u) => u.mass === 'dachUndAttikageschossZahl')) continue;
    ohneUrteil.set(z.mass, [...(ohneUrteil.get(z.mass) ?? []), z]);
  }
  for (const [m, zs] of ohneUrteil) {
    if (RAUM_MASSE.has(m)) {
      if ((d?.raeume.length ?? 0) === 0) continue;
      k('9').push({ nr: `9.${++i}`, titel: massName(m), urteil: 'offen', zustand: zustandText(zs), ist: zustandText(zs), masslinie: 'raeume' });
      continue;
    }
    const g = mitGeschossen(m);
    if (g.masslinie) k('9').push(zustandGeschosse(`9.${++i}`, massName(m), zs, [], g));
  }
  // DAR.8: the Kleinbaute whose use is not checkable (R3): its Seiten grey, at the point of its Gebäudeabstand or a point of its own
  const kb = 'gebaeudeAbstandKleinbaute';
  if (zustandOrte(r3Seiten(kb)).length > 0) mitZustandSeiten(k('9'), k('9').find((p) => p.titel === massName(kb))?.nr ?? `9.${++i}`, massName(kb), r3Seiten(kb));
  // DAR.8: the other Masse «nicht geregelt» with an Istwert and geometry (Überbauungsziffer, Kniestock, Dachneigung …), grey
  for (const m of new Set((d?.nichtGeregelt ?? []).map((x) => x.mass))) {
    if (IVHB_MASSE.has(m) || weitere.has(m) || ohneUrteil.has(m) || RAUM_MASSE.has(m) || d?.zaehlt?.[m]) continue;
    const p = ngPunkt(`9.${i + 1}`, massName(m), m, '', mitBild);
    if (p) { k('9').push(p); i++; }
  }
}

/** Geschosszahlen, die in der Summe «Dach- und Attikageschosse» stecken. */
const EINZELN_IN_SUMME = new Set(['dachgeschossZahl', 'attikageschossZahl']);
/** The shares of Gewerbe and Wohnen: their 3D view colours the rooms by ivhb-ableitung:teilGewerbeanteil (DAR.1). */
const RAUM_MASSE = new Set(['gewerbeanteilGeschossflaeche', 'gewerbeanteil', 'wohnanteil', 'gewerbeanteilZulaessig']);

/** The masses chapters 4 to 8 show (`kapitelAusPaket`); every other Urteil of the Prüfpaket goes to chapter 9. */
const IVHB_MASSE = new Set([
  'gebaeudeLaenge', 'gebaeudeBreite', 'gesamtHoehe', 'fassadenHoehe', 'lichteHoehe', 'lichteHoeheHalbeFlaeche',
  'vollgeschossZahl', 'untergeschossZahl', 'dachUndAttikageschossZahl', 'grenzAbstand', 'grenzAbstandEcke', 'gebaeudeAbstandGebaeude',
  'baulinienUeberschreitung', 'gewaesserraumUeberschneidung', 'ausnuetzungsziffer', 'baumassenziffer',
]);

/** ATT.1: die Linien des Kerns zum Rücksprung dieser Geschosse; Zahl aus dem Paket, kein eigenes min. undefined ohne Linie. */
export function attikaRuecksprung(d: { attika?: Record<string, { ruecksprung?: number; verlangt?: number; linie?: { von: PunktMesslinie['von']; nach: PunktMesslinie['nach'] } }> } | undefined, guids: readonly string[]): IvhbPunkt | undefined {
  const messlinien = guids.flatMap((guid) => {
    const a = d?.attika?.[guid];
    return a?.linie && a.ruecksprung !== undefined ? [{ fokus: guid, ...a.linie, laenge: a.ruecksprung, ok: true, text: `Rücksprung ${a.ruecksprung.toFixed(2).replace('.', ',')} m${a.verlangt !== undefined ? ` (min ${a.verlangt.toFixed(2).replace('.', ',')} m)` : ''}` }] : [];
  });
  return messlinien.length ? { nr: '6.3', titel: 'Rücksprung', urteil: 'offen', masslinie: 'messlinie', messlinien, text: '' } : undefined;
}

/** David 15.12.: die Herkunft steht oben im Panel (Zone); nur ein Wert, der NICHT aus der Zonendatei kommt, sagt es beim Wert. */
export function herkunftZusatz(p: Pick<IvhbPunkt, 'herkunft' | 'fundstellen'>): string | undefined {
  if (/atlas/i.test(p.herkunft?.text ?? '')) return 'Atlas-Vorschlag, nicht geprüft';
  const f = p.fundstellen ?? [];
  return f.length && !f.some((x) => /BZO/i.test(x)) && f.some((x) => /PBG|ABV|§/.test(x)) ? 'Kanton' : undefined;
}

/** David 16.12.: die IVHB (BPUK), wie in der Ontologie `erl:IVHB rdfs:seeAlso`. */
export const IVHB_URL = 'https://www.bpuk.ch/fileadmin/Dokumente/bpuk/public/de/konkordate/ivhb/Interkantonale_Vereinbarung_ueber_die_Harmonisierung_der_Baubegriffe.pdf';
/** Seite im PDF, auf der die Ziffer von Anhang 1 beginnt (nachgesehen in der BPUK-Fassung). */
const IVHB_SEITE: Readonly<Record<string, number>> = { '4': 4, '5': 5, '6': 5, '7': 6, '8': 7 };
/** Ziffer und Link zu einem Kapitel; «Weitere Prüfgrössen» (9) hat keine. */
export function ivhbZiffer(nr: string): { text: string; url: string } | undefined {
  const seite = IVHB_SEITE[nr];
  return seite ? { text: `IVHB Ziff. ${nr}`, url: `${IVHB_URL}#page=${seite}` } : undefined;
}

/**
 * ALT.1/D42 (David 1.12.: «alle fenster und panel umstellen auf unseren prüfweg»): the feedback «Ergebnis nach IVHB» from the
 * Prüfpaket alone, without the viewer's own check. Chapters 4 to 8 as `kapitelAusPaket`; chapter 9 «Weitere Prüfgrössen» has
 * every other Urteil of the Prüfpaket (e.g. Dachaufbauten), so that no Urteil is missing. Chapters 1
 * to 3 (Terrain, Gebäude, Gebäudeteile) came only from the old check and are not shown. `quelle`: where the limits come from
 * (the Soll of the run, e.g. «Zonendatei Bassersdorf W2L 1.5»).
 */
export function baueIvhbAusPaket(paket: PaketWerte, quelle?: string): IvhbKapitel[] {
  const kapitel: Array<{ nr: string; titel: string; punkte: IvhbPunkt[] }> = [
    { nr: '4', titel: 'Längenbegriffe, Längenmasse', punkte: [] },
    { nr: '5', titel: 'Höhenbegriffe, Höhenmasse', punkte: [] },
    { nr: '6', titel: 'Geschosse', punkte: [] },
    { nr: '7', titel: 'Abstände und Abstandsbereiche', punkte: [] },
    { nr: '8', titel: 'Nutzungsziffern', punkte: [] },
    { nr: '9', titel: 'Weitere Prüfgrössen', punkte: [] },
  ];
  const k = (nr: string) => kapitel.find((c) => c.nr === nr)!.punkte;
  // the model's buildings («*»: every IfcBuilding), as without a building list in the old result
  kapitelAusPaket(k, paket, [{ guid: ALLE, typ: 'IfcBuilding', label: 'Gebäude' }]);
  const herkunft: Herkunft | undefined = quelle ? { text: quelle, links: [] } : undefined;
  return kapitel
    .filter((c) => c.punkte.length > 0)
    .map((c) => ({
      ...c,
      punkte: c.punkte.map((p) => ({ ...p, ...(p.text ? { text: ohneNummern(p.text) } : {}), ...(p.masslinieFehlt ? { masslinieFehlt: ohneNummern(p.masslinieFehlt) } : {}), ...(p.masslinieVerworfen ? { masslinieVerworfen: ohneNummern(p.masslinieVerworfen) } : {}), ...(herkunft && p.soll !== undefined ? { herkunft } : {}) })),
      urteil: schlechtestes(c.punkte.map((p) => p.urteil)),
    }));
}
