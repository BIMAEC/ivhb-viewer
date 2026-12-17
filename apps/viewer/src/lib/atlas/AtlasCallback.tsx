/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { useEffect, useRef, useState } from 'react';
import { verarbeiteCallback } from './auth';

/** The route `/callback` of «Mit Atlas anmelden»: finishes the login, then back to the viewer. */
export default function AtlasCallback() {
  const [fehler, setFehler] = useState<string | null>(null);
  const gestartet = useRef(false);
  useEffect(() => {
    if (gestartet.current) return;
    gestartet.current = true;
    verarbeiteCallback().then(
      () => window.location.replace(import.meta.env?.BASE_URL ?? '/'),
      (e) => setFehler(e instanceof Error ? e.message : String(e)),
    );
  }, []);
  return (
    <div className="flex h-screen items-center justify-center text-sm">
      {fehler ? (
        <p>
          {fehler} <a className="underline" href={import.meta.env?.BASE_URL ?? '/'}>Zurück zum Viewer</a>
        </p>
      ) : (
        <p>Anmeldung bei Atlas …</p>
      )}
    </div>
  );
}
