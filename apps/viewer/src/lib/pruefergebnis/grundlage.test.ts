/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { gewaehltesModell, GRUNDLAGE_TITEL, ladePaketZumModell, modellName, paketBasis, paketUrl, passtZurGrundlage, pruefstaende, VERMERK, zonengraphFuerModell, zonengraphVermerk } from './grundlage';
import { ontologieAusDateien } from '../rdf/ontologieAusDateien.testhilfe';

await ontologieAusDateien();

describe('Grundlage der Prüfung (ZB.2)', () => {
  it('offers the two bases and their markings', () => {
    assert.deepEqual(Object.keys(GRUNDLAGE_TITEL), ['zonengraph', 'atlas']);
    assert.equal(VERMERK.atlas, 'KI-Vorprüfung, unverbindlich');
    assert.equal(VERMERK.bestaetigt, 'von uns gegen die BZO durchgesehen, nicht amtlich vorgeprüft');
  });

  it('labels a zone graph only as far as its own Prüfstand goes', () => {
    const entwurf = 'x rd:pruefstand "entwurf" ; y rd:pruefstand "entwurf" .';
    assert.deepEqual(pruefstaende(entwurf), { entwurf: 2 });
    assert.equal(zonengraphVermerk(entwurf), `${VERMERK.entwurf} (2 von 2 Werten)`);
    const gemischt = 'x rd:pruefstand "bestaetigt" ; y rd:pruefstand "entwurf" ; z rd:pruefstand "entwurf" .';
    assert.equal(zonengraphVermerk(gemischt), `${VERMERK.bestaetigt} (1 von 3 Werten); ${VERMERK.entwurf} (2 von 3 Werten)`);
    assert.equal(zonengraphVermerk('x rd:pruefstand "bestaetigt" .'), `${VERMERK.bestaetigt} (1 von 1 Werten)`);
    assert.equal(zonengraphVermerk('nichts'), 'Prüfstand: keine Angabe in der Datei');
  });

  it('labels «durchgesehen» like «bestaetigt», never as Entwurf (VM.1)', () => {
    assert.equal(zonengraphVermerk('x rd:pruefstand "durchgesehen" ; y rd:pruefstand "durchgesehen" .'), `${VERMERK.bestaetigt} (2 von 2 Werten)`);
    assert.equal(zonengraphVermerk('x rd:pruefstand "durchgesehen" ; y rd:pruefstand "bestaetigt" ; z rd:pruefstand "entwurf" .'),
      `${VERMERK.bestaetigt} (2 von 3 Werten); ${VERMERK.entwurf} (1 von 3 Werten)`);
    // the embedded zone graphs of the six municipalities: all values reviewed, none labelled «Entwurf»
    for (const m of ['bassersdorf', 'duernten', 'elgg', 'embrach', 'neftenbach', 'richterswil']) {
      const v = zonengraphVermerk(zonengraphFuerModell(`EFH_M0_${m}`)!.text);
      const n = /\((\d+) von (\d+) Werten\)$/.exec(v);
      assert.ok(!v.includes('Entwurf') && v.startsWith(VERMERK.bestaetigt) && n && n[1] === n[2], `${m}: ${v}`);
    }
  });

  it('finds the zone graph of the municipality as the Prüfdienst does', () => {
    const z = zonengraphFuerModell('EFH_M0_bassersdorf');
    assert.equal(z?.gemeinde, 'Bassersdorf');
    assert.match(zonengraphVermerk(z!.text), /von \d+ Werten/);
    assert.equal(zonengraphFuerModell('EFH_M2_duernten')?.gemeinde, 'Dürnten');
    assert.equal(zonengraphFuerModell('anderes_modell'), undefined);
  });

  it('names the package of a model', () => {
    assert.equal(modellName('/demo-tmp/EFH_M0_bassersdorf.ifc'), 'EFH_M0_bassersdorf');
    assert.equal(modellName('C:\\x\\EFH_M3_neftenbach.IFC'), 'EFH_M3_neftenbach');
    assert.equal(paketUrl('EFH_M0_bassersdorf', '/p'), '/p/EFH_M0_bassersdorf.json');
  });
});

describe('Grundlage Atlas (ZB.4)', () => {
  it('looks for the packages of each basis in its own folder', () => {
    assert.equal(paketBasis('zonengraph', {}), '/demo-tmp/pruefergebnis/');
    assert.equal(paketBasis('atlas', {}), '/demo-tmp/pruefergebnis-atlas/');
    assert.equal(paketBasis('atlas', { VITE_PRUEFDIENST_PAKETE_ATLAS: '/x/' }), '/x/');
  });

  it('takes a package only for the basis its header names', () => {
    assert.equal(passtZurGrundlage({ grundlage: 'atlas' }, 'atlas'), true);
    assert.equal(passtZurGrundlage({}, 'atlas'), false);
    assert.equal(passtZurGrundlage({}, 'zonengraph'), true);
    assert.equal(passtZurGrundlage({ grundlage: 'atlas' }, 'zonengraph'), false);
  });
});

