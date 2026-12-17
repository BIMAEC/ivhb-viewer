/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * TS.V: das Prüfpaket des Kerns in die Form, die das Baurecht-Panel liest (UI.1, vorher PruefergebnisDialog) (pruefergebnis-v1, lib/pruefergebnis/pruefergebnis.ts).
 * Urteile, R3, Hinweise und Zustände sind dieselben Listen; «fokus» wie tools/zielbild/pruefergebnis.mjs (pruefung): Seite mit
 * Baukörper, Nummer, Gebäude und Umriss aus dem Messgraphen, urn:za: als Parzelle, sonst Element (GUID).
 * Dazu ein kleiner gemeinsamer Zustand, damit ein Lauf aus ZielbildPruefung im Prüfergebnis-Dialog erscheint.
 */

import { Parser } from 'n3';
import { create } from 'zustand';
import type { Pruefpaket } from '@pruefung/baurecht';
import type { PaketFokus, Pruefergebnis } from '@/lib/pruefergebnis/pruefergebnis';
import type { KernDarstellung } from './darstellung';

const IVHB = 'https://w3id.org/ivhb#';
const GEO = 'http://www.opengis.net/ont/geosparql#';

export interface KernLauf {
  paket: Pruefpaket;
  ergebnis: Pruefergebnis;
  variante: 'A' | 'B';
  quelle: string;
  /** ms: Klick bis Ergebnis (gesamt), davon Kontext holen, Worker (laden, prüfen) */
  zeiten: { gesamt_ms: number; kontext_ms: number; laden_ms: number; pruefe_ms: number; netze_ms?: number };
  geo3dSha256?: string;
  hinweise: string[];
  /** TS.V10: values from the rule graph for the feedback (Ausnützungsziffer je Geschoss und Raum) */
  darstellung?: KernDarstellung;
  /** UI.4: Ring der eigenen Parzelle (LV95), für die kürzesten Linien zu jeder Grenze (nur Anzeige) */
  parzelle?: Array<[number, number]>;
  /** UI.4: Verkehrsbaulinien (LV95, Linienzüge), damit die Linie zur Grenze an der Baulinie endet */
  baulinien?: Array<Array<[number, number]>>;
  /** UI.1: the bytes of the model the run was made on (identity only): a second «Prüfen» on the same model shows this result */
  fuer?: unknown;
}

export function alsPruefergebnis(p: Pruefpaket, messgraph: string | undefined, kopf: { modell: string; grundlage: 'zonengraph' | 'atlas'; quelle: string; zone?: { gemeinde?: string; code?: string } }): Pruefergebnis {
  const von = new Map<string, string>();
  if (messgraph) {
    for (const q of new Parser().parse(messgraph)) {
      const k = `${q.subject.value} ${q.predicate.value}`;
      if (!von.has(k)) von.set(k, q.object.value);
    }
  }
  const fokus: Record<string, PaketFokus> = {};
  for (const id of new Set([...p.urteile, ...p.r3, ...p.hinweise, ...p.zustaende].map((x) => String((x as { fokus?: unknown }).fokus)))) {
    if (id.includes(':seite:')) {
      const s = `urn:baukoerper:${id}`;
      const wkt = von.get(`${s} ${GEO}asWKT`)?.replace(/^<[^>]*>\s*/, '');
      fokus[id] = { art: 'seite', baukoerper: id.split(':')[0], nr: Number(id.split(':').at(-1)), gebaeude: von.get(`${s} ${IVHB}seiteVon`)?.replace(/^urn:ifc:/, ''), crs: 'EPSG:2056', wkt };
    } else if (id.startsWith('urn:za:')) fokus[id] = { art: 'parzelle' };
    else fokus[id] = { art: 'element', guid: id };
  }
  return {
    format: 'pruefergebnis-v1',
    kopf: {
      modell: kopf.modell, commit: `browser (${p.kopf.stand})`, sauber: true, ontologieHash: '', zaUrteileHash: '',
      messwerte: p.kopf.messgraph === 'python' ? 'Messgraph aus Datei (Python)' : p.kopf.messgraph, messwerteHash: '',
      zeit: new Date().toISOString(), grundlage: kopf.grundlage, zonen: kopf.quelle,
      ...(kopf.zone?.gemeinde && kopf.zone.code ? { zone: { gemeinde: kopf.zone.gemeinde, code: kopf.zone.code } } : {}),
    },
    urteile: p.urteile as unknown as Pruefergebnis['urteile'],
    r3: p.r3 as unknown as Pruefergebnis['r3'],
    hinweise: p.hinweise as unknown as Pruefergebnis['hinweise'],
    zustaende: p.zustaende as unknown as Pruefergebnis['zustaende'],
    fokus,
  };
}

/** Der letzte Lauf des Kerns (ZielbildPruefung oder Prüfergebnis-Dialog); der Dialog zeigt ihn, sobald er sich ändert. */
export const useKernLauf = create<{ lauf?: KernLauf; setze: (l: KernLauf) => void }>((set) => ({ setze: (lauf) => set({ lauf }) }));
