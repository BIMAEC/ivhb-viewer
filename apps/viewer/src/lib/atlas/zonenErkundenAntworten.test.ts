import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { antwortenJson, frageLaeufe, vergleiche, type AtlasAbfrage, type Bestaetigung } from './zonenErkunden';
import { liesAntwortenJson } from './zonenErkundenAntworten';

const KERN = process.env.PRUEF_BAURECHT_SRC ?? fileURLToPath(new URL('../../../../../../pakete/baurecht/src', import.meta.url));
const ROOT = path.resolve(KERN, '../../..');
const fixture = JSON.parse(readFileSync(path.join(ROOT, 'pakete/baurecht/test/soll/atlas-antworten-v051.json'), 'utf8')) as {
  zonen: Array<{ gemeinde: string; zone: string; teile: Array<{ prompt_teil: string; antwort: string }> }> };
const zone = fixture.zonen[0];
const abfrage: AtlasAbfrage = async (_p, { teil }) => zone.teile.find((t) => Number(t.prompt_teil) === teil)!.antwort;
const PROMPTS = [1, 2, 3].map((teil) => ({ teil, text: `Prompt ${teil}` }));

describe('Gespeicherte Antworten wieder öffnen', () => {
  it('Hin- und Rückweg: Zone, Läufe und Bestätigungen kommen unverändert zurück', async () => {
    const laeufe = await frageLaeufe(PROMPTS, abfrage);
    const zeilen = vergleiche(laeufe);
    const b: Record<string, Bestaetigung> = {
      [zeilen[0].punkt]: { wahl: 'richtig', fundstelle: 'Art. 12 BZO' },
      [zeilen[1].punkt]: { wahl: 'anders', wert: '7,5', bemerkung: 'laut BZO' },
    };
    const text = antwortenJson({ gemeinde: zone.gemeinde, zone: zone.zone }, laeufe, zeilen, b);
    const r = liesAntwortenJson(text);
    assert.deepEqual(r.zone, { gemeinde: zone.gemeinde, zone: zone.zone });
    assert.deepEqual(r.laeufe, JSON.parse(JSON.stringify(laeufe)));
    assert.deepEqual(r.bestaetigungen, b);
    assert.deepEqual(vergleiche(r.laeufe).map((z) => z.punkt), zeilen.map((z) => z.punkt));
  });

  it('eine fremde Datei gibt eine klare Meldung', () => {
    assert.throws(() => liesAntwortenJson('kein json'), /keine JSON-Datei/);
    assert.throws(() => liesAntwortenJson('{"a":1}'), /Antworten speichern \(JSON\)/);
  });
});
