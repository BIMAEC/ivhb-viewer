/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The buildings of a model (every `IfcBuilding`) and which elements, storeys
 * and spaces belong to each. A model often holds more than the building to be
 * checked (neighbouring buildings of the surroundings): the check assigns each
 * building to the parcel it stands on and examines only those on the target
 * parcel; the rest is context.
 */

import { isBuildingLikeSpatialType, isStoreyLikeSpatialType, type IfcTypeEnum } from '@ifc-lite/data';

/** The part of a spatial-hierarchy node this module reads. */
export interface SpatialNodeLike {
  expressId: number;
  type: number;
  name?: string;
  children: readonly SpatialNodeLike[];
  elements: readonly number[];
}

export interface ModelBuilding {
  expressId: number;
  name: string;
  /** expressIds of its storeys. */
  storeyIds: Set<number>;
  /** expressIds of everything that belongs to the building: its storeys, spaces and contained elements. */
  elementIds: Set<number>;
}

/** Every building of the spatial tree with what belongs to it. */
export function listBuildings(root: SpatialNodeLike): ModelBuilding[] {
  const out: ModelBuilding[] = [];

  const collect = (node: SpatialNodeLike, building: ModelBuilding) => {
    building.elementIds.add(node.expressId);
    if (isStoreyLikeSpatialType(node.type as IfcTypeEnum)) building.storeyIds.add(node.expressId);
    for (const id of node.elements) building.elementIds.add(id);
    for (const child of node.children) collect(child, building);
  };

  const visit = (node: SpatialNodeLike) => {
    if (isBuildingLikeSpatialType(node.type as IfcTypeEnum)) {
      const building: ModelBuilding = { expressId: node.expressId, name: node.name ?? 'IfcBuilding', storeyIds: new Set(), elementIds: new Set() };
      collect(node, building);
      out.push(building);
      return; // a building inside a building belongs to the outer one
    }
    for (const child of node.children) visit(child);
  };
  visit(root);
  return out;
}

export interface BuildingParcelAssignment {
  building: ModelBuilding;
  /** `ziel`: on the target parcel; a neighbor id; `unbekannt`: footprint or parcels not usable. */
  parzelle: 'ziel' | 'unbekannt' | { nachbar: string };
}

/** The buildings that stand on the target parcel; all of them when none could be assigned (no decision possible). */
export function gebaeudeAufZielparzelle(zuordnung: readonly BuildingParcelAssignment[]): ModelBuilding[] {
  const aufZiel = zuordnung.filter((z) => z.parzelle === 'ziel').map((z) => z.building);
  return aufZiel.length > 0 ? aufZiel : zuordnung.map((z) => z.building);
}
