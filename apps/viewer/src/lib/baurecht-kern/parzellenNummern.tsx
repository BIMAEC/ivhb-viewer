/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * UMG.6 (David 3.12.: «können wir noch die katasternummern einblenden?»): je gezeichnete Liegenschaft ihre Nummer (WFS GIS-ZH, Feld
 * `nummer`) als Schild am inneren Punkt auf dem Gelände, immer zur Kamera gedreht (Bildschirmtext, wie die Masslinien in
 * IvhbRueckmeldung). Die eigene Parzelle ist hervorgehoben. Schalter «Parzellennummern», Standard an. Schilder, die sich überdecken,
 * werden weggelassen (die eigene zuerst, dann die zur Bildmitte nächsten). Nur Anzeige.
 */

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { create } from 'zustand';
import { innererPunkt } from '@pruefung/baurecht';
import { useViewerStore } from '@/store';
import type { Terrain } from '@/lib/geo/drape-lines';
import type { Pt } from './umgebungLtplus';
import { useUmgebung3d } from './overlay3d';
import { imRing, projiziere, type Abbildung } from './umgebungAnzeige';

export interface Schild { key: string; text: string; punkt: { x: number; y: number; z: number }; eigene: boolean }
/** Woher die Schilder kommen: die Umgebung des Prüflaufs oder die Ebene von «Site context»; jede Quelle ersetzt nur ihre. */
export type SchildQuelle = 'umgebung' | 'kontext';

export const useParzellenNummern = create<{ an: boolean; quellen: Partial<Record<SchildQuelle, Schild[]>> }>(() => ({ an: true, quellen: {} }));
export const nummernSchalten = (an: boolean): void => useParzellenNummern.setState({ an });
export function nummernSetzen(quelle: SchildQuelle, liste: Schild[] | undefined): void {
  useParzellenNummern.setState((s) => ({ quellen: { ...s.quellen, [quelle]: liste } }));
}
/** Alle Schilder; dieselbe Nummer aus beiden Quellen einmal (die des Laufs zuerst). */
export function alleSchilder(q: Partial<Record<SchildQuelle, Schild[]>>): Schild[] {
  const gesehen = new Set<string>();
  return [...(q.umgebung ?? []), ...(q.kontext ?? [])].filter((s) => (gesehen.has(s.text) ? false : (gesehen.add(s.text), true)));
}

/** Grundriss-Kasten des Geländes in Viewer-Lage (x, z), gemerkt je Gelände. */
const kaesten = new WeakMap<Terrain, readonly [number, number, number, number]>();
export function kastenVon(g: Terrain): readonly [number, number, number, number] {
  let k = kaesten.get(g);
  if (!k) {
    const t = g.triangles;   // je Ecke Grundriss x, y (= Viewer x, z), Höhe
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i + 2 < t.length; i += 3) { x0 = Math.min(x0, t[i]); x1 = Math.max(x1, t[i]); y0 = Math.min(y0, t[i + 1]); y1 = Math.max(y1, t[i + 1]); }
    k = [x0, y0, x1, y1];
    kaesten.set(g, k);
  }
  return k;
}
/** Ring (geschlossen) auf einen achsparallelen Kasten zugeschnitten (Sutherland–Hodgman); leer, wenn nichts darin liegt. */
export function zuschneiden(ring: readonly Pt[], [x0, y0, x1, y1]: readonly [number, number, number, number]): Pt[] {
  let p: Pt[] = ring.slice(0, ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1] ? -1 : undefined) as Pt[];
  const kanten: Array<(q: Pt) => number> = [(q) => q[0] - x0, (q) => x1 - q[0], (q) => q[1] - y0, (q) => y1 - q[1]];
  for (const d of kanten) {
    const neu: Pt[] = [];
    p.forEach((b, i) => {
      const a = p[(i + p.length - 1) % p.length], da = d(a), db = d(b);
      if ((da >= 0) !== (db >= 0)) { const t = da / (da - db); neu.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])] as unknown as Pt); }
      if (db >= 0) neu.push(b);
    });
    p = neu;
    if (p.length < 3) return [];
  }
  return [...p, p[0]];
}

