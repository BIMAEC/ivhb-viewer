/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The feedback «Ergebnis nach IVHB» as a PDF to pass on (David 16.12.: nur noch PDF, kein HTML).
 * PDF.1 (David 16.12.2026, Vorlage): A4 hoch, oben links das Logo, oben rechts das Datum der Prüfung, ohne Trennlinien; unten links
 * zweizeilig «Prüfergebnis der Baurechtsvorprüfung» / «aus ivhb-check.ch», rechts die Seitenzahl. Arial (Helvetica, gleiche Masse):
 * Titel 14 pt fett, Untertitel 11 pt fett, Text und Tabellen 10 pt. Tabellen mit vollem dünnem Gitter, hellgrauer Kopfzeile und
 * «Tabelle n: …» darüber; das Urteil als erste Spalte mit dem Zeichen der Prüfung; die Rechtsgrundlage mit unterstrichenem Link in der
 * Zeile der Prüfgrösse; «nicht anwendbar» je Abschnitt am Ende, grau. Grafiken: der Lageplan aus dem Prüfpaket, sonst je Prüfgrösse
 * unter ihrer Zeile die 3D-Ansicht des Viewers wie nach dem Klick.
 */

import { IVHB_URL, herkunftZusatz, ivhbZiffer } from './ivhbGliederung';
import type { IvhbKapitel, IvhbPunkt } from './ivhbGliederung';
import { svgAlsPng } from './berichtLageplan';
import { ZEICHEN_WORT, urteilIconPdf, zeichenVon } from './zeichen';
import { vereinigteRechtsgrundlagen } from './rechtsgrundlage';

/** David 18.12.: eine Tabelle aus dem Panel (Ausnützung, Gewerbeanteil) neben ihrer Prüfgrösse; die Werte sind die des Panels, nichts wird neu gerechnet. */
export interface PdfTabelle {
  titel: string;
  kopf: string[];
  /** Spalte, vor der ein Farbfeld steht (Farbe je Zeile) */
  farbeSpalte?: number;
  breiten?: Array<number | 'auto'>;
  zeilen: Array<{ zellen: string[]; farbe?: [number, number, number]; fett?: boolean }>;
}

export interface RueckmeldungKopf {
  adresse: string;
  zone?: string;
  /** Datum der Prüfung, z. B. «16.12.2026» (oben rechts auf jeder Seite). */
  erstellt: string;
  /** UI.5: der Lageplan als SVG-Text (`berichtLageplan.ts`), wo das Modell einen hat */
  lageplan?: string;
  /** PDF.1: je Prüfgrösse (Schlüssel `punktSchluessel`) die 3D-Ansicht des Viewers nach dem Klick, als JPEG-Daten-URL */
  ansichten?: Record<string, string>;
  /** PDF.1: das Logo als SVG-Text */
  logo?: string;
  /** PDF.1 (David 16.12.: «im PDF einfach die Tabelle»): zur lichten Höhe die Räume je Prüfgrösse (Schlüssel `punktSchluessel`) */
  raumhoehen?: Record<string, RaumhoehenZeile[]>;
  /** David 18.12.: die Tabellen des Panels je Prüfgrösse (Schlüssel `punktSchluessel`), unter ihr */
  tabellen?: Record<string, PdfTabelle[]>;
  /** David 18.12.: Einzelwerte je Prüfgrösse (UG: Ausragung, Dachgeschoss: Kniestock, Attika: Rücksprung), je einer eine Zeile unter ihr */
  details?: Record<string, string[]>;
  /** HZU.1 (UI.2): die Hinweise je Prüfgrösse (`punktSchluessel`), wie im Panel gebündelt; je einer eine Zeile unter ihr */
  hinweise?: Record<string, string[]>;
  /** UI.2 (David 16.12.): Ergebniskopf, vier Kacheln und eine graue Zeile «nicht relevant» */
  zahlen?: { verletzt: number; erfuellt: number; nichtPruefbar: number; hinweise: number; nichtGeregelt: number; nichtAnwendbar: number; keineLinie: number };
  /** UI.2 (`nichtAnwendbarZeilen`): «nicht anwendbar» je Abschnitt (4 bis 9), eine Zeile je Grösse und Grund */
  nichtAnwendbar?: ReadonlyArray<{ abschnitt: string; text: string }>;
}

