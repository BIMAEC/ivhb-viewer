/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// ERZEUGT von tools/zielbild/kontext-uebersetzen.mjs aus ontologie/werkzeug/kontext.ttl und zuerich.ttl. Nicht von Hand ändern.
// sha256 der Texte (ohne CR): 2aaaede11973b2526c3176b82a38f8206c95acd455474671237c8d88f08d8f2d
import type { Kontextebene } from './zuordnung.ts';

/** Wie kontext.ttl (nur die Ebenen mit Rohfakt und Reihenfolge), für Aufrufer ohne kontext.ttl. */
export const ZUORDNUNG_VORGABE: readonly Kontextebene[] = [
  {"schluessel":"parzelle","klasse":"https://w3id.org/ivhb/ableitung#AVParzelle","stamm":"parzelle","reihenfolge":0,"kennung":"egrid","ebene":"ch.kantone.cadastralwebmap-farbe","begriff":"https://w3id.org/ivhb#Grundstueck","quelle":"https://w3id.org/ivhb/quelle/geoadmin-cadastralwebmap","verweise":[{"merkmal":"bfs","praedikat":"http://schema.org/containedInPlace","stamm":"https://ld.admin.ch/municipality/"}]},
  {"schluessel":"avGebaeude","klasse":"https://w3id.org/ivhb/ableitung#AVGebaeude","stamm":"avgebaeude","reihenfolge":1,"kennung":"egid","ebene":"ms:ogd-0401_arv_basis_avzh_bodenbedeckung_f","begriff":"https://w3id.org/bot#Building","quelle":"https://w3id.org/ivhb/quelle/giszh-ogd-0401","verweise":[{"merkmal":"adresse","praedikat":"http://schema.org/address","stamm":"https://geo.ld.admin.ch/location/address/"},{"merkmal":"bfs","praedikat":"http://schema.org/containedInPlace","stamm":"https://ld.admin.ch/municipality/"}]},
  {"schluessel":"verkehrsbaulinien","klasse":"https://w3id.org/ivhb/ableitung#Verkehrsbaulinie","stamm":"verkehrsbaulinie","reihenfolge":2,"kennung":"objid","ebene":"ms:ogd-0158_arv_basis_abstandslinie_baulinie_l","begriff":"https://w3id.org/ivhb#Baulinie","quelle":"https://w3id.org/ivhb/quelle/giszh-ogd-0158"},
  {"schluessel":"waldabstandslinien","klasse":"https://w3id.org/ivhb/ableitung#WaldabstandslinieGis","stamm":"waldabstandslinie","reihenfolge":3,"kennung":"objid","ebene":"ms:ogd-0152_arv_basis_abstandslinie_wald_l","begriff":"https://w3id.org/ivhb#Waldabstandslinie","quelle":"https://w3id.org/ivhb/quelle/giszh-ogd-0152"},
  {"schluessel":"waldgrenzen","klasse":"https://w3id.org/ivhb/ableitung#Waldgrenze","stamm":"waldgrenze","reihenfolge":4,"kennung":"objid","ebene":"ms:ogd-0150_arv_basis_abstandslinie_waldgrenze_l","quelle":"https://w3id.org/ivhb/quelle/giszh-ogd-0150"},
  {"schluessel":"gewaesserabstandslinien","klasse":"https://w3id.org/ivhb/ableitung#GewaesserabstandslinieGis","stamm":"gewaesserabstandslinie","reihenfolge":5,"kennung":"objid","ebene":"ms:ogd-0153_arv_basis_abstandslinie_gewaesser_l","begriff":"https://w3id.org/ivhb#Gewaesserabstandslinie","quelle":"https://w3id.org/ivhb/quelle/giszh-ogd-0153"},
  {"schluessel":"strassengebiet","klasse":"https://w3id.org/ivhb/ableitung#Strassengebiet","stamm":"strassengebiet","reihenfolge":6,"kennung":"egrid","ebene":"ms:ogd-0404_arv_basis_avzh_liegenschaften_f","quelle":"https://w3id.org/ivhb/quelle/giszh-ogd-0404","verweise":[{"merkmal":"strasse","praedikat":"http://purl.org/dc/terms/relation","stamm":"https://geo.ld.admin.ch/location/street/"}]},
  {"schluessel":"bodenflaechen","klasse":"https://w3id.org/ivhb/ableitung#Bodenflaeche","stamm":"bodenflaeche","reihenfolge":7,"ebene":"ms:ogd-0401_arv_basis_avzh_bodenbedeckung_f","quelle":"https://w3id.org/ivhb/quelle/giszh-ogd-0401"},
  {"schluessel":"gewaesserraum","klasse":"https://w3id.org/ivhb#Gewaesserraum","stamm":"gewaesserraum","reihenfolge":8,"kennung":"objid","ebene":"ms:ogd-0185_arv_basis_gewaesserraum_f","quelle":"https://w3id.org/ivhb/quelle/giszh-ogd-0185"},
];
