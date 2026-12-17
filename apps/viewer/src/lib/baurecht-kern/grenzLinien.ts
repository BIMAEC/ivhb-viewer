/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * UI.4 (David 15.12.2026: «zu jeder grenze mindestens eine linie, die kürzeste»): zu jedem Teilstück der Grenze der eigenen Parzelle die
 * kürzeste Verbindung von der Fassadenflucht des Gebäudes. Nur Anzeige: wo der Kern zu einer Grenze schon eine Linie hat, wird nichts
 * dazugezeichnet; die übrigen kommen grau und ohne Grenzwert. Reine Geometrie in LV95 (m), kein Kern, kein Urteil.
 */

export type Pt = readonly [number, number];
export interface Strecke { von: Pt; nach: Pt }
export interface GrenzLinie { teilstueck: number; von: Pt; nach: Pt; laenge: number; /** die Linie endet an einer Baulinie vor der Grenze (Wert = Abstand zur Baulinie) */ baulinie?: true }

/** Koordinatenpaare aus LINESTRING / MULTILINESTRING (WKT, LV95) als Linienzüge. */
export function baulinienAusWkt(wkts: readonly string[]): Pt[][] {
  return wkts.flatMap((w) => [...w.matchAll(/\(([^()]+)\)/g)].map((m) => m[1]!.split(',').map((p) => p.trim().split(/\s+/).map(Number)).filter((c) => c.length >= 2 && c.every(Number.isFinite)).map((c): Pt => [c[0]!, c[1]!])).filter((l) => l.length >= 2));
}

/** Schneidet die Linie eine Baulinie, endet sie am ersten Schnittpunkt vom Gebäude aus. */
function anBaulinie(l: Strecke, baulinien: readonly (readonly Pt[])[]): Strecke | undefined {
  let best: Pt | undefined, d = Infinity;
  for (const z of baulinien) for (let i = 0; i + 1 < z.length; i++) {
    const x = kreuzen(l, { von: z[i]!, nach: z[i + 1]! });
    if (x) { const e = abstand(l.von, x); if (e > 0.01 && e < d) { d = e; best = x; } }
  }
  return best ? { von: l.von, nach: best } : undefined;
}

/** Teilstücke kürzer als dies (m) zeichnen keine Linie (Zacken im Kataster). */
export const MIN_TEILSTUECK_M = 0.3;
/** Eine Linie des Kerns gehört zu einem Teilstück, wenn ihr Endpunkt höchstens so weit (m) davon liegt. */
export const AUF_GRENZE_M = 0.05;
/** Aufeinanderfolgende Kanten gelten als ein Teilstück, wenn ihre Richtung um höchstens so viel (Grad) abweicht. */
const GERADE_GRAD = 2;

const abstand = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function naechsterPunkt(p: Pt, s: Strecke): Pt {
  const dx = s.nach[0] - s.von[0], dy = s.nach[1] - s.von[1];
  const l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - s.von[0]) * dx + (p[1] - s.von[1]) * dy) / l2));
  return [s.von[0] + t * dx, s.von[1] + t * dy];
}

const kreuzen = (a: Strecke, b: Strecke): Pt | undefined => {
  const d1x = a.nach[0] - a.von[0], d1y = a.nach[1] - a.von[1], d2x = b.nach[0] - b.von[0], d2y = b.nach[1] - b.von[1];
  const n = d1x * d2y - d1y * d2x;
  if (Math.abs(n) < 1e-12) return undefined;
  const t = ((b.von[0] - a.von[0]) * d2y - (b.von[1] - a.von[1]) * d2x) / n;
  const u = ((b.von[0] - a.von[0]) * d1y - (b.von[1] - a.von[1]) * d1x) / n;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [a.von[0] + t * d1x, a.von[1] + t * d1y] : undefined;
};

/** Kürzeste Verbindung zweier Strecken: von einem Punkt auf `a` zu einem auf `b`. */
export function kuerzesteVerbindung(a: Strecke, b: Strecke): Strecke {
  const x = kreuzen(a, b);
  if (x) return { von: x, nach: x };
  let best: Strecke | undefined, d = Infinity;
  for (const p of [a.von, a.nach]) { const q = naechsterPunkt(p, b); const e = abstand(p, q); if (e < d) { d = e; best = { von: p, nach: q }; } }
  for (const q of [b.von, b.nach]) { const p = naechsterPunkt(q, a); const e = abstand(p, q); if (e < d) { d = e; best = { von: p, nach: q }; } }
  return best!;
}

/** Die Grenze als Teilstücke: Kanten des Rings, gerade Folgen zu einem Teilstück zusammengefasst. */
export function teilstuecke(ring: readonly Pt[]): Strecke[] {
  const pts = ring.length > 1 && abstand(ring[0]!, ring[ring.length - 1]!) < 1e-6 ? ring.slice(0, -1) : [...ring];
  const kanten: Strecke[] = pts.map((p, i) => ({ von: p, nach: pts[(i + 1) % pts.length]! })).filter((k) => abstand(k.von, k.nach) > 1e-6);
  const winkel = (k: Strecke) => Math.atan2(k.nach[1] - k.von[1], k.nach[0] - k.von[0]) * (180 / Math.PI);
  const grad = (a: number, b: number) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };
  const gruppen: Strecke[] = [];
  for (const k of kanten) {
    const letzte = gruppen[gruppen.length - 1];
    if (letzte && abstand(letzte.nach, k.von) < 1e-6 && grad(winkel(letzte), winkel(k)) <= GERADE_GRAD) gruppen[gruppen.length - 1] = { von: letzte.von, nach: k.nach };
    else gruppen.push(k);
  }
  const erste = gruppen[0], letzte = gruppen[gruppen.length - 1];
  if (gruppen.length > 1 && erste && letzte && abstand(letzte.nach, erste.von) < 1e-6 && grad(winkel(letzte), winkel(erste)) <= GERADE_GRAD) {
    gruppen[0] = { von: letzte.von, nach: erste.nach };
    gruppen.pop();
  }
  return gruppen;
}

