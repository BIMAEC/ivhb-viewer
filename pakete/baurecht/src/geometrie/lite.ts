/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * TS.I Schritt 3a: Eingaben für materialisiere aus ifc-lite.
 *  - netzeAusLite: Netze von @ifc-lite/geometry (GeometryProcessor.process: f32, WebGL Y-up, je Netz `origin`, Modell-RTC
 *    `coordinateInfo.wasmRtcOffset` in IFC Z-up) in Weltkoordinaten Z-up (E, N, H) wie ifcopenshell mit use-world-coords,
 *    dann IfcMapConversion (geolocation.xyz2enh), wenn sie nicht die Identität ist. Mehrere Netze eines Elements
 *    (Teilnetze je Material) werden zu einem Netz.
 *  - schichtenAusLite: die Materialschichten wie materialisiere (IfcRelAssociatesMaterial, die letzte gewinnt; bei
 *    IfcMaterialLayerSetUsage mit DirectionSense POSITIVE von oben in umgekehrter Reihenfolge).
 * Die Typen sind schmal und strukturell; das Paket lädt ifc-lite nicht selbst.
 */
import type { Netz, Schichten } from './index.ts';
import type { Lite, Store } from '../fakten/lite.ts';

/** MeshData von @ifc-lite/geometry (die Felder, die hier gebraucht werden) */
export interface LiteNetz { expressId: number; ifcType?: string; positions: Float32Array; indices: Uint32Array; origin?: ArrayLike<number> }
export interface LiteKoordinaten { wasmRtcOffset?: { x: number; y: number; z: number }; originShift?: { x: number; y: number; z: number } }
/** IfcMapConversion wie baukasten._kartenumrechnung */
export interface Karte { e: number; n: number; oh: number; xa: number; xo: number; m: number }

/** geolocation.xyz2enh (factor_x/y/z = 1) */
export function xyz2enh(x: number, y: number, z: number, k: Karte): [number, number, number] {
  const th = Math.atan2(k.xo, k.xa), c = Math.cos(th), s = Math.sin(th);
  return [(k.m * c * x) - (k.m * s * y) + k.e, (k.m * s * x) + (k.m * c * y) + k.n, (k.m * z) + k.oh];
}

/** Netze je GlobalId in Weltkoordinaten; Reihenfolge nach der Nummer in der IFC-Datei (wie _trianguliere). */
export function netzeAusLite(netze: LiteNetz[], koord: LiteKoordinaten, gid: (expressId: number) => string, karte?: Karte,
  typ?: (expressId: number) => string): Netz[] {
  const R = koord.wasmRtcOffset ?? { x: 0, y: 0, z: 0 };
  // originShift ist im Y-up-Rahmen (cesium-bridge: shift.x, shift.y, shift.z), wasmRtcOffset im IFC-Rahmen
  const S = koord.originShift ?? { x: 0, y: 0, z: 0 };
  const je = new Map<number, { typ: string; V: number[]; F: number[] }>();
  for (const m of netze) {
    if (!m.indices.length) continue;
    let e = je.get(m.expressId);
    if (!e) { e = { typ: typ?.(m.expressId) ?? m.ifcType ?? '', V: [], F: [] }; je.set(m.expressId, e); }
    const o = m.origin ?? [0, 0, 0], basis = e.V.length / 3, p = m.positions;
    for (let i = 0; i < p.length; i += 3) {
      const yx = p[i] + o[0] + S.x, yy = p[i + 1] + o[1] + S.y, yz = p[i + 2] + o[2] + S.z;
      let w: [number, number, number] = [yx + R.x, -yz + R.y, yy + R.z];   // Y-up -> Z-up: x, -z, y
      if (karte) w = xyz2enh(w[0], w[1], w[2], karte);
      e.V.push(w[0], w[1], w[2]);
    }
    // ifc-lite kehrt beim Wechsel nach Y-up die Umlaufrichtung um; hier zurück wie im IFC
    for (let k = 0; k + 2 < m.indices.length; k += 3) e.F.push(basis + m.indices[k], basis + m.indices[k + 2], basis + m.indices[k + 1]);
  }
  return [...je.entries()].sort((a, b) => a[0] - b[0]).map(([id, x]) => ({ gid: gid(id), typ: x.typ, V: x.V, F: x.F }));
}

