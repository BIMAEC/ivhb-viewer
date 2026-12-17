/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The parcel lines of the Atlas prompts (promptVorlagen.ts). ONT.2 (6.12.2026): the prompt builders of iteration 1
 * (buildTriplesPrompt, buildKlartextPruefPrompt, buildBaurechtPrompt) and their dialog are removed; the prompts are
 * files in experiments/prompts.
 */

/** Parcel identifiers known to the viewer (cadastre / georeference). Handed to
 *  the bot so an address its own address service cannot resolve can still be
 *  pinned down. */
export interface PromptParcelInfo {
  /** Parzellennummer, e.g. "3052" (without canton). */
  nummer?: string;
  /** EGRID, e.g. "CH367760408580". */
  egrid?: string;
  /** Swiss LV95 coordinates (EPSG:2056) of the building/parcel. */
  lv95?: { e: number; n: number };
  /** Political municipality, e.g. "Maur" — the Ort of an address may be an Ortsteil/Postort Atlas does not know (Ebmatingen, Glattbrugg). */
  gemeinde?: string;
  /** Zones of the land-use plan the parcel lies in (largest share first). */
  zonen?: Array<{ code: string; bezeichnung: string; anteilProzent: number }>;
}

/** Slivers below this share (a boundary running along the parcel edge) are not worth naming. */
const MIN_ZONE_SHARE_PERCENT = 1;

export function zonenSatz(alle: PromptParcelInfo['zonen']): string {
  const zonen = alle?.filter((z) => z.anteilProzent >= MIN_ZONE_SHARE_PERCENT);
  if (!zonen || zonen.length === 0) return '';
  const liste = zonen
    .map((z) => {
      const name = z.bezeichnung || z.code;
      const code = z.code && z.bezeichnung && !z.bezeichnung.includes(z.code) ? ` (${z.code})` : '';
      return `${name}${code} ${Math.round(z.anteilProzent)} %`;
    })
    .join(', ');
  const mehrere = zonen.length > 1 ? ' Die Parzelle liegt in mehreren Zonen: massgebend ist die Zone mit dem grössten Flächenanteil.' : '';
  return `\nZone laut kantonaler Nutzungsplanung (GIS-ZH): ${liste}.${mehrere} Verwende die Werte dieser Zone aus der BZO.`;
}

/**
 * How the parcel is named when there is no address (vacant lot, new building, address unknown): number,
 * municipality and EGRID. The number alone is ambiguous across municipalities; the EGRID and the
 * coordinates in the parcel line make it unique. Empty without any parcel information.
 */
export function parzellenBezeichnung(parcel: PromptParcelInfo | undefined): string {
  if (!parcel) return '';
  const teile: string[] = [];
  if (parcel.nummer) teile.push(`Parzelle Nr. ${parcel.nummer}`);
  if (parcel.gemeinde) teile.push(`Gemeinde ${parcel.gemeinde}`);
  if (parcel.egrid) teile.push(`EGRID ${parcel.egrid}`);
  if (teile.length === 0 && parcel.lv95) teile.push(`Parzelle bei LV95 E ${parcel.lv95.e.toFixed(0)} / N ${parcel.lv95.n.toFixed(0)}`);
  return teile.join(', ');
}

export function parcelLine(parcel: PromptParcelInfo | undefined, adresse: string, keineAdresse = false): string {
  if (!parcel) return '';
  const parts: string[] = [];
  if (parcel.nummer) parts.push(`Parzelle Nr. ${parcel.nummer}`);
  if (parcel.egrid) parts.push(`EGRID ${parcel.egrid}`);
  if (parcel.lv95) parts.push(`Koordinaten LV95 (EPSG:2056) E ${parcel.lv95.e.toFixed(1)} / N ${parcel.lv95.n.toFixed(1)}`);
  if (parts.length === 0 && !parcel.gemeinde && !(parcel.zonen && parcel.zonen.length > 0)) return '';
  const amtlich = parts.length > 0
    ? `
Amtliche Vermessung: ${parts.join(', ')}. ${keineAdresse ? 'Es gibt keine Adresse: bestimme die Parzelle allein anhand dieser Angaben (EGRID und Koordinaten sind eindeutig, die Parzellennummer gilt nur innerhalb der Gemeinde).' : 'Nutze sie zusätzlich zur Adresse, um die Parzelle eindeutig zu bestimmen.'}`
    : '';
  const gemeinde = !keineAdresse && parcel.gemeinde && !adresse.includes(parcel.gemeinde)
    ? `
Politische Gemeinde: ${parcel.gemeinde}. Der Ort in der Adresse ist ein Ortsteil bzw. Postort; suche die Adresse im Zweifel auch mit «${parcel.gemeinde}» als Ort.`
    : '';
  return `${amtlich}${gemeinde}${zonenSatz(parcel.zonen)}
`;
}

