/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { useEffect, useRef, useState } from 'react';
import { uebergibAnViewer, verarbeiteCallback } from './auth';

/** The route `/callback` of «Mit Atlas anmelden»: finishes the login, then back to the viewer. */
export default function AtlasCallback() {
  const [fehler, setFehler] = useState<string | null>(null);
  const [fertig, setFertig] = useState(false);
  const gestartet = useRef(false);
  useEffect(() => {
    if (gestartet.current) return;
    gestartet.current = true;
    // ATL.3: in the login window the viewer (another window) takes over; otherwise the redirect flow as before.
    uebergibAnViewer(window.location.search).then((uebergeben) => {
      if (uebergeben) { window.close(); setFertig(true); return; }
      verarbeiteCallback().then(
        () => window.location.replace(import.meta.env?.BASE_URL ?? '/'),
        (e) => setFehler(e instanceof Error ? e.message : String(e)),
      );
    });
  }, []);
  return (
    <div className="flex h-screen items-center justify-center text-sm">
      {fehler ? (
        <p>
          {fehler} <a className="underline" href={import.meta.env?.BASE_URL ?? '/'}>Zurück zum Viewer</a>
        </p>
      ) : (
        <p>{fertig ? 'Angemeldet. Dieses Fenster kann geschlossen werden.' : 'Anmeldung bei Atlas …'}</p>
      )}
    </div>
  );
}
