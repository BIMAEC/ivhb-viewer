/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** HOST.2, nur für Tests: lädt die Ontologie aus ontologie/ statt aus dem Netz, unter denselben Namen und Adressen. */
import { readFileSync } from 'node:fs';
import { ONTO_VORGABE } from '@pruefung/root/pakete/baurecht/cli/umgebung.mjs';
import { ladeOntologie, ONTOLOGIE_BASIS, ONTOLOGIE_DATEIEN } from './ontologieOnline';

export function dateiZurAdresse(url: string): string {
  const pfad = url.slice(ONTOLOGIE_BASIS.length + 1, -'.ttl'.length);
  if (pfad.startsWith('zonen/')) return `gemeinden/${pfad}.ttl`;
  if (pfad === 'modul/geo3d') return 'werkzeug/geo3d.ttl';
  return ONTOLOGIE_DATEIEN.find(([, p]) => p === pfad)![0];
}

export const ontologieAusDateien = () => ladeOntologie((async (url: string | URL | Request) =>
  new Response(readFileSync(`${ONTO_VORGABE}/${dateiZurAdresse(String(url))}`, 'utf8'))) as typeof fetch);
