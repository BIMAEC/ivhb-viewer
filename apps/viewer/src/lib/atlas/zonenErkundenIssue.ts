/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * ZV.16 (David 19.12.): «Für andere freigeben»: ein vorbereiteter Link auf ein neues GitHub-Issue. Er öffnet nur die Eingabemaske;
 * gesendet wird nichts, das Issue legt die Person selbst an. Keine Personendaten: nur Zone, Parzelle, Datum, Prompt-Version, Stand.
 */
// LK.1 (David 19.12.): Issues ins öffentliche Ontologie-Repo; IVHB-IFC-Checker ist nicht öffentlich.
export const ISSUE_BASIS = 'https://github.com/BIMAEC/ivhb/issues/new';

export interface IssueAngaben {
  gemeinde: string;
  zone: string;
  /** Bezeichnung der Parzelle des Validators (mit EGRID), falls bekannt */
  parzelle?: string;
  bestaetigt: number;
  punkte: number;
  /** Prompt-Version, z. B. B_SERIE */
  serie: string;
  /** Datum der Erstellung (JJJJ-MM-TT) */
  datum: string;
}

export function zonenIssueUrl(a: IssueAngaben): string {
  const title = `Neue Zone: ${a.gemeinde} ${a.zone}`;
  const body = [
    `Gemeinde: ${a.gemeinde}`,
    `Zone: ${a.zone}`,
    ...(a.parzelle ? [`Parzelle: ${a.parzelle}`] : []),
    `Datum: ${a.datum}`,
    `Prompt-Version: ${a.serie}`,
    `Bestätigte Punkte: ${a.bestaetigt} von ${a.punkte}`,
    '',
    'Bitte die Zonendatei (.ttl) und die Antworten (.json) an dieses Issue anhängen.',
    '',
    '- [ ] Quellen der BZO mit Artikel geprüft',
    '- [ ] «nicht geregelt» geprüft',
  ].join('\n');
  return `${ISSUE_BASIS}?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
}
