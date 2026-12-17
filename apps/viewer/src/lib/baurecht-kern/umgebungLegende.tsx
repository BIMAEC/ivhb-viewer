/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * UMG.3: Legende der gezeichneten Baulinien und Quellenangabe (© swisstopo) im Bild; sichtbar, solange die Umgebung gezeichnet ist.
 * UMG.5: Schalter «Luftbild» (Standard aus), mit Quellenangabe von SWISSIMAGE, solange es aufliegt.
 * UMG.6: Schalter «Parzellennummern» (Standard an), sobald es Nummern gibt, auch nur aus «Site context»; die Leiste bleibt im Prüfmodus.
 * GXR.1: Schalter «Gelände durchsichtig» (Standard aus): Gelände der Umgebung durchsichtig (overlay3d.ts), IFC-Gelände ausgeblendet.
 * UMG.9: Schalter «IFC-Annotationen» (Standard aus), wenn das Modell welche hat; sie liegen auf Modellebene, nicht auf dem Gelände.
 * David 16.12.: der Balken steht am unteren Rand, gestaltet wie die 3D-Modellierungsrichtlinie (public/richtlinie/3d/style.css: .group, .slider).
 */

import { create } from 'zustand';
import { useViewerStore } from '@/store';
import { useUmgebung3d } from './overlay3d';
import { luftbildSchalten, useLuftbild } from './luftbild';
import { annotationenSchalten, useAnnotationenUmgebung } from './annotationenAus';
import { alleSchilder, nummernSchalten, ParzellenNummern, useParzellenNummern } from './parzellenNummern';
import './kontextEbenen';   // UMG.6: unsere Ebenen im Abschnitt «Site context» (Anmeldung beim Start)

export interface LegendenEintrag { farbe?: readonly [number, number, number]; text: string }
export const LAEDT = 'Umgebung wird geladen …';
export const useUmgebungLegende = create<{ eintraege: LegendenEintrag[]; setze: (e: LegendenEintrag[]) => void }>((set) => ({
  eintraege: [], setze: (eintraege) => set({ eintraege }),
}));

// die Gestaltung der Richtlinie: eckig, Papier und Tinte; gedrückt = hinterlegt mit dunklem Rand
const SCHALTER = 'pointer-events-auto flex cursor-pointer items-center gap-1.5 border border-transparent px-2.5 py-1 text-xs font-medium text-[var(--ifl-ink)] hover:bg-[var(--ifl-paper-2)] aria-pressed:border-[var(--ifl-ink)] aria-pressed:bg-[var(--ifl-paper-2)] aria-pressed:shadow-[inset_0_0_0_1px_var(--ifl-ink)]';
const QUELLE = 'font-[family-name:var(--ifl-mono)] text-[10px] text-[var(--ifl-ink-3)]';
/** Das Schalterzeichen: gefüllt, wenn an. */
const Zeichen = ({ an }: { an: boolean }) => <span className="inline-block h-2.5 w-2.5 border border-[var(--ifl-ink)]" style={{ backgroundColor: an ? 'var(--ifl-ink)' : 'transparent' }} />;

export function UmgebungLegende() {
  const eintraege = useUmgebungLegende((s) => s.eintraege);
  const gezeichnet = useUmgebung3d((s) => s.eigene !== null);   // ein neuer Lauf und Modell-Entfernen leeren die Linien (UMG.6: der Prüfmodus nicht mehr)
  const nummern = useParzellenNummern();
  const mitNummern = alleSchilder(nummern.quellen).length > 0;
  const mitGelaende = useUmgebung3d((s) => s.gelaende !== null || !!s.weitere?.length);
  const luftbild = useLuftbild();
  const annotationen = useAnnotationenUmgebung();
  const durch = useViewerStore((s) => s.groundXrayEnabled);   // GXR.1
  const leiste = ((gezeichnet || eintraege[0]?.text === LAEDT) && eintraege.length > 0) || mitNummern;
  if (!leiste) return null;
  const stand = !luftbild.an ? '' : luftbild.laedt ? ' (lädt …)' : luftbild.fehler ? ` (nicht geladen: ${luftbild.fehler})` : '';
  return (
    <>
    <ParzellenNummern />
    <div className="pointer-events-none absolute bottom-1 left-1/2 flex w-max max-w-[96%] -translate-x-1/2 flex-wrap items-center justify-center gap-x-4 gap-y-1 border border-[var(--ifl-line)] bg-[var(--ifl-paper)] p-[3px] text-xs text-[var(--ifl-ink)]" data-testid="umgebung-legende">
      {mitGelaende && (
        <button type="button" className={SCHALTER} aria-pressed={luftbild.an}
          data-testid="umgebung-luftbild" onClick={() => luftbildSchalten(!luftbild.an)} title="SWISSIMAGE auf das Gelände legen (nur Anzeige)">
          <Zeichen an={luftbild.an} />
          Luftbild{stand}
        </button>
      )}
      {mitGelaende && (
        <button type="button" className={SCHALTER} aria-pressed={durch}
          data-testid="umgebung-durchsichtig" onClick={() => useViewerStore.getState().setGroundXrayEnabled(!durch)}
          title="Gelände der Umgebung durchsichtig, IFC-Gelände wird ausgeblendet; damit Untergeschoss und Abgrabung sichtbar sind (nur Anzeige)">
          <Zeichen an={durch} />
          Gelände durchsichtig
        </button>
      )}
      {mitNummern && (
        <button type="button" className={SCHALTER} aria-pressed={nummern.an}
          data-testid="umgebung-nummern" onClick={() => nummernSchalten(!nummern.an)} title="Nummern der Liegenschaften (GIS-ZH) einblenden (nur Anzeige)">
          <Zeichen an={nummern.an} />
          Parzellennummern
        </button>
      )}
      {gezeichnet && annotationen.zahl > 0 && (
        <button type="button" className={SCHALTER} aria-pressed={!annotationen.aus}
          data-testid="umgebung-annotationen" onClick={() => annotationenSchalten(!annotationen.aus)}
          title="Linien der IfcAnnotation des Modells zeigen; sie liegen auf Modellebene, nicht auf dem Gelände (nur Anzeige)">
          <Zeichen an={!annotationen.aus} />
          IFC-Annotationen
        </button>
      )}
      {luftbild.an && luftbild.bild && !luftbild.laedt && <span className={QUELLE}>{luftbild.bild.quelle}</span>}
      {eintraege.map((e) => (
        <span key={e.text} className={e.farbe ? 'flex items-center gap-1.5' : QUELLE}>
          {e.farbe && <span className="inline-block h-1 w-4" style={{ backgroundColor: `rgb(${e.farbe.map((x) => Math.round(x * 255)).join(' ')})` }} />}
          {e.text}
        </span>
      ))}
    </div>
    </>
  );
}
