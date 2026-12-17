/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * UI.33: Zonendateien, die jemand im Viewer freigegeben («Neue Zone erkunden») oder hochgeladen hat, bleiben im Browser (localStorage) und
 * gelten sofort für die Prüfung, ohne Hosting. Sie sind nicht veröffentlicht und nicht kuratiert. Eine gehostete Zone mit demselben
 * Schlüssel (Gemeinde und Zonencode, wie zonenSchluessel des Kerns) gewinnt; die lokale bleibt gespeichert und wird als verdeckt gemeldet.
 */
import * as kern from '@pruefung/baurecht';

export const LOKALE_ZONEN_KEY = 'baurecht.lokaleZonen';
/** So steht es im Prüfkopf bei einer lokalen Zone. */
export const LOKALE_ZONE_TEXT = 'Zonendatei lokal (nicht veröffentlicht, durchgesehen von dir)';

export interface LokaleZone { gemeinde: string; code: string; text: string; gespeichert: string }
type Speicher = Pick<Storage, 'getItem' | 'setItem'>;

const standard = (): Speicher | undefined => (typeof localStorage === 'undefined' ? undefined : localStorage);
const gleich = (a: { gemeinde: string; code: string }, b: { gemeinde: string; code: string }) =>
  kern.zonenSchluessel(a.gemeinde, a.code) === kern.zonenSchluessel(b.gemeinde, b.code);

export function ladeLokale(s: Speicher | undefined = standard()): LokaleZone[] {
  try {
    const x = JSON.parse(s?.getItem(LOKALE_ZONEN_KEY) ?? '[]') as unknown;
    return Array.isArray(x) ? x.filter((z): z is LokaleZone => !!z && typeof z.gemeinde === 'string' && typeof z.code === 'string' && typeof z.text === 'string') : [];
  } catch { return []; }
}

/** Gemeinde und Zonencode, die in der Datei selbst stehen (rd:gemeinde, ivhb:zonenCode). */
export const zoneDerDatei = (text: string): { gemeinde?: string; code?: string } =>
  ({ gemeinde: /rd:gemeinde\s+"([^"]*)"/.exec(text)?.[1], code: /ivhb:zonenCode\s+"([^"]*)"/.exec(text)?.[1] });

/**
 * Prüft die Datei (wie cli/zone-pruefen.mjs, `pruefung`) und speichert sie unter Gemeinde und Zonencode; eine gleiche lokale Zone wird ersetzt.
 * Wirft mit klarem Grund, wenn Gemeinde oder Zonencode fehlen oder die Prüfung Fehler meldet.
 */
export function speichereLokal(text: string, pruefung: (t: string) => kern.ZonenBericht, s: Speicher | undefined = standard(), datum = new Date().toISOString()): LokaleZone {
  if (!s) throw new Error('Der Browser kann hier nichts speichern.');
  const { gemeinde, code } = zoneDerDatei(text);
  if (!gemeinde || !code) throw new Error('Die Datei nennt keine Gemeinde (rd:gemeinde) oder keinen Zonencode (ivhb:zonenCode): keine Zonendatei.');
  const b = pruefung(text);
  if (b.fehler.length) throw new Error(`Zonendatei mit ${b.fehler.length} Fehlern, nicht gespeichert: ${b.fehler.slice(0, 3).map((m) => `${m.knoten}: ${m.text}`).join('; ')}`);
  const neu: LokaleZone = { gemeinde, code, text, gespeichert: datum };
  s.setItem(LOKALE_ZONEN_KEY, JSON.stringify([...ladeLokale(s).filter((z) => !gleich(z, neu)), neu]));
  return neu;
}

export function entferneLokal(gemeinde: string, code: string, s: Speicher | undefined = standard()): void {
  s?.setItem(LOKALE_ZONEN_KEY, JSON.stringify(ladeLokale(s).filter((z) => !gleich(z, { gemeinde, code }))));
}

/** Gehostete Zonen (Schlüssel «Gemeinde|Zonencode») plus die lokalen; bei gleichem Schlüssel gewinnt die gehostete, die lokale steht in `verdeckt`. */
export function mitLokalen(gehostet: Readonly<Record<string, string>>, lokale: readonly LokaleZone[]): { zonen: Record<string, string>; verdeckt: LokaleZone[] } {
  const zonen: Record<string, string> = { ...gehostet };
  const verdeckt: LokaleZone[] = [];
  const hosts = Object.keys(gehostet).map((k) => { const [gemeinde, code] = k.split('|'); return { gemeinde, code }; });
  for (const z of lokale) {
    if (hosts.some((h) => gleich(h, z))) verdeckt.push(z);
    else zonen[`${z.gemeinde}|${z.code}`] = z.text;
  }
  return { zonen, verdeckt };
}

/** Gilt für diese Zone eine lokale Datei (und keine gehostete)? */
export function istLokaleZone(gemeinde: string | undefined, code: string | undefined, gehostet: Readonly<Record<string, string>>, lokale: readonly LokaleZone[]): boolean {
  if (!gemeinde || !code) return false;
  const z = { gemeinde, code };
  return lokale.some((l) => gleich(l, z)) && !Object.keys(gehostet).some((k) => { const [g, c] = k.split('|'); return gleich({ gemeinde: g, code: c }, z); });
}
