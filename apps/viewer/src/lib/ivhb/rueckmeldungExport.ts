/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The feedback «Ergebnis nach IVHB» as a file to pass on: an HTML page (opens in any browser, links clickable) and a PDF
 * (A4, a table per chapter, the documents listed with their links). Same content as the window: per point the measured
 * value, the limit with its origin and the verdict.
 */

import type { IvhbKapitel } from './ivhbGliederung';
import { lageplanAlsPng } from './berichtLageplan';
import { URTEIL_TEXT, type Urteil } from '@/lib/rdf/klartext';

export interface RueckmeldungKopf {
  adresse: string;
  zone?: string;
  /** E.g. «25.11.2026, 18:04». */
  erstellt: string;
  /** UI.5: der Lageplan als SVG-Text (`berichtLageplan.ts`), wo das Modell einen hat */
  lageplan?: string;
}

const maskiere = (t: string): string => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** A link target only for http(s) (TS.V10): no `javascript:`, `data:` or other schemes in the exported page or PDF. */
export function sichereUrl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : undefined;
  } catch {
    return undefined;
  }
}

/** UI.5: die Rechtsgrundlagen eines Punkts (Stellen mit amtlicher Quelle) als Links, wie im Fenster. */
function gesetzeLinks(p: IvhbKapitel['punkte'][number]): Array<{ titel: string; url: string }> {
  return (p.rechtsgrundlagen ?? []).flatMap((r) => (r.art === 'stelle' && r.link ? [{ titel: r.label, url: r.link }] : []));
}

const FARBE: Record<Urteil, string> = { ok: '#15803d', verletzt: '#b91c1c', knapp: '#b45309', offen: '#6b7280' };

/** The feedback as a complete HTML page. */
export function rueckmeldungAlsHtml(kapitel: readonly IvhbKapitel[], kopf: RueckmeldungKopf): string {
  const kap = kapitel
    .map((c) => {
      const zeilen = c.punkte
        .map((p) => {
          const links = [...(p.herkunft?.links ?? []).map((l) => ({ titel: l.titel, url: l.url })), ...gesetzeLinks(p)]
            .map((l) => {
              const url = sichereUrl(l.url);
              return url ? `<a href="${maskiere(url)}" target="_blank" rel="noopener noreferrer">${maskiere(l.titel)}</a>` : maskiere(l.titel);
            })
            .join('<br>');
          return `<tr>
  <td><strong>${maskiere(p.titel)}</strong>${p.text ? `<div class="klein">${maskiere(p.text)}</div>` : ''}</td>
  <td class="zahl">${maskiere(p.ist ?? '–')}</td>
  <td class="zahl">${maskiere(p.soll ?? '–')}</td>
  <td style="color:${FARBE[p.urteil]}">${maskiere(URTEIL_TEXT[p.urteil])}</td>
  <td class="klein">${p.soll ? maskiere(p.herkunft?.text ?? 'von der Prüfung nicht angegeben') : '–'}${links ? `<div>${links}</div>` : ''}</td>
</tr>`;
        })
        .join('\n');
      return `<h2><span style="color:${FARBE[c.urteil]}">${URTEIL_TEXT[c.urteil].slice(0, 1)}</span> ${maskiere(c.titel)}</h2>
<table>
<thead><tr><th>Begriff</th><th>Gemessen</th><th>Grenzwert</th><th>Urteil</th><th>Herkunft des Grenzwerts</th></tr></thead>
<tbody>
${zeilen}
</tbody>
</table>`;
    })
    .join('\n');
  return `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Baurecht-Prüfung – ${maskiere(kopf.adresse)}</title>
<style>
  body { font-family: system-ui, -apple-system, "Segoe UI", sans-serif; color: #111827; background: #fff; margin: 24px auto; max-width: 1000px; padding: 0 16px; font-size: 14px; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  h2 { font-size: 16px; margin: 24px 0 6px; }
  .kopf { color: #4b5563; margin-bottom: 8px; }
  table { border-collapse: collapse; width: 100%; }
  th, td { border-bottom: 1px solid #e5e7eb; padding: 6px 8px; text-align: left; vertical-align: top; }
  th { background: #f3f4f6; font-weight: 600; }
  .nr { color: #6b7280; white-space: nowrap; }
  .zahl { white-space: nowrap; font-variant-numeric: tabular-nums; }
  .klein { font-size: 12px; color: #4b5563; }
  a { color: #1d4ed8; }
  footer { margin-top: 24px; font-size: 12px; color: #6b7280; }
  @media print { body { margin: 0; } a { color: inherit; } }
</style>
</head>
<body>
<h1>Baurecht-Prüfung: Ergebnis nach IVHB</h1>
<div class="kopf">${maskiere(kopf.adresse)}${kopf.zone ? ` · ${maskiere(kopf.zone)}` : ''}<br>Erstellt am ${maskiere(kopf.erstellt)}</div>
${kopf.lageplan ? `<figure style="margin:12px 0">${kopf.lageplan}<figcaption class="klein">Lageplan: Gebäude, Parzelle und Baulinien mit dem nächsten Abstand zu jeder Grenze (Ausschnitt, nicht massstäblich beschriftet).</figcaption></figure>
` : ''}${kap}
<footer>Gegliedert wie die IVHB (Anhang 1, Begriffe und Messweisen), nur die gewählten Themen. Erstellt mit IFC-Lite (Baurecht-Prüfung).</footer>
</body>
</html>
`;
}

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

