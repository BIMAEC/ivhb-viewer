/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * REC.1: the legal basis of a limit as the Prüfpaket gives it (Urteil.rechtsgrundlage). A Stelle shows its label, linked to the
 * official source (rdfs:seeAlso of erlasse.ttl) when there is one; the date of the version is in the tooltip. A reason shows as
 * «Begründung: …». Entries are separated with «; » in the order of the package (Stellen, then reasons).
 */
import type { PaketRechtsgrundlage } from '@/lib/pruefergebnis/pruefergebnis';

export function RechtsgrundlageText({ rg }: { rg: readonly PaketRechtsgrundlage[] }) {
  return (
    <span className="font-medium">
      {rg.map((r, i) => (
        <span key={r.art === 'stelle' ? r.stelle : `b${i}`}>
          {i > 0 && '; '}
          {r.art === 'stelle' ? (
            r.link ? (
              <a href={r.link} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2" data-testid="rechtsgrundlage-link"
                title={`${r.label}${r.stand ? `, Fassung ${r.stand}` : ''}: amtliche Quelle öffnen`}>
                {r.label}
              </a>
            ) : (
              <span title={r.stand ? `Fassung ${r.stand}` : undefined}>{r.label}</span>
            )
          ) : (
            <span className="font-normal">Begründung: {r.text}</span>
          )}
        </span>
      ))}
    </span>
  );
}
