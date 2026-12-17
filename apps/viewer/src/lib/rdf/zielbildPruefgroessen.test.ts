/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

// Paket 4: the Prüfgrösse is the measure itself. Every measure typed ivhb:Pruefgroesse needs what the rules R0c, R1a, R1c and R3 read:
// where it is measured (ivhb:gemessenAn), a default operator of the canton (ivhb:operator) and exactly one German label.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Parser } from 'n3';
import { ontologieAusDateien } from './ontologieAusDateien.testhilfe';

const IVHB = 'https://w3id.org/ivhb#';
const RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';
const LABEL = 'http://www.w3.org/2000/01/rdf-schema#label';

test('every ivhb:Pruefgroesse has gemessenAn, an operator and exactly one German label', async () => {
  // HOST.2: ivhb.ttl, zuerich.ttl und gemeinden.ttl, wie sie der Viewer aus dem Netz lädt
  const quads = new Parser().parse((await ontologieAusDateien()).erlasse);   // EA.2: ivhb, zuerich, gemeinden
  const von = (s: string, p: string) => quads.filter((q) => q.subject.value === s && q.predicate.value === p);
  const grenzwerte = (m: string) => quads.filter((q) => q.predicate.value === IVHB + 'fuerMass' && q.object.value === m).map((q) => q.subject.value)
    .filter((g) => von(g, RDF_TYPE).some((q) => q.object.value === IVHB + 'Grenzwert'));
  const masse = quads.filter((q) => q.predicate.value === RDF_TYPE && q.object.value === IVHB + 'Pruefgroesse').map((q) => q.subject.value);
  // VT.1: 28 in ivhb.ttl/ivhb-zh.ttl since GW.2/BL.1 (+ baulinienUeberschreitung, strassenAbstand, waldabstandslinienAbstand, gewaesserabstandslinienAbstand,
  // dachaufbautenAnteil, dachNeigung, abgrabungTiefe, wohnanteil, gewerbeanteil) and 2 in recht-zh.ttl (WA.1: waldAbstand, gewaesserAbstand) = 30; before:
  assert.equal(masse.length, 31); // RS.1: + gebaeudeBreite, gewaesserAbstand, gesamtHoehe, ueberbauungsziffer (IVHB-Prüfgrössen bleiben; ÜZ im Ausblick). 27 since ZON.5 (David 08.12.2026): − abgrabungTiefe, gebaeudeBreite, gewaesserAbstand, satteldach (entfernt), − dachNeigung, gesamtHoehe, kniestockHoehe, ueberbauungsziffer (nur noch Zwischengrössen). ZON.2 (Neuerzeugung auf main pruefung 45bb5b2b4): + flachdachAufbautenAnteil, gesamtLaenge (GL.1), satteldach; GEW.3: + gewerbeanteilGeschossflaeche, gewerbeanteilZulaessig; 19 since ZA.3d (integration-remote 9274b6e): ivhb:gebaeudeAbstand split into gebaeudeAbstandGebaeude and gebaeudeAbstandKleinbaute (18 since A.1, 68a8ce7)
  const fehler = masse.flatMap((m) => [
    ...(von(m, IVHB + 'gemessenAn').length ? [] : [`${m}: gemessenAn fehlt`]),
    // VT.1: one default operator at the measure, or none and then one at every Grenzwert of it (ivhb.ttl: «≥ oder ≤ steht am Grenzwert
    // bzw. an der Vorlage, sonst gilt die Voreinstellung des Kantons am Mass»; wohnanteil: Embrach höchstens, Bassersdorf mindestens)
    ...(von(m, IVHB + 'operator').length === 1 || (von(m, IVHB + 'operator').length === 0 && grenzwerte(m).length > 0
      && grenzwerte(m).every((g) => von(g, IVHB + 'operator').length === 1)) ? [] : [`${m}: nicht genau ein Operator`]),
    ...(von(m, LABEL).filter((l) => (l.object as { language?: string }).language === 'de').length === 1 ? [] : [`${m}: nicht genau ein Label @de`]),
  ]);
  assert.deepEqual(fehler, []);
  assert.equal(quads.some((q) => q.object.value.startsWith(IVHB + 'PG_')), false, 'no ivhb:PG_… left');
});
