/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * TS.MG: Abfragen und Laufeinstellungen des Messgraphen aus tools/dispatcher/messwerte_sparql.py (Tag python-referenz) und geo3d.PFX.
 * Die Texte sind Zeichen für Zeichen die Python-Texte ohne die PREFIX-Zeilen davor (test/messen/abfragen.test.ts prüft das).
 * Die Messweise steht in der Ontologie (Regeln, ontoAbfrage); diese Abfragen lesen nur, was die Regeln geschrieben haben.
 */

/** Masse, deren Regeln laufen (messwerte_sparql.MASSE) */
export const MASSE: readonly string[] = ["flachdachAufbautenAnteil","lichteHoehe","lichteHoeheHalbeFlaeche","gesamtHoehe","fassadenHoehe","kniestockHoehe","gebaeudeLaenge","gebaeudeBreite","anrechenbareGebaeudeflaeche","anliegend","Anbaute","grenzAbstand","grenzAbstandEcke","gebaeudeAbstand","baulinienAbstand","waldabstandslinienAbstand","gewaesserabstandslinienAbstand","waldAbstand","strassenAbstand","ugAusragungMittel","ruecksprungTraufseiten","dachNeigung","azGeschossflaeche","bauvolumenUeberTerrain","gruenflaechenziffer","Hauptwohnseite","grundflaeche","terrainUeberragen","grenzeAnStrasse","baulinieVorSeite","dachaufbautenAnteil","gewerbeanteilGeschossflaeche"];

/** geo3d.PFX: Präfixe, die vor denen der Ontologie gelten */
export const PFX: Record<string, string> = {
  bot: 'https://w3id.org/bot#', ifc43: 'https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/',
  ifcp: 'https://w3id.org/ivhb/ifcp/', bsddp: 'https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/prop/',
  ifcm: 'https://w3id.org/ivhb/ifcm#', geo: 'http://www.opengis.net/ont/geosparql#', geo3d: 'https://w3id.org/ivhb/geo3d#',
  ivhb: 'https://w3id.org/ivhb#', ivhba: 'https://w3id.org/ivhb/ableitung#',
};

