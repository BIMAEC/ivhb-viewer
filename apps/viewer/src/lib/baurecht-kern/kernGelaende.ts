/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * DAR.2: the terrain of the surroundings (UMG.3: the TIN of the run, after loading also the large terrain), on which the display
 * lays the lines, areas and Seiten of the kern that have no height (Grenzabstand, Gebäudeabstand, Baulinien, Flächen). Display only:
 * the kern measured in plan, nothing here measures. Where the terrain of the model (IfcSite) is higher, the line lies on it, as with
 * the parcel lines (umgebungAnzeige.ts), so the model does not hide it.
 * DAR.2b: one terrain per model (several models in the scene), and a change is announced, so lines already drawn move onto the
 * terrain that came later (the large terrain after loading).
 */

import { drapeSegment, type Terrain } from '@/lib/geo/drape-lines';

export interface KernGelaende { tin: Terrain; modell?: Terrain }

/** Key of a terrain set without a model: it stands for every model that has none of its own. */
const OHNE_MODELL = '';
const jetzt = new Map<string, KernGelaende>();
const hoerer = new Set<(modelId: string | undefined) => void>();

/**
 * Set by the display of the surroundings. With `modelId`: the terrain of that model (undefined removes it). Without: undefined
 * removes all terrains (before each run), a terrain stands for every model without its own.
 */
export function kernGelaendeSetzen(g: KernGelaende | undefined, modelId?: string): void {
  if (g) jetzt.set(modelId ?? OHNE_MODELL, g);
  else if (modelId === undefined) jetzt.clear();
  else jetzt.delete(modelId);
  hoerer.forEach((h) => h(modelId));
}

/**
 * The terrain of `modelId`, else the one set without a model, else the only one there is (the checked model need not be the first
 * in the scene); undefined: none, the lines stay on ±0.00.
 */
/** GXR.1: die Modelle, für die die Umgebung gezeichnet ist (das geprüfte Modell) */
export const kernGelaendeModelle = (): string[] => [...jetzt.keys()].filter((k) => k !== OHNE_MODELL);

export const kernGelaende = (modelId?: string): KernGelaende | undefined =>
  (modelId !== undefined ? jetzt.get(modelId) : undefined) ?? jetzt.get(OHNE_MODELL) ?? (jetzt.size === 1 ? [...jetzt.values()][0] : undefined);

/** Called after every change with the model it was about (undefined: all or the one without a model); returns the unsubscribe. */
export function kernGelaendeAbonnieren(h: (modelId: string | undefined) => void): () => void {
  hoerer.add(h);
  return () => { hoerer.delete(h); };
}

/** Height (viewer space, y up) of `t` at (x, z); undefined outside. drape-lines works with z up, so plan (x, z) and height y. */
const hoeheIn = (t: Terrain | undefined, x: number, z: number): number | undefined =>
  t ? drapeSegment([x, z, 0, x + 1e-3, z, 0], t)[0]?.z0 : undefined;

/**
 * Viewer height of the terrain at (x, z): the TIN, or the model's terrain where that is higher (picture only); undefined where the
 * TIN has no height (outside it). `heben` lifts the line above the surface so it does not flicker with it.
 */
export function gelaendeY(g: KernGelaende | undefined, x: number, z: number, heben = 0.05): number | undefined {
  const tin = hoeheIn(g?.tin, x, z);
  if (tin === undefined) return undefined;
  const modell = hoeheIn(g?.modell, x, z);
  return Math.max(tin, modell ?? -Infinity) + heben;
}
