/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * UI.31: die Zone der Parzelle am Modell und die drei Prompts dazu, ohne Atlas zu fragen. Es ist derselbe Vorlauf wie bei «Prüfen B»
 * (lib/baurecht-kern/einKlick.ts, geteilte Datei, nur gelesen): er holt Parzelle, Zone, Gemeinde und Adresse und füllt die Prompts;
 * die Atlas-Quelle ist hier ein Fänger, der die Prompts aufnimmt und nichts fragt.
 */

import { vorlauf } from '@/lib/baurecht-kern/einKlick';
import { ladeOntologie } from '@/lib/rdf/ontologieOnline';
import { zielbildZonendatei } from '@/lib/rdf/zielbildPruefung';

export interface NeueZone {
  gemeinde: string;
  code: string;
  /** «Parzelle 123 (CH…), Elgg · Zone W2A» */
  parzelle: string;
  prompts: Array<{ teil: number; text: string }>;
  /** gibt es schon eine Zonendatei für Gemeinde und Zone? */
  hatDatei: boolean;
  hinweise: string[];
}

/** UI.3 (David 15.12.): Adresse oder Parzelle → Landeskoordinaten (LV95), mit der Suche von swisstopo; so geht «Neue Zone erkunden» ohne Modell. */
export async function adresseZuLv95(text: string, hole: typeof fetch = fetch): Promise<{ e: number; n: number; name: string }> {
  const t = text.trim();
  if (!t) throw new Error('Bitte eine Adresse oder eine Parzelle eingeben, zum Beispiel «Hauptstrasse 1, Elgg».');
  const url = `https://api3.geo.admin.ch/rest/services/api/SearchServer?type=locations&origins=address,parcel&sr=2056&limit=1&searchText=${encodeURIComponent(t)}`;
  const r = await hole(url);
  if (!r.ok) throw new Error(`Die Adresssuche (swisstopo) antwortet mit HTTP ${r.status}.`);
  const treffer = ((await r.json()) as { results?: Array<{ attrs?: { x?: number; y?: number; label?: string } }> }).results?.[0]?.attrs;
  if (!treffer || typeof treffer.x !== 'number' || typeof treffer.y !== 'number') throw new Error(`Zu «${t}» gibt es keinen Treffer.`);
  // die Suche liefert x und y je nach Bezugssystem vertauscht: der Ostwert ist der grössere (rund 2,6 Mio.), der Nordwert rund 1,2 Mio.
  const e = Math.max(treffer.x, treffer.y), n = Math.min(treffer.x, treffer.y);
  return { e, n, name: (treffer.label ?? t).replace(/<[^>]*>/g, '') };
}

export async function ermittleZone(stand: (s: string) => void, ort?: { e: number; n: number }): Promise<NeueZone> {
  const prompts: string[] = [];
  const v = await vorlauf('B', stand, {
    ...(ort ? { modell: () => undefined, lv95: async () => ort } : {}),
    atlasAbstandMs: 0,
    atlas: async (_adresse, o) => { prompts.push(o?.prompt ?? ''); return { address: '', modus: 'prompt', jsonLd: '{"punkte":[]}', durationMs: 0 }; },
  });
  if (prompts.length !== 3 || prompts.some((p) => !p)) throw new Error('Die drei Prompts für Atlas liessen sich nicht bilden.');
  await ladeOntologie();
  const { gemeinde, code } = v.kontext.zone;
  return {
    gemeinde: gemeinde ?? '', code: code ?? '', parzelle: v.parzelle,
    prompts: prompts.map((text, i) => ({ teil: i + 1, text })),
    hatDatei: !!zielbildZonendatei(gemeinde, code),
    hinweise: v.hinweise.filter((h) => h.startsWith('nur erste Zone')),
  };
}
