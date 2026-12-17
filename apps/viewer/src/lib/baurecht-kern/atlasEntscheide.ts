/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * ATL.6 (David 16.12.: «möglichst viel an den Atlas mitliefern, alle Entscheide und warum»): die Einstufungen, Gründe, Zonenwerte
 * und Messweisen aus dem Regelgraphen als kurze Zeilen für «Atlas fragen». Nur weitergereicht (Werte auf 2 Stellen, Texte des
 * Kerns): nichts gemessen, nichts gewählt. Die wichtigsten Zeilen zuerst, denn «Atlas fragen» kürzt von hinten.
 */
import type { KernDarstellung } from './darstellung';

interface Q { subject: { value: string }; predicate: { value: string }; object: { value: string } }

const IVHB = 'https://w3id.org/ivhb#';
const ABL = 'https://w3id.org/ivhb/ableitung#';
const PUNKT = 'https://w3id.org/ivhb/regeldatei#punkt';
const RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';
const LABEL = 'http://www.w3.org/2000/01/rdf-schema#label';
const SEITE = /^urn:baukoerper:(\d+):seite:(\d+)$/;

const zahl = (v: string | number) => String(Math.round(Number(v) * 100) / 100).replace('.', ',');

const RICHTUNG = ['Nord', 'Nordost', 'Ost', 'Südost', 'Süd', 'Südwest', 'West', 'Nordwest'];

/** «Südwestfassade» je Seite («1:seite:4») aus dem Azimut des Kerns; gleiche Richtung mehrfach: nummeriert. Ohne Azimut kein Name. */
export function fassadenNamen(seiten: ReadonlyArray<{ fokus: string; azimut?: number }>): Map<string, string> {
  const mehrere = new Set(seiten.map((s) => s.fokus.split(':')[0])).size > 1;
  const roh = [...seiten].sort((a, b) => a.fokus.localeCompare(b.fokus, undefined, { numeric: true })).flatMap((s) => (s.azimut === undefined ? [] : [{
    fokus: s.fokus, name: `${RICHTUNG[((Math.round(s.azimut / 45) % 8) + 8) % 8]}fassade${mehrere ? ` Baukörper ${s.fokus.split(':')[0]}` : ''}`,
  }]));
  return new Map(roh.map((s, i) => [s.fokus, roh.filter((x) => x.name === s.name).length > 1 ? `${s.name} ${roh.slice(0, i + 1).filter((x) => x.name === s.name).length}` : s.name]));
}