/** Eine Zeile der Raumtabelle zur lichten Höhe: Werte aus dem Prüfpaket, Geschoss und Name aus dem Modell. */
export interface RaumhoehenZeile { geschoss: string; raum: string; lichteHoehe: string; urteil: string; ok?: boolean }

/** Die graue Zeile unter den Kacheln: was kein Urteil trägt, Teile mit 0 weggelassen; leer, wenn alles 0. */
export function nichtRelevantText(z: NonNullable<RueckmeldungKopf['zahlen']>): string {
  const teile = [[z.nichtGeregelt, 'nicht geregelt'], [z.nichtAnwendbar, 'nicht anwendbar'], [z.keineLinie, 'keine Linie']].filter(([n]) => (n as number) > 0) as Array<[number, string]>;
  return teile.length ? `${teile.reduce((s, [n]) => s + n, 0)} nicht relevant (${teile.map(([n, t]) => `${n} ${t}`).join(' · ')})` : '';
}

/** Fusszeile links, zweizeilig (Vorlage David 16.12.) */
export const FUSSZEILE = ['Prüfergebnis der Baurechtsvorprüfung', 'aus ivhb-check.ch'] as const;

/** Schlüssel einer Prüfgrösse für ihre Ansicht (Nummer und Titel; dieselbe Nummer kommt mehrmals vor). */
export const punktSchluessel = (p: Pick<IvhbPunkt, 'nr' | 'titel'>): string => `${p.nr} ${p.titel}`;

/** PDF.1 (David 16.12.): «Variante A» kommt im Bericht nicht vor. */
export const ohneVariante = (t: string): string => t.replace(/\bVariante [AB]\s*·\s*/g, '').replace(/\s*·?\s*\bVariante [AB]\b/g, '').trim();

/** A link target only for http(s) (TS.V10): no `javascript:`, `data:` or other schemes in the PDF. */
export function sichereUrl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Die Rechtsgrundlage eines Punkts in einer Liste (UI.2, `vereinigteRechtsgrundlagen`: Stellen mit Link und Fundstellen vereinigt,
 * Schreibweise «§ 271 PBG»), dazu die Dokumente der Herkunft (z. B. ÖREB-Auszug), ohne doppelte.
 */
export function rechtsquellen(p: IvhbPunkt): Array<{ titel: string; url?: string }> {
  const alle = [
    ...vereinigteRechtsgrundlagen(p).map((g) => (g.art === 'stelle' ? { titel: g.label, url: sichereUrl(g.link) } : { titel: `Begründung: ${g.text}`, url: undefined })),
    ...(p.herkunft?.links ?? []).map((l) => ({ titel: l.titel, url: sichereUrl(l.url) })),
  ];
  const gesehen = new Set<string>();
  return alle.filter((q) => (gesehen.has(q.titel) ? false : (gesehen.add(q.titel), true)));
}

const grenzwert = (p: IvhbPunkt) => `${p.soll ?? '–'}${p.soll && herkunftZusatz(p) ? ` (${herkunftZusatz(p)})` : ''}`;

const LAGEPLAN_TEXT = 'Lageplan: Parzelle, Baulinien, Gebäude, je Grenze der Grenzabstand und der massgebende Gebäudeabstand aus dem Prüfpaket (nicht massstäblich).';
/** Der Lageplan kommt nach den Abständen (Kapitel 7), sonst ans Ende. */
const lageplanNach = (kapitel: readonly IvhbKapitel[]) => (kapitel.some((c) => c.nr === '7') ? '7' : kapitel[kapitel.length - 1]?.nr);

/**
 * The standard fonts of the PDF know only the Latin-1 signs (plus a few like «–»): the check marks and the comparison signs
 * are written out.
 */
export function pdfText(t: string): string {
  return t
    .replace(/✓\s*/g, '')
    .replace(/✗\s*/g, '')
    .replace(/≈/g, '~')
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=')
    .replace(/[^\x00-\xFF–—‘’“”„…•€]/g, '');
}

type Png = { daten: string; breite: number; hoehe: number };

/** «nicht anwendbar» je Kapitel: ein Abschnitt, den es im Bericht nicht gibt, gibt seine Zeilen an den letzten ab (wie im Panel). */
export function nichtAnwendbarJeKapitel(kapitel: readonly IvhbKapitel[], na: RueckmeldungKopf['nichtAnwendbar'] = []): Map<string, string[]> {
  const da = new Set(kapitel.map((c) => c.nr)), letzter = kapitel.at(-1)?.nr;
  const aus = new Map<string, string[]>();
  for (const z of na) {
    const nr = da.has(z.abschnitt) ? z.abschnitt : letzter;
    if (nr) aus.set(nr, [...(aus.get(nr) ?? []), z.text]);
  }
  return aus;
}

