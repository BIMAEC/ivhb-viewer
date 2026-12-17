/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// Erzeugt mit tools/zielbild/erkennung-uebersetzen.mjs aus ontologie/werkzeug/erkennung.ttl und zuerich.ttl – nicht von Hand ändern.
// sha256 der TTL (ohne CR) 6bd2dfaed7f6a317db63a393a57ee476b7ab3b58669ca60fabdb4f87e16eb337. Die Regeln mit ivhba:ziel, die fakten.ts ausführt; Bedeutung der Felder: erkennung.ttl.
export const ERKENNUNG_SHA256 = '6bd2dfaed7f6a317db63a393a57ee476b7ab3b58669ca60fabdb4f87e16eb337';
/** Eine Abbildung: IFC-Angabe -> Ist-Graph. funktion = Name einer Funktion in fakten.ts (FUNKTION). */
export interface ErkAbbildung {
  id: string; facette?: string; name?: string; beziehung?: string; klasse?: string[]; nurFuer?: string[]; praedikat?: string[];
  zumGanzen?: boolean; literal?: string; faktor?: string; funktion?: string;
}
/** Eine Erkennungsregel: IFC-Klasse (ifc43-Code = IFC-Entität), rdf:type im Ist-Graphen, Abbildungen in Ausführungsreihenfolge. */
export interface ErkRegel { id: string; klasse: string; ziel: string[]; abbildungen: ErkAbbildung[] }
export const ERKENNUNG: ErkRegel[] = [ 
  { "id": "erk_Gebaeude", "klasse": "IfcBuilding", "ziel": [ "https://w3id.org/bot#Building" ], "abbildungen": [ 
  { "id": "abb_Gebaeude_Klasse", "praedikat": [ "https://w3id.org/ivhb/ifcp/ifcKlasse" ], "funktion": "normKlasse" }, 
  { "id": "abb_Gebaeude_Name", "facette": "attribute", "name": "Name", "praedikat": [ "http://www.w3.org/2000/01/rdf-schema#label" ], "literal": "text" }, 
  { "id": "abb_Gebaeude_PredefinedType", "facette": "attribute", "name": "PredefinedType", "praedikat": [ "https://w3id.org/ivhb/ifcp/PredefinedType" ], "literal": "aufzaehlung" }, 
  { "id": "abb_Gebaeude_Merkmale", "facette": "property", "funktion": "merkmale" }, 
  { "id": "abb_Gebaeude_Klassifikationen", "facette": "classification", "funktion": "klassifikationen" }, 
  { "id": "abb_Gebaeude_imGrundstueck", "facette": "partOf", "beziehung": "IFCRELAGGREGATES", "klasse": [ "IfcSite" ], "praedikat": [ "https://w3id.org/bot#hasBuilding" ], "zumGanzen": true } ] }, 
  { "id": "erk_Grundstueck", "klasse": "IfcSite", "ziel": [ "https://w3id.org/bot#Site" ], "abbildungen": [] }, 
  { "id": "erk_Geschoss", "klasse": "IfcBuildingStorey", "ziel": [ "https://w3id.org/bot#Storey" ], "abbildungen": [ 
  { "id": "abb_Geschoss_imGebaeude", "facette": "partOf", "beziehung": "IFCRELAGGREGATES", "klasse": [ "IfcBuilding" ], "praedikat": [ "https://w3id.org/bot#hasStorey" ], "zumGanzen": true }, 
  { "id": "abb_Geschoss_Klasse", "praedikat": [ "https://w3id.org/ivhb/ifcp/ifcKlasse" ], "funktion": "normKlasse" }, 
  { "id": "abb_Geschoss_Name", "facette": "attribute", "name": "Name", "praedikat": [ "http://www.w3.org/2000/01/rdf-schema#label" ], "literal": "text" }, 
  { "id": "abb_Geschoss_PredefinedType", "facette": "attribute", "name": "PredefinedType", "praedikat": [ "https://w3id.org/ivhb/ifcp/PredefinedType" ], "literal": "aufzaehlung" }, 
  { "id": "abb_Geschoss_Merkmale", "facette": "property", "funktion": "merkmale" }, 
  { "id": "abb_Geschoss_Klassifikationen", "facette": "classification", "funktion": "klassifikationen" }, 
  { "id": "abb_Geschoss_Elevation", "facette": "attribute", "name": "Elevation", "praedikat": [ "https://w3id.org/ivhb/ifcp/ifcElevation" ], "literal": "zahl" }, 
  { "id": "abb_Geschoss_Hoehe", "praedikat": [ "https://w3id.org/ivhb/ableitung#hoeheWelt" ], "funktion": "welthoehe" } ] }, 
  { "id": "erk_Raum", "klasse": "IfcSpace", "ziel": [ "https://w3id.org/bot#Space" ], "abbildungen": [ 
  { "id": "abb_Raum_Klasse", "praedikat": [ "https://w3id.org/ivhb/ifcp/ifcKlasse" ], "funktion": "normKlasse" }, 
  { "id": "abb_Raum_Name", "facette": "attribute", "name": "Name", "praedikat": [ "http://www.w3.org/2000/01/rdf-schema#label" ], "literal": "text" }, 
  { "id": "abb_Raum_PredefinedType", "facette": "attribute", "name": "PredefinedType", "praedikat": [ "https://w3id.org/ivhb/ifcp/PredefinedType" ], "literal": "aufzaehlung" }, 
  { "id": "abb_Raum_Merkmale", "facette": "property", "funktion": "merkmale" }, 
  { "id": "abb_Raum_Klassifikationen", "facette": "classification", "funktion": "klassifikationen" }, 
  { "id": "abb_Raum_LongName", "facette": "attribute", "name": "LongName", "praedikat": [ "https://w3id.org/ivhb/ifcp/ifcLongName" ], "literal": "text" }, 
  { "id": "abb_Raum_imGeschoss", "facette": "partOf", "klasse": [ "IfcBuildingStorey" ], "praedikat": [ "https://w3id.org/bot#hasSpace" ], "zumGanzen": true, "funktion": "aggregatOderContainer" } ] }, 
  { "id": "erk_Bauteil", "klasse": "IfcElement", "ziel": [ "https://w3id.org/bot#Element" ], "abbildungen": [ 
  { "id": "abb_Bauteil_Ifc43", "praedikat": [ "http://www.w3.org/1999/02/22-rdf-syntax-ns#type" ], "funktion": "ifc43Klasse" }, 
  { "id": "abb_Bauteil_Klasse", "praedikat": [ "https://w3id.org/ivhb/ifcp/ifcKlasse" ], "funktion": "normKlasse" }, 
  { "id": "abb_Bauteil_Name", "facette": "attribute", "name": "Name", "praedikat": [ "http://www.w3.org/2000/01/rdf-schema#label" ], "literal": "text" }, 
  { "id": "abb_Bauteil_Merkmale", "facette": "property", "funktion": "merkmale" }, 
  { "id": "abb_Bauteil_Klassifikationen", "facette": "classification", "funktion": "klassifikationen" }, 
  { "id": "abb_Bauteil_imGeschoss", "facette": "partOf", "klasse": [ "IfcBuildingStorey" ], "praedikat": [ "https://w3id.org/bot#containsElement" ], "zumGanzen": true, "funktion": "container" }, 
  { "id": "abb_Bauteil_TeilVon", "facette": "partOf", "beziehung": "IFCRELAGGREGATES", "klasse": [ "IfcElement" ], "praedikat": [ "https://w3id.org/bot#hasSubElement" ], "zumGanzen": true }, 
  { "id": "abb_Bauteil_Oeffnung", "facette": "partOf", "beziehung": "IFCRELFILLSELEMENT", "klasse": [ "IfcOpeningElement" ], "praedikat": [ "https://w3id.org/bot#hostsElement", "https://w3id.org/bot#hasSubElement", "https://w3id.org/ivhb#traegtOeffnung" ], "zumGanzen": true, "funktion": "oeffnungWand" }, 
  { "id": "abb_Bauteil_OverallWidth", "facette": "attribute", "name": "OverallWidth", "nurFuer": [ "IfcDoor", "IfcWindow" ], "praedikat": [ "https://w3id.org/ivhb/ifcp/OverallWidth" ], "literal": "zahl", "faktor": "laengeneinheit" }, 
  { "id": "abb_Bauteil_OverallHeight", "facette": "attribute", "name": "OverallHeight", "nurFuer": [ "IfcDoor", "IfcWindow" ], "praedikat": [ "https://w3id.org/ivhb/ifcp/OverallHeight" ], "literal": "zahl", "faktor": "laengeneinheit" }, 
  { "id": "abb_Platte_Material", "facette": "material", "nurFuer": [ "IfcPlate" ], "praedikat": [ "https://w3id.org/ivhb/ifcp/Material" ], "funktion": "material" } ] } ];
