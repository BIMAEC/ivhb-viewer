/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { bZonendatei, kennungenZuordnen, vergleichsform } from './atlasCheckliste';

const punkt = (name: string, wert: unknown) => ({ punkt: name, ergebnis: 'wert', wert, einheit: 'm', fundstelle: 'Art. 47 Abs. 1 BZO', zitat: '| Fassadenhöhe | 8.1 m |' });

describe('ATL.3b: Bezeichnung statt Kennung, Fehlerantwort', () => {
  it('Vergleichsform: Gross/klein und Umlaute egal', () => {
    assert.equal(vergleichsform('Fassadenhöhe'), 'fassadenhoehe');
    assert.equal(vergleichsform('FASSADENHOEHE'), 'fassadenhoehe');
  });

  it('bildet eine exakte Bezeichnung auf die Kennung ab und nennt es', () => {
    const r = kennungenZuordnen(JSON.stringify({ punkte: [punkt('Fassadenhöhe', 8.1), punkt('vollgeschosse', 2)] }));
    const p = JSON.parse(r.text).punkte;
    assert.equal(p[0].punkt, 'fassadenhoehe');
    assert.equal(p[1].punkt, 'vollgeschosse');
    assert.deepEqual(r.hinweise, ['Atlas nannte ‹Fassadenhöhe› statt ‹fassadenhoehe›, zugeordnet']);
  });

  it('ordnet nicht nach Ähnlichkeit zu und lässt Unbekanntes und Mehrdeutiges stehen', () => {
    const roh = JSON.stringify({ punkte: [punkt('Fassadenhoehe maximal', 9), punkt('Mehrlängenzuschlag zum kleinen Grundabstand', 1)] });
    const r = kennungenZuordnen(roh);
    assert.equal(r.text, roh);
    assert.deepEqual(r.hinweise, []);
  });

  it('bZonendatei: Fassadenhöhe aus der Bezeichnung steht in der Zonendatei', () => {
    const z = bZonendatei({ gemeinde: 'Elgg', zone: 'W2A', testfall_id: 'x' }, [{ teil: 2, run_id: 't', antwort: JSON.stringify({ punkte: [punkt('Fassadenhöhe', 8.1)] }) }]);
    assert.match(z.text, /fassadenhoehe/);
    assert.match(z.text, /"8\.1"/);
    assert.ok(z.warnungen.some((w) => w.includes('‹Fassadenhöhe› statt ‹fassadenhoehe›')));
  });

  it('Fehlerantwort: Hinweis «Atlas: …», keine Punkte, kein Abbruch', () => {
    const z = bZonendatei({ gemeinde: 'Elgg', zone: 'W2A', testfall_id: 'x' }, [{ teil: 3, run_id: 't', antwort: '{"punkte":[],"fehler":"BZO liegt nicht vor."}' }]);
    assert.equal(z.knoten, 0);
    assert.ok(z.warnungen.some((w) => w.startsWith('Atlas (Teil 3): BZO liegt nicht vor.')));
  });
});
