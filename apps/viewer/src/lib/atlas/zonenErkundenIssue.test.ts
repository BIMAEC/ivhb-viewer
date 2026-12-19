import { test } from 'node:test';
import assert from 'node:assert/strict';
import { zonenIssueUrl, ISSUE_BASIS } from './zonenErkundenIssue';

const a = { gemeinde: 'Elgg', zone: 'W2A', parzelle: 'Parzelle 123 (CH123456789012), Elgg · Zone W2A', bestaetigt: 40, punkte: 43, serie: 'P2-v054', datum: '2026-12-19' };

test('Issue-URL: Titel und Body kodiert, alle Angaben drin', () => {
  const u = new URL(zonenIssueUrl(a));
  assert.equal(`${u.origin}${u.pathname}`, ISSUE_BASIS);
  assert.equal(u.searchParams.get('title'), 'Neue Zone: Elgg W2A');
  const b = u.searchParams.get('body')!;
  for (const t of ['Gemeinde: Elgg', 'Zone: W2A', 'CH123456789012', 'Datum: 2026-12-19', 'Prompt-Version: P2-v054', 'Bestätigte Punkte: 40 von 43', 'Zonendatei (.ttl) und die Antworten (.json)', '- [ ] Quellen der BZO mit Artikel geprüft', '- [ ] «nicht geregelt» geprüft']) assert.ok(b.includes(t), t);
  assert.ok(!/\s/.test(zonenIssueUrl(a)), 'URL ohne Leerzeichen und Umbrüche');
});

test('Issue-URL: ohne Parzelle keine Zeile dazu, keine Personendaten', () => {
  const b = new URL(zonenIssueUrl({ ...a, parzelle: undefined })).searchParams.get('body')!;
  assert.ok(!b.includes('Parzelle:'));
  assert.ok(!/@|E-Mail|Name:/i.test(b));
});
