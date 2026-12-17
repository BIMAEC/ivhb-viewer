/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** Baurecht fork (David 12.12.2026): the panel with the Modellierungsrichtlinie and the link «So modellieren» (see lib/richtlinie/richtlinie.ts). */
import { BookOpen } from 'lucide-react';
import { PanelUeber } from './ribbon/BaurechtGruppe';
import { kapitelFuerHinweis, kapitelFuerIds, oeffneRichtlinie, RICHTLINIE_SEITE, schliesseRichtlinie, useRichtlinie, type Kapitel } from '@/lib/richtlinie/richtlinie';

export function RichtlinieHost() {
  const { offen, kapitel, nr } = useRichtlinie();
  if (!offen) return null;
  return (
    <PanelUeber titel="Modellierungsrichtlinie" neuerTab={`${RICHTLINIE_SEITE}${kapitel ? `#${kapitel}` : ''}`} onClose={schliesseRichtlinie}>
      <iframe key={nr} title="Modellierungsrichtlinie" src={`${RICHTLINIE_SEITE}${kapitel ? `#${kapitel}` : ''}`} className="min-h-0 flex-1 border-0 bg-white" />
    </PanelUeber>
  );
}

/** «So modellieren»: opens the Richtlinie at the chapter; shows nothing where no chapter belongs to the Hinweis. */
export function SoModellieren({ kapitel, hinweis, ids }: { kapitel?: Kapitel; hinweis?: string; ids?: string }) {
  const k = kapitel ?? (hinweis !== undefined ? kapitelFuerHinweis(hinweis) : undefined) ?? kapitelFuerIds(ids);
  if (!k) return null;
  return (
    <button type="button" className="ml-1 inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium text-primary underline underline-offset-2" title="Die Modellierungsrichtlinie an der passenden Stelle öffnen"
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); oeffneRichtlinie(k); }}>
      <BookOpen className="h-3 w-3" />So modellieren
    </button>
  );
}
