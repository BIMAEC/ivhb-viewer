/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Externe Daten live, aber nachvollziehbar: Protokoll der Abrufe des Live-Kontexts.
 * Je Antwort Quelle (IRI im Quellenregister ontologie/extern/QUELLEN.ttl), Adresse unverändert, Zeit, HTTP-Status, Bytes und
 * SHA-256 des Antworttexts. Kacheln von swissALTI3D liest geotiff stückweise (Range); für sie steht statt des Hashs die Prüfsumme
 * aus dem STAC-Item (file:checksum, Multihash), sofern geliefert. Browser und Node (crypto.subtle).
 */

/** Quellen im Register (q: = https://w3id.org/ivhb/quelle/) */
export const QUELLE = 'https://w3id.org/ivhb/quelle/';

export interface Abruf {
  /** IRI des Datensatzes in QUELLEN.ttl */
  quelle: string;
  /** Adresse, wie abgefragt */
  url: string;
  /** Zeitpunkt der Anfrage (ISO 8601, UTC) */
  zeit: string;
  /** HTTP-Status; 0 ohne Antwort; fehlt bei Kacheln (Range-Abrufe durch geotiff, nicht einzeln gesehen) */
  status?: number;
  bytes?: number;
  /** SHA-256 (hex) des Antworttexts */
  sha256?: string;
  /** Kachel: file:checksum aus dem STAC-Item */
  pruefsumme?: string;
  fehler?: string;
}

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');

/** SHA-256 (hex) eines Texts oder Puffers. */
export async function sha256(daten: string | ArrayBuffer): Promise<string> {
  const buf = typeof daten === 'string' ? new TextEncoder().encode(daten) : new Uint8Array(daten);
  return hex(await globalThis.crypto.subtle.digest('SHA-256', buf));
}

/** fetch, das jede Antwort in `abrufe` einträgt (Text gelesen, gehasht, als neue Response weitergegeben). */
export function protokollFetch(abrufe: Abruf[], quelle: string, basis: typeof fetch = (i, o) => fetch(i, o)): typeof fetch {
  return async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const zeit = new Date().toISOString();
    let r: Response;
    try { r = await basis(input, init); } catch (e) { abrufe.push({ quelle, url, zeit, status: 0, fehler: String(e) }); throw e; }
    const buf = await r.arrayBuffer();
    abrufe.push({ quelle, url, zeit, status: r.status, bytes: buf.byteLength, sha256: await sha256(buf) });
    return new Response(buf, { status: r.status, statusText: r.statusText, headers: r.headers });
  };
}

/** Datenstand eines Objekts als xsd:date (AV «bearbeitungsdatum» TT.MM.JJJJ, Abstandslinien «publiziertab» ISO); sonst undefined. */
export function datumIso(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const ch = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(v.trim());
  if (ch) return `${ch[3]}-${ch[2].padStart(2, '0')}-${ch[1].padStart(2, '0')}`;
  const iso = /^(\d{4}-\d{2}-\d{2})(T|$)/.exec(v.trim());
  return iso ? iso[1] : undefined;
}
