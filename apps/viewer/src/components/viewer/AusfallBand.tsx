/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** API.1 (David 17.12., «Hinweis, wenn eine der APIs failt»): gelbes Band, wenn ein Dienst (Geodaten, Atlas) nicht antwortete. */

import { Button } from '@/components/ui/button';

/** API.1: ein Fehler eines Dienstes (Geodaten, Atlas), den ein neuer Versuch beheben kann. */
export function dienstFehler(text: string): boolean {
  return /nicht erreichbar|Zeitüberschreitung|nicht rechtzeitig|timed out|timeout|Abfragelimit|mit einem Fehler geantwortet|HTTP 5\d\d/i.test(text);
}

/** API.1: gelbes Band über dem Ergebnis, mit «Erneut versuchen» (`erneut`: im Prüfpanel der ganze Lauf neu, wie «Neu prüfen»). */
export function AusfallBand({ text, testid, erneut }: { text: string; testid: string; erneut: () => void }) {
  return (
    <div role="alert" className="mt-1 rounded border border-amber-300 bg-amber-50 px-2 py-1.5 text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100" data-testid={testid}>
      <p>{text}</p>
      <Button type="button" size="sm" variant="outline" className="mt-1 h-6 px-2 text-xs" onClick={erneut} data-testid={`${testid}-erneut`}>
        Erneut versuchen
      </Button>
    </div>
  );
}
