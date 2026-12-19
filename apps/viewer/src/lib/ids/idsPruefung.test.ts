/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * pruefung IDS.2: Wache gegen eine veraltete IDS im Viewer (Vergleich mit der Erzeugung). Der Knopf «IDS für diese Prüfung» nimmt
 * docs/ids/erzeugt/ivhb-pruefung-erzeugt.ids aus dem Repo pruefung (dasselbe wie die CLI); die Datei muss gleich dem sein, was der
 * Erzeuger (pakete/baurecht/cli/ids.mjs) jetzt aus ontologie (erkennung.ttl, merkmale.ttl) schreibt. Version und Datum
 * nimmt der Vergleich aus der Datei, damit nur der Inhalt zählt. Schlägt der Test an: in pakete/baurecht
 * `node cli/ids.mjs --aus ../../docs/ids/erzeugt/ivhb-pruefung-erzeugt.ids` und die Änderung prüfen (nie von Hand pflegen).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { auditIDSDocument, parseIDS } from '@ifc-lite/ids';
import { ONTO_VORGABE } from '@pruefung/root/pakete/baurecht/cli/umgebung.mjs';
import { IDS_PRUEFUNG, heute, mitDatum } from './idsPruefung';

const norm = (s: string) => s.replace(/\r\n/g, '\n');
const WURZEL = path.resolve(ONTO_VORGABE, '..');   // BRN.3: ONTO_VORGABE ist ontologie/ (vorher ontologie/zielbild)
const CLI = path.join(WURZEL, 'pakete', 'baurecht', 'cli', 'ids.mjs');
const feld = (xml: string, name: string) => xml.match(new RegExp(`<ids:${name}>([^<]*)</ids:${name}>`))?.[1];

describe('IDS für diese Prüfung (IDS.2)', () => {
  it('der Text im Viewer ist die Datei aus docs/ids/erzeugt, keine Kopie', () => {
    assert.equal(norm(IDS_PRUEFUNG.xml), norm(readFileSync(path.join(WURZEL, IDS_PRUEFUNG.pfad), 'utf8')));
  });

  it('die Datei ist aktuell: gleich der Erzeugung aus der Ontologie (cli/ids.mjs)', { skip: !existsSync(CLI) && 'cli/ids.mjs not next to the viewer' }, () => {
    const version = feld(IDS_PRUEFUNG.xml, 'version'), datum = feld(IDS_PRUEFUNG.xml, 'date');
    assert.ok(version && datum, 'Version und Datum in der Datei');
    const ordner = mkdtempSync(path.join(tmpdir(), 'ids2-'));
    try {
      const aus = path.join(ordner, 'neu.ids');
      execFileSync(process.execPath, [CLI, '--aus', aus, '--version', version!, '--datum', datum!], { cwd: path.dirname(path.dirname(CLI)), encoding: 'utf8' });
      assert.equal(norm(IDS_PRUEFUNG.xml), norm(readFileSync(aus, 'utf8')), `IDS veraltet: in pakete/baurecht node cli/ids.mjs --aus ../../${IDS_PRUEFUNG.pfad}`);
    } finally {
      rmSync(ordner, { recursive: true, force: true });
    }
  });

  it('die IDS liest sich und besteht das Audit von ifc-lite ohne Meldung', async () => {
    const doc = parseIDS(IDS_PRUEFUNG.xml);
    assert.equal(doc.specifications.length, 10, String(doc.specifications.length)); // IDS.5 (17.12.2026): finale IDS von Liane, 01 bis 10 (Download = diese Datei)
    const audit = await auditIDSDocument(IDS_PRUEFUNG.xml);
    assert.equal(audit.status, 'valid');
    assert.deepEqual(audit.issues.map((i) => `${i.code} ${i.message}`), []);
  });
  it('IDSD.1: beim Download nur Version und Datum = heute, alle anderen Zeilen gleich der Datei', () => {
    assert.equal(heute(new Date(2026, 11, 3)), '2026-12-03');
    const alt = norm(IDS_PRUEFUNG.xml).split('\n'), neu = norm(mitDatum(IDS_PRUEFUNG.xml, '2026-12-24')).split('\n');
    assert.equal(neu.length, alt.length);
    const anders = alt.map((z, i) => (z === neu[i] ? null : neu[i]!.trim())).filter(Boolean);
    assert.deepEqual(anders, ['<ids:version>2026-12-24</ids:version>', '<ids:date>2026-12-24</ids:date>']);
  });
});
