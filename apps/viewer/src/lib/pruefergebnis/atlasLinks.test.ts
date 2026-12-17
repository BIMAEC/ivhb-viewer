/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fassadenZiele, verlinke } from './atlasLinks';

describe('ATL.7: Links in the Atlas answer', () => {
  const ziele = new Map([...fassadenZiele(new Map([['1:seite:1', 'Westfassade 1'], ['1:seite:7', 'Westfassade 2']])), ['Küche', { guids: ['a'] }], ['OG', { guids: ['b'] }]]);

  it('links whole names, the longest first, and no parts of words', () => {
    assert.equal(verlinke('Die Westfassade 2 und die Küche im OG; OGD und Küchenfenster.', ziele),
      'Die [Westfassade 2](#fokus:Westfassade%202) und die [Küche](#fokus:K%C3%BCche) im [OG](#fokus:OG); OGD und Küchenfenster.');
    assert.equal(ziele.get('Westfassade')?.seite, '1:seite:1');
  });

  it('replaces links Atlas made up and leaves other links', () => {
    assert.equal(verlinke('[Küche](#fokus:xyz) und [OG](https://a.ch/OG)', ziele), '[Küche](#fokus:K%C3%BCche) und [OG](https://a.ch/OG)');
    assert.equal(verlinke('nichts', new Map()), 'nichts');
  });
});
