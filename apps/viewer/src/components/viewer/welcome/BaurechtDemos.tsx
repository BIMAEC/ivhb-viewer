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
  { datei: 'Modell_A.ifc', titel: 'Demo A: Satteldach', text: 'Einfamilienhaus mit Satteldach (Neftenbach, Zone WG2/45) – Höhen, Geschosse, Grenzabstände; das Gartenhaus ist zu niedrig (lichte Höhe 2,20 m, min 2,40 m).' },
  { datei: 'Modell_B.ifc', titel: 'Demo B: Attika', text: 'Wohnhaus mit Flachdach und Attikageschoss (Elgg) – Rücksprung der Attika, Hauptwohnseite, Fassadenhöhe.' },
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
    <section className="mt-8">
      <h3 className="mb-1 text-xs font-medium text-muted-foreground">Kein Modell zur Hand?</h3>
      <div className="flex flex-col gap-2">
        {DEMOS.map((d) => (
          <button key={d.datei} type="button" disabled={laedt !== null} onClick={() => void oeffne(d.datei)} data-testid={`demo-${d.datei}`}
            className="rounded-md border p-3 text-left hover:bg-muted/50 disabled:opacity-50">
            <span className="block text-sm font-medium">{laedt === d.datei ? 'Lädt …' : d.titel}</span>
            <span className="block text-xs text-muted-foreground">{d.text}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