/** IfcMapConversion wie baukasten._kartenumrechnung: die erste der Datei; Identität (oder keine) -> undefined.
 *  Attribute: SourceCRS, TargetCRS, Eastings, Northings, OrthogonalHeight, XAxisAbscissa, XAxisOrdinate, Scale (IFC 4.3: ScaleY,
 *  ScaleZ bleiben wie in Python unbeachtet). */
export function karteAusLite(lite: Lite, store: Store): Karte | undefined {
  const ids = [...(store.entityIndex.byType.get('IFCMAPCONVERSION') ?? [])].sort((a, b) => a - b);
  if (!ids.length) return undefined;
  const a = new lite.EntityExtractor(store.source).extractEntity(store.entityIndex.byId.get(ids[0]))?.attributes ?? [];
  const z = (x: unknown, d: number) => (typeof x === 'number' ? x : x === null || x === undefined || x === '$' ? d : Number(x));
  const k: Karte = { e: z(a[2], 0), n: z(a[3], 0), oh: z(a[4], 0), xa: z(a[5], 1), xo: z(a[6], 0), m: z(a[7], 1) };
  const ident = k.e === 0 && k.n === 0 && k.oh === 0 && Math.abs(k.xa - 1) < 1e-12 && Math.abs(k.xo) < 1e-12 && k.m === 1;
  return ident ? undefined : k;
}

/** Schichten je Element (nur IfcElement, mit Schichten) */
export function schichtenAusLite(lite: Lite, store: Store): Schichten[] {
  const ext = new lite.EntityExtractor(store.source);
  const roh = (id: unknown): unknown[] => (typeof id === 'number' ? ext.extractEntity(store.entityIndex.byId.get(id))?.attributes ?? [] : []);
  const typ = (id: number) => store.entities.getTypeName(id);
  const ketten = new Map<string, boolean>();
  const istElement = (id: number) => {
    const k = typ(id);
    let r = ketten.get(k);
    if (r === undefined) { r = (lite.getInheritanceChainAcrossSchemas(k, store.schemaVersion) ?? []).some((x) => x.toUpperCase() === 'IFCELEMENT'); ketten.set(k, r); }
    return r;
  };
  // HasAssociations: alle IfcRelAssociatesMaterial des Elements, die letzte (in der Datei) gewinnt
  const zuordnung = new Map<number, number>();
  for (const rel of [...(store.entityIndex.byType.get('IFCRELASSOCIATESMATERIAL') ?? [])].sort((a, b) => a - b)) {
    const a = roh(rel), objekte = a[4], mat = a[5];
    if (!Array.isArray(objekte) || typeof mat !== 'number') continue;
    for (const o of objekte) if (typeof o === 'number') zuordnung.set(o, mat);
  }
  const aus: Schichten[] = [];
  for (const [el, mat] of [...zuordnung.entries()].sort((a, b) => a[0] - b[0])) {
    if (!istElement(el)) continue;
    const t = typ(mat).toUpperCase();
    let ls: number | undefined, positiv = false;
    if (t === 'IFCMATERIALLAYERSETUSAGE') { const u = roh(mat); ls = typeof u[0] === 'number' ? u[0] : undefined; positiv = u[2] === '.POSITIVE.' || u[2] === 'POSITIVE'; }
    else if (t === 'IFCMATERIALLAYERSET') ls = mat;
    if (ls === undefined) continue;
    const lagen = roh(ls)[0];
    if (!Array.isArray(lagen) || !lagen.length) continue;
    let sch = lagen.filter((x): x is number => typeof x === 'number').map((l) => {
      const a = roh(l), m = roh(a[0]);
      const name = ((typeof a[3] === 'string' ? a[3] : '') + ' ' + ((typeof m[0] === 'string' ? m[0] : '') || '')).trim();
      return { name, dicke: typeof a[1] === 'number' ? a[1] : 0 };
    });
    if (positiv) sch = sch.reverse();
    aus.push({ gid: store.entities.getGlobalId(el), schichten: sch });
  }
  return aus;
}
