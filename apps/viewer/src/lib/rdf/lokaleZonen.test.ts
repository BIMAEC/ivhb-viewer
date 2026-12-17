import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { entferneLokal, ladeLokale, mitLokalen, speichereLokal, istLokaleZone, zoneDerDatei } from './lokaleZonen';

const speicher = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };
const datei = (g: string, c: string) => `<x> rd:gemeinde "${g}" ; ivhb:zonenCode "${c}" .`;
const gut = () => ({ fehler: [], hinweise: [], fehlendeBegriffe: [], werte: 1 }) as never;

describe('Lokale Zonen (UI.33)', () => {
  it('Gemeinde und Code aus der Datei', () => assert.deepEqual(zoneDerDatei(datei('Wiesendangen', 'W2/1.6')), { gemeinde: 'Wiesendangen', code: 'W2/1.6' }));
  it('speichern, laden, ersetzen, entfernen', () => {
    const s = speicher();
    speichereLokal(datei('Wiesendangen', 'W2/1.6'), gut, s);
    speichereLokal(datei('Wiesendangen', 'W2/1.6') + ' # neu', gut, s);
    assert.equal(ladeLokale(s).length, 1);
    assert.match(ladeLokale(s)[0].text, /# neu/);
    entferneLokal('Wiesendangen', 'W2/1.6', s);
    assert.equal(ladeLokale(s).length, 0);
  });
  it('Fehler der Prüfung und fehlender Schlüssel: nichts gespeichert, klare Meldung', () => {
    const s = speicher();
    assert.throws(() => speichereLokal(datei('A', 'B'), () => ({ fehler: [{ knoten: 'n', text: 'kaputt' }], hinweise: [], fehlendeBegriffe: [], werte: 1 }) as never, s), /1 Fehlern.*kaputt/);
    assert.throws(() => speichereLokal('nichts', gut, s), /keine Zonendatei/);
    assert.equal(ladeLokale(s).length, 0);
  });
  it('gehostete Zone gewinnt, lokale bleibt verdeckt; sonst gilt die lokale', () => {
    const l = [{ gemeinde: 'Wiesendangen', code: 'W2/1.6', text: 'lokal', gespeichert: '' }, { gemeinde: 'Elgg', code: 'W2', text: 'lokal2', gespeichert: '' }];
    const host = { 'Elgg|W2': 'gehostet' };
    const r = mitLokalen(host, l);
    assert.equal(r.zonen['Elgg|W2'], 'gehostet');
    assert.equal(r.zonen['Wiesendangen|W2/1.6'], 'lokal');
    assert.deepEqual(r.verdeckt.map((z) => z.gemeinde), ['Elgg']);
    assert.equal(istLokaleZone('Wiesendangen', 'W2/1.6', host, l), true);
    assert.equal(istLokaleZone('Elgg', 'W2', host, l), false);
  });
});
