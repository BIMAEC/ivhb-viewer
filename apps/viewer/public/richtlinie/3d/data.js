// Erzeugt von build_data.py, nicht von Hand ändern.
window.RICHTLINIE = {
 "ids": {
  "titel": "IDS Baurechtsvorprüfung",
  "version": "2026-12-16",
  "datum": "2026-12-16",
  "datei": "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n<!--Created with ids-editor.com-->\n<ids:ids xmlns:ids=\"http://standards.buildingsmart.org/IDS\" xmlns:xs=\"http://www.w3.org/2001/XMLSchema\" xmlns:xsi=\"http://www.w3.org/2001/XMLSchema-instance\" xsi:schemaLocation=\"http://standards.buildingsmart.org/IDS http://standards.buildingsmart.org/IDS/1.0/ids.xsd\">\n  <ids:info>\n    <ids:title>IDS Baurechtsvorprüfung</ids:title>\n    <ids:version>2026-12-16</ids:version>\n    <ids:description>Erzeugt aus ontologie/erkennung.ttl (ivhba:IdsSpezifikation) und merkmale.ttl, Stand ids4; Klassen aus bSDD IFC 4.3 (lokale Kopie, sha256 3a55b75ce6abb29de721264dcb010d6f645a2d1961f273c9964da9d7aa80ec1f). Grenzwerte kommen aus der Zonendatei und werden hier nicht geprüft. Eigene Psets heissen Ivhb_&lt;Thema&gt; (D25); der alte Name CustomPset_&lt;Thema&gt; ist im Übergang ebenfalls erlaubt. Pflicht oder optional: David 24.11.; «(optional)» = minOccurs 0.</ids:description>\n    <ids:date>2026-12-16</ids:date>\n    <ids:purpose>Eingabevertrag für die automatisierte Baurechtsprüfung nach IVHB und PBG Zürich</ids:purpose>\n    <ids:milestone>Baugesuch</ids:milestone>\n  </ids:info>\n  <ids:specifications>\n    <ids:specification ifcVersion=\"IFC4 IFC4X3_ADD2\" name=\"01 Georeferenz\" identifier=\"01\" description=\"Lage in Landeskoordinaten (LV95): Parzelle, Zone, Nachbarn, Terrain und alle Geometrie werden darin verglichen; die Höhen der Geschosse werden in Landeshöhe umgerechnet.\" instructions=\"Genau eine IfcMapConversion mit Eastings, Northings und OrthogonalHeight.\">\n      <ids:applicability minOccurs=\"1\" maxOccurs=\"unbounded\">\n        <ids:entity>\n          <ids:name>\n            <ids:simpleValue>IFCMAPCONVERSION</ids:simpleValue>\n          </ids:name>\n        </ids:entity>\n      </ids:applicability>\n      <ids:requirements>\n        <ids:attribute cardinality=\"required\">\n          <ids:name>\n            <ids:simpleValue>Northings</ids:simpleValue>\n          </ids:name>\n        </ids:attribute>\n        <ids:attribute cardinality=\"required\">\n          <ids:name>\n            <ids:simpleValue>Eastings</ids:simpleValue>\n          </ids:name>\n        </ids:attribute>\n        <ids:attribute cardinality=\"required\">\n          <ids:name>\n            <ids:simpleValue>OrthogonalHeight</ids:simpleValue>\n          </ids:name>\n        </ids:attribute>\n      </ids:requirements>\n    </ids:specification>\n    <ids:specification ifcVersion=\"IFC4 IFC4X3_ADD2\" name=\"02 Koordinatensystem LV95\" identifier=\"02\" description=\"Zielsystem ist LV95 (EPSG:2056); die gesamte Geometrie wird darin mit Parzelle und Nachbarumrissen der amtlichen Vermessung verglichen.\" instructions=\"IfcProjectedCRS mit Name «EPSG:2056».\">\n      <ids:applicability minOccurs=\"1\" maxOccurs=\"unbounded\">\n        <ids:entity>\n          <ids:name>\n            <ids:simpleValue>IFCPROJECTEDCRS</ids:simpleValue>\n          </ids:name>\n        </ids:entity>\n      </ids:applicability>\n      <ids:requirements>\n        <ids:attribute cardinality=\"required\">\n          <ids:name>\n            <ids:simpleValue>Name</ids:simpleValue>\n          </ids:name>\n          <ids:value>\n            <ids:simpleValue>EPSG:2056</ids:simpleValue>\n          </ids:value>\n        </ids:attribute>\n      </ids:requirements>\n    </ids:specification>\n    <ids:specification ifcVersion=\"IFC4 IFC4X3_ADD2\" name=\"03 Gebäude\" identifier=\"03\" description=\"Jedes IfcBuilding ist ein Gebäude; alle Bauteile werden über seine Geschosse gefunden. Ein freistehender Nebenbau (Kleinbaute) ist ein eigenes IfcBuilding; ein Anbau darf im Hauptgebäude liegen.\" instructions=\"Je Gebäude ein IfcBuilding mit Namen, z.B. Haupthaus, Garage. Freistehende Nebenbauten als eigenes IfcBuilding.\">\n      <ids:applicability minOccurs=\"1\" maxOccurs=\"unbounded\">\n        <ids:entity>\n          <ids:name>\n            <ids:simpleValue>IFCBUILDING</ids:simpleValue>\n          </ids:name>\n        </ids:entity>\n      </ids:applicability>\n      <ids:requirements>\n        <ids:attribute cardinality=\"required\">\n          <ids:name>\n            <ids:simpleValue>Name</ids:simpleValue>\n          </ids:name>\n        </ids:attribute>\n      </ids:requirements>\n    </ids:specification>\n    <ids:specification ifcVersion=\"IFC4 IFC4X3_ADD2\" name=\"04 Geschosse\" identifier=\"04\" description=\"Geschosse im Gebäude. Die Geschossart folgt aus der Geometrie (Ausragung, Dach, Rücksprung), die Höhe aus der Platzierung; der Name gibt nur einen Hinweis.\" instructions=\"IfcBuildingStorey mit Abhängigkeit zum Gebäude.\">\n      <ids:applicability minOccurs=\"1\" maxOccurs=\"unbounded\">\n        <ids:entity>\n          <ids:name>\n            <ids:simpleValue>IFCBUILDINGSTOREY</ids:simpleValue>\n          </ids:name>\n        </ids:entity>\n      </ids:applicability>\n      <ids:requirements>\n        <ids:partOf relation=\"IFCRELAGGREGATES\">\n          <ids:entity>\n            <ids:name>\n              <ids:simpleValue>IFCBUILDING</ids:simpleValue>\n            </ids:name>\n          </ids:entity>\n        </ids:partOf>\n      </ids:requirements>\n    </ids:specification>\n    <ids:specification ifcVersion=\"IFC4 IFC4X3_ADD2\" name=\"05 Räume\" identifier=\"05\" description=\"Jeder Raum gehört zu einem Geschoss. Die Flächenart nach SIA 416 ist die einzige Quelle der Flächenart: sie bestimmt die anrechenbaren Räume. Dazu braucht jeder Raum die lichte Höhe aus der modellierten Raumhöhe.\" instructions=\"Jeder Raum (IfcSpace) ist dem Geschoss untergeordnet, mit einer IfcClassificationReference HNF, NNF, VF oder FF im System «SIA 416» und mit dem Parameter FinishCeilingHeight.\">\n      <ids:applicability minOccurs=\"1\" maxOccurs=\"unbounded\">\n        <ids:entity>\n          <ids:name>\n            <ids:simpleValue>IFCSPACE</ids:simpleValue>\n          </ids:name>\n        </ids:entity>\n      </ids:applicability>\n      <ids:requirements>\n        <ids:partOf relation=\"IFCRELAGGREGATES\">\n          <ids:entity>\n            <ids:name>\n              <ids:simpleValue>IFCBUILDINGSTOREY</ids:simpleValue>\n            </ids:name>\n          </ids:entity>\n        </ids:partOf>\n        <ids:classification cardinality=\"required\">\n          <ids:value>\n            <xs:restriction base=\"xs:string\">\n              <xs:enumeration value=\"FF\"/>\n              <xs:enumeration value=\"HNF\"/>\n              <xs:enumeration value=\"NNF\"/>\n              <xs:enumeration value=\"VF\"/>\n            </xs:restriction>\n          </ids:value>\n          <ids:system>\n            <ids:simpleValue>SIA 416</ids:simpleValue>\n          </ids:system>\n        </ids:classification>\n        <ids:property dataType=\"IFCLENGTHMEASURE\" cardinality=\"required\">\n          <ids:propertySet>\n            <ids:simpleValue>Qto_SpaceBaseQuantities</ids:simpleValue>\n          </ids:propertySet>\n          <ids:baseName>\n            <ids:simpleValue>FinishCeilingHeight</ids:simpleValue>\n          </ids:baseName>\n        </ids:property>\n      </ids:requirements>\n    </ids:specification>\n    <ids:specification ifcVersion=\"IFC4 IFC4X3_ADD2\" name=\"06 Nutzungsangabe je HNF-Raum\" identifier=\"06\" description=\"Nutzung (Wohnen oder Gewerbe) der Räume mit Hauptnutzfläche, für Berechnung von Wohn- und Gewerbeanteil. Andere Werte zählen wie ein fehlender Wert; fehlt die Angabe und verlangt die Zone einen Anteil, ist er nicht prüfbar.\" instructions=\"Je Raum mit Flächenart HNF muss ein OccupancyType mit der Nutzung Wohnen oder Gewerbe zugeordnet sein (erlaubte Werte: GEWERBE, WOHNEN).\">\n      <ids:applicability minOccurs=\"0\" maxOccurs=\"unbounded\">\n        <ids:entity>\n          <ids:name>\n            <ids:simpleValue>IFCSPACE</ids:simpleValue>\n          </ids:name>\n        </ids:entity>\n        <ids:classification>\n          <ids:value>\n            <ids:simpleValue>HNF</ids:simpleValue>\n          </ids:value>\n          <ids:system>\n            <ids:simpleValue>SIA 416</ids:simpleValue>\n          </ids:system>\n        </ids:classification>\n      </ids:applicability>\n      <ids:requirements>\n        <ids:property dataType=\"IFCLABEL\" uri=\"https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/prop/OccupancyType\" cardinality=\"required\">\n          <ids:propertySet>\n            <ids:simpleValue>Pset_SpaceOccupancyRequirements</ids:simpleValue>\n          </ids:propertySet>\n          <ids:baseName>\n            <ids:simpleValue>OccupancyType</ids:simpleValue>\n          </ids:baseName>\n          <ids:value>\n            <xs:restriction base=\"xs:string\">\n              <xs:enumeration value=\"GEWERBE\"/>\n              <xs:enumeration value=\"WOHNEN\"/>\n            </xs:restriction>\n          </ids:value>\n        </ids:property>\n      </ids:requirements>\n    </ids:specification>\n    <ids:specification ifcVersion=\"IFC4 IFC4X3_ADD2\" name=\"07 Aussenwände\" identifier=\"07\" description=\"Fassadenflucht und Fassadenlinie entstehen nur aus Wänden mit IsExternal = wahr; dieselbe Angabe trennt für die Ausnützungsziffer Aussen- und Innenwände. Ohne sie gibt es keine Fassade.\" instructions=\"IsExternal an jeder Wand: wahr für Aussenwände, falsch für Innenwände.\">\n      <ids:applicability minOccurs=\"1\" maxOccurs=\"unbounded\">\n        <ids:entity>\n          <ids:name>\n            <xs:restriction base=\"xs:string\">\n              <xs:enumeration value=\"IFCWALL\"/>\n              <xs:enumeration value=\"IFCCURTAINWALL\"/>\n            </xs:restriction>\n          </ids:name>\n        </ids:entity>\n      </ids:applicability>\n      <ids:requirements>\n        <ids:property dataType=\"IFCBOOLEAN\" uri=\"https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/prop/IsExternal\" cardinality=\"required\">\n          <ids:propertySet>\n            <xs:restriction base=\"xs:string\">\n              <xs:enumeration value=\"Pset_WallCommon\"/>\n              <xs:enumeration value=\"Pset_CurtainWallCommon\"/>\n            </xs:restriction>\n          </ids:propertySet>\n          <ids:baseName>\n            <ids:simpleValue>IsExternal</ids:simpleValue>\n          </ids:baseName>\n        </ids:property>\n      </ids:requirements>\n    </ids:specification>\n    <ids:specification ifcVersion=\"IFC4 IFC4X3_ADD2\" name=\"08 Dachkonstruktion\" identifier=\"08\" description=\"Zur Dachkonstruktion zählen die höchsten tragenden Elemente (LoadBearing = wahr), für die Gesamthöhe und je Fassade. Die Dachelemente sind als tragend oder nicht tragend modelliert.\" instructions=\"LoadBearing (wahr/falsch) an jeder Platte (Pset_SlabCommon) und jedem Träger (Pset_BeamCommon).\">\n      <ids:applicability minOccurs=\"1\" maxOccurs=\"unbounded\">\n        <ids:entity>\n          <ids:name>\n            <xs:restriction base=\"xs:string\">\n              <xs:enumeration value=\"IFCBEAM\"/>\n              <xs:enumeration value=\"IFCSLAB\"/>\n            </xs:restriction>\n          </ids:name>\n        </ids:entity>\n      </ids:applicability>\n      <ids:requirements>\n        <ids:property dataType=\"IFCBOOLEAN\" uri=\"https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/prop/LoadBearing\" cardinality=\"required\">\n          <ids:propertySet>\n            <xs:restriction base=\"xs:string\">\n              <xs:enumeration value=\"Pset_BeamCommon\"/>\n              <xs:enumeration value=\"Pset_SlabCommon\"/>\n            </xs:restriction>\n          </ids:propertySet>\n          <ids:baseName>\n            <ids:simpleValue>LoadBearing</ids:simpleValue>\n          </ids:baseName>\n        </ids:property>\n      </ids:requirements>\n    </ids:specification>\n    <ids:specification ifcVersion=\"IFC4 IFC4X3_ADD2\" name=\"09 Fenster\" identifier=\"09\" description=\"Hauptwohnseite nach Fenstern: die Fensterfläche aus Breite und Höhe, die Seite über die Wand, die das Fenster trägt, der Raum über das Geschoss. Nur bei Modellen mit Fenstern.\" instructions=\"Jedes IfcWindow füllt eine Öffnung in seiner Wand, Vorhangfassade, Dachplatte oder seinem Dach, liegt im Geschoss und hat OverallWidth und OverallHeight.\">\n      <ids:applicability minOccurs=\"0\" maxOccurs=\"unbounded\">\n        <ids:entity>\n          <ids:name>\n            <ids:simpleValue>IFCWINDOW</ids:simpleValue>\n          </ids:name>\n        </ids:entity>\n      </ids:applicability>\n      <ids:requirements>\n        <ids:partOf relation=\"IFCRELCONTAINEDINSPATIALSTRUCTURE\">\n          <ids:entity>\n            <ids:name>\n              <ids:simpleValue>IFCBUILDINGSTOREY</ids:simpleValue>\n            </ids:name>\n          </ids:entity>\n        </ids:partOf>\n        <ids:partOf relation=\"IFCRELVOIDSELEMENT IFCRELFILLSELEMENT\">\n          <ids:entity>\n            <ids:name>\n              <xs:restriction base=\"xs:string\">\n                <xs:enumeration value=\"IFCCURTAINWALL\"/>\n                <xs:enumeration value=\"IFCROOF\"/>\n                <xs:enumeration value=\"IFCSLAB\"/>\n                <xs:enumeration value=\"IFCWALL\"/>\n              </xs:restriction>\n            </ids:name>\n          </ids:entity>\n        </ids:partOf>\n        <ids:attribute cardinality=\"required\">\n          <ids:name>\n            <ids:simpleValue>OverallHeight</ids:simpleValue>\n          </ids:name>\n        </ids:attribute>\n        <ids:attribute cardinality=\"required\">\n          <ids:name>\n            <ids:simpleValue>OverallWidth</ids:simpleValue>\n          </ids:name>\n        </ids:attribute>\n      </ids:requirements>\n    </ids:specification>\n    <ids:specification ifcVersion=\"IFC4 IFC4X3_ADD2\" name=\"10 Bauteile im Geschoss\" identifier=\"10\" description=\"Alle Elementgruppen der Messungen laufen über die Geschosse; ein Bauteil, das in keinem Geschoss liegt, fehlt in jeder Messung.\" instructions=\"Jedes Bauteil liegt in einem IfcBuildingStorey (IfcRelContainedInSpatialStructure).\">\n      <ids:applicability minOccurs=\"1\" maxOccurs=\"unbounded\">\n        <ids:entity>\n          <ids:name>\n            <xs:restriction base=\"xs:string\">\n              <xs:enumeration value=\"IFCBEAM\"/>\n              <xs:enumeration value=\"IFCCOLUMN\"/>\n              <xs:enumeration value=\"IFCCOVERING\"/>\n              <xs:enumeration value=\"IFCCURTAINWALL\"/>\n              <xs:enumeration value=\"IFCDOOR\"/>\n              <xs:enumeration value=\"IFCMEMBER\"/>\n              <xs:enumeration value=\"IFCPLATE\"/>\n              <xs:enumeration value=\"IFCROOF\"/>\n              <xs:enumeration value=\"IFCSLAB\"/>\n              <xs:enumeration value=\"IFCSTAIR\"/>\n              <xs:enumeration value=\"IFCWALL\"/>\n              <xs:enumeration value=\"IFCWINDOW\"/>\n            </xs:restriction>\n          </ids:name>\n        </ids:entity>\n      </ids:applicability>\n      <ids:requirements>\n        <ids:partOf>\n          <ids:entity>\n            <ids:name>\n              <ids:simpleValue>IFCBUILDINGSTOREY</ids:simpleValue>\n            </ids:name>\n          </ids:entity>\n        </ids:partOf>\n      </ids:requirements>\n    </ids:specification>\n  </ids:specifications>\n</ids:ids>\n",
  "dateiname": "IDS_Baurechtsvorpruefung.ids"
 },
 "specs": [
  {
   "id": "IVHB-01",
   "kennung": "01",
   "name": "01 Georeferenz",
   "beschreibung": "Lage in Landeskoordinaten (LV95): Parzelle, Zone, Nachbarn, Terrain und alle Geometrie werden darin verglichen; die Höhen der Geschosse werden in Landeshöhe umgerechnet.",
   "anleitung": "Genau eine IfcMapConversion mit Eastings, Northings und OrthogonalHeight.",
   "ifc": "IFC4 IFC4X3_ADD2",
   "minOccurs": "1",
   "gilt": [
    {
     "typ": "entity",
     "pflicht": true,
     "name": "IFCMAPCONVERSION"
    }
   ],
   "verlangt": [
    {
     "typ": "attribute",
     "pflicht": true,
     "name": "Northings",
     "wert": null
    },
    {
     "typ": "attribute",
     "pflicht": true,
     "name": "Eastings",
     "wert": null
    },
    {
     "typ": "attribute",
     "pflicht": true,
     "name": "OrthogonalHeight",
     "wert": null
    }
   ],
   "kapitel": "2.1",
   "zweck": "Lage in Landeskoordinaten (Parzelle, Zone, Nachbarn, Terrain)",
   "klasse": "IfcMapConversion",
   "text": "Das Modell ist in Landeskoordinaten LV95 georeferenziert: genau eine IfcMapConversion mit Eastings, Northings und OrthogonalHeight. Die Prüfung vergleicht darin Parzelle, Zone, Nachbarn, Terrain und alle Geometrie und rechnet die Höhen der Geschosse in Landeshöhe um.",
   "nichtGeprueft": "Ob die Koordinaten am richtigen Ort liegen: das IDS prüft nur, dass die drei Werte vorhanden sind.",
   "hinweise": [
    "Die Georeferenz kommt aus der Projektposition des Modells, nicht aus einem Bauteil. Eastings, Northings und OrthogonalHeight müssen die LV95-Werte der Projektposition enthalten, nicht 0.",
    "Ob die Werte stimmen, muss man selbst kontrollieren, zum Beispiel an der Lage der Parzelle im Viewer."
   ],
   "titel": "Georeferenz"
  },
  {
   "id": "IVHB-02",
   "kennung": "02",
   "name": "02 Koordinatensystem LV95",
   "beschreibung": "Zielsystem ist LV95 (EPSG:2056); die gesamte Geometrie wird darin mit Parzelle und Nachbarumrissen der amtlichen Vermessung verglichen.",
   "anleitung": "IfcProjectedCRS mit Name «EPSG:2056».",
   "ifc": "IFC4 IFC4X3_ADD2",
   "minOccurs": "1",
   "gilt": [
    {
     "typ": "entity",
     "pflicht": true,
     "name": "IFCPROJECTEDCRS"
    }
   ],
   "verlangt": [
    {
     "typ": "attribute",
     "pflicht": true,
     "name": "Name",
     "wert": "EPSG:2056"
    }
   ],
   "kapitel": "2.1",
   "zweck": "Zielsystem LV95",
   "klasse": "IfcProjectedCRS",
   "text": "Das Zielsystem ist LV95: IfcProjectedCRS mit dem Namen «EPSG:2056».",
   "nichtGeprueft": "",
   "titel": "Koordinatensystem LV95"
  },
  {
   "id": "IVHB-03",
   "kennung": "03",
   "name": "03 Gebäude",
   "beschreibung": "Jedes IfcBuilding ist ein Gebäude; alle Bauteile werden über seine Geschosse gefunden. Ein freistehender Nebenbau (Kleinbaute) ist ein eigenes IfcBuilding; ein Anbau darf im Hauptgebäude liegen.",
   "anleitung": "Je Gebäude ein IfcBuilding mit Namen, z.B. Haupthaus, Garage. Freistehende Nebenbauten als eigenes IfcBuilding.",
   "ifc": "IFC4 IFC4X3_ADD2",
   "minOccurs": "1",
   "gilt": [
    {
     "typ": "entity",
     "pflicht": true,
     "name": "IFCBUILDING"
    }
   ],
   "verlangt": [
    {
     "typ": "attribute",
     "pflicht": true,
     "name": "Name",
     "wert": null
    }
   ],
   "kapitel": "2.2",
   "zweck": "Gebäude unterscheiden; alle Bauteile werden über seine Geschosse gefunden",
   "klasse": "IfcBuilding",
   "text": "Jedes Gebäude ist ein IfcBuilding mit Namen, zum Beispiel Haupthaus oder Garage. Ein freistehender Nebenbau (Kleinbaute) ist ein eigenes IfcBuilding; ein Anbau darf im Hauptgebäude liegen.",
   "nichtGeprueft": "Ob ein Bau freistehend ist.",
   "titel": "Gebäude"
  },
  {
   "id": "IVHB-04",
   "kennung": "04",
   "name": "04 Geschosse",
   "beschreibung": "Geschosse im Gebäude. Die Geschossart folgt aus der Geometrie (Ausragung, Dach, Rücksprung), die Höhe aus der Platzierung; der Name gibt nur einen Hinweis.",
   "anleitung": "IfcBuildingStorey mit Abhängigkeit zum Gebäude.",
   "ifc": "IFC4 IFC4X3_ADD2",
   "minOccurs": "1",
   "gilt": [
    {
     "typ": "entity",
     "pflicht": true,
     "name": "IFCBUILDINGSTOREY"
    }
   ],
   "verlangt": [
    {
     "typ": "partOf",
     "pflicht": true,
     "relation": "IFCRELAGGREGATES",
     "name": "IFCBUILDING"
    }
   ],
   "kapitel": "2.3",
   "zweck": "Geschosse und ihre Höhe",
   "klasse": "IfcBuildingStorey",
   "text": "Jedes Geschoss gehört zum Gebäude (IfcRelAggregates).",
   "nichtGeprueft": "Ob die Platzierung (Höhe) stimmt; der Name gibt nur einen Hinweis.",
   "titel": "Geschosse"
  },
  {
   "id": "IVHB-05",
   "kennung": "05",
   "name": "05 Räume",
   "beschreibung": "Jeder Raum gehört zu einem Geschoss. Die Flächenart nach SIA 416 ist die einzige Quelle der Flächenart: sie bestimmt die anrechenbaren Räume. Dazu braucht jeder Raum die lichte Höhe aus der modellierten Raumhöhe.",
   "anleitung": "Jeder Raum (IfcSpace) ist dem Geschoss untergeordnet, mit einer IfcClassificationReference HNF, NNF, VF oder FF im System «SIA 416» und mit dem Parameter FinishCeilingHeight.",
   "ifc": "IFC4 IFC4X3_ADD2",
   "minOccurs": "1",
   "gilt": [
    {
     "typ": "entity",
     "pflicht": true,
     "name": "IFCSPACE"
    }
   ],
   "verlangt": [
    {
     "typ": "partOf",
     "pflicht": true,
     "relation": "IFCRELAGGREGATES",
     "name": "IFCBUILDINGSTOREY"
    },
    {
     "typ": "classification",
     "pflicht": true,
     "system": "SIA 416",
     "wert": [
      "FF",
      "HNF",
      "NNF",
      "VF"
     ]
    },
    {
     "typ": "property",
     "pflicht": true,
     "pset": "Qto_SpaceBaseQuantities",
     "name": "FinishCeilingHeight",
     "datentyp": "IFCLENGTHMEASURE",
     "wert": null
    }
   ],
   "kapitel": "2.4",
   "zweck": "Ausnützungsziffer (anrechenbare Räume, Wohn- und Gewerbeanteil, Hauptwohnräume), lichte Höhe",
   "klasse": "IfcSpace",
   "text": "Jeder Raum gehört zu seinem Geschoss (IfcRelAggregates), ist nach SIA 416 klassifiziert (HNF, NNF, VF oder FF) und hat die lichte Höhe FinishCeilingHeight. Die Flächenart nach SIA 416 ist die einzige Quelle der Flächenart.",
   "sia416": [
    {
     "code": "HNF",
     "name": "Hauptnutzfläche",
     "gruppe": "NGF · Nutzfläche NF"
    },
    {
     "code": "NNF",
     "name": "Nebennutzfläche",
     "gruppe": "NGF · Nutzfläche NF"
    },
    {
     "code": "VF",
     "name": "Verkehrsfläche",
     "gruppe": "NGF"
    },
    {
     "code": "FF",
     "name": "Funktionsfläche",
     "gruppe": "NGF"
    }
   ],
   "nichtGeprueft": "Ob ein Raum zu Recht als HNF eingestuft ist und die Beziehung zwischen Räumen und Wänden.",
   "hinweise": [
    "Der Raumtyp steht als Klassifikation «SIA 416» am Raum (IfcClassificationReference), nicht als Eigenschaftssatz. Die Kennung HNF, NNF, VF oder FF steht in Identification. KFT und KFN sind nicht erlaubt.",
    "FinishCeilingHeight steht in Qto_SpaceBaseQuantities (IfcLengthMeasure, Meter): Höhe bis Unterkante fertige Decke.",
    "Räume müssen platziert und umschlossen sein (Fläche grösser 0); sonst fehlen sie im IFC."
   ],
   "titel": "Räume"
  },
  {
   "id": "IVHB-06",
   "kennung": "06",
   "name": "06 Nutzungsangabe je HNF-Raum",
   "beschreibung": "Nutzung (Wohnen oder Gewerbe) der Räume mit Hauptnutzfläche, für Berechnung von Wohn- und Gewerbeanteil. Andere Werte zählen wie ein fehlender Wert; fehlt die Angabe und verlangt die Zone einen Anteil, ist er nicht prüfbar.",
   "anleitung": "Je Raum mit Flächenart HNF muss ein OccupancyType mit der Nutzung Wohnen oder Gewerbe zugeordnet sein (erlaubte Werte: GEWERBE, WOHNEN).",
   "ifc": "IFC4 IFC4X3_ADD2",
   "minOccurs": "0",
   "gilt": [
    {
     "typ": "entity",
     "pflicht": true,
     "name": "IFCSPACE"
    },
    {
     "typ": "classification",
     "pflicht": true,
     "system": "SIA 416",
     "wert": "HNF"
    }
   ],
   "verlangt": [
    {
     "typ": "property",
     "pflicht": true,
     "pset": "Pset_SpaceOccupancyRequirements",
     "name": "OccupancyType",
     "datentyp": "IFCLABEL",
     "wert": [
      "GEWERBE",
      "WOHNEN"
     ]
    }
   ],
   "kapitel": "2.4",
   "zweck": "Wohn- und Gewerbeanteil",
   "klasse": "IfcSpace mit Klassifikation SIA 416 = HNF",
   "text": "Räume mit Hauptnutzfläche (HNF) tragen die Nutzung WOHNEN oder GEWERBE in Pset_SpaceOccupancyRequirements.OccupancyType. Die Angabe ist bei jedem HNF-Raum Pflicht. Ein anderer oder fehlender Wert erfüllt Spezifikation 06 nicht; verlangt die Zone einen Wohn- oder Gewerbeanteil, ist er dann nicht prüfbar.",
   "nichtGeprueft": "Ob die Nutzung zur tatsächlichen Nutzung passt.",
   "hinweise": [
    "Erlaubt sind WOHNEN und GEWERBE, in Grossbuchstaben wie im IDS.",
    "Die Spezifikation gilt für jeden Raum mit der Klassifikation HNF, unabhängig vom PredefinedType des Raums."
   ],
   "titel": "Nutzungsangabe je HNF-Raum"
  },
  {
   "id": "IVHB-07",
   "kennung": "07",
   "name": "07 Aussenwände",
   "beschreibung": "Fassadenflucht und Fassadenlinie entstehen nur aus Wänden mit IsExternal = wahr; dieselbe Angabe trennt für die Ausnützungsziffer Aussen- und Innenwände. Ohne sie gibt es keine Fassade.",
   "anleitung": "IsExternal an jeder Wand: wahr für Aussenwände, falsch für Innenwände.",
   "ifc": "IFC4 IFC4X3_ADD2",
   "minOccurs": "1",
   "gilt": [
    {
     "typ": "entity",
     "pflicht": true,
     "name": [
      "IFCWALL",
      "IFCCURTAINWALL"
     ]
    }
   ],
   "verlangt": [
    {
     "typ": "property",
     "pflicht": true,
     "pset": [
      "Pset_WallCommon",
      "Pset_CurtainWallCommon"
     ],
     "name": "IsExternal",
     "datentyp": "IFCBOOLEAN",
     "wert": null
    }
   ],
   "kapitel": "2.5",
   "zweck": "Fassadenflucht, Fassadenlinie, Aussen- und Innenwände für die Ausnützungsziffer; Vorhangfassaden gehören zur Fassadenflucht, zählen aber nicht für die Ausnützungsziffer",
   "klasse": "IfcWall, IfcCurtainWall",
   "text": "Jede Wand und jede Vorhangfassade gibt an, ob sie aussen liegt: IsExternal in Pset_WallCommon bzw. Pset_CurtainWallCommon, wahr für Aussen-, falsch für Innenwände. Fassadenflucht und Fassadenlinie entstehen nur aus Elementen mit IsExternal = wahr; eine Vorhangfassade schliesst auch offene Gebäudeteile ab (Baumassenziffer).",
   "nichtGeprueft": "Ob die Einstufung stimmt (eine Innenwand als Aussenwand markiert).",
   "hinweise": [
    "Im Beispielhaus ist die Nordwest-Fassade in EG und OG eine Vorhangfassade (Pfosten, Riegel, Glas) statt einer Wand.",
    "Pfosten und Riegel (IfcMember) und Gläser (IfcPlate) sind Teile der Vorhangfassade; die Vorhangfassade selbst liegt im Geschoss."
   ],
   "titel": "Aussenwände"
  },
  {
   "id": "IVHB-08",
   "kennung": "08",
   "name": "08 Dachkonstruktion",
   "beschreibung": "Zur Dachkonstruktion zählen die höchsten tragenden Elemente (LoadBearing = wahr), für die Gesamthöhe und je Fassade. Die Dachelemente sind als tragend oder nicht tragend modelliert.",
   "anleitung": "LoadBearing (wahr/falsch) an jeder Platte (Pset_SlabCommon) und jedem Träger (Pset_BeamCommon).",
   "ifc": "IFC4 IFC4X3_ADD2",
   "minOccurs": "1",
   "gilt": [
    {
     "typ": "entity",
     "pflicht": true,
     "name": [
      "IFCBEAM",
      "IFCSLAB"
     ]
    }
   ],
   "verlangt": [
    {
     "typ": "property",
     "pflicht": true,
     "pset": [
      "Pset_BeamCommon",
      "Pset_SlabCommon"
     ],
     "name": "LoadBearing",
     "datentyp": "IFCBOOLEAN",
     "wert": null
    }
   ],
   "kapitel": "2.6",
   "zweck": "Dachkonstruktion für die Gesamthöhe und je Fassade",
   "klasse": "IfcSlab, IfcBeam",
   "text": "Jede Platte (IfcSlab) und jeder Träger (IfcBeam) gibt an, ob sie tragend sind: LoadBearing in Pset_SlabCommon bzw. Pset_BeamCommon (wahr oder falsch). Zur Dachkonstruktion zählen die höchsten tragenden Elemente.",
   "nichtGeprueft": "Ob die Angabe stimmt.",
   "hinweise": [
    "Das Dach ist als Platte (IfcSlab) oder aus einzelnen Elementen (IfcBeam) mit Geometrie modelliert; ein IfcRoof ohne Geometrie genügt nicht.",
    "Bei mehrschichtigen Dächern die tragende und die nicht tragende Schicht als eigene Elemente modellieren: LoadBearing gilt je Element, nicht je Schicht.",
    "Im Beispielhaus lässt sich das Dach links unter «Dachart» umschalten: «Balken» zeigt Sparren und Pfetten (IfcBeam, LoadBearing wahr), «Dachfläche» eine tragende Dachplatte (IfcSlab, LoadBearing wahr). Darüber liegt jeweils die nicht tragende Dachschicht (LoadBearing falsch).",
    "Die Angabe gilt auch für Geschossdecken, nicht nur für das Dach."
   ],
   "titel": "Dachkonstruktion"
  },
  {
   "id": "IVHB-09",
   "kennung": "09",
   "name": "09 Fenster",
   "beschreibung": "Hauptwohnseite nach Fenstern: die Fensterfläche aus Breite und Höhe, die Seite über die Wand, die das Fenster trägt, der Raum über das Geschoss. Nur bei Modellen mit Fenstern.",
   "anleitung": "Jedes IfcWindow füllt eine Öffnung in seiner Wand, Vorhangfassade, Dachplatte oder seinem Dach, liegt im Geschoss und hat OverallWidth und OverallHeight.",
   "ifc": "IFC4 IFC4X3_ADD2",
   "minOccurs": "0",
   "gilt": [
    {
     "typ": "entity",
     "pflicht": true,
     "name": "IFCWINDOW"
    }
   ],
   "verlangt": [
    {
     "typ": "partOf",
     "pflicht": true,
     "relation": "IFCRELCONTAINEDINSPATIALSTRUCTURE",
     "name": "IFCBUILDINGSTOREY"
    },
    {
     "typ": "partOf",
     "pflicht": true,
     "relation": "IFCRELVOIDSELEMENT IFCRELFILLSELEMENT",
     "name": [
      "IFCCURTAINWALL",
      "IFCROOF",
      "IFCSLAB",
      "IFCWALL"
     ]
    },
    {
     "typ": "attribute",
     "pflicht": true,
     "name": "OverallHeight",
     "wert": null
    },
    {
     "typ": "attribute",
     "pflicht": true,
     "name": "OverallWidth",
     "wert": null
    }
   ],
   "kapitel": "2.7",
   "zweck": "Hauptwohnseite nach Fenstern (Fensterfläche je Seite)",
   "klasse": "IfcWindow",
   "text": "Jedes Fenster füllt eine Öffnung in seiner Wand, Vorhangfassade, Dachplatte oder seinem Dach, liegt im Geschoss und hat OverallWidth und OverallHeight. Die Anforderung gilt nur, wenn das Modell Fenster enthält.",
   "nichtGeprueft": "",
   "hinweise": [
    "Das Fenster sitzt über eine Öffnung (IfcRelVoidsElement, IfcRelFillsElement) im Bauteil und steht nicht frei im Raum."
   ],
   "titel": "Fenster"
  },
  {
   "id": "IVHB-10",
   "kennung": "10",
   "name": "10 Bauteile im Geschoss",
   "beschreibung": "Alle Elementgruppen der Messungen laufen über die Geschosse; ein Bauteil, das in keinem Geschoss liegt, fehlt in jeder Messung.",
   "anleitung": "Jedes Bauteil liegt in einem IfcBuildingStorey (IfcRelContainedInSpatialStructure).",
   "ifc": "IFC4 IFC4X3_ADD2",
   "minOccurs": "1",
   "gilt": [
    {
     "typ": "entity",
     "pflicht": true,
     "name": [
      "IFCBEAM",
      "IFCCOLUMN",
      "IFCCOVERING",
      "IFCCURTAINWALL",
      "IFCDOOR",
      "IFCMEMBER",
      "IFCPLATE",
      "IFCROOF",
      "IFCSLAB",
      "IFCSTAIR",
      "IFCWALL",
      "IFCWINDOW"
     ]
    }
   ],
   "verlangt": [
    {
     "typ": "partOf",
     "pflicht": true,
     "relation": null,
     "name": "IFCBUILDINGSTOREY"
    }
   ],
   "kapitel": "2.8",
   "zweck": "Alle Messungen laufen über die Geschosse",
   "klasse": "",
   "text": "Jedes Bauteil liegt direkt in einem Geschoss (IfcRelContainedInSpatialStructure). Ein Bauteil, das in keinem Geschoss liegt, fehlt in jeder Messung.",
   "nichtGeprueft": "Ob das Bauteil im richtigen Geschoss liegt.",
   "hinweise": [
    "Teile, die über eine Gruppe oder als Teil eines anderen Bauteils (IfcRelAggregates) eingebunden sind, zum Beispiel Pfosten und Gläser einer Vorhangfassade, müssen nicht direkt einem Geschoss zugeordnet sein. Es genügt, wenn das übergeordnete Bauteil im Geschoss liegt."
   ],
   "titel": "Bauteile im Geschoss"
  }
 ],
 "exportEinstellungen": [
  [
   "IFC-Version",
   "IFC4.3 (IFC4X3_ADD2) ist die Vorgabe; das IDS lässt auch IFC4 zu"
  ],
  [
   "Umfang",
   "Das ganze Modell exportieren, nicht nur eine Ansicht; Räume müssen mitexportiert werden"
  ],
  [
   "Raumbegrenzungen",
   "einschalten, damit die Beziehung zwischen Räumen und Wänden im IFC steht"
  ],
  [
   "Allgemeine Eigenschaftssätze",
   "exportieren (Pset_WallCommon, Pset_CurtainWallCommon mit IsExternal; Pset_SlabCommon, Pset_BeamCommon mit LoadBearing)"
  ],
  [
   "Basismengen",
   "Qto_SpaceBaseQuantities mit FinishCeilingHeight an jedem Raum. Schreibt die Software sie nicht selbst, aus eigenen Eigenschaften zuordnen oder nach dem Export ergänzen"
  ],
  [
   "Geschosse",
   "IfcBuildingStorey im Gebäude; jedes Bauteil in einem Geschoss"
  ],
  [
   "Nutzung",
   "Pset_SpaceOccupancyRequirements.OccupancyType (WOHNEN oder GEWERBE) bei Hauptnutzflächen"
  ],
  [
   "Klassifikation",
   "Raumtyp als Klassifikation «SIA 416» exportieren (IfcClassificationReference mit der Kennung HNF, NNF, VF oder FF)"
  ],
  [
   "Georeferenzierung",
   "Koordinatenbasis so wählen, dass IfcMapConversion die LV95-Werte der Projektposition enthält (nicht 0) und IfcProjectedCRS «EPSG:2056» lautet"
  ],
  [
   "Dächer",
   "als IfcSlab (PredefinedType ROOF) oder IfcBeam mit Geometrie exportieren, nicht als IfcRoof ohne Geometrie"
  ]
 ],
 "revit": {
  "intro": "Das Modell wird in Revit 2027 mit dem Plug-in «Baurechts-Coach» vorbereitet und exportiert. Das Plug-in legt die Parameter an, hilft beim Ausfüllen und exportiert mit den richtigen Einstellungen. Den IFC-Export musst du nicht von Hand einstellen. Geprüft wird mit dem IDS dieser Richtlinie (Knopf «IDS laden»); das Plug-in lädt es selbst.",
  "schritte": [
   {
    "titel": "1. Plug-in öffnen",
    "punkte": [
     "In Revit den Ribbon-Tab «Baurechts-Coach» öffnen. Er hat die Panels «Baurechts-Coach», «Umgebung», «Einrichtung» und «Export».",
     "«Chat und IDS-Prüfer öffnen» zeigt das Panel «Baurechts-Coach» mit den Registern «Chat» und «Prüfung»."
    ]
   },
   {
    "titel": "2. Parameter anlegen (Panel «Einrichtung»)",
    "punkte": [
     "«Parameter anlegen» legt die Parameter der Tabelle im aktiven Projekt an: als Exemplarparameter in der Gruppe «Identitätsdaten», für die angegebenen Kategorien. Vorhandene Parameter werden übersprungen."
    ],
    "tabellen": [
     {
      "key": "parameter"
     }
    ]
   },
   {
    "titel": "3. Modell vorbereiten",
    "punkte": [
     "Raumtyp und Nutzung: «Raumtabelle» (Panel «Einrichtung») öffnen, je Raum die SIA-416-Klassifikation (HNF, NNF, VF oder FF) und bei Hauptnutzflächen die Nutzung (WOHNEN oder GEWERBE) wählen und mit «Übernehmen» in die Räume schreiben.",
     "Räume: als Räume anlegen, auf einer Ebene platzieren und umschliessen (Fläche grösser 0), sonst fehlen sie im IFC. Obergrenze und Versatz setzen; daraus ergibt sich die lichte Höhe. Raumnummern eindeutig vergeben.",
     "Geschosse: jede Ebene, auf der Bauteile stehen, ist ein Geschoss. Die Höhe ergibt sich aus der Ebene (Platzierung im IFC).",
     "Wände und Vorhangfassaden: die Funktion (Aussen oder Innen) setzen; daraus entsteht IsExternal.",
     "Geschossdecken: die Option «Tragwerk» richtig setzen; daraus entsteht LoadBearing.",
     "Dach und Tragwerksrahmen: so modellieren, dass das Dach als Platte (IfcSlab) oder aus einzelnen Elementen (IfcBeam) exportiert wird. «DachTragend» an jedem Dachelement auf Ja oder Nein setzen. Bei mehrschichtigen Dächern die Schichten einzeln modellieren, weil LoadBearing nur je Element gilt.",
     "Fenster: in eine Wand, Vorhangfassade oder ein Dach einsetzen und nicht frei platzieren.",
     "Bauteile: jedes Bauteil hat eine Basisebene; Bauteile ohne Ebene fehlen in den Messungen.",
     "Georeferenz: die Projektposition in LV95 setzen (CH1903+ / LV95, EPSG:2056).",
     "Gebäude: in den Projektinformationen den Gebäudenamen eintragen, zum Beispiel Haupthaus."
    ],
    "tabellen": [
     {
      "key": "eingebaut",
      "text": "Diese Werte liefert Revit selbst. Sie müssen im Modell nur stimmen:"
     }
    ]
   },
   {
    "titel": "4. Exportieren (Panel «Export»)",
    "punkte": [
     "«IFC exportieren» speichert das Modell als IFC4.3 und fragt nach dem Speicherort. «In Viewer prüfen» exportiert direkt in den Viewer und startet dort die Baurechtsprüfung.",
     "Das Plug-in setzt die Einstellungen der Tabelle selbst und exportiert Dächer als IfcSlab ROOF. Nach dem Export ergänzt es im IFC, was Revit 2027 nicht schreibt: FinishCeilingHeight der Räume und LoadBearing der Dächer und Tragwerksrahmen. Das Modell bleibt unverändert."
    ],
    "tabellen": [
     {
      "key": "export",
      "text": "Das setzt das Plug-in beim Export:"
     }
    ]
   },
   {
    "titel": "5. Prüfen",
    "punkte": [
     "Im Panel «Baurechts-Coach», Register «Prüfung», «IDS prüfen» ausführen. Geprüft wird mit dem IDS dieser Richtlinie, solange keine andere Datei gewählt ist («IDS wählen…»; zurück mit «IDS der Richtlinie»). Alle zehn Spezifikationen sollten bestehen.",
     "Im Register «Chat» gibt es Tipps zu Fehlern; «IDS Bericht HTML» speichert den Bericht."
    ]
   }
  ],
  "parameter": [
   [
    "Raumtyp",
    "Räume",
    "Exemplar, Text",
    "SIA-416-Kennung: HNF, NNF, VF oder FF"
   ],
   [
    "OccupancyType",
    "Räume",
    "Exemplar, Text",
    "WOHNEN oder GEWERBE (Liste in der Raumtabelle), bei HNF Pflicht"
   ],
   [
    "DachTragend",
    "Dächer, Tragwerksrahmen",
    "Exemplar, Ja/Nein",
    "Ja oder Nein, an jedem Dachelement"
   ]
  ],
  "eingebaut": [
   [
    "Raum: Lichte Höhe",
    "Qto_SpaceBaseQuantities.FinishCeilingHeight (das Plug-in oder die Vorlage ordnet «Lichte Höhe» zu)"
   ],
   [
    "Wand, Vorhangfassade: Funktion",
    "Pset_WallCommon.IsExternal, Pset_CurtainWallCommon.IsExternal"
   ],
   [
    "Geschossdecke: Tragwerk",
    "Pset_SlabCommon.LoadBearing"
   ],
   [
    "Tragwerksrahmen",
    "Pset_BeamCommon.LoadBearing (Revit schreibt immer wahr; das Plug-in setzt den Wert aus «DachTragend»)"
   ],
   [
    "Raum: OccupancyType",
    "Pset_SpaceOccupancyRequirements.OccupancyType"
   ]
  ],
  "export": [
   [
    "IFC-Version",
    "IFC4.3 (Vorgabe)"
   ],
   [
    "Raumbegrenzungen",
    "1. Ebene"
   ],
   [
    "Nur in der Ansicht sichtbare Elemente",
    "aus (ganzes Modell)"
   ],
   [
    "Allgemeine IFC-Eigenschaftssätze",
    "ein"
   ],
   [
    "Basismengen (Exportvorlage)",
    "ein. FinishCeilingHeight fehlt bei Revit; das Plug-in ergänzt sie"
   ],
   [
    "Benutzerdefinierte Eigenschaftssätze",
    "aus (das IDS verlangt keine eigenen Sätze)"
   ],
   [
    "Interne Revit-Eigenschaftssätze",
    "aus"
   ],
   [
    "Klassifikation",
    "System «SIA 416», Quelle «SIA», Ausgabe «2003» (Annahme), Feldname «Raumtyp»"
   ],
   [
    "Koordinatenbasis",
    "Projektbasispunkt"
   ],
   [
    "Dächer",
    "als IfcSlab mit PredefinedType ROOF"
   ],
   [
    "Ergänzt nach dem Export",
    "FinishCeilingHeight, LoadBearing der Dächer (aus «DachTragend»)"
   ],
   [
    "Umgebung",
    "Parzellengrenze, Gelände und umliegende Gebäude werden nicht exportiert"
   ]
  ],
  "ohnePlugin": "Ohne Plug-in geht vieles von Hand, aber nicht alles. Parameter: die Parameterdatei herunterladen, unter «Verwalten > Gemeinsame Parameter» laden und die Parameter der Tabelle unter «Verwalten > Projektparameter» als Exemplarparameter hinzufügen (die Beschreibung jedes Parameters nennt die IDS-Spezifikation und die erlaubten Werte); Werte in den Eigenschaften der Räume und Dächer eintragen (beim Raumtyp genügt die Kennung, zum Beispiel HNF). Export: die Export-Einrichtung und die Vorlage herunterladen, dann Datei > Exportieren > IFC > «Einrichtung ändern». 1. Mit dem Ordner-Symbol unten links («Einstellungen importieren») die Export-Einrichtung laden (IFC4.3, Raumbegrenzungen 1. Ebene, Klassifizierung SIA 416 mit Feldname «Raumtyp», Koordinatenbasis «Projekt-Basispunkt»). 2. Bei «Eigenschaftszuordnung» auf «…» klicken und mit «Vorlage importieren» die Vorlage laden (allgemeine Eigenschaftssätze und Basismengen, FinishCeilingHeight aus «Lichte Höhe», LoadBearing der Dächer aus «DachTragend»). Den Namen der Vorlage nicht ändern; eine früher importierte Fassung ersetzen, weil sie DachTragend noch nicht zuordnet. 3. Die Einrichtung «Baugesetz IFC4.3 (Revit 2027)» wählen und exportieren. Importierte Umgebung vorher in einer Kopie des Modells löschen. Grenzen ohne Plug-in: An Trägern (Tragwerksrahmen) schreibt Revit LoadBearing immer als wahr; «DachTragend» wirkt dort nur mit dem Plug-in. Die Raumtabelle, die Prüfung in Revit und der direkte Weg in den Viewer fehlen.",
  "dateien": [
   {
    "name": "Revit_Gemeinsame_Parameter_Baugesetz.txt",
    "beschreibung": "Parameterdatei (gemeinsame Parameter Raumtyp, OccupancyType, DachTragend)",
    "b64": "//4jACAAVABoAGkAcwAgAGkAcwAgAGEAIABSAGUAdgBpAHQAIABzAGgAYQByAGUAZAAgAHAAYQByAGEAbQBlAHQAZQByACAAZgBpAGwAZQAuAA0ACgAjACAARABvACAAbgBvAHQAIABlAGQAaQB0ACAAbQBhAG4AdQBhAGwAbAB5AC4ADQAKACMAIABTAHQAYQBuAGQAOgAgADIAMAAyADYALQAxADIALQAxADYAIAAoAHAAYQBzAHMAZQBuAGQAIAB6AHUAbQAgAEkARABTACAAQgBhAHUAcgBlAGMAaAB0AHMAdgBvAHIAcAByAPwAZgB1AG4AZwAgAHYAbwBtACAAMgAwADIANgAtADEAMgAtADEANgApAA0ACgAqAE0ARQBUAEEACQBWAEUAUgBTAEkATwBOAAkATQBJAE4AVgBFAFIAUwBJAE8ATgANAAoATQBFAFQAQQAJADIACQAxAA0ACgAqAEcAUgBPAFUAUAAJAEkARAAJAE4AQQBNAEUADQAKAEcAUgBPAFUAUAAJADEACQBCAGEAdQBnAGUAcwBlAHQAegAgAEkARABTAA0ACgAqAFAAQQBSAEEATQAJAEcAVQBJAEQACQBOAEEATQBFAAkARABBAFQAQQBUAFkAUABFAAkARABBAFQAQQBDAEEAVABFAEcATwBSAFkACQBHAFIATwBVAFAACQBWAEkAUwBJAEIATABFAAkARABFAFMAQwBSAEkAUABUAEkATwBOAAkAVQBTAEUAUgBNAE8ARABJAEYASQBBAEIATABFAAkASABJAEQARQBXAEgARQBOAE4ATwBWAEEATABVAEUADQAKAFAAQQBSAEEATQAJAGEANABmADEAOQBjADEAZAAtAGEAZgBmADgALQA0AGMAYwAyAC0AYgBkADYANgAtADYAZgA0ADEAMgAxADYAZgAyADIAOQBkAAkARABhAGMAaABUAHIAYQBnAGUAbgBkAAkAWQBFAFMATgBPAAkACQAxAAkAMQAJAEkARABTACAAMAA4ACAARABhAGMAaABrAG8AbgBzAHQAcgB1AGsAdABpAG8AbgA6ACAASgBhACAAPQAgAHQAcgBhAGcAZQBuAGQALAAgAE4AZQBpAG4AIAA9ACAAbgBpAGMAaAB0ACAAdAByAGEAZwBlAG4AZAAuACAAQQBuACAAagBlAGQAZQBtACAARABhAGMAaABlAGwAZQBtAGUAbgB0ACAAcwBlAHQAegBlAG4AOwAgAHcAaQByAGQAIABhAGwAcwAgAEwAbwBhAGQAQgBlAGEAcgBpAG4AZwAgACgAUABzAGUAdABfAFMAbABhAGIAQwBvAG0AbQBvAG4AKQAgAGUAeABwAG8AcgB0AGkAZQByAHQALgAJADEACQAwAA0ACgBQAEEAUgBBAE0ACQA1ADUAMwBlADgAMABhADkALQA1ADMAMwAxAC0ANAA2ADIANAAtADgAYgAzADkALQA1AGIAMQAyAGIAZQAxADkANgAxAGQANwAJAFIAYQB1AG0AdAB5AHAACQBUAEUAWABUAAkACQAxAAkAMQAJAEkARABTACAAMAA1ACAAUgDkAHUAbQBlADoAIABGAGwA5ABjAGgAZQBuAGEAcgB0ACAAbgBhAGMAaAAgAFMASQBBACAANAAxADYAIAAoAEgATgBGACwAIABOAE4ARgAsACAAVgBGACAAbwBkAGUAcgAgAEYARgApAC4AIABXAGkAcgBkACAAYQBsAHMAIABLAGwAYQBzAHMAaQBmAGkAawBhAHQAaQBvAG4AIACrAFMASQBBACAANAAxADYAuwAgAGUAeABwAG8AcgB0AGkAZQByAHQALgAJADEACQAwAA0ACgBQAEEAUgBBAE0ACQBjADIAZAAwADMAMgBlADcALQA0ADMAYwBiAC0ANAA0ADUAZAAtAGEAOABjADUALQBjADkAMAAyADgAZgAzAGQAZQA2AGQAMQAJAE8AYwBjAHUAcABhAG4AYwB5AFQAeQBwAGUACQBUAEUAWABUAAkACQAxAAkAMQAJAEkARABTACAAMAA2ACAATgB1AHQAegB1AG4AZwBzAGEAbgBnAGEAYgBlACAAagBlACAASABOAEYALQBSAGEAdQBtADoAIABXAE8ASABOAEUATgAgAG8AZABlAHIAIABHAEUAVwBFAFIAQgBFACwAIABQAGYAbABpAGMAaAB0ACAAYgBlAGkAIABIAE4ARgAuACAAVwBpAHIAZAAgAGEAbABzACAAUABzAGUAdABfAFMAcABhAGMAZQBPAGMAYwB1AHAAYQBuAGMAeQBSAGUAcQB1AGkAcgBlAG0AZQBuAHQAcwAuAE8AYwBjAHUAcABhAG4AYwB5AFQAeQBwAGUAIABlAHgAcABvAHIAdABpAGUAcgB0AC4ACQAxAAkAMAANAAoA"
   },
   {
    "name": "Revit2027_Exporteinrichtung_Baugesetz.json",
    "beschreibung": "Export-Einrichtung (nur ohne Plug-in: IFC4.3, Raumbegrenzungen, SIA 416, LV95)",
    "b64": "ewogICJTdGFuZCI6ICIyMDI2LTEyLTE2IiwKICAiSUZDVmVyc2lvbiI6IDI5LAogICJFeGNoYW5nZVJlcXVpcmVtZW50IjogMCwKICAiRmFjaWxpdHlUeXBlIjogMCwKICAiRmFjaWxpdHlQcmVkZWZpbmVkVHlwZSI6IG51bGwsCiAgIkNhdGVnb3J5TWFwcGluZyI6IG51bGwsCiAgIlByb3BlcnR5TWFwcGluZyI6ICJSZXZpdDIwMjdfRWlnZW5zY2hhZnRzenVvcmRudW5nX0JhdWdlc2V0eiIsCiAgIklGQ0ZpbGVUeXBlIjogMCwKICAiQWN0aXZlUGhhc2VJZCI6IC0xLAogICJTcGFjZUJvdW5kYXJpZXMiOiAxLAogICJTcGxpdFdhbGxzQW5kQ29sdW1ucyI6IGZhbHNlLAogICJJbmNsdWRlU3RlZWxFbGVtZW50cyI6IGZhbHNlLAogICJQcm9qZWN0QWRkcmVzcyI6IHsKICAgICJVcGRhdGVQcm9qZWN0SW5mb3JtYXRpb24iOiBmYWxzZSwKICAgICJBc3NpZ25BZGRyZXNzVG9TaXRlIjogZmFsc2UsCiAgICAiQXNzaWduQWRkcmVzc1RvQnVpbGRpbmciOiB0cnVlCiAgfSwKICAiRXhwb3J0MkRFbGVtZW50cyI6IGZhbHNlLAogICJFeHBvcnRMaW5rZWRGaWxlcyI6IDAsCiAgIlZpc2libGVFbGVtZW50c09mQ3VycmVudFZpZXciOiBmYWxzZSwKICAiRXhwb3J0Um9vbXNJblZpZXciOiBmYWxzZSwKICAiRXhwb3J0SW50ZXJuYWxSZXZpdFByb3BlcnR5U2V0cyI6IGZhbHNlLAogICJFeHBvcnRJRkNDb21tb25Qcm9wZXJ0eVNldHMiOiB0cnVlLAogICJFeHBvcnRCYXNlUXVhbnRpdGllcyI6IHRydWUsCiAgIkV4cG9ydENlaWxpbmdHcmlkcyI6IGZhbHNlLAogICJFeHBvcnRNYXRlcmlhbFBzZXRzIjogZmFsc2UsCiAgIkV4cG9ydFNjaGVkdWxlc0FzUHNldHMiOiBmYWxzZSwKICAiRXhwb3J0U3BlY2lmaWNTY2hlZHVsZXMiOiBmYWxzZSwKICAiRXhwb3J0VXNlckRlZmluZWRQc2V0cyI6IGZhbHNlLAogICJFeHBvcnRVc2VyRGVmaW5lZFBzZXRzRmlsZU5hbWUiOiAiQzpcXFByb2dyYW0gRmlsZXNcXEF1dG9kZXNrXFxSZXZpdCAyMDI3XFxEZWZhdWx0VXNlckRlZmluZWRQYXJhbWV0ZXJTZXRzLnR4dCIsCiAgIlVzZVR5cGVQcm9wZXJ0aWVzSW5JbnN0YWNlUFNldHMiOiBmYWxzZSwKICAiRXhwb3J0VXNlckRlZmluZWRQYXJhbWV0ZXJNYXBwaW5nIjogZmFsc2UsCiAgIkV4cG9ydFVzZXJEZWZpbmVkUGFyYW1ldGVyTWFwcGluZ0ZpbGVOYW1lIjogIiIsCiAgIkNsYXNzaWZpY2F0aW9uU2V0dGluZ3MiOiB7CiAgICAiQ2xhc3NpZmljYXRpb25OYW1lIjogIlNJQSA0MTYiLAogICAgIkNsYXNzaWZpY2F0aW9uRWRpdGlvbiI6ICIyMDAzIiwKICAgICJDbGFzc2lmaWNhdGlvblNvdXJjZSI6ICJTSUEiLAogICAgIkNsYXNzaWZpY2F0aW9uRWRpdGlvbkRhdGUiOiAiXC9EYXRlKDE3OTY2ODgwMDAwMDApXC8iLAogICAgIkNsYXNzaWZpY2F0aW9uTG9jYXRpb24iOiBudWxsLAogICAgIkNsYXNzaWZpY2F0aW9uRmllbGROYW1lIjogIlJhdW10eXAiCiAgfSwKICAiVGVzc2VsbGF0aW9uTGV2ZWxPZkRldGFpbCI6IDAuNSwKICAiRXhwb3J0UGFydHNBc0J1aWxkaW5nRWxlbWVudHMiOiBmYWxzZSwKICAiRXhwb3J0U29saWRNb2RlbFJlcCI6IGZhbHNlLAogICJVc2VBY3RpdmVWaWV3R2VvbWV0cnkiOiBmYWxzZSwKICAiVXNlRmFtaWx5QW5kVHlwZU5hbWVGb3JSZWZlcmVuY2UiOiBmYWxzZSwKICAiVXNlMkRSb29tQm91bmRhcnlGb3JWb2x1bWUiOiBmYWxzZSwKICAiSW5jbHVkZVNpdGVFbGV2YXRpb24iOiBmYWxzZSwKICAiU3RvcmVJRkNHVUlEIjogZmFsc2UsCiAgIkV4cG9ydEJvdW5kaW5nQm94IjogZmFsc2UsCiAgIlVzZU9ubHlUcmlhbmd1bGF0aW9uIjogZmFsc2UsCiAgIlVzZVR5cGVOYW1lT25seUZvcklmY1R5cGUiOiBmYWxzZSwKICAiRXhwb3J0SG9zdEFzU2luZ2xlRW50aXR5IjogZmFsc2UsCiAgIk93bmVySGlzdG9yeUxhc3RNb2RpZmllZCI6IGZhbHNlLAogICJFeHBvcnRCYXJzSW5Vbmlmb3JtU2V0c0FzU2VwYXJhdGVJRkNFbnRpdGllcyI6IGZhbHNlLAogICJVc2VWaXNpYmxlUmV2aXROYW1lQXNFbnRpdHlOYW1lIjogZmFsc2UsCiAgIlNlbGVjdGVkU2l0ZSI6ICJJbnRlcm4iLAogICJTaXRlUGxhY2VtZW50IjogMiwKICAiR2VvUmVmQ1JTTmFtZSI6ICJDSDE5MDNQbHVzXzEuTFY5NS8wMSIsCiAgIkdlb1JlZkNSU0Rlc2MiOiAiQ0gxOTAzKyAvIExWOTUiLAogICJHZW9SZWZFUFNHQ29kZSI6ICJFUFNHOjIwNTYiLAogICJHZW9SZWZHZW9kZXRpY0RhdHVtIjogIkNIMTkwM1BsdXNfMSIsCiAgIkdlb1JlZk1hcFVuaXQiOiAiTUVUUkUiLAogICJFeGNsdWRlRmlsdGVyIjogIiIsCiAgIkNPQmllQ29tcGFueUluZm8iOiAiIiwKICAiQ09CaWVQcm9qZWN0SW5mbyI6ICIiLAogICJOYW1lIjogIkJhdWdlc2V0eiBJRkM0LjMgKFJldml0IDIwMjcpIgp9"
   },
   {
    "name": "Revit2027_Eigenschaftszuordnung_Baugesetz.txt",
    "beschreibung": "Vorlage Eigenschaftszuordnung (nur ohne Plug-in: Basismengen, FinishCeilingHeight, LoadBearing der Dächer)",
    "b64": "//4jACAAUgBlAHYAaQB0ACAASQBGAEMAIABQAGEAcgBhAG0AZQB0AGUAcgAgAE0AYQBwAHAAaQBuAGcAIABGAGkAbABlAA0ACgAjACAATQBhAHAAcwAgAFIAZQB2AGkAdAAgAHAAYQByAGEAbQBlAHQAZQByAHMAIABhAG4AZAAgAEkARgBDACAAcAByAG8AcABlAHIAdABpAGUAcwANAAoAIwAgAFMAdABhAG4AZAA6ACAAMgAwADIANgAtADEAMgAtADEANgAgACgAcABhAHMAcwBlAG4AZAAgAHoAdQBtACAASQBEAFMAIABCAGEAdQByAGUAYwBoAHQAcwB2AG8AcgBwAHIA/ABmAHUAbgBnACAAdgBvAG0AIAAyADAAMgA2AC0AMQAyAC0AMQA2ACkADQAKACMADQAKACMAIABGAG8AcgBtAGEAdAA6AA0ACgAjACAADQAKACMAIAAjACMAVgBlAHIAcwBpAG8AbgA6ACAAIAA8AFYAZQByAHMAaQBvAG4AIABuAHUAbQBiAGUAcgA+AA0ACgAjACAAIwAjAFAAcgBvAHAAZQByAHQAeQBTAGUAdAB1AHAAOgAgACAAPABQAHIAbwBwAGUAcgB0AHkAIABzAGUAdAB1AHAAPgAgACAAPABQAHIAbwBwAGUAcgB0AHkAIABzAGUAdAB1AHAAIABlAHgAcABvAHIAdAAgAGYAbABhAGcAPgANAAoAIwAgACMAIwBQAHIAbwBwAGUAcgB0AHkAUwBlAHQAOgAgADwAUABzAGUAdAAgAG4AYQBtAGUAPgAgADwAUABzAGUAdAAgAGUAeABwAG8AcgB0ACAAZgBsAGEAZwA+AA0ACgAjACAAPABQAHMAZQB0ACAAbgBhAG0AZQA+AAkAPABJAEYAQwAgAFAAcgBvAHAAZQByAHQAeQAgAE4AYQBtAGUAPgAJADwAUgBlAHYAaQB0ACAAcABhAHIAYQBtAGUAdABlAHIAIABuAGEAbQBlAD4ACQA8AFIAZQB2AGkAdAAgAHAAYQByAGEAbQBlAHQAZQByACAAaQBkAD4AIAA8AFAAcgBvAHAAZQByAHQAeQAgAGUAeABwAG8AcgB0ACAAZgBsAGEAZwA+AA0ACgAjACAALgAuAC4ADQAKAA0ACgAjACMAVgBlAHIAcwBpAG8AbgA6AAkAMgANAAoADQAKACMAIwBQAHIAbwBwAGUAcgB0AHkAUwBlAHQAdQBwADoACQBJAEYAQwAgAEMAbwBtAG0AbwBuACAAUAByAG8AcABlAHIAdAB5ACAAUwBlAHQAcwAJADEADQAKACMAIwBQAHIAbwBwAGUAcgB0AHkAUwBlAHQAOgAJAFAAcwBlAHQAXwBTAGwAYQBiAEMAbwBtAG0AbwBuAAkAMQANAAoAUABzAGUAdABfAFMAbABhAGIAQwBvAG0AbQBvAG4ACQBMAG8AYQBkAEIAZQBhAHIAaQBuAGcACQBEAGEAYwBoAFQAcgBhAGcAZQBuAGQACQAtADEACQAxAA0ACgANAAoAIwAjAFAAcgBvAHAAZQByAHQAeQBTAGUAdAB1AHAAOgAJAFIAZQB2AGkAdAAgAFAAcgBvAHAAZQByAHQAeQAgAFMAZQB0AHMACQAwAA0ACgANAAoAIwAjAFAAcgBvAHAAZQByAHQAeQBTAGUAdAB1AHAAOgAJAEIAYQBzAGUAIABRAHUAYQBuAHQAaQB0AGkAZQBzAAkAMQANAAoAIwAjAFAAcgBvAHAAZQByAHQAeQBTAGUAdAA6AAkAUQB0AG8AXwBTAHAAYQBjAGUAQgBhAHMAZQBRAHUAYQBuAHQAaQB0AGkAZQBzAAkAMQANAAoAUQB0AG8AXwBTAHAAYQBjAGUAQgBhAHMAZQBRAHUAYQBuAHQAaQB0AGkAZQBzAAkARgBpAG4AaQBzAGgAQwBlAGkAbABpAG4AZwBIAGUAaQBnAGgAdAAJAEwAaQBjAGgAdABlACAASAD2AGgAZQAJAC0AMQAwADAANgA5ADIAMAAJADEADQAKAA0ACgAjACMAUAByAG8AcABlAHIAdAB5AFMAZQB0AHUAcAA6AAkATQBhAHQAZQByAGkAYQBsACAAUAByAG8AcABlAHIAdAB5ACAAUwBlAHQAcwAJADAADQAKAA0ACgAjACMAUAByAG8AcABlAHIAdAB5AFMAZQB0AHUAcAA6AAkAUwBjAGgAZQBkAHUAbABlAAkAMAANAAoADQAKACMAIwBQAHIAbwBwAGUAcgB0AHkAUwBlAHQAdQBwADoACQBVAHMAZQByACAARABlAGYAaQBuAGUAZAAgAFAAcgBvAHAAZQByAHQAeQAgAFMAZQB0AHMACQAwAA0ACgA="
   }
  ]
 },
 "checkliste": [
  "IFC4.3 aus dem nativen Modell exportiert, ganzes Modell, Raumbegrenzungen eingeschaltet",
  "Modell in LV95 georeferenziert: genau eine IfcMapConversion mit Eastings, Northings und OrthogonalHeight (nicht 0) und IfcProjectedCRS «EPSG:2056»",
  "Jedes Gebäude (IfcBuilding) mit Name; freistehende Nebenbauten als eigenes Gebäude",
  "Jedes Geschoss (IfcBuildingStorey) im Gebäude",
  "Jeder Raum (IfcSpace) im Geschoss, mit Klassifikation «SIA 416» (HNF, NNF, VF oder FF) und FinishCeilingHeight",
  "Räume mit HNF mit Nutzung WOHNEN oder GEWERBE",
  "Jede Wand (IfcWall) und jede Vorhangfassade (IfcCurtainWall) mit IsExternal",
  "Jede Platte (IfcSlab) und jeder Träger (IfcBeam) mit LoadBearing; Dach als Platte oder aus einzelnen Elementen mit Geometrie",
  "Jedes Fenster (IfcWindow), falls vorhanden: füllt eine Öffnung im Bauteil, liegt im Geschoss, hat OverallWidth und OverallHeight",
  "Jedes Bauteil direkt in einem Geschoss",
  "IDS-Prüfung durchgeführt, alle zehn Spezifikationen bestanden"
 ]
};
