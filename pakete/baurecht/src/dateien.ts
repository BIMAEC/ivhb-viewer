/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// EA.2 (Variante C): die Dateien der Ontologie je Zweck, aus der einzigen Ladeliste ontologie/module.json (Pfade relativ zu
// ontologie/). IVHB ist die Grundlage, Zürich die Erweiterung, dazu die Gemeinden (mit den Zonen) und das Werkzeug.
import M from '../../../ontologie/module.json' with { type: 'json' };

type Schluessel = keyof typeof M.dateien;
export const DATEI: Readonly<Record<Schluessel, string>> = M.dateien;
const liste = (zweck: keyof typeof M.zwecke): readonly string[] => (M.zwecke[zweck] as Schluessel[]).map((k) => DATEI[k]);

/** Zonendateien je Gemeinde und Zone */
export const ZONEN_ORDNER: string = M.zonen;
/** Der Regelgraph der Prüfung: Begriffe, Regelkern, Zürich, Gemeinden, Kontexttabelle */
export const ONTO_DATEIEN = liste('pruefung');
/** Messen: Begriffe mit Rezepten, Vokabular der Messung, Zürcher Parameter und Rezepte (dazu geo3d.ttl) */
export const MESS_DATEIEN = liste('messen');
/** Gesetzesstellen mit Label, Link und Wortlaut (IVHB, PBG/ABV, BZO) */
export const ERLASS_DATEIEN = liste('erlasse');
/** Tabelle Ebene -> Rohfakt (Vokabular und Bundesdienste im Werkzeug, Ebenen des GIS-ZH in Zürich) */
export const KONTEXT_DATEIEN = liste('kontext');
/** Erkennung und IDS: Erkennung, Merkmale, Zürcher Wertlisten und Parameter */
export const IDS_DATEIEN = liste('ids');
/** Begriffe für Atlas (Prüfgrössen) */
export const ATLAS_DATEIEN = liste('atlas');
/** Alle Dateien der Ontologie ohne die Zonen */
export const ALLE_DATEIEN: readonly string[] = Object.values(DATEI);