/** Farben der Vorlage (RGB) */
const KOPF_GRAU = [231, 230, 230] as const, LINK = [31, 56, 100] as const, GRAU = [118, 118, 118] as const, DUNKELGRAU = [64, 64, 64] as const;

/** The feedback as a PDF (A4 portrait, Vorlage PDF.1). Schrift Helvetica (die PDF-Standardschrift mit den Massen von Arial). */
export async function rueckmeldungAlsPdf(kapitel: readonly IvhbKapitel[], kopf: RueckmeldungKopf): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const autoTable = (await import('jspdf-autotable')).default;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const rand = 40, oben = 72, unten = 56, PT = 10, TITEL = 14, UNTERTITEL = 11, KLEIN = 8, LINIE = 0.75, PAD = 6;
  const breite = doc.internal.pageSize.getWidth(), hoehe = doc.internal.pageSize.getHeight(), nutz = breite - 2 * rand;
  const schrift = (pt: number, art: 'normal' | 'bold' = 'normal', farbe: readonly number[] = [0, 0, 0]) => {
    doc.setFont('helvetica', art);
    doc.setFontSize(pt);
    doc.setTextColor(farbe[0]!, farbe[1]!, farbe[2]!);
  };
  schrift(PT);

  const png = async (svg: string | undefined): Promise<Png | undefined> => (svg ? svgAlsPng(svg).catch(() => undefined) : undefined);
  const logo = await png(kopf.logo);
  const lageplan = await png(kopf.lageplan);
  const ansichten = new Map<string, Png>();
  for (const [k, d] of Object.entries(kopf.ansichten ?? {})) {
    const b = await bildGroesse(d).catch(() => undefined);
    if (b) ansichten.set(k, b);
  }
  const naJe = nichtAnwendbarJeKapitel(kapitel, kopf.nichtAnwendbar);

  /** UI.2 (David 16.12.): Text auf der Grundlinie y als Link, dunkelblau und unterstrichen, in der aktuellen Schrift; gibt das Ende zurück. */
  const linkAuf = (x: number, yl: number, text: string, url: string): number => {
    const t = pdfText(text), w = doc.getTextWidth(t), h = doc.getFontSize();
    doc.setTextColor(LINK[0], LINK[1], LINK[2]);
    doc.text(t, x, yl);
    doc.setDrawColor(LINK[0], LINK[1], LINK[2]);
    doc.setLineWidth(0.5);
    doc.line(x, yl + 1.5, x + w, yl + 1.5);
    doc.link(x, yl - h * 0.8, w, h, { url });
    doc.setTextColor(0, 0, 0);
    return x + w;
  };
  /** Text auf der Grundlinie y in der aktuellen Schrift; gibt das Ende zurück. */
  const textAuf = (x: number, yl: number, text: string): number => { const t = pdfText(text); doc.text(t, x, yl); return x + doc.getTextWidth(t); };

  let y = oben;
  schrift(TITEL, 'bold');
  // «IVHB» in der Überschrift als Link auf die Vereinbarung (wie im Panel)
  linkAuf(textAuf(rand, y, 'Baurechtsvorprüfung: Ergebnis nach '), y, 'IVHB', IVHB_URL);
  // Untertitel: Parzelle und Zone
  schrift(UNTERTITEL, 'bold');
  const zone = kopf.zone ? ohneVariante(kopf.zone) : '';
  const kopfZeilen = doc.splitTextToSize(pdfText(`${kopf.adresse}${zone ? ` · ${zone}` : ''}`), nutz);
  doc.text(kopfZeilen, rand, y + 18);
  schrift(PT);
  y += 18 + kopfZeilen.length * 13 + 10;

  // Ergebniskopf (UI.2, David 16.12.): vier Kacheln in einer Zeile, darunter klein und grau, was nicht relevant ist
  if (kopf.zahlen) {
    const z = kopf.zahlen, luft = 8, kb = (nutz - 3 * luft) / 4, kh = 34;
    const kacheln: Array<[number, string, Parameters<typeof urteilIconPdf>[1]]> = [
      [z.verletzt, 'verletzt', 'verletzt'], [z.erfuellt, 'erfüllt', 'ok'], [z.nichtPruefbar, 'nicht prüfbar', 'nichtPruefbar'], [z.hinweise, 'Hinweise', 'hinweis'],
    ];
    kacheln.forEach(([n, text, art], i) => {
      const x = rand + i * (kb + luft);
      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(LINIE);
      doc.rect(x, y, kb, kh);
      urteilIconPdf(doc, art, x + 13, y + kh / 2, 6);
      schrift(TITEL, 'bold');
      doc.text(String(n), x + 25, y + kh / 2 + 5);
      const nb = doc.getTextWidth(String(n));
      schrift(PT);
      doc.text(pdfText(text), x + 25 + nb + 6, y + kh / 2 + 3.5);
    });
    y += kh + 4;
    const nr = nichtRelevantText(z);
    if (nr) {
      schrift(KLEIN + 1, 'normal', GRAU);
      doc.text(pdfText(nr), rand, y + 10);
      schrift(PT);
      y += 14;
    }
    y += 16;
  } else y += 6;

  let tabelle = 0, abbildung = 0;
  const lageNach = lageplan ? lageplanNach(kapitel) : undefined;
  const zeigeLageplan = (b: Png) => {
    abbildung++;
    const text = doc.splitTextToSize(pdfText(`Abbildung ${abbildung}: ${LAGEPLAN_TEXT}`), nutz);
    const h = Math.min(nutz * (b.hoehe / b.breite), 500), w = h * (b.breite / b.hoehe);
    if (y + h + text.length * 11 + 10 > hoehe - unten) {
      doc.addPage();
      y = oben;
    }
    doc.addImage(b.daten, 'JPEG', rand, y, w, h);
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(LINIE);
    doc.rect(rand, y, w, h);
    y += h + 12;
    schrift(KLEIN + 1);
    doc.text(text, rand, y);
    schrift(PT);
    y += text.length * 11 + 8;
  };

  // Link: dunkelblau und unterstrichen, Zeile für Zeile (autotable: erste Grundlinie bei Oberkante + 0,85 × Schrift, Zeilenabstand 1,15)
  const unterstreiche = (x: number, yOben: number, zeilen: string[]) => {
    doc.setDrawColor(LINK[0], LINK[1], LINK[2]);
    doc.setLineWidth(0.5);
    zeilen.forEach((z, i) => {
      const yl = yOben + PT * 0.85 + i * PT * 1.15 + 1.2;
      doc.line(x, yl, x + doc.getTextWidth(z), yl);
    });
  };

  const SPALTEN = { 0: { cellWidth: 76 }, 1: { cellWidth: 'auto' as const }, 2: { cellWidth: 72 }, 3: { cellWidth: 72 }, 4: { cellWidth: 105 } };
  /** Höhe der Ansicht unter der Zeile (pt) */
  const ANSICHT_H = 230;
  type Zeile = { p?: IvhbPunkt; quellen?: ReturnType<typeof rechtsquellen>; bild?: Png; na?: string; hinweis?: string; detail?: string };
  for (const c of kapitel) {
    // Überschrift, Tabellenbeschriftung, Kopfzeile und erste Zeile bleiben zusammen
    const p0 = c.punkte[0];
    const ersteZeile = p0 ? doc.splitTextToSize(pdfText(p0.text ? `${p0.titel}\n${p0.text}` : p0.titel), 178).length * PT * 1.15 + 2 * PAD + (ansichten.has(punktSchluessel(p0)) ? ANSICHT_H + 8 : 0) : 0;
    if (y + 60 + ersteZeile > hoehe - unten) {
      doc.addPage();
      y = oben;
    }
    urteilIconPdf(doc, zeichenVon(c), rand + 6, y - 5, 6);
    schrift(TITEL, 'bold');
    // UI.2 (David 16.12.): je Kapitel die IVHB-Ziffer als Link, z. B. «5 Höhenbegriffe, Höhenmasse (IVHB Ziff. 5)»; Kapitel 9 ohne
    const ziffer = ivhbZiffer(c.nr);
    const xt = textAuf(rand + 17, y, `${c.nr} ${c.titel}`);
    if (ziffer) textAuf(linkAuf(textAuf(xt, y, ' ('), y, ziffer.text, ziffer.url), y, ')');
    tabelle++;
    schrift(KLEIN + 1);
    doc.text(pdfText(`Tabelle ${tabelle}: Prüfgrössen zu «${c.titel}»`), rand, y + 18);
    schrift(PT);
    // je Prüfgrösse eine Zeile, darunter wo vorhanden ihre Ansicht über alle Spalten; am Ende «nicht anwendbar», grau. Eine
    // Raumtabelle (lichte Höhe) unterbricht die Tabelle: danach geht sie ohne Kopfzeile weiter.
    const teile: Array<{ zeilen: Zeile[] } | { raeume: RaumhoehenZeile[] } | { tab: PdfTabelle }> = [{ zeilen: [] }];
    const aktuell = () => { const t = teile.at(-1)!; if ('zeilen' in t) return t.zeilen; const n: Zeile[] = []; teile.push({ zeilen: n }); return n; };
    for (const p of c.punkte) {
      aktuell().push({ p, quellen: rechtsquellen(p) });
      for (const detail of kopf.details?.[punktSchluessel(p)] ?? []) aktuell().push({ detail });
      for (const hinweis of kopf.hinweise?.[punktSchluessel(p)] ?? []) aktuell().push({ hinweis });
      const b = ansichten.get(punktSchluessel(p));
      if (b) aktuell().push({ p, bild: b });
      const r = kopf.raumhoehen?.[punktSchluessel(p)];
      if (r?.length) teile.push({ raeume: r });
      for (const tab of kopf.tabellen?.[punktSchluessel(p)] ?? []) teile.push({ tab });
    }
    for (const na of naJe.get(c.nr) ?? []) aktuell().push({ na });
    let ersterTeil = true;
    const STIL = {
      theme: 'grid' as const,
      margin: { left: rand, right: rand, top: oben, bottom: unten },
      styles: { font: 'helvetica', fontSize: PT, cellPadding: PAD, lineColor: [0, 0, 0] as [number, number, number], lineWidth: LINIE, overflow: 'linebreak' as const, textColor: 0, fillColor: [255, 255, 255] as [number, number, number], valign: 'top' as const, halign: 'left' as const, minCellHeight: 22 },
      headStyles: { fillColor: [KOPF_GRAU[0], KOPF_GRAU[1], KOPF_GRAU[2]] as [number, number, number], textColor: 0, fontStyle: 'bold' as const },
      rowPageBreak: 'avoid' as const,
      tableLineColor: [0, 0, 0] as [number, number, number],
      tableLineWidth: LINIE,
    };
    let startY = y + 26;
    for (const teil of teile) {
      if ('tab' in teil) {
        // Tabelle des Panels (Ausnützung, Gewerbeanteil): Beschriftung, Kopfzeile und die ersten Zeilen bleiben zusammen
        const t = teil.tab;
        tabelle++;
        if (startY + 20 + 22 * Math.min(4, t.zeilen.length + 1) > hoehe - unten) { doc.addPage(); startY = oben; }
        schrift(KLEIN + 1);
        doc.text(pdfText(`Tabelle ${tabelle}: ${t.titel}`), rand, startY + 12);
        schrift(PT);
        const fs = t.farbeSpalte;
        autoTable(doc, {
          ...STIL,
          startY: startY + 20,
          head: [t.kopf],
          body: t.zeilen.map((z) => z.zellen.map((c, i) => ({ content: pdfText(c), styles: { ...(z.fett ? { fontStyle: 'bold' as const } : {}), ...(i === fs && z.farbe ? { cellPadding: { top: PAD, bottom: PAD, right: PAD, left: PAD + 13 } } : {}) } }))),
          columnStyles: Object.fromEntries((t.breiten ?? []).map((b, i) => [i, { cellWidth: b }])),
          didDrawCell: (h) => {
            if (h.section !== 'body' || h.column.index !== fs) return;
            const f = t.zeilen[h.row.index]?.farbe;
            if (!f) return;
            doc.setFillColor(f[0], f[1], f[2]);
            doc.setDrawColor(0, 0, 0);
            doc.rect(h.cell.x + PAD + 1, h.cell.y + PAD + 1, 7, 7, 'FD');
          },
        });
        startY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
        continue;
      }
      if ('raeume' in teil) {
        // Raumtabelle: Geschoss als Zwischenzeile (fett), darunter die Räume
        tabelle++;
        // Beschriftung, Kopfzeile und die ersten Räume bleiben zusammen
        if (startY + 20 + 22 * Math.min(6, teil.raeume.length + 2) > hoehe - unten) { doc.addPage(); startY = oben; }
        schrift(KLEIN + 1);
        doc.text(pdfText(`Tabelle ${tabelle}: Lichte Höhe je Raum, nach Geschoss`), rand, startY + 12);
        schrift(PT);
        const body: Array<Array<string | { content: string; colSpan: number; styles: Record<string, unknown> }>> = [];
        let geschoss: string | undefined;
        for (const r of teil.raeume) {
          if (r.geschoss !== geschoss) { geschoss = r.geschoss; body.push([{ content: pdfText(r.geschoss), colSpan: 3, styles: { fontStyle: 'bold' } }]); }
          body.push([pdfText(r.raum), pdfText(r.lichteHoehe), pdfText(r.urteil)]);
        }
        autoTable(doc, {
          ...STIL,
          startY: startY + 20,
          head: [['Raum', 'Lichte Höhe', 'Mindestmass / Urteil']],
          body,
          columnStyles: { 0: { cellWidth: 'auto' }, 1: { cellWidth: 90 }, 2: { cellWidth: 170 } },
          didParseCell: (h) => {
            if (h.section !== 'body' || h.column.index !== 2) return;
            const t = String(h.cell.raw ?? '');
            if (t.startsWith('zu niedrig')) h.cell.styles.fontStyle = 'bold';
            else if (!/^erfüllt/.test(t)) h.cell.styles.textColor = [GRAU[0], GRAU[1], GRAU[2]];
          },
        });
        startY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
        continue;
      }
      const zeilen = teil.zeilen;
      if (zeilen.length === 0) continue;
      autoTable(doc, {
        ...STIL,
        startY,
        showHead: ersterTeil ? 'everyPage' : 'never',
        head: [['Urteil', 'Prüfgrösse', 'Gemessen', 'Grenzwert', 'Rechtsgrundlage']],
        body: zeilen.map((z) => (z.bild
          ? [{ content: '', colSpan: 5, styles: { minCellHeight: ANSICHT_H + 8 } }]
          : z.na !== undefined
            ? [{ content: pdfText(`nicht anwendbar: ${z.na}`), colSpan: 5, styles: { textColor: [GRAU[0], GRAU[1], GRAU[2]] } }]
            : z.detail !== undefined
            ? [{ content: pdfText(z.detail), colSpan: 5, styles: { cellPadding: { top: PAD, bottom: PAD, right: PAD, left: PAD + 13 } } }]
            : z.hinweis !== undefined
            ? [{ content: pdfText(`Hinweis: ${z.hinweis}`), colSpan: 5, styles: { cellPadding: { top: PAD, bottom: PAD, right: PAD, left: PAD + 13 } } }]
            : [
              pdfText(ZEICHEN_WORT[zeichenVon(z.p!)]),
              pdfText(z.p!.text ? `${z.p!.titel}\n${z.p!.text}` : z.p!.titel),
              pdfText(z.p!.ist ?? '–'),
              pdfText(grenzwert(z.p!)),
              pdfText(z.quellen!.map((q) => q.titel).join('\n') || '–'),
            ])),
        columnStyles: SPALTEN,
        didParseCell: (h) => {
          if (h.section !== 'body') return;
          const z = zeilen[h.row.index];
          if (!z?.p || z.bild) return;
          if (h.column.index === 0) h.cell.styles.cellPadding = { top: PAD, bottom: PAD, right: PAD, left: PAD + 13 };
          if (h.column.index === 4 && z.quellen!.some((q) => q.url)) h.cell.styles.textColor = [LINK[0], LINK[1], LINK[2]];
        },
        didDrawCell: (h) => {
          if (h.section !== 'body') return;
          const z = zeilen[h.row.index];
          if (z?.hinweis !== undefined && h.column.index === 0) { urteilIconPdf(doc, 'hinweis', h.cell.x + PAD + 5, h.cell.y + PAD + 4, 5); return; }
          if (!z?.p) return;
          if (z.bild) {
            if (h.column.index !== 0) return;
            const w = Math.min(ANSICHT_H * (z.bild.breite / z.bild.hoehe), h.cell.width - 8);
            doc.addImage(z.bild.daten, 'JPEG', h.cell.x + 4, h.cell.y + 4, w, w * (z.bild.hoehe / z.bild.breite));
            return;
          }
          if (h.column.index === 0) urteilIconPdf(doc, zeichenVon(z.p), h.cell.x + PAD + 5, h.cell.y + PAD + 4, 5);
          if (h.column.index === 4) {
            // je Rechtsgrundlage ein Link über ihren Zeilen (umgebrochen wie in der Zelle), unterstrichen
            const zeile = PT * 1.15, x = h.cell.x + PAD;
            let n0 = 0;
            for (const q of z.quellen ?? []) {
              const stuecke = doc.splitTextToSize(pdfText(q.titel), h.cell.width - 2 * PAD) as string[];
              if (q.url) {
                doc.link(h.cell.x, h.cell.y + PAD + n0 * zeile, h.cell.width, stuecke.length * zeile, { url: q.url });
                unterstreiche(x, h.cell.y + PAD + n0 * zeile, stuecke);
              }
              n0 += stuecke.length;
            }
          }
        },
      });
      ersterTeil = false;
      startY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
    }
    y = startY + 4;
    if (c.nr === lageNach && lageplan) zeigeLageplan(lageplan);
    y += 14;
  }

  // Kopf und Fuss auf jeder Seite, ohne Trennlinien
  const seiten = doc.getNumberOfPages();
  for (let i = 1; i <= seiten; i++) {
    doc.setPage(i);
    schrift(PT);
    if (logo) {
      const h = 26, w = h * (logo.breite / logo.hoehe);
      doc.addImage(logo.daten, 'JPEG', rand, 24, w, h);
    } else doc.text('Logo', rand, 40);
    doc.text(pdfText(kopf.erstellt), breite - rand, 40, { align: 'right' });
    schrift(9, 'bold', DUNKELGRAU);
    doc.text(pdfText(FUSSZEILE[0]), rand, hoehe - 32);
    doc.text(String(i), breite - rand, hoehe - 32, { align: 'right' });
    schrift(KLEIN, 'normal', GRAU);
    doc.text(pdfText(FUSSZEILE[1]), rand, hoehe - 21);
  }
  return doc.output('blob');
}