describe('Modellname und Laden des Pakets (ZB.5)', () => {
  it('decodes before taking the last path part', () => {
    assert.equal(modellName('/m/EFH%20M0.ifc'), 'EFH M0');
    assert.equal(modellName('x%2F..%2FEFH_M0_bassersdorf.ifc'), 'EFH_M0_bassersdorf');
  });
  it('refuses traversal and malformed names with a message', () => {
    assert.throws(() => modellName('..'), /abgelehnt/);
    assert.throws(() => modellName('a..b.ifc'), /abgelehnt/);
    assert.throws(() => modellName('x/'), /abgelehnt/);
    assert.throws(() => modellName('EFH%00.ifc'), /abgelehnt/);
    assert.throws(() => modellName('EFH%E0%A4%A.ifc'), /nicht lesbar/);
    assert.throws(() => modellName('%'), /nicht lesbar/);
  });

  it('picks the active model, else the selected one, else the only one; asks with several', () => {
    const m = [{ id: 'a', name: 'A.ifc' }, { id: 'b', name: 'B.ifc' }];
    assert.equal(gewaehltesModell(m, 'b', 'a')?.id, 'b');
    assert.equal(gewaehltesModell(m, null, 'a')?.id, 'a');
    assert.equal(gewaehltesModell(m, null, null), undefined);
    assert.equal(gewaehltesModell([m[0]], null, null)?.id, 'a');
  });

  const paket = (kopf: Record<string, unknown>) => JSON.stringify({ format: 'pruefergebnis-v1', kopf: { modell: 'M', ...kopf }, urteile: [], r3: [], hinweise: [], fokus: {} });
  const holer = (antworten: Record<string, string>) => {
    const gefragt: string[] = [];
    const holen = async (u: string) => {
      gefragt.push(u);
      const a = antworten[new URL(u).pathname];
      return a !== undefined ? { ok: true, text: async () => a } : { ok: false, text: async () => '' };
    };
    return { holen, gefragt };
  };
  const SEITE = 'http://localhost:3100/?pruefmodus=1';

  it('looks in the folder of the chosen basis and switches with it', async () => {
    const h = holer({ '/demo-tmp/pruefergebnis/M.json': paket({}), '/demo-tmp/pruefergebnis-atlas/M.json': paket({ grundlage: 'atlas' }) });
    const a = await ladePaketZumModell('M', 'zonengraph', h.holen, SEITE, {});
    const b = await ladePaketZumModell('M', 'atlas', h.holen, SEITE, {});
    assert.ok('paket' in a && a.paket.kopf.grundlage === undefined);
    assert.ok('paket' in b && b.paket.kopf.grundlage === 'atlas');
    assert.deepEqual(h.gefragt, ['http://localhost:3100/demo-tmp/pruefergebnis/M.json', 'http://localhost:3100/demo-tmp/pruefergebnis-atlas/M.json']);
  });
  it('refuses a package of the other basis', async () => {
    const r = await ladePaketZumModell('M', 'atlas', holer({ '/demo-tmp/pruefergebnis-atlas/M.json': paket({}) }).holen, SEITE, {});
    assert.ok('fehler' in r && /Grundlage «zonengraph», gewählt ist «atlas»/.test(r.fehler));
  });
  it('without a package: a message with the command of the Prüfdienst (404, network error, HTML fallback)', async () => {
    const r404 = await ladePaketZumModell('M', 'zonengraph', holer({}).holen, SEITE, {});
    assert.ok('fehler' in r404 && r404.fehler.includes('node tools/zielbild/pruefergebnis.mjs M') && r404.fehler.includes('vor-bereinigung'));
    const rNetz = await ladePaketZumModell('M', 'atlas', async () => { throw new Error('offline'); }, SEITE, {});
    assert.ok('fehler' in rNetz && rNetz.fehler.includes('GRUNDLAGE=atlas'));
    const rHtml = await ladePaketZumModell('M', 'zonengraph', holer({ '/demo-tmp/pruefergebnis/M.json': '<!doctype html><html></html>' }).holen, SEITE, {});
    assert.ok('fehler' in rHtml && rHtml.fehler.includes('kein Paket'));
  });
  it('a broken package gives the reader error, not a crash', async () => {
    const r = await ladePaketZumModell('M', 'zonengraph', holer({ '/demo-tmp/pruefergebnis/M.json': '{"format":"anders"}' }).holen, SEITE, {});
    assert.ok('fehler' in r);
  });
});
