/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * UI.31: die zwei Vergleichsspalten von «Neue Zone erkunden», gelesen aus dem Text der schon geladenen Ontologie (Turtle, ohne zu messen):
 *   - Kanton (PBG/ABV): ein kantonaler Wert oder eine kantonale Vorlage zu diesem Punkt, mit Stelle;
 *   - IVHB: Begriff und Messweise des Punkts (Bezeichnung aus ivhb.ttl).
 * Ein Treffer ist ein Hinweis zum Vergleichen, kein Urteil; wo nichts steht, steht nichts («–»).
 */

export interface Vergleich {
  /** kantonaler Wert oder Vorlage, mit Stelle; undefined, wo die Ontologie nichts kennt */
  kanton?: string;
  /** Bezeichnung des Begriffs (Mass) laut IVHB */
  begriff?: string;
  messweise?: string;
  /** Stelle im IVHB-Anhang 1, wo die Ontologie sie nennt */
  ivhbStelle?: string;
  /** ZV.13: Definition des Begriffs (skos:definition), bei Zählgrössen die der gezählten Klassen; nur gelesen */
  definition?: string;
}

const bloecke = (t: string): string[] => t.replace(/\r\n/g, '\n').split(/\n\s*\n/);
const kurz = (id: string | undefined) => (id ?? '').replace(/^ivhb:/, '');
const wert = (b: string, p: string) => new RegExp(`${p}\\s+("(?:[^"\\\\]|\\\\.)*"(?:@\\w+)?|[^\\s;]+)`).exec(b)?.[1]?.replace(/^"|"(@\w+)?$/g, '');
const definition = (b: string) => (/skos:definition\s+"""([\s\S]*?)"""/.exec(b)?.[1] ?? /skos:definition\s+"([^"]*)"/.exec(b)?.[1])?.replace(/\s*\(ivhb:[^)]*\)/g, "").trim();
const label = (b: string) => /rdfs:label\s+"([^"]*)"@de/.exec(b)?.[1];

/** `texte`: ivhb.ttl und zuerich.ttl (Reihenfolge gleich). */
export function vergleichsquellen(texte: readonly string[]): (e: { mass?: string; messweise?: string; vorlage?: string; art?: string }) => Vergleich {
  const alle = texte.flatMap(bloecke);
  const stehtAn = (b: string, id: string) => new RegExp(`(^|\\n)${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s`).test(b);
  const kantonal = (b: string) => /ivhb:festgelegtIn\s+ivhb:KantonalesRecht/.test(b);
  return (e) => {
    const aus: Vergleich = {};
    const begriff = e.mass ? alle.find((b) => stehtAn(b, e.mass!) && label(b)) ?? alle.find((b) => stehtAn(b, e.mass!)) : undefined;
    const mess = e.messweise ? alle.find((b) => stehtAn(b, e.messweise!) && label(b)) ?? alle.find((b) => stehtAn(b, e.messweise!)) : undefined;
    if (begriff) aus.begriff = label(begriff) ?? kurz(e.mass);
    else if (e.mass) aus.begriff = kurz(e.mass);
    if (begriff) {
      const ziele = /ivhb:zaehlt\s+([^;.]+)/.exec(begriff)?.[1]?.split(',').map((x) => x.trim()).filter(Boolean) ?? [];
      const d = definition(begriff) ?? ziele.map((id) => { const b = alle.find((x) => stehtAn(x, id) && definition(x)); return b ? definition(b) : undefined; }).filter(Boolean).join(' ');
      if (d) aus.definition = d;
    }
    if (mess) aus.messweise = label(mess) ?? kurz(e.messweise);
    else if (e.messweise) aus.messweise = kurz(e.messweise);
    const stelle = (begriff && wert(begriff, 'dct:source')) || (mess && wert(mess, 'dct:source')) || undefined;
    if (stelle) aus.ivhbStelle = stelle;
    const kanton: string[] = [];
    // Messparameter des Kantons zur selben Messweise; ZV.15: nur Rechtswerte, nicht die eigenen Festlegungen (Toleranzen der Messung)
    if (e.art === 'Messparameter' && e.messweise) {
      for (const b of alle) {
        if (!/a ivhb:Messparameter/.test(b) || !kantonal(b) || /Eigene Festlegung/.test(b) || !new RegExp(`ivhb:fuerMessweise\\s+${e.messweise.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(b)) continue;
        const w = wert(b, 'ivhb:wert');
        if (w !== undefined) kanton.push(`${w}${label(b) ? ` (${label(b)})` : ''}${wert(b, 'ivhb:fundstelle') ? `, ${wert(b, 'ivhb:fundstelle')}` : ''}`);
      }
    }
    // Zürcher Mass zum Begriff (min/max, Wert, Einheit, Stelle)
    if (e.mass) {
      for (const b of alle) {
        if (!/a ivhb:ZuercherMass/.test(b) || kurz(wert(b, 'ivhb:massBegriff')).toLowerCase() !== kurz(e.mass).toLowerCase()) continue;
        kanton.push(`${wert(b, 'ivhb:massArt') ?? ''} ${wert(b, 'ivhb:massWert') ?? ''} ${wert(b, 'ivhb:massEinheit') ?? ''}${wert(b, 'dct:source') ? `, ${wert(b, 'dct:source')}` : ''}`.replace(/\s+/g, ' ').trim());
      }
    }
    // kantonale Vorlage (z. B. «kleiner Grundabstand» nach PBG)
    if (e.vorlage) {
      const v = alle.find((b) => stehtAn(b, e.vorlage!) && /a ivhb:Vorlage/.test(b));
      if (v) kanton.push(`Vorlage «${label(v) ?? kurz(e.vorlage)}»${wert(v, 'dct:source') ? `, ${wert(v, 'dct:source')}` : ''}`);
    }
    if (kanton.length) aus.kanton = kanton.join('; ');
    return aus;
  };
}
