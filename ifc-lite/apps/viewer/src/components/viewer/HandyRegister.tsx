/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * David 02.01.2027: das Register «Baurechtsvorprüfung» ohne Menüband (Smartphone, Tablet hochkant): ein Knopf unten in der Mitte, der
 * dieselben Knöpfe wie im Menüband als Blatt zeigt. «Baurecht validieren» nur auf dem Tablet, nicht auf dem Smartphone.
 */
import { useState } from 'react';
import { Scale } from 'lucide-react';
import { useViewerStore } from '@/store';
import { mobileCommandPlacement } from '@/lib/layout/form-factor';
import { MobilePanelHost } from './MobilePanelHost';
import { MOBILE_NAV_ROW } from './mobile-overlay-layout';
import { BaurechtKnoepfe, ValidierenKnoepfe } from './ribbon/BaurechtGruppe';

export function HandyRegister() {
  const [offen, setOffen] = useState(false);
  const unten = useViewerStore((s) => MOBILE_NAV_ROW[mobileCommandPlacement(s.formFactor)].bottom);
  const tablet = useViewerStore((s) => s.formFactor.mode === 'tablet-touch');
  return (
    <>
      {!offen && <button type="button" data-handy-register="" style={{ bottom: unten }} onClick={() => setOffen(true)}
        className="absolute left-1/2 z-20 inline-flex h-11 -translate-x-1/2 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground shadow-sm touch-manipulation">
        <Scale className="h-4 w-4" aria-hidden="true" />
        Vorprüfung
      </button>}
      {offen && (
        <MobilePanelHost title="Baurechtsvorprüfung" onClose={() => setOffen(false)}>
          <div className="space-y-4 p-4"><BaurechtKnoepfe liste />{tablet && <ValidierenKnoepfe liste />}</div>
        </MobilePanelHost>
      )}
    </>
  );
}