/** The feedback as a PDF (A4 portrait): a table per chapter, then the documents with their links. */
export async function rueckmeldungAlsPdf(kapitel: readonly IvhbKapitel[], kopf: RueckmeldungKopf): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const autoTable = (await import('jspdf-autotable')).default;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const rand = 40;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('Baurecht-Prüfung: Ergebnis nach IVHB', rand, 42);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100);
  const kopfZeilen = doc.splitTextToSize(pdfText(`${kopf.adresse}${kopf.zone ? ` · ${kopf.zone}` : ''} · erstellt am ${kopf.erstellt}`), doc.internal.pageSize.getWidth() - 2 * rand);
  doc.text(kopfZeilen, rand, 58);
  doc.setTextColor(0);
  let y = 58 + kopfZeilen.length * 11 + 10;
  if (kopf.lageplan) {
    const png = await lageplanAlsPng(kopf.lageplan);
    if (png) {
      const b = doc.internal.pageSize.getWidth() - 2 * rand, h = Math.min(b * (png.hoehe / png.breite), 330), bb = h * (png.breite / png.hoehe);
      doc.addImage(png.daten, 'JPEG', rand, y, bb, h);
      y += h + 14;
    }
  }

  const rgb = (hex: string): [number, number, number] => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
  const dokumente = new Map<string, string>();
  for (const c of kapitel) {
    autoTable(doc, {
      startY: y,
      head: [[{ content: pdfText(c.titel), colSpan: 4, styles: { fillColor: [51, 65, 85], textColor: 255, fontStyle: 'bold' } }], ['Begriff', 'Gemessen', 'Grenzwert', 'Urteil / Herkunft des Grenzwerts']],
      body: c.punkte.map((p) => {
        for (const l of [...(p.herkunft?.links ?? []), ...gesetzeLinks(p).map((g) => ({ titel: g.titel, url: g.url }))]) {
          const url = sichereUrl(l.url);
          if (url) dokumente.set(url, l.titel);
        }
        return [
          pdfText(p.text ? `${p.titel}\n${p.text}` : p.titel),
          pdfText(p.ist ?? '–'),
          pdfText(p.soll ?? '–'),
          { content: pdfText(`${URTEIL_TEXT[p.urteil]}${p.soll ? `\n${p.herkunft?.text ?? 'Herkunft von der Prüfung nicht angegeben'}` : ''}`), styles: { textColor: rgb(FARBE[p.urteil]) } },
        ];
      }),
      margin: { left: rand, right: rand },
      styles: { fontSize: 8, cellPadding: 3, lineColor: [226, 232, 240], lineWidth: 0.5, overflow: 'linebreak' },
      headStyles: { fillColor: [241, 245, 249], textColor: 20, fontStyle: 'bold' },
      columnStyles: { 0: { cellWidth: 170 }, 1: { cellWidth: 70 }, 2: { cellWidth: 60 } },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 14;
  }

  // The documents, with clickable links.
  if (dokumente.size > 0) {
    const hoehe = doc.internal.pageSize.getHeight();
    if (y > hoehe - 80) {
      doc.addPage();
      y = 42;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('Dokumente zum Nachlesen', rand, y);
    y += 14;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    for (const [url, titel] of dokumente) {
      if (y > hoehe - 40) {
        doc.addPage();
        y = 42;
      }
      doc.setTextColor(29, 78, 216);
      doc.textWithLink(pdfText(titel), rand, y, { url });
      doc.setTextColor(100);
      doc.text(doc.splitTextToSize(url, doc.internal.pageSize.getWidth() - 2 * rand)[0], rand, y + 10);
      doc.setTextColor(0);
      y += 24;
    }
  }

  // Page numbers.
  const seiten = doc.getNumberOfPages();
  for (let i = 1; i <= seiten; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(150);
    doc.text(`Seite ${i} von ${seiten}`, doc.internal.pageSize.getWidth() - rand - 50, doc.internal.pageSize.getHeight() - 20);
  }
  doc.setTextColor(0);
  return doc.output('blob');
}
