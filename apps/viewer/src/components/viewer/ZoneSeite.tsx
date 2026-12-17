/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** UI.3 (David 15.12.2026): «Neue Zone erkunden» als eigene Seite (Adresse /zone, auch in einem neuen Tab), ohne Modell und ohne den übrigen Viewer. */
import { useEffect } from 'react';
import { ValidierenErklaerung, ZoneErkundenPanelOeffentlich } from './ZoneErkunden';

export function ZoneSeite() {
  useEffect(() => { const alt = document.title; document.title = 'Baurecht validieren'; return () => { document.title = alt; }; }, []);
  return (
    <div className="flex h-screen flex-col bg-background text-foreground">
      <div className="flex items-center justify-between border-b px-4 py-2 text-sm font-medium">
        Baurecht validieren
        <a href="/" className="text-xs font-normal text-primary hover:underline">Zum Viewer</a>
      </div>
      <ValidierenErklaerung className="border-b px-4 py-2 text-sm" />
      <ZoneErkundenPanelOeffentlich />
    </div>
  );
}
