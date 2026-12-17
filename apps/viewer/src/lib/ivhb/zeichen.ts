/** David 16.12.: die runden Zeichen für Panel und Bericht: Hinweis flieder mit «!», nicht geprüft/prüfbar dunkelviolett mit «?». */
export const ZEICHEN = {
  ok: { farbe: '#16a34a', symbol: '✓' },
  verletzt: { farbe: '#dc2626', symbol: '✗' },
  knapp: { farbe: '#d97706', symbol: '≈' },
  offen: { farbe: '#6b7280', symbol: '–' },
  // flieder, so dunkel, dass das weisse Zeichen lesbar bleibt
  hinweis: { farbe: '#8e63a6', symbol: '!' },
  nichtPruefbar: { farbe: '#4b2c6f', symbol: '?' },
} as const;
export type ZeichenArt = keyof typeof ZEICHEN;

/** Das Zeichen einer Prüfung: «nicht prüfbar» hat sein eigenes, sonst das des Urteils. */
export const zeichenVon = (p: { urteil: keyof typeof ZEICHEN; zustand?: string }): ZeichenArt =>
  p.urteil === 'offen' && p.zustand?.includes('nicht prüfbar') ? 'nichtPruefbar' : p.urteil;

/** PDF.1: das Wort zum Zeichen in der Spalte «Urteil» des Prüfberichts. */
export const ZEICHEN_WORT: Record<ZeichenArt, string> = { ok: 'erfüllt', verletzt: 'verletzt', knapp: 'knapp', offen: 'kein Grenzwert', hinweis: 'Hinweis', nichtPruefbar: 'nicht prüfbar' };

/** PDF.1: das Zeichen als SVG-Text (gefüllter Kreis, weisses fettes Zeichen; Haken und Kreuz als Linien, damit keine Schrift nötig ist). */
export function urteilIconSvg(art: ZeichenArt, px = 14): string {
  const { farbe, symbol } = ZEICHEN[art];
  const innen = art === 'ok'
    ? '<path d="M4.5 8.2 L7 10.6 L11.6 5.6" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>'
    : art === 'verletzt'
      ? '<path d="M5.2 5.2 L10.8 10.8 M10.8 5.2 L5.2 10.8" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round"/>'
      : `<text x="8" y="12" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="11" font-weight="bold" fill="#fff">${symbol}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="${px}" height="${px}" role="img" aria-label="${ZEICHEN_WORT[art]}"><circle cx="8" cy="8" r="7.5" fill="${farbe}"/>${innen}</svg>`;
}

/** Die Teile von jsPDF, die das Zeichen braucht. */
interface PdfZeichner {
  setFillColor(r: number, g: number, b: number): unknown;
  setDrawColor(r: number, g: number, b: number): unknown;
  setLineWidth(w: number): unknown;
  circle(x: number, y: number, r: number, stil: string): unknown;
  line(x1: number, y1: number, x2: number, y2: number): unknown;
  setTextColor(r: number, g?: number, b?: number): unknown;
  setFont(name: string, stil: string): unknown;
  setFontSize(s: number): unknown;
  text(t: string, x: number, y: number, o?: { align?: 'center' }): unknown;
}

/** PDF.1: das Zeichen im PDF (Mittelpunkt x, y; Radius r in pt). Haken und Kreuz als Linien (Helvetica kennt ✓ und ✗ nicht), «≈» als «~». */
export function urteilIconPdf(doc: PdfZeichner, art: ZeichenArt, x: number, y: number, r = 5): void {
  const f = ZEICHEN[art].farbe;
  doc.setFillColor(parseInt(f.slice(1, 3), 16), parseInt(f.slice(3, 5), 16), parseInt(f.slice(5, 7), 16));
  doc.circle(x, y, r, 'F');
  const s = r / 8;
  if (art === 'ok' || art === 'verletzt') {
    doc.setDrawColor(255, 255, 255);
    doc.setLineWidth(1.6 * s);
    if (art === 'ok') {
      doc.line(x - 3.5 * s, y + 0.2 * s, x - 1 * s, y + 2.6 * s);
      doc.line(x - 1 * s, y + 2.6 * s, x + 3.6 * s, y - 2.4 * s);
    } else {
      doc.line(x - 2.8 * s, y - 2.8 * s, x + 2.8 * s, y + 2.8 * s);
      doc.line(x + 2.8 * s, y - 2.8 * s, x - 2.8 * s, y + 2.8 * s);
    }
    doc.setDrawColor(0, 0, 0);
    return;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(r * 1.7);
  doc.setTextColor(255, 255, 255);
  doc.text(art === 'knapp' ? '~' : ZEICHEN[art].symbol, x, y + r * 0.6, { align: 'center' });
  doc.setTextColor(0, 0, 0);
  doc.setFont('helvetica', 'normal');
}
