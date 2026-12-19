/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * ATL.7 (David 16.12.: «mit Links, damit die Bauteile im 3D markiert werden»): the viewer links the names it knows in an
 * Atlas answer itself (`[Name](#fokus:Name)`), whatever links Atlas wrote or did not write.
 */
export interface FokusZiel {
  /** Fassadenseite («1:seite:4») */ seite?: string; guids?: string[];
  /** ATL.11: je Seite die Bauteile; ein solches Wort wird nur verlinkt, wenn der Satz genau eine Seite nennt (oder `guids` eindeutig ist) */
  je?: Record<string, string[]>;
}

export const FOKUS = '#fokus:';

const GRENZE = '(?<![\\p{L}\\p{N}])';
// nach einem Namen darf kein Buchstabe, keine Ziffer und keine Dezimalstelle folgen («Westfassade 1,5 m» ist nicht «Westfassade 1»)
const ENDE = '(?![\\p{L}\\p{N}]|[.,]\\d)';
const esc = (n: string) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Wort und Seite eines Links `#fokus:…` → das Ziel (ATL.11: «Wort@Seite» wählt die Bauteile dieser Seite). */
export function zielVonLink(ziele: ReadonlyMap<string, FokusZiel>, rest: string): FokusZiel | undefined {
  const roh = decodeURIComponent(rest);
  const at = roh.lastIndexOf('@');
  const z = ziele.get(at > 0 ? roh.slice(0, at) : roh);
  if (!z || at <= 0 || !z.je) return z;
  const guids = z.je[roh.slice(at + 1)];
  return guids?.length ? { guids } : undefined;
}

export function verlinke(text: string, ziele: ReadonlyMap<string, FokusZiel>): string {
  if (ziele.size === 0) return text;
  const frei = text.replace(/\[([^\]]*)\]\(#fokus:[^)]*\)/g, '$1');
  const namen = [...ziele.keys()].sort((a, b) => b.length - a.length).map(esc).join('|');
  const re = new RegExp(`(\\[[^\\]]*\\]\\([^)]*\\)|\`[^\`]*\`)|${GRENZE}(${namen})${ENDE}`, 'gu');
  // Seiten, die ein Satz nennt: nur eindeutige Fassadennamen (ein Name ohne Nummer zählt nicht, wenn es mehrere gibt)
  const fassaden = [...ziele].filter(([, z]) => z.seite);
  const eindeutig = fassaden.filter(([k]) => !fassaden.some(([o]) => o !== k && o.replace(/ \d+$/, '') === k));
  const seitenRe = eindeutig.length ? new RegExp(`${GRENZE}(${eindeutig.map(([k]) => esc(k)).sort((a, b) => b.length - a.length).join('|')})${ENDE}`, 'gu') : undefined;
  return frei.split('\n').map((zeile) => {
    const seiten = new Set(seitenRe ? [...zeile.matchAll(seitenRe)].map((m) => ziele.get(m[1]!)!.seite!) : []);
    return zeile.replace(re, (alles, fertig: string | undefined, name: string | undefined) => {
      if (fertig || !name) return alles;
      const z = ziele.get(name)!;
      let marke = name;
      if (z.je) {
        if (seiten.size === 1) { const s = [...seiten][0]!; if (!z.je[s]?.length) return alles; marke = `${name}@${s}`; }
        else if (!z.guids?.length) return alles;   // besser kein Link als ein falscher
      }
      return `[${name}](${FOKUS}${encodeURIComponent(marke)})`;
    });
  }).join('\n');
}

const mitGross = (w: string) => [w, w[0]!.toUpperCase() + w.slice(1)];
const VORSPRUNG_WOERTER = [
  'vorspringender Gebäudeteil', 'vorspringenden Gebäudeteil', 'vorspringendes Gebäudeteil', 'vorspringende Gebäudeteile', 'vorspringenden Gebäudeteilen',
  'Vorsprung', 'Vorsprungs', 'Vorsprünge', 'Vorsprüngen', 'Balkon', 'Balkone', 'Balkons', 'Balkonen',
].flatMap(mitGross);
const FASSADE_WOERTER = ['Fassade', 'Fassadenabschnitt', 'Fassadenseite'];

/**
 * ATL.10/11: die Wörter, die Atlas für die vorspringenden Teile des Resultats braucht, auch wenn das Modell sie nicht so nennt:
 * «vorspringender Gebäudeteil», «Vorsprung», «Balkon», der Bauteilname («Bodenplatte») und dessen erstes Wort → die Bauteile der
 * Vorsprünge (abl:vorsprungElement) der Seite, die im Satz steht; ohne Seite im Satz nur, wenn es nur eine Seite gibt. «Fassade» →
 * die Fassade des Vorsprungs, wenn es nur eine gibt. Nur Zuordnung von Wörtern zu Kernwerten, nichts gerechnet. Namen, die das
 * Modell schon kennt, gehen vor (beim Zusammenführen).
 */
export function vorsprungZiele(
  vorsprung: Readonly<Record<string, readonly string[]>> | undefined, name?: (guid: string) => string | undefined,
): Map<string, FokusZiel> {
  const ziele = new Map<string, FokusZiel>();
  const jeSeite = Object.entries(vorsprung ?? {}).map(([s, g]) => [s, [...new Set(g)]] as const).filter(([, g]) => g.length > 0);
  if (jeSeite.length === 0) return ziele;
  const eine = jeSeite.length === 1;
  const ziel = (je: Record<string, string[]>): FokusZiel => {
    const seiten = Object.keys(je);
    return { je, ...(seiten.length === 1 ? { guids: je[seiten[0]!]! } : {}) };
  };
  for (const w of VORSPRUNG_WOERTER) ziele.set(w, { je: Object.fromEntries(jeSeite.map(([s, g]) => [s, [...g]])), ...(eine ? { guids: [...jeSeite[0]![1]] } : {}) });
  const jeName = new Map<string, Record<string, string[]>>();
  for (const [s, guids] of jeSeite) for (const g of guids) {
    const n = name?.(g)?.trim();
    if (!n || n.length < 4) continue;
    const erstes = /^\p{L}{5,}/u.exec(n)?.[0];
    for (const k of new Set([n, ...(erstes ? [erstes] : [])])) { const je = jeName.get(k) ?? {}; (je[s] ??= []).push(g); jeName.set(k, je); }
  }
  for (const [k, je] of jeName) if (!ziele.has(k)) ziele.set(k, ziel(je));
  if (eine) for (const w of FASSADE_WOERTER) ziele.set(w, { seite: jeSeite[0]![0] });
  return ziele;
}

/** Zusammenführen: was weiter vorn steht, gewinnt. */
export function zielMengen(...mengen: ReadonlyArray<ReadonlyMap<string, FokusZiel>>): Map<string, FokusZiel> {
  const m = new Map<string, FokusZiel>();
  for (const x of mengen) for (const [k, v] of x) if (!m.has(k)) m.set(k, v);
  return m;
}

/** Facades as sent («Westfassade 2»); the name without number means the first of them. */
export function fassadenZiele(fassaden: ReadonlyMap<string, string> | undefined): Map<string, FokusZiel> {
  const ziele = new Map<string, FokusZiel>();
  for (const [seite, name] of fassaden ?? []) {
    ziele.set(name, { seite });
    const ohne = name.replace(/ \d+$/, '');
    if (!ziele.has(ohne)) ziele.set(ohne, { seite });
  }
  return ziele;
}
