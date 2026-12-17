import test from 'node:test';
import assert from 'node:assert/strict';
import { vereinigteRechtsgrundlagen } from './rechtsgrundlage';

test('Fundstelle und Rechtsgrundlage zu einer Liste, Dubletten einmal, Link bleibt', () => {
  const r = vereinigteRechtsgrundlagen({
    fundstellen: ['§ 271, § 273, § 274 Abs. 1 PBG'],
    rechtsgrundlagen: [{ art: 'stelle', stelle: 'a', label: 'PBG § 271', link: 'https://x' }, { art: 'stelle', stelle: 'b', label: 'PBG § 274 Abs. 1' }],
  });
  assert.deepEqual(r.map((x) => (x.art === 'stelle' ? [x.label, x.link] : x.text)), [['§ 271 PBG', 'https://x'], ['§ 274 Abs. 1 PBG', undefined], ['§ 273 PBG', undefined]]);
});

test('BZO-Stellen in derselben Schreibweise', () => {
  const r = vereinigteRechtsgrundlagen({ fundstellen: ['BZO Elgg Art. 47'], rechtsgrundlagen: [{ art: 'stelle', stelle: 'a', label: 'BZO Elgg Art. 47' }] });
  assert.deepEqual(r.map((x) => (x.art === 'stelle' ? x.label : x.text)), ['Art. 47 BZO Elgg']);
});