/** Abfragen ohne PREFIX-Zeilen davor (Namen wie in messwerte_sparql.py) */
export const ABFRAGEN = {
  LICHTE: `SELECT ?r ?h ?hh ?hmax ?ud ?hu ?hhu WHERE {
  ?r geo3d:deckeTreffer ?pd .
  OPTIONAL { ?r ivhb:lichteHoehe ?h } OPTIONAL { ?r ivhb:lichteHoeheHalbeFlaeche ?hh } OPTIONAL { ?r ivhba:raumUnterDecke ?ud }
  OPTIONAL { ?r ivhba:lichteHoeheMindestens ?hu } OPTIONAL { ?r ivhba:lichteHoeheHalbeFlaecheMindestens ?hhu }
  ivhb:lichteHoehe ivhba:aufloesung ?a . BIND(1.0e0 / xsd:double(?a) AS ?je)
  BIND(ROUND(geo3d:maxM(?pd) * ?je) / ?je AS ?hmax) }`,
  KOERPER: `PREFIX g3: <https://w3id.org/ivhb/geo3d#>
SELECT ?k ?nr ?quelle ?d ?zb ?ab ?sd ?dn WHERE { ?k a g3:Baukoerper ; g3:nr ?nr ; g3:zoneBoden ?zb .
  OPTIONAL { ?k g3:umrissQuelle ?quelle } OPTIONAL { ?k g3:dachElement ?d } BIND(EXISTS { ?k a ivhb:Anbaute } AS ?ab)
  OPTIONAL { ?k ivhb:schraegdach ?sd } OPTIONAL { ?k ivhb:dachNeigung ?dn } }`,
  SEITEN: `PREFIX g3: <https://w3id.org/ivhb/geo3d#>
SELECT ?k ?s ?nr ?h ?len ?az ?gs ?sw ?an ?ga ?gl ?ge ?vor ?vbr ?bl ?wal ?gwl ?wab ?sa ?da ?db ?fa ?fb WHERE { ?k a g3:Baukoerper ; g3:seite ?s . ?s a ivhb:Fassadenabschnitt ; g3:nr ?nr ;
  ivhb:fassadenHoehe ?h ; ivhb:fassadenLaenge ?len ; ivhb:azimut ?az ; ivhb:giebelseite ?gs ; geo:asWKT ?sw .
  OPTIONAL { ?s ivhb:anliegend ?an } OPTIONAL { ?s ivhb:grenzAbstand ?ga }
  OPTIONAL { ?s ivhba:grenzAbstandLotrecht ?gl } OPTIONAL { ?s ivhb:grenzAbstandEcke ?ge } OPTIONAL { ?s ivhba:vorsprung ?vor } OPTIONAL { ?s ivhba:vorsprungBreite ?vbr }
  OPTIONAL { ?s ivhb:baulinienAbstand ?bl } OPTIONAL { ?s ivhb:waldabstandslinienAbstand ?wal }
  OPTIONAL { ?s ivhb:gewaesserabstandslinienAbstand ?gwl } OPTIONAL { ?s ivhb:waldAbstand ?wab } OPTIONAL { ?s ivhb:strassenAbstand ?sa }
  OPTIONAL { ?s ivhb:dachaufbautenAnteil ?da ; ivhba:dachaufbautenBreite ?db }
  OPTIONAL { ?s ivhb:flachdachAufbautenAnteil ?fa ; ivhba:flachdachAufbautenBreite ?fb } } ORDER BY ?k ?nr`,
  AZ: `SELECT ?st ?s ?fr ?fw ?de ?dg ?aw WHERE { ?st ivhb:azGeschossflaeche ?s .
  OPTIONAL { SELECT ?st (SUM(?f) AS ?fr) WHERE { ?st bot:hasSpace ?r . ?r ivhba:azAnrechenbar true ; ivhba:raumflaeche ?f } GROUP BY ?st }
  OPTIONAL { SELECT ?st (SUM(?f2) AS ?fw) WHERE { { SELECT DISTINCT ?st ?w ?f2 WHERE { ?st bot:containsElement ?w . ?w a ivhba:Wand .  # Begriff aus erkennung.ttl (Wall und CurtainWall)
      ?w ivhb:istAussenwand false ; ivhb:wandGrundflaeche ?f2 . { ?w ivhba:wandBegrenztRaum ?r2 . ?r2 ivhba:azAnrechenbar true }
      UNION { FILTER NOT EXISTS { ?st bot:containsElement ?x . ?x ivhba:wandBegrenztRaum ?y } } } } } GROUP BY ?st }
  OPTIONAL { ?st ivhba:flaecheInnerhalbAussenwaende ?de } OPTIONAL { ?st ivhba:flaecheInnerhalbAussenwaendeGeometrisch ?dg }
  BIND(EXISTS { ?st bot:containsElement ?ew . ?ew ivhba:inGruppe/ivhba:gruppe ivhba:Aussenwaende } AS ?aw) } ORDER BY ?st`,
  FIRST: `PREFIX g3: <https://w3id.org/ivhb/geo3d#>
SELECT ?k ?fd ?la ?wg ?wl ?ws ?w0 ?w90 ?wh WHERE {
  ?k a g3:Baukoerper ; g3:umriss ?u .
  OPTIONAL { SELECT ?k (CONCAT("GEOMETRYCOLLECTION Z (", GROUP_CONCAT(REPLACE(STR(?w), "^<[^>]*> *", ""); separator=", "), ")") AS ?gd) WHERE {
      { SELECT DISTINCT ?k ?w WHERE { ?k a g3:Baukoerper ; g3:dach ?e . ?e geo:hasGeometry/geo:asWKT ?w } } } GROUP BY ?k }
  { SELECT (CONCAT("GEOMETRYCOLLECTION (", GROUP_CONCAT(REPLACE(STR(?lw), "^<[^>]*> *", ""); separator=", "), ")") AS ?linien) WHERE {
      ?l a ivhba:Verkehrsbaulinie ; geo:hasGeometry/geo:asWKT ?lw } }
  { SELECT (CONCAT("GEOMETRYCOLLECTION (", GROUP_CONCAT(REPLACE(STR(?sw), "^<[^>]*> *", ""); separator=", "), ")") AS ?strassen) WHERE {
      ?sg a ivhba:Strassengebiet ; geo:hasGeometry/geo:asWKT ?sw } }
  OPTIONAL { ?p a ivhba:AVParzelle ; geo:hasGeometry/geo:asWKT ?pw }
  ivhba:MP_Dach_Neigung_Min ivhb:wert ?nmin . ivhba:MP_Dach_Neigung_Max ivhb:wert ?nmax . ivhba:MP_First_Eindeutig ivhb:wert ?eind .
  ivhba:MP_Hoehenlinie_Puffer ivhb:wert ?hpuf . ivhba:MP_Hoehenlinie_Gefaelle_Min ivhb:wert ?hgef . ivhba:MP_Hoehenlinie_Raster ivhb:wert ?hras .
  BIND(g3:firstRichtung(?gd, ?nmin, ?nmax, ?eind) AS ?fd)
  BIND(g3:laengsRichtung(?u) AS ?la)
  BIND(COALESCE(?fd, ?la) AS ?r)
  BIND(g3:winkelZurNaechsten(?r, ?u, ?pw) AS ?wg)
  BIND(g3:winkelZurNaechsten(?r, ?u, ?linien) AS ?wl)
  BIND(g3:winkelZurNaechsten(?r, ?u, ?strassen) AS ?ws)
  BIND(g3:winkel(?r, 0) AS ?w0) BIND(g3:winkel(?r, 90) AS ?w90)
  OPTIONAL { ?ter a ivhba:Terrainquelle ; geo:hasGeometry/geo:asWKT ?tw }
  BIND(g3:winkel(?r, g3:hoehenlinie(?tw, ?u, ?hpuf, ?hgef, ?hras)) AS ?wh)
} ORDER BY ?k`,
  ABSTURZ: `SELECT ?e ?s ?r ?h WHERE { ?e ivhb:absturzsicherungAn ?s ; ivhb:rueckversatz ?r ; ivhb:oberkanteUeberFassadenlinie ?h } ORDER BY ?e ?s`,
  HUELLE: `SELECT ?b ?v ?vu WHERE { ?b ivhba:huellvolumen ?v . OPTIONAL { ?b ivhba:volumenUmriss ?vu } } ORDER BY ?b`,
  GRUEN: `SELECT ?pz ?g ?u WHERE { ?pz a ivhba:AVParzelle . OPTIONAL { ?pz ivhb:anrechenbareGruenflaeche ?g }
  OPTIONAL { ?pz ivhba:unbebauteParzellenflaeche ?u } }`,
  TEILE: `SELECT ?t ?b ?a ?vt ?ft ?p ?in ?aa WHERE { ?t a ivhba:UeberdeckterTeil ; ivhba:teilVon ?b ; ivhba:umgrenzungsanteil ?a ;
  ivhba:teilVolumen ?vt ; ivhba:teilFlaeche ?ft ; geo:asWKT ?p .
  OPTIONAL { ?t ivhba:imUmriss ?in } OPTIONAL { ?t ivhba:abschlussAussen ?aa } } ORDER BY ?t`,
  // CW.1: dazu die Glasteile einer Vorhangfassade (sie haben eine Fensterfläche, sind aber kein Fenster: ?glas)
  FENSTER: `SELECT ?f ?a ?s ?r ?rl ?rn ?glas WHERE { { ?f a ivhba:Fenster } UNION { ?f ivhb:fensterflaeche ?a1 . FILTER NOT EXISTS { ?f a ivhba:Fenster } BIND(true AS ?glas) }
  OPTIONAL { ?f ivhb:fensterflaeche ?a } OPTIONAL { ?f ivhb:anSeite ?s }
  OPTIONAL { ?f ivhba:fensterBegrenztRaum ?r . OPTIONAL { ?r rdfs:label ?rl } OPTIONAL { ?r <https://w3id.org/ivhb/ifcp/ifcLongName> ?rn } } } ORDER BY ?f ?s ?r`,
  RAUM: `SELECT ?st ?r ?f ?an ?rk ?nu WHERE { ?st a bot:Storey ; bot:hasSpace ?r . ?r a ivhba:Nutzungsraum .
  OPTIONAL { ?r ivhba:raumflaeche ?f } OPTIONAL { ?r ivhba:azAnrechenbar ?an }
  OPTIONAL { ?r ifcp:Klassifikation.SIA%20416 ?rk } OPTIONAL { ?r bsddp:OccupancyType ?nu } } ORDER BY ?st ?r`,
  TUER: `SELECT ?d ?r WHERE { ?d ivhba:tuerBegrenztRaum ?r } ORDER BY ?d ?r`,
  INNENWAND: `SELECT ?w ?f ?r WHERE { ?w a ivhba:Wand ; ivhb:istAussenwand false ; ivhb:wandGrundflaeche ?f ; ivhba:wandBegrenztRaum ?r } ORDER BY ?w ?r`,
  PLATTEN: `SELECT ?p ?pw WHERE { ?gb ivhba:gruppe ivhba:Geschossboeden . ?p ivhba:inGruppe ?gb ; geo:hasGeometry/geo:asWKT ?pw }`,
} as const;

