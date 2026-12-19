import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gemeint } from './zonenErkunden';
import { vergleichsquellen } from './zonenErkundenQuellen';
import { checklistenElemente } from './atlasCheckliste';

const KERN = process.env.PRUEF_BAURECHT_SRC ?? fileURLToPath(new URL('../../../../../../pakete/baurecht/src', import.meta.url));
const ROOT = path.resolve(KERN, '../../..');
const ONTO = ['ivhb.ttl', 'zuerich.ttl'].map((d) => readFileSync(path.join(ROOT, 'ontologie', d), 'utf8'));

describe('«Gemeint» je Punkt', () => {
  it('die drei Geschosspunkte sind klar getrennt', () => {
    const el = checklistenElemente() as unknown as Array<{ id: string; frage: string }>;
    const g = (id: string) => gemeint({ punkt: id, frage: el.find((e) => e.id === id)!.frage });
    assert.match(g('dach_attika_geschosse'), /Dach- und Attikageschosse zusammen/);
    assert.match(g('dachgeschosse'), /nur der Dachgeschosse/);
    assert.match(g('attikageschosse'), /nur der Attikageschosse/);
  });
  it('sonst die Frage der Checkliste ohne Namen-Klammern und Operator', () => {
    assert.equal(gemeint({ punkt: 'x', frage: '«Fassadenhöhe» (Mass Fassadenhöhe), an Gebäudeseite, ≤' }), 'Fassadenhöhe (Mass Fassadenhöhe), an Gebäudeseite');
  });
  it('die Definition kommt aus der Ontologie (bei Zählgrössen von den gezählten Klassen)', () => {
    const v = vergleichsquellen(ONTO);
    assert.equal(v({ mass: 'ivhb:dachgeschossZahl' }).definition, 'Anzahl der Geschosse des Gebäudes, die Dachgeschosse sind.');
    const beide = v({ mass: 'ivhb:dachUndAttikageschossZahl' }).definition ?? '';
    assert.ok(!beide.includes('ivhb:'), beide);
    assert.match(beide, /Attika/i);
  });
});