/** Kürzester Abstand eines Punkts zum Rand eines Rings (Viewer-Lage). */
function randAbstand([x, y]: Pt, ring: readonly Pt[]): number {
  let d = Infinity;
  for (let i = 1; i < ring.length; i++) {
    const [ax, ay] = ring[i - 1], [bx, by] = ring[i], dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
    const t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l)) : 0;
    d = Math.min(d, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return d;
}
/** Rasterpunkte (Zellmitten) im Ring, höchstens `n` × `n`, mindestens 0.5 m auseinander. */
export function rasterIn(ring: readonly Pt[], n = 12): Pt[] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const nx = Math.max(1, Math.min(n, Math.ceil((x1 - x0) / 0.5))), ny = Math.max(1, Math.min(n, Math.ceil((y1 - y0) / 0.5)));
  const aus: Pt[] = [];
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const q = [x0 + ((i + 0.5) * (x1 - x0)) / nx, y0 + ((j + 0.5) * (y1 - y0)) / ny] as unknown as Pt;
    if (imRing(q, ring)) aus.push(q);
  }
  return aus;
}

/**
 * Schilder zu Liegenschaften: am inneren Punkt des Rings, auf dem Gelände (5 cm darüber), ohne Gelände auf ±0.00. `eigen` ist ein
 * Punkt der eigenen Parzelle (LV95): deren Schild ist hervorgehoben.
 * UMG.8 (David 3.12.: «zu den parzellennummern: bitte diese nur für parzellen, welche auch im terrain drin sind»): mit Gelände nur ein
 * Schild, dessen Punkt auf dem Gelände liegt (dort hat es eine Höhe). Dasselbe Gelände wie für die Linien.
 * UMG.9: Liegt der innere Punkt daneben (Parzelle teilweise drin, Gelände nicht rechteckig oder mit Loch), gelten weitere Punkte: der
 * innere Punkt des Teils im Grundriss-Kasten des Geländes, dann Rasterpunkte dieses Teils; von denen auf dem Gelände der mit dem grössten
 * Abstand zum Rand der Parzelle. Liegt keiner auf dem Gelände, gibt es kein Schild; `ausserhalb` zählt diese Parzellen.
 */
export async function schilderAus(nummern: ReadonlyArray<{ nummer: string; egrid?: string; ring: readonly Pt[] }>, ab: Abbildung, bodenY: number,
  gelaende: Terrain | undefined, eigen: Pt | undefined): Promise<Schild[] & { ausserhalb: number }> {
  const aus: Schild[] = [];
  let ausserhalb = 0;
  // die Höhe des Geländes an der Stelle: ein Strich von 1 cm darauf gelegt; undefined daneben
  const hoehe = (x: number, z: number) => { const l = projiziere([x, bodenY, z, x + 0.01, bodenY, z], gelaende!, undefined, { weg: true }).linien; return l.length ? l[1] : undefined; };
  for (const { nummer, egrid, ring } of nummern) {
    const [e, n] = innererPunkt(ring as Pt[]) as unknown as Pt;
    const p = await ab(e, n);
    if (!p) continue;
    let punkt = { x: p.x, y: bodenY, z: p.z };
    if (gelaende) {
      const y = hoehe(p.x, p.z);
      if (y === undefined) {
        const ort = await aufDemGelaende(ring, ab, gelaende, hoehe);
        if (!ort) { ausserhalb++; continue; }   // nicht im Gelände: kein Schild
        punkt = ort;
      } else punkt = { ...punkt, y };
    }
    aus.push({ key: egrid ?? `${nummer}@${e.toFixed(1)},${n.toFixed(1)}`, text: nummer, punkt, eigene: !!eigen && imRing(eigen, ring) });
  }
  return Object.assign(aus, { ausserhalb });
}

/** Ein Punkt der Parzelle auf dem Gelände (UMG.9), sonst undefined. */
async function aufDemGelaende(ring: readonly Pt[], ab: Abbildung, gelaende: Terrain, hoehe: (x: number, z: number) => number | undefined) {
  const imViewer = (await Promise.all(ring.map((q) => ab(q[0], q[1])))).flatMap((v) => (v ? [[v.x, v.z] as unknown as Pt] : []));
  if (imViewer.length !== ring.length) return undefined;
  const teil = zuschneiden(imViewer, kastenVon(gelaende));
  if (teil.length < 4) return undefined;
  // zuerst der innere Punkt des Teils im Kasten (wie UMG.8)
  const q = innererPunkt(teil) as unknown as Pt, y = hoehe(q[0], q[1]);
  if (y !== undefined) return { x: q[0], y, z: q[1] };
  // dann Rasterpunkte dieses Teils: von denen auf dem Gelände der, der am weitesten vom Rand der Parzelle liegt
  let best: { x: number; y: number; z: number } | undefined, weit = -1;
  for (const r of rasterIn(teil)) {
    const h = hoehe(r[0], r[1]);
    if (h === undefined) continue;
    const d = randAbstand(r, imViewer);
    if (d > weit) { weit = d; best = { x: r[0], y: h, z: r[1] }; }
  }
  return best;
}