/** Schlüssel im Ergebnis -> Mass, dessen SELECT aus der Ontologie kommt (geo3d.onto_abfrage) */
export const ONTO_ABFRAGEN: Record<string, string> = {
  gesamt: 'gesamtHoehe',
  fassade: 'fassadenHoehe',
  kniestock: 'kniestockHoehe',
  laenge: 'gebaeudeLaenge',
  breite: 'gebaeudeBreite',
  grundfl: 'grundflaeche',
  agbf: 'anrechenbareGebaeudeflaeche',
  gebaeudeabstand: 'gebaeudeAbstand',
  ugausragung: 'ugAusragungMittel',
  ruecksprung: 'ruecksprungTraufseiten',
  ueberragen: 'terrainUeberragen',
  anstrasse: 'grenzeAnStrasse',
  vorbaulinie: 'baulinieVorSeite',
};

/** Masse nur in TS (nicht in messwerte_sparql.py, der Python-Referenz): die Gesamtlänge zusammengebauter Hauptgebäude.
 *  Ihre Regeln laufen wie die von MASSE, ihr SELECT kommt wie bei ONTO_ABFRAGEN aus der Ontologie. */
export const MASSE_TS: readonly string[] = ['gesamtLaenge'];
export const ONTO_ABFRAGEN_TS: Record<string, string> = { gesamtlaenge: 'gesamtLaenge', gewaesserraum: 'gewaesserraumUeberschneidung' };   // ERS.2

/** Nur Darstellung, nur in TS (nicht in messwerte_sparql.py): der Körper des Bauvolumens je Gebäude. */
export const DARSTELLUNG_ABFRAGEN = {
  KOERPERDARSTELLUNG: `SELECT ?b ?kw WHERE { ?b ivhba:volumenUmrissKoerper ?kw } ORDER BY ?b`,
};