/** Breite und Höhe eines Bilds aus einer Daten-URL (Browser); ohne Browser `undefined`. */
export async function bildGroesse(daten: string): Promise<Png | undefined> {
  if (typeof Image === 'undefined') return undefined;
  const bild = new Image();
  await new Promise<void>((ok, nein) => { bild.onload = () => ok(); bild.onerror = () => nein(new Error('3D-Ansicht nicht lesbar')); bild.src = daten; });
  return { daten, breite: bild.naturalWidth, hoehe: bild.naturalHeight };
}

/**
 * Die 3D-Ansicht, wenn sie etwas zeigt: eine Ansicht in einer Farbe (z. B. schwarz, wenn das Fenster verdeckt war) kommt nicht in
 * den Bericht. Ohne Browser `undefined`.
 */
export async function nutzbareAnsicht(daten: string | null | undefined): Promise<string | undefined> {
  if (!daten || typeof document === 'undefined') return undefined;
  const b = await bildGroesse(daten).catch(() => undefined);
  if (!b) return undefined;
  const bild = new Image();
  await new Promise<void>((ok) => { bild.onload = () => ok(); bild.onerror = () => ok(); bild.src = daten; });
  const c = document.createElement('canvas');
  c.width = 32; c.height = 32;
  const g = c.getContext('2d');
  if (!g) return daten;
  g.drawImage(bild, 0, 0, 32, 32);
  const px = g.getImageData(0, 0, 32, 32).data;
  let min = 765, max = 0;
  for (let i = 0; i < px.length; i += 4) { const v = px[i]! + px[i + 1]! + px[i + 2]!; min = Math.min(min, v); max = Math.max(max, v); }
  if (max - min < 12) return undefined;
  // verkleinert als JPEG (höchstens 1400 Pixel lang), damit der Bericht klein bleibt
  const m = Math.min(1, 1400 / Math.max(b.breite, b.hoehe));
  if (m >= 1 && daten.startsWith('data:image/jpeg')) return daten;
  const k = document.createElement('canvas');
  k.width = Math.round(b.breite * m); k.height = Math.round(b.hoehe * m);
  const kg = k.getContext('2d');
  if (!kg) return daten;
  kg.fillStyle = '#fff'; kg.fillRect(0, 0, k.width, k.height);
  kg.drawImage(bild, 0, 0, k.width, k.height);
  return k.toDataURL('image/jpeg', 0.85);
}

