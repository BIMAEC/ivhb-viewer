/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { baueChatPrompt, parzelleAus } from './atlasChat';

describe('atlasChat', () => {
  it('nimmt die EGRID aus der Adresszeile', () => {
    assert.deepEqual(parzelleAus('Im Boden 3, 8353 Elgg · EGRID CH827786708210'), { egrid: 'CH827786708210', address: '' });
    assert.deepEqual(parzelleAus(' Im Boden 3, 8353 Elgg '), { address: 'Im Boden 3, 8353 Elgg' });
  });

  it('baut Parzelle, Verlauf und Frage in den Prompt', () => {
    const p = baueChatPrompt('Im Boden 3, Elgg', [{ rolle: 'frage', text: 'Zone?' }, { rolle: 'antwort', text: 'W2' }], 'Grenzabstand?');
    assert.match(p, /Parzelle: Im Boden 3, Elgg/);
    assert.match(p, /Frage: Zone\?\n\nAntwort: W2/);
    assert.ok(p.endsWith('Neue Frage:\nGrenzabstand?'));
  });

  it('lässt alte Nachrichten weg, wenn es zu lang wird', () => {
    const verlauf = Array.from({ length: 50 }, (_, i) => ({ rolle: 'antwort' as const, text: `${i} ${'x'.repeat(300)}` }));
    const p = baueChatPrompt('Elgg', verlauf, 'Frage?', 3000);
    assert.ok(p.length <= 3000);
    assert.match(p, /Antwort: 49 /);
    assert.doesNotMatch(p, /Antwort: 0 /);
  });
});
