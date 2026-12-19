/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** VW.P: Prüfmodus hides editing, mutations and export; off by default. */
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { usePruefmodus } from '@/lib/pruefergebnis/pruefmodus';

const ZEIGE_KNOPF = false;

export function PruefmodusKnopf() {
  // David 18.12.: kein Knopf, der Prüfmodus ist immer an (Start ohne: ?pruefmodus=0)
  if (!ZEIGE_KNOPF) return null;
  const an = usePruefmodus((s) => s.an), setAn = usePruefmodus((s) => s.setAn);
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant={an ? 'default' : 'ghost'} size="sm" className="h-7 px-2 text-xs" aria-pressed={an} data-testid="pruefmodus"
          onClick={() => setAn(!an)}>
          Prüfmodus
        </Button>
      </TooltipTrigger>
      <TooltipContent>
        {an ? 'Prüfmodus aus: alle Werkzeuge wieder zeigen'
          : 'Prüfmodus an: nur Modell, Prüfergebnis, Auswahl und Schnitt (Bearbeiten und Export ausgeblendet)'}
      </TooltipContent>
    </Tooltip>
  );
}
