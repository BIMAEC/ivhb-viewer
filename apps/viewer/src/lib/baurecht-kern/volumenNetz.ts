/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Der Körper des Bauvolumens als Netz (nur Anzeige): die Deckflächen, wie der Kern sie schreibt, und dazwischen senkrechte Wände —
 * am Rand bis zum Terrainschnitt, innen nur, wo zwei Deckflächen verschieden hoch sind. Dazu die Randlinien als Punktpaare.
 */
import type { Punkt3 } from './kernLinien';

type Kante = { a: Punkt3; b: Punkt3; s: number; e: number; seite: 0 | 1 };
export interface KoerperNetz { flaeche: Float32Array; kanten: Float32Array }

/** Höhe des nächsten Punkts im Terrainschnitt (Fächer zu 1 m). */
function untergrund(boden: Punkt3[][]): (p: Punkt3) => number {
  const fach = new Map<string, Punkt3[]>();
  const schl = (x: number, z: number) => `${Math.round(x)}|${Math.round(z)}`;
  for (const q of boden.flat()) { const k = schl(q.x, q.z); (fach.get(k) ?? fach.set(k, []).get(k)!).push(q); }
  return (p) => {
    let best: Punkt3 | undefined, d = Infinity;
    for (let r = 1; r <= 64 && !best; r *= 2) {
      for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) for (const q of fach.get(schl(p.x + i, p.z + j)) ?? []) {
        const e = (q.x - p.x) ** 2 + (q.z - p.z) ** 2;
        if (e < d) { d = e; best = q; }
      }
    }
    return best?.y ?? p.y;
  };
}

export function koerperNetz(deck: Punkt3[][], boden: Punkt3[][]): KoerperNetz {
  const unten = untergrund(boden);
  const flaeche: number[] = [], kanten: number[] = [];
  const punkt = (ziel: number[], ...p: Punkt3[]) => { for (const q of p) ziel.push(q.x, q.y, q.z); };
  // Richtung des Höhenrasters (im Viewer um Nord gedreht): die erste genügend lange Kante
  let winkel = 0;
  const erste = deck.flatMap((r) => r.slice(1).map((b, i) => [r[i]!, b] as const)).find(([a, b]) => Math.hypot(b.x - a.x, b.z - a.z) > 0.05);
  if (erste) winkel = Math.atan2(erste[1].z - erste[0].z, erste[1].x - erste[0].x) % (Math.PI / 2);
  const cos = Math.cos(winkel), sin = Math.sin(winkel);
  const quer = (p: Punkt3): [number, number] => [p.x * cos + p.z * sin, p.z * cos - p.x * sin];

  const linien = new Map<string, Kante[]>();
  const rand: Array<[Punkt3, Punkt3]> = [];
  for (const roh of deck) {
    const ring = roh.length > 1 && roh[0]!.x === roh.at(-1)!.x && roh[0]!.z === roh.at(-1)!.z ? roh.slice(0, -1) : roh;
    for (let i = 1; i + 1 < ring.length; i++) punkt(flaeche, ring[0]!, ring[i]!, ring[i + 1]!);
    const umlauf = Math.sign(ring.reduce((s, a, i) => { const b = ring[(i + 1) % ring.length]!; return s + a.x * b.z - b.x * a.z; }, 0)) || 1;
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length]!;
      const [au, av] = quer(a), [bu, bv] = quer(b);
      const achse = Math.abs(av - bv) < 1e-3 ? 'u' : Math.abs(au - bu) < 1e-3 ? 'v' : undefined;
      if (!achse) { if (Math.hypot(bu - au, bv - av) > 1e-3) rand.push([a, b]); return; }   // Kante am Umriss, ohne Nachbarfläche
      const [s0, s1, lage] = achse === 'u' ? [au, bu, av] : [av, bv, au];
      if (Math.abs(s1 - s0) < 1e-3) return;
      const seite = ((s1 > s0 ? 1 : -1) * umlauf > 0 ? 0 : 1) as 0 | 1;
      const k = `${achse}${Math.round(lage * 100)}`;
      (linien.get(k) ?? linien.set(k, []).get(k)!).push(s1 > s0 ? { a, b, s: s0, e: s1, seite } : { a: b, b: a, s: s1, e: s0, seite });
    });
  }

  const wand = (a: Punkt3, b: Punkt3, ya: number, yb: number) => {
    const c = { ...b, y: yb }, d = { ...a, y: ya };
    punkt(flaeche, a, b, c, a, c, d);
  };
  const aussen = (a: Punkt3, b: Punkt3) => {
    const ua = unten(a), ub = unten(b);
    wand(a, b, ua, ub);
    punkt(kanten, a, b, { ...a, y: ua }, { ...b, y: ub });
  };
  for (const [a, b] of rand) aussen(a, b);
  const bei = (k: Kante, s: number): Punkt3 => { const t = (s - k.s) / (k.e - k.s); return { x: k.a.x + t * (k.b.x - k.a.x), y: k.a.y + t * (k.b.y - k.a.y), z: k.a.z + t * (k.b.z - k.a.z) }; };
  for (const gruppe of linien.values()) {
    const marken = [...new Set(gruppe.flatMap((k) => [k.s, k.e]))].sort((a, b) => a - b);
    for (let i = 0; i + 1 < marken.length; i++) {
      const s = marken[i]!, e = marken[i + 1]!, m = (s + e) / 2;
      if (e - s < 1e-3) continue;
      const hier = gruppe.filter((k) => k.s < m && k.e > m);
      const links = hier.find((k) => k.seite === 0), rechts = hier.find((k) => k.seite === 1);
      if (links && rechts) {
        const a = bei(links, s), b = bei(links, e), ya = bei(rechts, s).y, yb = bei(rechts, e).y;
        if (Math.abs(a.y - ya) > 0.05 || Math.abs(b.y - yb) > 0.05) wand(a, b, ya, yb);
      } else {
        const k = links ?? rechts;
        if (k) aussen(bei(k, s), bei(k, e));
      }
    }
  }
  return { flaeche: new Float32Array(flaeche), kanten: new Float32Array(kanten) };
}
