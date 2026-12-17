/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * UMG.6 (David 3.12.: «baue einen knopf um die kataster und so reinzuladen, bei ifc lite da wo es louis tümpler schon hat»): unsere
 * Ebenen als Zusatzkategorien im Abschnitt «Site context» von LTplus, geladen mit dessen Knopf. Hier nur die Anmeldung (leicht, beim
 * Start geladen); Abfrage und Zeichnung liegen in kontextLaden.ts und kommen erst beim ersten Klick. Nur Anzeige.
 */

import { registerSiteContextExtension } from '@/lib/site-context/site-context-extensions';

export const KONTEXT_PARZELLEN = 'pruefung-liegenschaften';
export const KONTEXT_LINIEN = 'pruefung-abstandslinien';

registerSiteContextExtension({
  id: KONTEXT_PARZELLEN,
  label: 'Liegenschaften (alle Parzellen, Kanton ZH, GIS-ZH)',
  defaultOn: true,
  load: async (r) => (await import('./kontextLaden')).kontextLaden('parzellen', r),
});
registerSiteContextExtension({
  id: KONTEXT_LINIEN,
  label: 'Bau- und Abstandslinien (Verkehr, Wald, Gewässer; GIS-ZH)',
  defaultOn: true,
  load: async (r) => (await import('./kontextLaden')).kontextLaden('linien', r),
});
