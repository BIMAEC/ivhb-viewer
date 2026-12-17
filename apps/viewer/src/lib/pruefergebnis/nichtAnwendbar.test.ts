import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nichtAnwendbarZeilen } from './nichtAnwendbar';
import type { Pruefergebnis } from './pruefergebnis';

test('David 16.12.: gleiche Grösse und gleicher Grund in einer Zeile, ohne «der Fokus»', () => {
  const z = (mass: string, fokus: string, grund: string) => ({ mass, fokus, zustand: 'nichtAnwendbar' as const, grund });
  const nur = 'gilt nur in «Dachgeschoss»; der Fokus liegt nicht darin';
  const p = {
    format: 'pruefergebnis-v1', urteile: [], r3: [], hinweise: [],
    fokus: { s1: { art: 'seite' }, s2: { art: 'seite' } },
    zustaende: [z('lichteHoeheHalbeFlaeche', 'a', nur), z('lichteHoeheHalbeFlaeche', 'b', nur),
      z('grenzAbstand', 's1', 'gilt nicht, wo «Verkehrsbaulinie vor der Seite» zutrifft; hier trifft es zu'), z('grenzAbstand', 's2', 'gilt nicht, wo «Verkehrsbaulinie vor der Seite» zutrifft; hier trifft es zu')],
  } as unknown as Pruefergebnis;
  const aus = nichtAnwendbarZeilen(p);
  assert.deepEqual(aus.map((x) => [x.abschnitt, x.anzahl]), [['5', 2], ['7', 2]]);
  assert.match(aus[0]!.text, /: gilt nur in «Dachgeschoss» – 2 Räume$/);
  assert.match(aus[1]!.text, /: Verkehrsbaulinie davor, dort gilt die Baulinie \(§ 264 Abs\. 1 PBG\) – 2 Fassaden$/);
});
