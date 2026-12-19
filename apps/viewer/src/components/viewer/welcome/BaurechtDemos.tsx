/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * David 17.12.: statt des Demoprojekts zwei Demo-Modelle mit kurzem Beschrieb. Ein Klick lädt das Modell und startet die Prüfung.
 * Die Modelle liegen in `public/demo/` (im gehosteten Build mit ausgeliefert). Vorläufig Modell A und B mit Platzhaltertexten; später demo_az/demo_bmz.
 */
import { useState } from 'react';
import { toast } from '@/components/ui/toast';
import { EVENT_LOAD_FILE } from '@/lib/tours/events';
import { waitForModelSettled } from '@/lib/tours/demo-kit';
import { pruefen } from '../KernPruefung';

export const DEMOS = [
  { datei: 'Modell_A.ifc', titel: 'Demo A: Satteldach', text: 'Einfamilienhaus mit Satteldach und Kleinbaute (Gartenhaus) (Embrach, Parzelle 2750, Zone W3) – Höhen, Geschosse, Grenzabstände; keine Verletzung.' },
  { datei: 'Modell_B.ifc', titel: 'Demo B: Attika', text: 'Wohnhaus mit Flachdach und Attikageschoss (Elgg, Parzelle EL5324, Zone W2A) – Rücksprung der Attika, Hauptwohnseite, Fassadenhöhe.' },
] as const;

export function BaurechtDemos() {
  const [laedt, setLaedt] = useState<string | null>(null);
  const oeffne = async (datei: string) => {
    setLaedt(datei);
    try {
      const antwort = await fetch(`${import.meta.env.BASE_URL}demo/${datei}`);
      const blob = antwort.ok ? await antwort.blob() : undefined;
      // ein Server ohne die Datei antwortet mit der Startseite statt mit dem Modell
      if (!blob || !(await blob.slice(0, 12).text()).startsWith('ISO-10303')) throw new Error(`${datei} fehlt`);
      window.dispatchEvent(new CustomEvent(EVENT_LOAD_FILE, { detail: new File([blob], datei) }));
      await waitForModelSettled();
      await pruefen();
    } catch (e) {
      console.error('[demo]', e);
      toast.error('Das Demo-Modell konnte nicht geladen werden.');
    } finally {
      setLaedt(null);
    }
  };
  return (
    // ST.5 (David 19.12.): «Prüfbeispiele» statt «Kein Modell zur Hand?», grösser, damit man sie gut sieht
    <section className="mt-8">
      <h3 className="mb-2 text-sm font-medium text-muted-foreground">Prüfbeispiele</h3>
      <div className="flex flex-col gap-3">
        {DEMOS.map((d) => (
          <button key={d.datei} type="button" disabled={laedt !== null} onClick={() => void oeffne(d.datei)} data-testid={`demo-${d.datei}`}
            className="rounded-md border px-4 py-3.5 text-left transition-colors hover:border-foreground/40 hover:bg-muted/50 disabled:opacity-50">
            <span className="block text-base font-medium">{laedt === d.datei ? 'Lädt …' : d.titel}</span>
            <span className="mt-0.5 block text-sm leading-snug text-muted-foreground">{d.text}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