export function entscheideZeilen(quads: readonly Q[], d: Pick<KernDarstellung, 'geschosse' | 'vorsprungBegruendung' | 'grundstueckM2'>): string[] {
  const werte = new Map<string, Map<string, string[]>>();
  for (const q of quads) {
    let m = werte.get(q.subject.value);
    if (!m) werte.set(q.subject.value, (m = new Map()));
    const l = m.get(q.predicate.value);
    if (l) l.push(q.object.value);
    else m.set(q.predicate.value, [q.object.value]);
  }
  const eins = (s: string, p: string) => werte.get(s)?.get(p)?.[0];
  const alle = [...werte.keys()];
  const namen = fassadenNamen(alle.flatMap((s) => {
    const m = SEITE.exec(s), a = eins(s, IVHB + 'azimut');
    return m ? [{ fokus: `${m[1]}:seite:${m[2]}`, ...(a !== undefined ? { azimut: Number(a) } : {}) }] : [];
  }));
  const seite = (s: string) => { const m = SEITE.exec(s); return m ? (namen.get(`${m[1]}:seite:${m[2]}`) ?? `Seite ${m[2]}`) : undefined; };
  const seiten = alle.filter((s) => SEITE.test(s)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const aus: string[] = [];

  for (const g of d.geschosse) {
    const teile = [
      g.flaecheM2 !== undefined && `Geschossfläche ${zahl(g.flaecheM2)} m²${g.angerechnetM2 !== undefined ? `, angerechnet ${zahl(g.angerechnetM2)} m²` : ''}`,
      g.ugMittelM !== undefined && `Boden darüber im Mittel ${zahl(g.ugMittelM)} m über Terrain`,
      g.grund, g.anzeige, g.normalgeschoss,
    ].filter(Boolean);
    if (g.art || teile.length) aus.push(`Geschoss ${g.name ?? g.guid}: ${[g.art, ...teile].filter(Boolean).join('; ')}`);
  }

  for (const s of alle.filter((x) => (werte.get(x)?.get(RDF_TYPE) ?? []).includes('https://w3id.org/bot#Building'))) {
    const n = (p: string, t: string) => (eins(s, IVHB + p) !== undefined ? `${t} ${zahl(eins(s, IVHB + p)!)}` : undefined);
    const art = (werte.get(s)?.get(RDF_TYPE) ?? []).filter((t) => t.startsWith(IVHB)).map((t) => t.slice(IVHB.length));
    if (eins(s, IVHB + 'istKleinbaute') === 'true') art.push('Kleinbaute');
    aus.push(`Gebäude ${eins(s, LABEL) ?? ''}: ${[art.join(', ') || undefined, n('vollgeschossZahl', 'Vollgeschosse'), n('untergeschossZahl', 'Untergeschosse'),
      n('dachgeschossZahl', 'Dachgeschosse'), n('attikageschossZahl', 'Attikageschosse'), n('gebaeudeLaenge', 'Länge m'), n('gebaeudeBreite', 'Breite m'),
      n('gesamtHoehe', 'Gesamthöhe m'), n('grundflaeche', 'Grundfläche m²')].filter(Boolean).join(', ')}`);
  }

  for (const s of seiten) {
    const v = eins(s, ABL + 'vorsprung'), b = eins(s, ABL + 'vorsprungBreite');
    if (v !== undefined && Number(v) > 0) aus.push(`${seite(s)}: vorspringender Teil ${zahl(v)} m tief${b !== undefined && Number(b) > 0 ? `, ${zahl(b)} m breit` : ''}`);
  }
  for (const t of d.vorsprungBegruendung ?? []) aus.push(`Vorsprung: ${t}`);

  for (const s of seiten) {
    const a = eins(s, IVHB + 'baulinienAbstand');
    if (eins(s, IVHB + 'baulinieVorSeite') === 'true') aus.push(`${seite(s)}: es gilt die Baulinie${a !== undefined ? ` (Abstand zur Baulinie ${zahl(a)} m)` : ''}`);
  }
  const strasse = seiten.filter((s) => eins(s, IVHB + 'grenzeAnStrasse') === 'true').map((s) => seite(s));
  if (strasse.length) aus.push(`Grenze an der Strasse vor: ${strasse.join(', ')}`);

  // Gründe, warum an einer Stelle kein Urteil steht (ivhb:grundText), je Text einmal mit allen Stellen
  const gruende = new Map<string, Set<string>>();
  for (const s of alle) {
    const t = eins(s, IVHB + 'grundText');
    if (!t) continue;
    const fokus = eins(s, IVHB + 'grundFokus'), mass = eins(s, IVHB + 'grundMass')?.replace(IVHB, '');
    const stelle = [mass, fokus && seite(fokus)].filter(Boolean).join(' ');
    (gruende.get(t) ?? gruende.set(t, new Set()).get(t)!).add(stelle);
  }
  for (const [t, orte] of gruende) aus.push(`Kein Urteil (${[...orte].filter(Boolean).join(', ')}): ${t}`);

  // Kontext: Zone, Fläche, Werte der Zone je Fundstelle
  const zonen = new Set(alle.flatMap((s) => werte.get(s)?.get(IVHB + 'massgebendeZone') ?? []));
  for (const z of zonen) {
    aus.push(`Zone: ${z.split('#').at(-1)!.replace(/^Zone_/, '').replace(/_/g, ' ')}${d.grundstueckM2 !== undefined ? `; anrechenbare Grundstücksfläche ${zahl(d.grundstueckM2)} m²` : ''}`);
  }
  const jeStelle = new Map<string, string[]>();
  for (const s of alle) {
    if (!zonen.has(eins(s, IVHB + 'inZone') ?? '')) continue;
    const punkte = werte.get(s)?.get(PUNKT);
    const wert = ['wert', 'schwelle', 'anteil', 'hoechstwert'].map((k) => (eins(s, IVHB + k) !== undefined ? `${k === 'wert' ? '' : `${k} `}${zahl(eins(s, IVHB + k)!)}` : undefined)).filter(Boolean).join(', ');
    const stelle = eins(s, IVHB + 'fundstelle');
    if (!punkte || !wert || !stelle) continue;
    (jeStelle.get(stelle) ?? jeStelle.set(stelle, []).get(stelle)!).push(`${punkte[0]} ${wert}`);
  }
  for (const [stelle, l] of [...jeStelle].sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))) aus.push(`Zonenwerte ${stelle}: ${l.join('; ')}`);

  // Messweise der geprüften Masse (ivhb:herleitungsart, ivhb:messrichtung)
  const masse = new Set(alle.flatMap((s) => werte.get(s)?.get(IVHB + 'fuerMass') ?? []).filter((m) => m.startsWith(IVHB)));
  const arten = new Map<string, string[]>();
  for (const m of masse) {
    if (!alle.some((s) => (werte.get(s)?.get(RDF_TYPE) ?? []).includes(IVHB + 'Pruefung') && eins(s, IVHB + 'fuerMass') === m)) continue;
    const art = [eins(m, IVHB + 'herleitungsart'), eins(m, IVHB + 'messrichtung')].filter(Boolean).join(', ');
    if (art) (arten.get(art) ?? arten.set(art, []).get(art)!).push(m.slice(IVHB.length));
  }
  for (const [art, l] of arten) aus.push(`Messweise ${art}: ${l.sort().join(', ')}`);
  return aus;
}