// Die Schilder gehen mit dem, wozu sie gehören: die der Umgebung mit deren Linien (neuer Lauf, Modell entfernt), die von Site context
// mit dessen Ebene.
useUmgebung3d.subscribe((s, alt) => {
  if (alt.nachbarn && !s.nachbarn) nummernSetzen('umgebung', undefined);
  if (alt.kontext?.length && !s.kontext?.length) nummernSetzen('kontext', undefined);
});

/** Die Zeichenfläche des 3D-Bildes: die grösste der Seite (projectToScreen gibt Pixel darin). */
function bildflaeche(): DOMRect | undefined {
  let best: DOMRect | undefined;
  document.querySelectorAll('canvas').forEach((c) => { const r = c.getBoundingClientRect(); if (!best || r.width * r.height > best.width * best.height) best = r; });
  return best;
}

interface Platz { key: string; x: number; y: number; text: string; eigene: boolean }
const BREITE = (t: string) => t.length * 7 + 12, HOEHE = 18, HOECHSTENS = 400;

/** Welche Schilder auf den Bildschirm passen: eigene zuerst, dann nach Abstand zur Mitte; keine Überdeckung. */
export function verteile(schilder: ReadonlyArray<{ key: string; text: string; eigene: boolean; x: number; y: number }>, w: number, h: number): Platz[] {
  const drin = schilder.filter((s) => s.x >= 0 && s.y >= 0 && s.x <= w && s.y <= h);
  const reihe = [...drin].sort((a, b) => Number(b.eigene) - Number(a.eigene) || Math.hypot(a.x - w / 2, a.y - h / 2) - Math.hypot(b.x - w / 2, b.y - h / 2));
  const belegt: Platz[] = [];
  for (const s of reihe) {
    if (belegt.length >= HOECHSTENS) break;
    const frei = belegt.every((b) => Math.abs(b.x - s.x) * 2 >= BREITE(b.text) / 2 + BREITE(s.text) / 2 + 4 || Math.abs(b.y - s.y) >= HOEHE + 2);
    if (frei) belegt.push({ key: s.key, x: s.x, y: s.y, text: s.text, eigene: s.eigene });
  }
  return belegt;
}

export function ParzellenNummern() {
  const { an, quellen } = useParzellenNummern();
  const [bild, setBild] = useState<{ links: number; oben: number; plaetze: Platz[] }>({ links: 0, oben: 0, plaetze: [] });
  useEffect(() => {
    const schilder = an ? alleSchilder(quellen) : [];
    if (!schilder.length) { setBild({ links: 0, oben: 0, plaetze: [] }); return undefined; }
    let lauf = 0, letzt = '';
    const schritt = () => {
      const projekt = useViewerStore.getState().cameraCallbacks.projectToScreen, r = bildflaeche();
      if (projekt && r) {
        const auf = schilder.flatMap((s) => { const q = projekt(s.punkt); return q ? [{ ...s, x: q.x, y: q.y }] : []; });
        const plaetze = verteile(auf, r.width, r.height);
        const sig = `${r.left},${r.top};` + plaetze.map((p) => `${p.key}:${p.x.toFixed(0)},${p.y.toFixed(0)}`).join(';');
        if (sig !== letzt) { letzt = sig; setBild({ links: r.left, oben: r.top, plaetze }); }
      }
      lauf = requestAnimationFrame(schritt);
    };
    lauf = requestAnimationFrame(schritt);
    return () => cancelAnimationFrame(lauf);
  }, [an, quellen]);
  if (!bild.plaetze.length) return null;
  return createPortal(
    <svg className="pointer-events-none fixed inset-0 z-[34] h-full w-full" data-testid="parzellen-nummern">
      {bild.plaetze.map((p) => {
        const x = bild.links + p.x, y = bild.oben + p.y, b = BREITE(p.text);
        return (
          <g key={p.key} data-eigene={p.eigene ? '1' : undefined}>
            <rect x={x - b / 2} y={y - HOEHE / 2} width={b} height={HOEHE} rx={3} fill={p.eigene ? '#d98c1a' : 'white'} fillOpacity={p.eigene ? 1 : 0.85}
              stroke={p.eigene ? '#7c4a03' : '#4b5563'} strokeWidth={p.eigene ? 1.5 : 0.75} />
            <text x={x} y={y + 4} textAnchor="middle" fontSize={11} fontWeight={p.eigene ? 700 : 600} fill={p.eigene ? 'white' : '#1f2937'}>{p.text}</text>
          </g>
        );
      })}
    </svg>,
    document.body,
  );
}
