/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * TS.R: Schreibweise berechneter xsd:double wie Oxigraph, damit die Messwerte zeichengleich mit Python werden.
 * Oxigraph schreibt ein Double wie Rusts `Display` für f64: kürzeste Ziffern, die den Wert eindeutig wiedergeben, nie mit Exponent,
 * ganze Zahlen ohne «.0» (35, 0, 2.7, 0.0000001); dazu INF, -INF und NaN. Comunica 5.4.1 schreibt kanonisch nach XSD (2.7E0).
 * Gegenstück zu comunicaZahlenWieOxigraph in src/regeln (TS.G, xsd:decimal), gleicher Mechanismus.
 */

/** Ein Double so, wie Oxigraph es schreibt. */
export function doubleWieOxigraph(x: number): string {
  if (Number.isNaN(x)) return 'NaN';
  if (!Number.isFinite(x)) return x > 0 ? 'INF' : '-INF';
  if (x === 0) return Object.is(x, -0) ? '-0' : '0';
  const [m, e] = x.toExponential().split('e');  // kürzeste eindeutige Ziffern wie Rust
  const exp = Number(e), neg = m.startsWith('-'), d = m.replace('-', '').replace('.', '');
  const vz = neg ? '-' : '';
  if (exp < 0) return vz + '0.' + '0'.repeat(-exp - 1) + d;
  if (d.length <= exp + 1) return vz + d + '0'.repeat(exp + 1 - d.length);
  return vz + d.slice(0, exp + 1) + '.' + d.slice(exp + 1);
}

/**
 * Comunica 5.4.1 rechnet + − × ÷ für alle Zahltypen mit BigNumber (dezimal), auch für xsd:double und xsd:float
 * (actor-function-factory-term-addition u. a.). Oxigraph und XPath rechnen double nach IEEE 754: 550.8e0 + 0.8 ist dort
 * 551.5999999999999, in Comunica 551.6. Ein Argument einer geo3d-Funktion weicht dann um ein ulp ab (M0 Elgg, geo3d:trefferOben).
 * Hier rechnen double und float nativ (JS-Zahl = IEEE double); decimal und integer bleiben bei BigNumber. Builder, double, float,
 * TypeURL sind aus @comunica/utils-expression-evaluator (dieselbe Instanz wie der Motor); einmal vor dem ersten Lauf aufrufen.
 */
export function comunicaDoubleRechnen(ev: {
  Builder: { prototype: object }; double: (n: number) => unknown; float: (n: number) => unknown; TypeURL: Record<string, string>;
}): void {
  const p = ev.Builder.prototype as { arithmetic?: (...a: any[]) => any; __ieee?: boolean; onBinary(...a: any[]): any };
  if (p.__ieee || typeof p.arithmetic !== 'function') return;
  const alt = p.arithmetic;
  const nativ: Record<string, (a: number, b: number) => number> = {
    '9': (a, b) => a + b, '5': (a, b) => a - b, '14': (a, b) => a * b, '3.5': (a, b) => a / b,
  };
  p.arithmetic = function (this: any, op: (e: unknown) => (a: number, b: number) => number, invalid = true) {
    const b = alt.call(this, op, invalid);
    let f: ((a: number, b: number) => number) | undefined;
    try { f = nativ[String(op(undefined)(7, 2))]; } catch { f = undefined; }
    if (!f) return b;  // keine der vier Grundrechenarten: unverändert
    const g = f;
    return b.onBinary([ev.TypeURL.XSD_FLOAT, ev.TypeURL.XSD_FLOAT], () => (l: any, r: any) => ev.float(g(l.typedValue, r.typedValue)), invalid)
      .onBinary([ev.TypeURL.XSD_DOUBLE, ev.TypeURL.XSD_DOUBLE], () => (l: any, r: any) => ev.double(g(l.typedValue, r.typedValue)), invalid);
  };
  p.__ieee = true;
}

/**
 * Comunica schreibt berechnete xsd:double (und xsd:float, erbt) danach wie Oxigraph. `DoubleLiteral` ist die Klasse aus
 * @comunica/utils-expression-evaluator (5.x), die der Motor benutzt; sie wird übergeben, das Paket lädt nichts selbst.
 * Literale mit eigener Schreibweise (strValue, z. B. Ergebnisse der geo3d-Funktionen) bleiben, wie sie sind.
 */
export function comunicaDoubleWieOxigraph(DoubleLiteral: { prototype: object }): void {
  const p = DoubleLiteral.prototype as { specificFormatter?: (v: number) => string; __oxigraphDouble?: boolean };
  if (p.__oxigraphDouble || typeof p.specificFormatter !== 'function') return;
  p.specificFormatter = function (v: number): string { return doubleWieOxigraph(v); };
  p.__oxigraphDouble = true;
}
