/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// TS.F: was die Fakten von @ifc-lite/parser und @ifc-lite/data brauchen, als schmale Typen. Das Paket bindet ifc-lite nicht
// selbst ein (keine neue Abhängigkeit); der Aufrufer übergibt die Funktionen wie bei geo3d(wasm). Die Typen sind aus den .d.ts
// von ifc-lite (packages/parser, packages/data) abgeschrieben und auf das Gebrauchte gekürzt.

export type Wert = string | number | boolean | null | undefined | unknown[];
export interface Merkmal { name: string; type: number; value: Wert; dataType?: string }
export interface Menge { name: string; type: number; value: number }
export interface Pset { name: string; properties: Merkmal[] }
export interface Qset { name: string; quantities: Menge[] }
export interface Klassifikation { system?: string; identification?: string; name?: string }
/** Rohattribut aus dem STEP-Text: Zahl = Verweis #n, Liste, Zahl/Text als Wert, null für «$». */
export type Roh = unknown;

export interface Store {
  schemaVersion: string;
  lengthUnitScale?: number;
  source: unknown;
  entities: { getTypeName(id: number): string; getName(id: number): string; getGlobalId(id: number): string };
  relationships: { getRelated(id: number, typ: number, richtung: 'forward' | 'inverse'): number[] };
  entityIndex: { byType: Map<string, number[]>; byId: { get(id: number): unknown } };
}

/** Die Funktionen aus @ifc-lite/parser und die Werte von RelationshipType aus @ifc-lite/data. */
export interface Lite {
  IfcParser: new () => { parseColumnar(daten: ArrayBuffer, optionen?: { disableWorkerScan?: boolean }): Promise<Store> };
  extractAllEntityAttributes(store: Store, id: number): Array<{ name: string; value: string | number | boolean }>;
  extractPropertiesOnDemand(store: Store, id: number): Pset[];
  extractQuantitiesOnDemand(store: Store, id: number): Qset[];
  extractTypePropertiesOnDemand(store: Store, id: number): { properties: Pset[] } | null;
  extractTypeQuantitiesOnDemand(store: Store, id: number): { quantities: Qset[] } | null;
  mergeInheritedPropertySets<T extends { name: string }>(eigene: readonly T[], geerbte: readonly T[]): T[];
  extractClassificationsOnDemand(store: Store, id: number): Klassifikation[];
  getInheritanceChainAcrossSchemas(klasse: string, schema: string): string[] | undefined;
  EntityExtractor: new (quelle: unknown) => { extractEntity(ref: unknown): { attributes: Roh[] } | null };
  RelationshipType: { ContainsElements: number; Aggregates: number; FillsElement: number; VoidsElement: number; DefinesByType: number };
}
