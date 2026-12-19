/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * HOST.2: Die Ontologie des Viewers kommt nur aus dem Netz, vom Stand latest unter w3id.org (KOR.5). Es gibt keine
 * eingebaute Kopie und keinen Rückfall: ist sie nicht erreichbar, wird nicht geprüft.
 * Die Namen und die Reihenfolge der Dateien sind die der CLI (ONTO_DATEIEN); die Zonendateien der Version 1.0 stehen unten,
 * die Version ändert sich nicht mehr. Eine neue Version heisst: ONTOLOGIE_BASIS hier ändern. Die Zonen stehen im Index zonen/index.jsonld; ZONEN_DATEIEN ist nur der Rückfall.
 */
import { useEffect, useState } from 'react';
import { istLokaleZone, ladeLokale, mitLokalen } from './lokaleZonen';

/** Standard: latest, der neueste veröffentlichte Stand (KOR.5, David 13.12.2026; vorher die eingefrorene Version 1.0). Zum Testen einer neuen Version vor dem Veröffentlichen setzt VITE_ONTOLOGIE_BASIS
 *  eine andere Basis, etwa /ontologie-lokal/1.0.1 (Dateien in der Gliederung von w3id, vom Dev-Server ausgeliefert). */
export const ONTOLOGIE_STANDARD = 'https://w3id.org/ivhb';
export const ONTOLOGIE_BASIS: string =
  ((import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_ONTOLOGIE_BASIS) || ONTOLOGIE_STANDARD;
/** Für den Kopf der Prüfung: null bei der Standardversion, sonst z. B. «Ontologie 1.0.1 (lokal)» */
export const ONTOLOGIE_HINWEIS: string | null = ONTOLOGIE_BASIS === ONTOLOGIE_STANDARD ? null
  : `Ontologie ${ONTOLOGIE_BASIS.replace(/\/+$/, '').split('/').pop()}${/^https?:/.test(ONTOLOGIE_BASIS) ? '' : ' (lokal)'}`;

/** Name wie in ontologie/ (CLI) -> Adresse unter ONTOLOGIE_BASIS */
export const ONTOLOGIE_DATEIEN = [
  ['ivhb.ttl', 'modul/ivhb'],
  ['werkzeug/regelkern.ttl', 'modul/regelkern'],
  ['zuerich.ttl', 'modul/zuerich'],
  ['gemeinden/gemeinden.ttl', 'modul/gemeinden'],
  ['werkzeug/kontext.ttl', 'modul/kontext'],
] as const;

export const ZONEN_DATEIEN = [
  'Bassersdorf-W2L_1_5', 'Durnten-W_2_9', 'Elgg-W2A', 'Embrach-W3', 'Neftenbach-WG2_45', 'Richterswil-W2_30', 'Testzone',
] as const;

export interface Ontologie {
  dateien: Array<{ name: string; turtle: string }>;
  /** die Gesetzesstellen für Urteil.rechtsgrundlage; wie ERLASS_DATEIEN der CLI */
  erlasse: string;
  /** geo3d der Messung */
  geo3d: string;
  /** Zonendateien, Schlüssel «Gemeinde|Zonencode» (rd:gemeinde und ivhb:zonenCode der Datei) */
  zonen: Readonly<Record<string, string>>;
}

let versprochen: Promise<Ontologie> | undefined;
let geladen: Ontologie | undefined;

async function holeText(pfad: string, hole: typeof fetch): Promise<string> {
  const url = `${ONTOLOGIE_BASIS}/${pfad}.ttl`;
  let antwort: Response;
  try {
    antwort = await hole(url);
  } catch (err) {
    throw new Error(`Ontologie nicht ladbar: ${url} (${err instanceof Error ? err.message : String(err)})`);
  }
  if (!antwort.ok) throw new Error(`Ontologie nicht ladbar: ${url} (HTTP ${antwort.status})`);
  return antwort.text();
}

/** Zonen der Version: zuerst zonen/index.jsonld der Basis ({"zonen":["Embrach-W3", …], so veröffentlicht), sonst (kein Index, lokal, Netzfehler,
 *  keine Liste) die feste Liste ZONEN_DATEIEN, ohne Meldung. Neue gehostete Zonen brauchen so keinen neuen Viewer-Build. */
async function zonenListe(hole: typeof fetch): Promise<readonly string[]> {
  try {
    const a = await hole(`${ONTOLOGIE_BASIS}/zonen/index.jsonld`);
    if (a.ok) {
      const liste = ((await a.json()) as { zonen?: unknown })?.zonen;
      if (Array.isArray(liste) && liste.length && liste.every((x) => typeof x === 'string')) return liste as string[];
    }
  } catch { /* Rückfall */ }
  return ZONEN_DATEIEN;
}

async function lade(hole: typeof fetch): Promise<Ontologie> {
  const zonenNamen = await zonenListe(hole);
  const [texte, geo3d, zonenTexte] = await Promise.all([
    Promise.all(ONTOLOGIE_DATEIEN.map(([, pfad]) => holeText(pfad, hole))),
    holeText('modul/geo3d', hole),
    Promise.all(zonenNamen.map((z) => holeText(`zonen/${z}`, hole))),
  ]);
  const dateien = ONTOLOGIE_DATEIEN.map(([name], i) => ({ name, turtle: texte[i] }));
  const text = (name: string) => dateien.find((d) => d.name === name)!.turtle;
  const zonen: Record<string, string> = {};
  zonenTexte.forEach((t, i) => {
    const g = /rd:gemeinde "([^"]+)"/.exec(t)?.[1], c = /ivhb:zonenCode "([^"]+)"/.exec(t)?.[1];
    if (!g || !c) throw new Error(`Zonendatei ${zonenNamen[i]}: Gemeinde oder Zonencode fehlt`);
    zonen[`${g}|${c}`] = t;
  });
  return { dateien, erlasse: ['ivhb.ttl', 'zuerich.ttl', 'gemeinden/gemeinden.ttl'].map(text).join('\n'), geo3d, zonen };
}

/** Lädt die Ontologie einmal je Fenster oder Worker; nach einem Fehler versucht der nächste Aufruf es neu. */
export function ladeOntologie(hole: typeof fetch = fetch): Promise<Ontologie> {
  versprochen ??= lade(hole).then((o) => (geladen = o), (err) => {
    versprochen = undefined;
    throw err;
  });
  return versprochen;
}

/** Die Zonendateien, wenn schon geladen (vorher leer); für die Anzeige. */
export function geladeneZonen(): Ontologie['zonen'] {
  // UI.33: dazu die lokal gespeicherten Zonen (gehostete gewinnen bei gleichem Schlüssel)
  return mitLokalen(geladen?.zonen ?? {}, ladeLokale()).zonen;
}

/** UI.33: gilt für diese Zone eine lokal gespeicherte Datei (keine gehostete)? */
export function zoneIstLokal(gemeinde: string | undefined, code: string | undefined): boolean {
  return istLokaleZone(gemeinde, code, geladen?.zonen ?? {}, ladeLokale());
}

/** Stösst das Laden an und zeichnet neu, wenn die Ontologie da ist. */
export function useOntologie(): boolean {
  const [da, setDa] = useState(!!geladen);
  useEffect(() => {
    if (!da) ladeOntologie().then(() => setDa(true), (err) => console.warn(err));
  }, [da]);
  return da;
}
