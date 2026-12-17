/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Grenzabstand-Anzeige (KRZ.1, David 16.12.): die kürzeste Linie je Teilstück der Grenze kommt aus dem Kern (ivhba:grenzLinie,
 * ivhba:grenzLinie). Hier wird nur zugeordnet und gefiltert, nichts am Gebäude gemessen. LV95 (m).
 */

export type Pt = readonly [number, number];
export interface Strecke { von: Pt; nach: Pt }
/** Linie des Kerns an einer Seite; `baulinie`: an einer Verkehrsbaulinie vor der Grenze gekappt. */
export interface KernGrenzLinie { fokus: string; von: Pt; nach: Pt }
/** teilstueck: ab 1; 0 bei einer gekappten Linie (ihr Ende liegt nicht auf der Grenze). */
export interface GrenzLinie extends KernGrenzLinie { teilstueck: number; laenge: number }

/** Koordinatenpaare aus LINESTRING / MULTILINESTRING (WKT, LV95) als Linienzüge. */
export function baulinienAusWkt(wkts: readonly string[]): Pt[][] {
  return wkts.flatMap((w) => [...w.matchAll(/\(([^()]+)\)/g)].map((m) => m[1]!.split(',').map((p) => p.trim().split(/\s+/).map(Number)).filter((c) => c.length >= 2 && c.every(Number.isFinite)).map((c): Pt => [c[0]!, c[1]!])).filter((l) => l.length >= 2));
}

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
 * Die Linien des Kerns je Teilstück der Grenze (Zuordnung über den Endpunkt), bei mehreren die kürzeste; gekappte Linien bleiben alle.
 * Das Paket führt zur Linie keinen eigenen Wert: der Wert ist ihre Länge.
 */
export function jeTeilstueck(ring: readonly Pt[], linien: readonly KernGrenzLinie[]): GrenzLinie[] {
  const beste = new Map<number, GrenzLinie>();
  const aus: GrenzLinie[] = [];
  for (const l of linien) {
    const laenge = abstand(l.von, l.nach);
    const i = teilstueckIndex(ring, l.nach, l.nach);
    if (i < 0) { aus.push({ ...l, teilstueck: 0, laenge }); continue; }
    const alt = beste.get(i);
    if (!alt || laenge < alt.laenge) beste.set(i, { ...l, teilstueck: i + 1, laenge });
  }
  return [...beste.values(), ...aus].sort((a, b) => a.teilstueck - b.teilstueck);
}

/** David 16.12.: nur die Linien, deren Seite ein Urteil zum Grenzabstand hat. */
export function mitUrteil(kern: readonly KernGrenzLinie[], urteile: ReadonlyArray<{ fokus: string; zustand?: string }>): KernGrenzLinie[] {
  const seite = (f: string) => f.match(/\d+:seite:\d+$/)?.[0] ?? f;
  const da = new Set(urteile.filter((u) => !u.zustand).map((u) => seite(u.fokus)));
  return kern.filter((l) => da.has(seite(l.fokus)));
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

/** Der Kern urteilt «eingehalten», seine kürzeste Linie liegt aber unter dem min (z. B. Vordach an einer Seite ohne Urteil). */
export const unbeurteilt = (laenge: number, u: { ok: boolean; soll?: number; op?: 'max' | 'min' }): boolean => u.ok && u.op !== 'max' && u.soll !== undefined && laenge < u.soll - 0.005;

export interface GrenzZeile { /** gesetzt, wenn `laenge` nicht beurteilt ist: der Wert des Urteils an dieser Grenze */ beurteilt?: number; /** Grenzteilstück (ab 0), für den Klick auf die Zeile */ teil: number; name: string; laenge: number; ok: boolean; soll?: number; op?: 'max' | 'min'; /** fokus-Endung der Seite der kürzesten Linie, z. B. «1:seite:4» */ seite?: string; seiten: string[] }

/** UI.4: je Grenze (Teilstück mit Urteil des Kerns) eine Zeile: kürzester Abstand, min und Urteil aller zugehörigen Linien (auch Ecken). Grenzen ohne Linie des Kerns bis zur Grenze (hinter einer Verkehrsbaulinie) fallen weg. */
export function grenzZeilen(
  ring: readonly Pt[], kern: readonly KernGrenzLinie[],
  linien: ReadonlyArray<{ fokus: string; von: Pt; nach: Pt; laenge: number; ok: boolean; soll?: number; op?: 'max' | 'min'; zustand?: string }>,
): GrenzZeile[] {
  const teile = teilstuecke(ring);
  const zu = linien.map((l) => (l.zustand ? -1 : teilstueckIndex(ring, l.von, l.nach)));
  const mitte = ring.slice(0, -1).reduce((a, p) => [a[0] + p[0] / (ring.length - 1), a[1] + p[1] / (ring.length - 1)] as Pt, [0, 0] as Pt);
  const namen = ['Nord', 'Nordost', 'Ost', 'Südost', 'Süd', 'Südwest', 'West', 'Nordwest'];
  const aus = jeTeilstueck(ring, mitUrteil(kern, linien)).flatMap((g): GrenzZeile[] => {
    const i = g.teilstueck - 1;
    const dazu = linien.filter((_, n) => zu[n] === i).sort((x, y) => x.laenge - y.laenge);
    if (!dazu.length || !teile[i]) return [];
    const m: Pt = [(teile[i]!.von[0] + teile[i]!.nach[0]) / 2, (teile[i]!.von[1] + teile[i]!.nach[1]) / 2];
    const w = (Math.atan2(m[0] - mitte[0], m[1] - mitte[1]) * 180) / Math.PI;
    const seiten = dazu.flatMap((l) => l.fokus.match(/\d+:seite:\d+$/)?.[0] ?? []);
    const k = dazu[0]!;
    // der Wert des lotrechten Urteils; die kürzeste Linie des Kerns nur, wo sie das Urteil umkehren würde
    const laenge = unbeurteilt(g.laenge, k) ? g.laenge : k.laenge;
    return [{ name: namen[((Math.round(w / 45) % 8) + 8) % 8]!, laenge, ok: dazu.every((l) => l.ok), ...(k.soll !== undefined ? { soll: k.soll } : {}), ...(k.op ? { op: k.op } : {}), ...(seiten[0] ? { seite: seiten[0] } : {}), seiten, teil: i, ...(unbeurteilt(laenge, k) ? { beurteilt: k.laenge } : {}) }];
  });
  // gleiche Himmelsrichtung mehrfach: nummerieren
  return aus.map((z, i) => (aus.filter((x) => x.name === z.name).length > 1 ? { ...z, name: `${z.name} ${aus.slice(0, i + 1).filter((x) => x.name === z.name).length}` } : z));
}