/**
 * Zu jedem Teilstück der Grenze, das noch keine Linie des Kerns hat (`kern`: Endpunkte seiner Grenzabstandslinien), die kürzeste
 * Verbindung von einer Fassade. `von` liegt am Gebäude, `nach` an der Grenze.
 */
export function kuerzesteGrenzLinien(ring: readonly Pt[], fassaden: readonly Strecke[], kern: readonly Pt[], baulinien: readonly (readonly Pt[])[] = []): GrenzLinie[] {
  const aus: GrenzLinie[] = [];
  for (const [i, t] of teilstuecke(ring).entries()) {
    if (abstand(t.von, t.nach) < MIN_TEILSTUECK_M) continue;
    if (kern.some((p) => abstand(p, naechsterPunkt(p, t)) <= AUF_GRENZE_M)) continue;
    let best: Strecke | undefined, d = Infinity;
    for (const f of fassaden) { const v = kuerzesteVerbindung(f, t); const e = abstand(v.von, v.nach); if (e < d) { d = e; best = v; } }
    if (!best) continue;
    const kappe = anBaulinie(best, baulinien);
    aus.push(kappe ? { teilstueck: i + 1, von: kappe.von, nach: kappe.nach, laenge: abstand(kappe.von, kappe.nach), baulinie: true } : { teilstueck: i + 1, von: best.von, nach: best.nach, laenge: d });
  }
  return aus;
}

/**
 * UI.4 (David 15.12.): zu jedem Teilstück der Grenze nur EINE Linie, die kürzeste. Von jeder Linie zählt der Endpunkt, der näher an der
 * Grenze liegt; liegt er bis `AUF_GRENZE_M` × 6 an einem Teilstück, gehört die Linie dazu. Linien, die an keinem Teilstück enden, bleiben.
 * Gibt die Indizes der Linien zurück, die bleiben.
 */
export function eineJeGrenze(ring: readonly Pt[], linien: ReadonlyArray<{ von: Pt; nach: Pt; laenge: number }>): Set<number> {
  const teile = teilstuecke(ring);
  const bleiben = new Set<number>();
  const besten = new Map<number, number>();
  const dist = (p: Pt) => teile.map((t, i) => ({ i, d: abstand(p, naechsterPunkt(p, t)) })).sort((a, b) => a.d - b.d)[0];
  linien.forEach((l, i) => {
    const a = dist(l.von), b = dist(l.nach);
    const e = a && b ? (a.d <= b.d ? a : b) : undefined;
    if (!e || e.d > AUF_GRENZE_M * 6) { bleiben.add(i); return; }
    const alt = besten.get(e.i);
    if (alt === undefined || l.laenge < linien[alt]!.laenge) besten.set(e.i, i);
  });
  for (const i of besten.values()) bleiben.add(i);
  return bleiben;
}

/** UI.4: liegt der Punkt in der Parzelle oder höchstens `tol` m davon entfernt? */
export function aufParzelle(ring: readonly Pt[], p: Pt, tol = 0.1): boolean {
  let innen = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!, b = ring[j]!;
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) innen = !innen;
  }
  return innen || teilstuecke(ring).some((t) => abstand(p, naechsterPunkt(p, t)) <= tol);
}

/** UI.4: berührt eine der Linien (Linienzüge) die Parzelle (Ring), mit der Toleranz `tol` m? */
export function linieBeruehrtParzelle(ring: readonly Pt[], linien: readonly (readonly Pt[])[], tol = 0.1): boolean {
  const kanten = teilstuecke(ring);
  return linien.some((z) => z.some((p) => aufParzelle(ring, p, tol)) || z.some((p, i) => i + 1 < z.length && kanten.some((k) => { const v = kuerzesteVerbindung({ von: p, nach: z[i + 1]! }, k); return abstand(v.von, v.nach) <= tol; })));
}

/** UI.4: zu welchem Teilstück der Grenze gehört die Linie (ihr näherer Endpunkt liegt höchstens `tol` m daneben)? -1: zu keinem. */
export function teilstueckIndex(ring: readonly Pt[], von: Pt, nach: Pt, tol = 0.3): number {
  const teile = teilstuecke(ring);
  const nah = (p: Pt) => teile.map((t, i) => ({ i, d: abstand(p, naechsterPunkt(p, t)) })).sort((a, b) => a.d - b.d)[0];
  const a = nah(von), b = nah(nach);
  const e = a && b ? (a.d <= b.d ? a : b) : undefined;
  return e && e.d <= tol ? e.i : -1;
}
