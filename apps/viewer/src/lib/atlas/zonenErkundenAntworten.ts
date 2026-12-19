/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * ZV.11 (David 19.12.): gespeicherte Antworten wieder öffnen. Liest die Datei von «Antworten speichern (JSON)» (zonenErkunden.antwortenJson):
 * Zone, Läufe und die Bestätigungen aus den Zeilen. Reine Lesefunktion, rechnet nichts.
 */
import type { Bestaetigung, Lauf } from './zonenErkunden';

export interface GespeicherteAntworten {
  zone: { gemeinde: string; zone: string };
  laeufe: Lauf[];
  bestaetigungen: Record<string, Bestaetigung>;
}

export function liesAntwortenJson(text: string): GespeicherteAntworten {
  let d: unknown;
  try { d = JSON.parse(text); } catch { throw new Error('Die Datei ist keine JSON-Datei.'); }
  const o = d as { zone?: { gemeinde?: unknown; zone?: unknown }; laeufe?: unknown; zeilen?: unknown } | null;
  if (!o || typeof o !== 'object' || typeof o.zone?.gemeinde !== 'string' || typeof o.zone?.zone !== 'string' || !Array.isArray(o.laeufe) || !Array.isArray(o.zeilen)) {
    throw new Error('Das ist keine Datei von «Antworten speichern (JSON)»: Zone, Läufe oder Zeilen fehlen.');
  }
  const bestaetigungen: Record<string, Bestaetigung> = {};
  for (const z of o.zeilen as Array<{ punkt?: unknown; bestaetigung?: { wahl?: unknown } | null }>) {
    if (typeof z?.punkt === 'string' && z.bestaetigung && typeof z.bestaetigung.wahl === 'string') bestaetigungen[z.punkt] = z.bestaetigung as Bestaetigung;
  }
  return { zone: { gemeinde: o.zone.gemeinde, zone: o.zone.zone }, laeufe: o.laeufe as Lauf[], bestaetigungen };
}
