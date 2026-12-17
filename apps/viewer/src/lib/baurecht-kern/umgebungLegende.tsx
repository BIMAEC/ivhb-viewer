/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * UMG.3: Legende der gezeichneten Baulinien und Quellenangabe (© swisstopo) im Bild; sichtbar, solange die Umgebung gezeichnet ist.
 * UMG.5: Schalter «Luftbild» (Standard aus), mit Quellenangabe von SWISSIMAGE, solange es aufliegt.
 * UMG.6: Schalter «Parzellennummern» (Standard an), sobald es Nummern gibt, auch nur aus «Site context»; die Leiste bleibt im Prüfmodus.
 * GXR.1: Schalter «Gelände durchsichtig» (Standard aus): Gelände der Umgebung durchsichtig (overlay3d.ts), IFC-Gelände ausgeblendet.
 * UMG.9: Schalter «IFC-Annotationen» (Standard aus), wenn das Modell welche hat; sie liegen auf Modellebene, nicht auf dem Gelände.
 */

import { create } from 'zustand';
import { useViewerStore } from '@/store';
import { useUmgebung3d } from './overlay3d';
import { luftbildSchalten, useLuftbild } from './luftbild';
import { annotationenSchalten, useAnnotationenUmgebung } from './annotationenAus';
import { alleSchilder, nummernSchalten, ParzellenNummern, useParzellenNummern } from './parzellenNummern';
import './kontextEbenen';   // UMG.6: unsere Ebenen im Abschnitt «Site context» (Anmeldung beim Start)

export interface LegendenEintrag { farbe?: readonly [number, number, number]; text: string }
export const useUmgebungLegende = create<{ eintraege: LegendenEintrag[]; setze: (e: LegendenEintrag[]) => void }>((set) => ({
  eintraege: [], setze: (eintraege) => set({ eintraege }),
}));

export function UmgebungLegende() {
  const eintraege = useUmgebungLegende((s) => s.eintraege);
  const gezeichnet = useUmgebung3d((s) => s.eigene !== null);   // ein neuer Lauf und Modell-Entfernen leeren die Linien (UMG.6: der Prüfmodus nicht mehr)
  const nummern = useParzellenNummern();
  const mitNummern = alleSchilder(nummern.quellen).length > 0;
  const mitGelaende = useUmgebung3d((s) => s.gelaende !== null || !!s.weitere?.length);
  const luftbild = useLuftbild();
  const annotationen = useAnnotationenUmgebung();
  const durch = useViewerStore((s) => s.groundXrayEnabled);   // GXR.1
  const leiste = (gezeichnet && eintraege.length > 0) || mitNummern;
  if (!leiste) return null;
  const stand = !luftbild.an ? '' : luftbild.laedt ? ' (lädt …)' : luftbild.fehler ? ` (nicht geladen: ${luftbild.fehler})` : '';
  return (
    <>
    <ParzellenNummern />
    <div className="pointer-events-none absolute bottom-12 left-1/2 flex -translate-x-1/2 flex-wrap justify-center gap-x-3 rounded bg-background/80 px-2 py-0.5 text-2xs text-foreground" data-testid="umgebung-legende">
      {mitGelaende && (
        <button type="button" className="pointer-events-auto flex items-center gap-1 underline-offset-2 hover:underline" aria-pressed={luftbild.an}
          data-testid="umgebung-luftbild" onClick={() => luftbildSchalten(!luftbild.an)} title="SWISSIMAGE auf das Gelände legen (nur Anzeige)">
          <span className="inline-block h-2.5 w-2.5 rounded-sm border border-foreground" style={{ backgroundColor: luftbild.an ? 'currentColor' : 'transparent' }} />
          Luftbild{stand}
        </button>
      )}
      {mitGelaende && (
        <button type="button" className="pointer-events-auto flex items-center gap-1 underline-offset-2 hover:underline" aria-pressed={durch}
          data-testid="umgebung-durchsichtig" onClick={() => useViewerStore.getState().setGroundXrayEnabled(!durch)}
          title="Gelände der Umgebung durchsichtig, IFC-Gelände wird ausgeblendet; damit Untergeschoss und Abgrabung sichtbar sind (nur Anzeige)">
          <span className="inline-block h-2.5 w-2.5 rounded-sm border border-foreground" style={{ backgroundColor: durch ? 'currentColor' : 'transparent' }} />
          Gelände durchsichtig
        </button>
      )}
      {mitNummern && (
        <button type="button" className="pointer-events-auto flex items-center gap-1 underline-offset-2 hover:underline" aria-pressed={nummern.an}
          data-testid="umgebung-nummern" onClick={() => nummernSchalten(!nummern.an)} title="Nummern der Liegenschaften (GIS-ZH) einblenden (nur Anzeige)">
          <span className="inline-block h-2.5 w-2.5 rounded-sm border border-foreground" style={{ backgroundColor: nummern.an ? 'currentColor' : 'transparent' }} />
          Parzellennummern
        </button>
      )}
      {gezeichnet && annotationen.zahl > 0 && (
        <button type="button" className="pointer-events-auto flex items-center gap-1 underline-offset-2 hover:underline" aria-pressed={!annotationen.aus}
          data-testid="umgebung-annotationen" onClick={() => annotationenSchalten(!annotationen.aus)}
          title="Linien der IfcAnnotation des Modells zeigen; sie liegen auf Modellebene, nicht auf dem Gelände (nur Anzeige)">
          <span className="inline-block h-2.5 w-2.5 rounded-sm border border-foreground" style={{ backgroundColor: annotationen.aus ? 'transparent' : 'currentColor' }} />
          IFC-Annotationen
        </button>
      )}
      {luftbild.an && luftbild.bild && !luftbild.laedt && <span>{luftbild.bild.quelle}</span>}
      {eintraege.map((e) => (
        <span key={e.text} className="flex items-center gap-1">
          {e.farbe && <span className="inline-block h-1 w-4" style={{ backgroundColor: `rgb(${e.farbe.map((x) => Math.round(x * 255)).join(' ')})` }} />}
          {e.text}
        </span>
      ))}
    </div>
    </>
  );
}
