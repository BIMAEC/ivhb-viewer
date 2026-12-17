/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Messweise ivhb:Hangneigung_Messweise: Hangneigung und Falllinie des Grundstücks aus dem Terrain.
 * Ausgleichsebene z = a·e + b·n + c nach kleinsten Quadraten durch die Rasterpunkte des TIN (swissALTI3D 0.5 m) im Umriss
 * des Grundstücks; Hangneigung = Betrag des Gefälles (Anteil, tan des Neigungswinkels), Falllinie = Richtung des steilsten
 * Abfalls als Azimut (Grad, im Uhrzeigersinn ab Norden, wie ivhb:azimut).
 * Deckt das TIN den Umriss nicht ganz (z. B. nur der Kasten um das Gebäude), misst die Funktion nicht (undefined): sonst stünde
 * die Neigung eines Ausschnitts als die des Grundstücks da.
 */

export interface Hang { neigung: number; falllinie: number; punkte: number }

/** Eckpunkte (x, y, z) eines TIN Z, jeder einmal. */
export function tinPunkte(tin: string): number[][] {
  const gesehen = new Set<string>(), aus: number[][] = [];
  for (const m of tin.matchAll(/(-?[\d.]+(?:[eE][-+]?\d+)?)\s+(-?[\d.]+(?:[eE][-+]?\d+)?)\s+(-?[\d.]+(?:[eE][-+]?\d+)?)/g)) {
    const k = `${m[1]} ${m[2]}`;
    if (gesehen.has(k)) continue;
    gesehen.add(k);
    aus.push([Number(m[1]), Number(m[2]), Number(m[3])]);
  }
  return aus;
}

/** Punkt im Ring (gerade/ungerade Regel); Punkte genau auf dem Rand zählen zufällig, bei 0.5-m-Raster ohne Belang. */
export function imRing(e: number, n: number, ring: readonly number[][]): boolean {
  let drin = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > n) !== (yj > n) && e < ((xj - xi) * (n - yi)) / (yj - yi) + xi) drin = !drin;
  }
  return drin;
}

/** Kürzester Abstand von (e, n) zum Rand des Rings (Strecken zwischen den Ecken). */
export function randAbstand(e: number, n: number, ring: readonly number[][]): number {
  let d = Infinity;
  for (let i = 0; i + 1 < ring.length; i++) {
    const [ax, ay] = ring[i], [bx, by] = ring[i + 1], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((e - ax) * dx + (n - ay) * dy) / l2)) : 0;
    d = Math.min(d, Math.hypot(e - ax - t * dx, n - ay - t * dy));
  }
  return d;
}

/** Läuft die Linie durch das Innere des Rings? Proben alle 0.25 m je Strecke. Nur solche Baulinien begrenzen den bebaubaren
 *  Bereich der Parzelle; die Baulinie einer Nachbarparzelle jenseits der Strasse liegt ausserhalb, ihre Sperrseite zeigt aber auf die Parzelle. */
export function linieImRing(linie: readonly number[][], ring: readonly number[][]): boolean {
  for (let i = 0; i + 1 < linie.length; i++) {
    const [ax, ay] = linie[i], [bx, by] = linie[i + 1], k = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 0.25));
    for (let j = 0; j <= k; j++) if (imRing(ax + ((bx - ax) * j) / k, ay + ((by - ay) * j) / k, ring)) return true;
  }
  return false;
}

/**
 * BZO Bassersdorf Art. 69 Abs. 2, «innerhalb des bebaubaren Bereiches»; ABV § 7, IVHB Figur 7.1: der bebaubare Bereich als
 * Punktfilter im Umriss der Parzelle. Ein Punkt gehört dazu, wenn er mindestens `grundabstand` vom Rand der Parzelle liegt und
 * nicht jenseits einer Baulinie (`jenseits`, je Linie die Seite, auf der nicht gebaut werden darf).
 */
export function imBebaubarenBereich(ring: readonly number[][], grundabstand: number, jenseits: ReadonlyArray<(p: number[]) => boolean>) {
  return (e: number, n: number): boolean => randAbstand(e, n, ring) >= grundabstand && !jenseits.some((j) => j([e, n]));
}

/** Hangneigung und Falllinie über den Ring; undefined, wenn das TIN den Ring nicht deckt oder weniger als 3 Punkte darin liegen.
 *  drin: nur Punkte, die zusätzlich diesen Filter erfüllen (bebaubarer Bereich); die Deckung gilt weiter für den ganzen Ring. */
export function hangAusTin(tin: string, ring: readonly number[][], drin?: (e: number, n: number) => boolean): Hang | undefined {
  const alle = tinPunkte(tin);
  if (!alle.length || ring.length < 3) return undefined;
  // Deckung: der Kasten des Rings liegt im Kasten der Rasterpunkte (halbe Zelle Spiel, die Punkte liegen auf den Zellmitten)
  let te0 = Infinity, tn0 = Infinity, te1 = -Infinity, tn1 = -Infinity;
  for (const [e, n] of alle) { te0 = Math.min(te0, e); tn0 = Math.min(tn0, n); te1 = Math.max(te1, e); tn1 = Math.max(tn1, n); }
  for (const [e, n] of ring) if (e < te0 - 0.25 || e > te1 + 0.25 || n < tn0 - 0.25 || n > tn1 + 0.25) return undefined;
  const p = alle.filter(([e, n]) => imRing(e, n, ring) && (!drin || drin(e, n)));
  if (p.length < 3) return undefined;
  // zentriert, damit die Normalgleichungen bei LV95-Koordinaten (2.7 Mio.) genau bleiben
  const me = p.reduce((s, q) => s + q[0], 0) / p.length, mn = p.reduce((s, q) => s + q[1], 0) / p.length, mz = p.reduce((s, q) => s + q[2], 0) / p.length;
  let see = 0, snn = 0, sen = 0, sez = 0, snz = 0;
  for (const [e0, n0, z0] of p) {
    const e = e0 - me, n = n0 - mn, z = z0 - mz;
    see += e * e; snn += n * n; sen += e * n; sez += e * z; snz += n * z;
  }
  const det = see * snn - sen * sen;
  if (!(Math.abs(det) > 0)) return undefined;
  const a = (sez * snn - snz * sen) / det, b = (snz * see - sez * sen) / det;   // dz/de, dz/dn
  const neigung = Math.hypot(a, b);
  const falllinie = ((Math.atan2(-a, -b) * 180) / Math.PI + 360) % 360;       // Abfall: Richtung -(a, b), Azimut ab Norden
  return { neigung, falllinie, punkte: p.length };
}