/** Kontext-Regel ohne Tripel: IFC-Entität, Funktion in fakten.ts und die Attribute, die sie liest (Reihenfolge ivhba:reihe). */
export interface ErkKontext { id: string; entitaet: string; funktion: string; attribute: string[] }
export const ERKENNUNG_KONTEXT: ErkKontext[] = [ 
  { "id": "erk_Kartenumrechnung", "entitaet": "IFCMAPCONVERSION", "funktion": "karte", "attribute": [ "Eastings", "Northings", "OrthogonalHeight", "Scale", "XAxisAbscissa", "XAxisOrdinate" ] }, 
  { "id": "erk_Koordinatensystem", "entitaet": "IFCPROJECTEDCRS", "funktion": "hoehenbezug", "attribute": [ "VerticalDatum" ] } ];
/** ivhba:schreibweise: Prädikat einer weiteren Schreibweise (z. B. IFC4X3) -> Prädikat der Abbildung. */
export const ERKENNUNG_SCHREIBWEISEN: Record<string, string> = {};
/** Begriffsregel (ivhba:schreibtTyp): typ für jedes Objekt mit einer der Klassen, das alle Bedingungen erfüllt. */
export type ErkBedingung = { praedikate: string[]; wert: string; datentyp: string; nicht?: boolean } | { ohneKlassen: string[] };
export interface ErkBegriff { id: string; typ: string; klassen: string[]; bedingungen: ErkBedingung[] }
export const ERKENNUNG_BEGRIFFE: ErkBegriff[] = [ 
  { "id": "erk_Abschluss", "typ": "https://w3id.org/ivhb/ableitung#Abschlusselement", "klassen": [ "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcCurtainWall", "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcDoor", "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcWall", "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcWindow" ], "bedingungen": [] }, 
  { "id": "erk_Absturzsicherung", "typ": "https://w3id.org/ivhb#Absturzsicherung", "klassen": [ "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcRailing", "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcWallPARAPET" ], "bedingungen": [] }, 
  { "id": "erk_Aussenwand", "typ": "https://w3id.org/ivhb#Aussenwand", "klassen": [ "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcCurtainWall", "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcWall" ], "bedingungen": [ { "praedikate": [ "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/prop/IsExternal" ], "wert": "true", "datentyp": "http://www.w3.org/2001/XMLSchema#boolean" } ] }, 
  { "id": "erk_Dachelement", "typ": "https://w3id.org/ivhb/ableitung#Dachelement", "klassen": [ "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcRoof", "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcSlabROOF" ], "bedingungen": [] }, 
  { "id": "erk_Dachplatte", "typ": "https://w3id.org/ivhb/ableitung#Dachplatte", "klassen": [ "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcSlabROOF" ], "bedingungen": [] }, 
  { "id": "erk_Fenster", "typ": "https://w3id.org/ivhb/ableitung#Fenster", "klassen": [ "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcWindow" ], "bedingungen": [] }, 
  { "id": "erk_FertigeDecke", "typ": "https://w3id.org/ivhb/ableitung#Deckenelement", "klassen": [ "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcBeam", "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcCovering", "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcMember", "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcPlate", "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcRoof", "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcSlab" ], "bedingungen": [] }, 
  { "id": "erk_FertigerBoden", "typ": "https://w3id.org/ivhb/ableitung#Bodenelement", "klassen": [ "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcCovering", "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcSlab" ], "bedingungen": [] }, 
  { "id": "erk_Geschossboden", "typ": "https://w3id.org/ivhb/ableitung#Geschossboden", "klassen": [ "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcSlab" ], "bedingungen": [ { "ohneKlassen": [ "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcSlabLANDING", "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcSlabROOF" ] } ] }, 
  { "id": "erk_Innenwand", "typ": "https://w3id.org/ivhb#Innenwand", "klassen": [ "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcCurtainWall", "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcWall" ], "bedingungen": [ { "praedikate": [ "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/prop/IsExternal" ], "wert": "false", "datentyp": "http://www.w3.org/2001/XMLSchema#boolean" } ] }, 
  { "id": "erk_Nutzungsraum", "typ": "https://w3id.org/ivhb/ableitung#Nutzungsraum", "klassen": [ "https://w3id.org/bot#Space" ], "bedingungen": [ { "praedikate": [ "https://w3id.org/ivhb/ifcp/PredefinedType" ], "wert": "GFA", "datentyp": "http://www.w3.org/2001/XMLSchema#string", "nicht": true } ] }, 
  { "id": "erk_Stab", "typ": "https://w3id.org/ivhb/ableitung#Stab", "klassen": [ "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcBeam", "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcMember" ], "bedingungen": [] }, 
  { "id": "erk_Traeger", "typ": "https://w3id.org/ivhb/ableitung#Dachtraeger", "klassen": [ "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcColumn", "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcWall" ], "bedingungen": [] }, 
  { "id": "erk_Tuer", "typ": "https://w3id.org/ivhb/ableitung#Tuer", "klassen": [ "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcDoor" ], "bedingungen": [] }, 
  { "id": "erk_Vorhangfassade", "typ": "https://w3id.org/ivhb/ableitung#Vorhangfassade", "klassen": [ "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcCurtainWall" ], "bedingungen": [] }, 
  { "id": "erk_Wand", "typ": "https://w3id.org/ivhb/ableitung#Wand", "klassen": [ "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcCurtainWall", "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcWall" ], "bedingungen": [] } ];
