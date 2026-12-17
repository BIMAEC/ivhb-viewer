/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * GEO.2/HOST.2: Der Worker gibt dem Kern dieselben Ontologie-Dateien wie die CLI (ONTO_DATEIEN), darunter kontext.ttl; die
 * Zuordnung, die der Kern daraus liest, ist gleich seiner Vorgabe. Die Liste der Zonendateien ist die der Version.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { Parser } from 'n3';
import { ZUORDNUNG_VORGABE, zuordnungAusQuads } from '@pruefung/baurecht';
import { ONTO_DATEIEN, ONTO_VORGABE, KONTEXT_DATEIEN } from '@pruefung/root/pakete/baurecht/cli/umgebung.mjs';
import { ontologieAusDateien } from './ontologieAusDateien.testhilfe';
import { ladeOntologie, ONTOLOGIE_DATEIEN, ZONEN_DATEIEN } from './ontologieOnline';

describe('Ontologie aus dem Netz (HOST.2)', () => {
  it('ohne Netz kein Rückfall: ein Fehler nennt die Adresse, der nächste Aufruf versucht es neu', async () => {
    await assert.rejects(ladeOntologie((async () => new Response('', { status: 404 })) as typeof fetch), /w3id\.org\/ivhb\/1\.0\/.*HTTP 404/);
  });
  it('dieselben Dateien in derselben Reihenfolge wie die CLI', () => {
    assert.deepEqual(ONTOLOGIE_DATEIEN.map(([name]) => name), ONTO_DATEIEN);
  });
  it('die Zonendateien sind die aus ontologie/gemeinden/zonen', () => {
    assert.deepEqual([...ZONEN_DATEIEN].map((z) => `${z}.ttl`).sort(), readdirSync(`${ONTO_VORGABE}/gemeinden/zonen`).sort());
  });
  it('die Zuordnung aus kontext.ttl und zuerich.ttl ist gleich ZUORDNUNG_VORGABE', async () => {
    const o = await ontologieAusDateien();
    const quads = KONTEXT_DATEIEN.flatMap((f) => new Parser().parse(o.dateien.find((d) => d.name === f)!.turtle));
    assert.deepEqual(zuordnungAusQuads(quads), [...ZUORDNUNG_VORGABE]);
    assert.equal(Object.keys(o.zonen).length, ZONEN_DATEIEN.length);
  });
});
