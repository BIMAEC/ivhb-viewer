/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * BCF.1: a picture (PNG) of the 3D view for each view of a BCF topic: the camera of the view, its parts selected. Display only:
 * the camera is put back afterwards, nothing is measured.
 */

import type { Renderer } from '@ifc-lite/renderer';
import type { ViewerCameraState } from '@ifc-lite/bcf';
import { captureViewportFrame } from '@/lib/viewport-capture';
import { applyCameraState } from '@/hooks/bcf/apply-camera-state';
import type { BcfBox } from './bcf';
import { bcfCameraState } from '@/hooks/bcf/capture-viewpoint';

/** Extent of the parts as the renderer's scene knows it (render space, Y up): the union over their express ids. */
export function boxAusSzene(renderer: Renderer | null, expressIds: readonly number[]): BcfBox | undefined {
  const scene = renderer?.getScene();
  if (!scene) return undefined;
  let b: BcfBox | undefined;
  for (const id of expressIds) {
    const e = scene.getEntityBoundingBox(id);
    if (!e || ![e.min.x, e.min.y, e.min.z, e.max.x, e.max.y, e.max.z].every(Number.isFinite)) continue;
    b = b ? { x0: Math.min(b.x0, e.min.x), x1: Math.max(b.x1, e.max.x), lo: Math.min(b.lo, e.min.y), hi: Math.max(b.hi, e.max.y), z0: Math.min(b.z0, e.min.z), z1: Math.max(b.z1, e.max.z) }
      : { x0: e.min.x, x1: e.max.x, lo: e.min.y, hi: e.max.y, z0: e.min.z, z1: e.max.z };
  }
  return b;
}

export interface BildAuftrag { key: string; camera: ViewerCameraState; expressIds: number[] }

/** One picture per order, in order; an order whose frame cannot be drawn has none (the BCF is still written). */
export async function bilderFuerBcf(
  renderer: Renderer | null, canvas: HTMLCanvasElement | null, auftraege: readonly BildAuftrag[],
  fortschritt?: (text: string) => void,
): Promise<Map<string, string>> {
  const aus = new Map<string, string>();
  if (!renderer || !canvas) return aus;
  for (const [i, a] of auftraege.entries()) {
    fortschritt?.(`Bild ${i + 1} von ${auftraege.length} …`);
    const bild = await captureViewportFrame(renderer, {
      canvas,
      // the parts selected, everything else dimmed
      options: { selectedIds: new Set(a.expressIds), selectedId: a.expressIds[0] ?? null, ghostExceptIds: a.expressIds.length > 0 ? new Set(a.expressIds) : null },
      prepare: () => {
        const vorher = bcfCameraState(renderer);
        applyCameraState(renderer, a.camera, false);
        return () => { if (vorher) applyCameraState(renderer, vorher, false); };
      },
      read: (c) => c.toDataURL('image/png'),
    }).catch(() => null);
    if (bild) aus.set(a.key, bild);
  }
  return aus;
}
