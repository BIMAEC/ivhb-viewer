/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * ZV.9 (David 19.12.): «Atlas fragen» in jeder Zeile des Zonen-Validators. Bereitet die Frage und die Parzelle für den bestehenden
 * Atlas-Chat vor; gesendet wird nichts, die Frage lässt sich im Chat noch ändern.
 * ZV.15: die Frage geht auf die Zeile ein (Name, Bedeutung, was Atlas in den Läufen sagte); die Parzelle ist die des Validators.
 */
import { bezeichnung, type Zeile } from './zonenErkunden';
import type { NeueZone } from './zonenErkundenZone';

/** Der EGRID steht in der Bezeichnung der Parzelle: «Parzelle 123 (CH…), Elgg · Zone W2A». */
export const egridAusParzelle = (parzelle: string): string => /\b(CH[0-9A-Z]{10,})\b/.exec(parzelle)?.[1] ?? '';

export interface FrageZusatz {
  /** Text von «Gemeint:» */
  gemeint?: string;
  /** Definition aus der Ontologie */
  definition?: string;
  /** was Atlas in den Läufen sagte, z. B. «nicht geregelt, ohne Zitat» */
  bisher?: string;
}

/** Frage und Parzelle für den Atlas-Chat; die Frage ist vorbereitet, aber nicht gesendet. */
export function atlasFrageZurZeile(
  zone: Pick<NeueZone, 'gemeinde' | 'code' | 'parzelle'>,
  z: Pick<Zeile, 'frage' | 'punkt'>,
  zusatz: FrageZusatz = {},
): { frage: string; parzelle: string } {
  const teile = [
    `Wo regelt die BZO ${zone.gemeinde} «${bezeichnung(z)}» für die Zone ${zone.code}?`,
    zusatz.gemeint && `Gemeint ist: ${zusatz.gemeint.replace(/\.$/, '')}.`,
    zusatz.definition && `Laut IVHB: ${zusatz.definition.replace(/\.$/, '')}.`,
    zusatz.bisher && `In meinen Läufen sagte Atlas: ${zusatz.bisher}.`,
    'Bitte Artikel, Absatz und wörtliches Zitat; steht der Wert in einer Tabelle, zitiere sie mit Kopfzeile; regelt die BZO es nicht, sag das.',
  ];
  // Parzelle des Validators: der EGRID, sonst die Bezeichnung der Parzelle
  return { frage: teile.filter(Boolean).join(' '), parzelle: egridAusParzelle(zone.parzelle) || zone.parzelle };
}

/**
 * Was der Chat-Store bekommt: die Zone des Validators gilt, auch wenn ein Modell geladen ist oder im Chat schon eine andere Parzelle steht.
 * Atlas gehört die Sitzung zu einer Parzelle (und sie wird nur mit der ersten Frage mitgeschickt): bei einer anderen Parzelle beginnt eine neue.
 */
export function chatZustandFuerFrage(
  f: { frage: string; parzelle: string },
  aktuell: { parzelle: string; verlauf: readonly unknown[]; laeuft: boolean },
  neueId: () => string,
): Record<string, unknown> {
  const neu = f.parzelle !== aktuell.parzelle && aktuell.verlauf.length > 0 && !aktuell.laeuft;
  return {
    frage: f.frage, parzelle: f.parzelle, vonHand: true, hinweis: null,
    ...(neu ? { verlauf: [], sessionId: neueId(), fehler: null, wiederholen: null, rueckfragen: [], status: null } : {}),
  };
}
