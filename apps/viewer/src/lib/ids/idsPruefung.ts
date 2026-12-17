/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * pruefung IDS.2: die aus der Ontologie erzeugte IDS (docs/ids/erzeugt/ivhb-pruefung-erzeugt.ids, Erzeuger pakete/baurecht/cli/ids.mjs
 * aus erkennung.ttl und merkmale.ttl), dieselbe Datei wie die CLI, direkt aus dem Repo pruefung (?raw), nie als Kopie.
 * Test: idsPruefung.test.ts (Text gleich der Datei, Datei gleich der Erzeugung aus der Ontologie).
 */
import idsXml from '@pruefung/root/docs/ids/erzeugt/ivhb-pruefung-erzeugt.ids?raw';

export const IDS_PRUEFUNG = { datei: 'ivhb-pruefung-erzeugt.ids', pfad: 'docs/ids/erzeugt/ivhb-pruefung-erzeugt.ids', xml: idsXml as string };