/**
 * PDF.1: die Masslinien liegen als SVG über der 3D-Ansicht (`MasslinienSvg`), nicht im Bild des Canvas. Für den Bericht kommen sie in
 * ihren Farben auf die Aufnahme, wie im Viewer (David 16.12.: in Farbe), die Schilder vergrössert; darunter, wo es eine gibt, die
 * Farblegende des Viewers. Nur Bild, keine Messung. `ausschnitt`: Lage des Canvas auf der Seite (CSS-Pixel); `seite`: Grösse der
 * Seite (das Overlay deckt die ganze Seite).
 */
export async function ansichtMitLinien(
  daten: string | null | undefined,
  overlay: SVGSVGElement | null,
  ausschnitt: { left: number; top: number; width: number },
  seite: { width: number; height: number },
  legende: ReadonlyArray<{ farbe: string; text: string }> = [],
): Promise<string | undefined> {
  if (!daten || typeof document === 'undefined') return undefined;
  const lade = (src: string) => new Promise<HTMLImageElement | undefined>((ok) => { const b = new Image(); b.onload = () => ok(b); b.onerror = () => ok(undefined); b.src = src; });
  const grund = await lade(daten);
  if (!grund) return undefined;
  const m = grund.naturalWidth / ausschnitt.width;
  // Legende so gross wie die Schilder (das Bild wird im Bericht verkleinert)
  const lg = Math.max(1, Math.min(2.5, 700 / ausschnitt.width * 1.6)) * m;
  const zeile = Math.round(26 * lg), spalten = legende.some((l) => l.text.length > 22) ? 1 : 2;
  const legendeH = legende.length ? Math.ceil(legende.length / spalten) * zeile + Math.round(8 * lg) : 0;
  const c = document.createElement('canvas');
  c.width = grund.naturalWidth; c.height = grund.naturalHeight + legendeH;
  const g = c.getContext('2d');
  if (!g) return daten;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(grund, 0, 0);
  if (overlay && overlay.childNodes.length > 0) {
    const kopie = overlay.cloneNode(true) as SVGSVGElement;
    kopie.removeAttribute('class');
    kopie.removeAttribute('style');
    kopie.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    kopie.setAttribute('width', String(seite.width));
    kopie.setAttribute('height', String(seite.height));
    kopie.setAttribute('viewBox', `0 0 ${seite.width} ${seite.height}`);
    // CSS-Variablen (z. B. var(--color-primary)) gelten im Bild nicht: ihr Wert auf der Seite
    const stil = getComputedStyle(overlay);
    kopie.querySelectorAll('*').forEach((e) => {
      for (const at of ['stroke', 'fill']) {
        const v = e.getAttribute(at);
        const k = v?.match(/^var\((--[\w-]+)\)$/);
        if (k) e.setAttribute(at, stil.getPropertyValue(k[1]!).trim() || '#2563eb');
      }
    });
    kopie.querySelectorAll('text').forEach((e) => e.setAttribute('font-family', 'Arial, Helvetica, sans-serif'));
    // Schilder grösser (um ihre Mitte), das Bild wird im Bericht verkleinert
    const gross = Math.max(1, Math.min(2.5, 700 / ausschnitt.width * 1.6));
    kopie.querySelectorAll('rect').forEach((r) => {
      const x = Number(r.getAttribute('x')) + Number(r.getAttribute('width')) / 2, y = Number(r.getAttribute('y')) + Number(r.getAttribute('height')) / 2;
      const t = `translate(${x} ${y}) scale(${gross}) translate(${-x} ${-y})`;
      r.setAttribute('transform', t);
      r.parentElement?.querySelector('text')?.setAttribute('transform', t);
    });
    const linien = await lade(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(kopie))}`);
    const m = c.width / ausschnitt.width;
    if (linien) g.drawImage(linien, -ausschnitt.left * m, -ausschnitt.top * m, seite.width * m, seite.height * m);
  }
  // die Farblegende des Viewers unter dem Bild
  g.font = `${Math.round(19 * lg)}px Arial, Helvetica, sans-serif`;
  g.textBaseline = 'middle';
  legende.forEach((l, i) => {
    const x = Math.round(8 * lg) + (i % spalten) * (c.width / spalten), y = grund.naturalHeight + Math.round(4 * lg) + Math.floor(i / spalten) * zeile + zeile / 2;
    const q = Math.round(15 * lg);
    g.fillStyle = l.farbe;
    g.fillRect(x, y - q / 2, q, q);
    g.strokeStyle = '#000';
    g.lineWidth = Math.max(1, m * 0.5);
    g.strokeRect(x, y - q / 2, q, q);
    g.fillStyle = '#000';
    g.fillText(l.text, x + q + Math.round(6 * lg), y);
  });
  return c.toDataURL('image/png');
}
