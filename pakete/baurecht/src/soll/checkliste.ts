/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Atlas-Abfrage nach der Checkliste (pakete/baurecht/daten/checkliste.json, drei Teile je Parzelle) für neue Zonen, an EINER Stelle
 * für den Viewer («Prüfen B») und die Tests:
 *   - leseCheckAntwort, normalisiereWert   die Antwort von Atlas lesen
 *   - zoneTtl                              Antworten → Zonendatei in der Form des Skills zonenwert (AP.2): Werte, entfaellt, rd:nichtGeregelt,
 *                                          rd:nichtValidiert, Zitat als rdfs:comment, Prüfstand «entwurf». Rechtsgrundlage und Wortlaut
 *                                          (erlasse.ttl) bleiben Handarbeit nach zonenwert.
 *   - rendernPlatzhalter                   Vorlagen mit {ADRESSE}, {PARZELLENZEILEN}, {NACHFRAGE} füllen
 *   - zonendateiAusTeilen                  Teile einer Zone und Wiederholung zu einer Zonendatei (Zuteilung checkliste-teile.json)
 * Ohne Dateien und ohne Netz: Checkliste, Testfelder und Antworten gibt der Aufrufer hinein.
 */

// ------------------------------------------------------------------------------------------------ Antwort lesen

export interface CheckPunkt { punkt: string; ergebnis: string; wert?: unknown; einheit?: unknown; fundstelle?: string | null; zitat?: unknown; [k: string]: unknown }
export interface CheckAntwort { punkte: CheckPunkt[]; gelesen?: unknown[]; fehler?: unknown; [k: string]: unknown }

/** Antwort-Text (auch mit Codezaun oder Text davor/danach) → Objekt mit `punkte` (Liste) oder `null`. */
export function leseCheckAntwort(antwort: unknown): CheckAntwort | null {
  if (antwort && typeof antwort === 'object') return Array.isArray((antwort as CheckAntwort).punkte) ? antwort as CheckAntwort : null;
  const t = String(antwort ?? '');
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try {
    const o = JSON.parse(t.slice(a, b + 1));
    return o && Array.isArray(o.punkte) ? o : null;
  } catch {
    return null;
  }
}

/** Wert eines Eintrags in eine vergleichbare Form: Zahl (auch «7,5», «7.50 m»), Wortmenge (sortiert, klein) oder Text. */
export function normalisiereWert(w: unknown): string | null {
  if (w === null || w === undefined || w === '') return null;
  if (typeof w === 'number') return Number.isFinite(w) ? `z:${Math.round(w * 1e6) / 1e6}` : null;
  if (Array.isArray(w)) return `m:${[...new Set(w.map((x) => String(x).trim().toLowerCase()).filter(Boolean))].sort().join(',')}`;
  const s = String(w).trim().toLowerCase();
  const zahl = s.match(/^-?\d+(?:[.,]\d+)?/);
  if (zahl && /^-?\d+(?:[.,]\d+)?\s*(?:m|m2|m²|m3|m³\/m²|%|anteil|zahl)?$/.test(s)) return `z:${Math.round(Number(zahl[0].replace(',', '.')) * 1e6) / 1e6}`;
  return `m:${[...new Set(s.split(/[,;]+|\s+und\s+/).map((x) => x.trim()).filter(Boolean))].sort().join(',')}`;
}

// ------------------------------------------------------------------------------------------------ Umwandler (Antwort → Zonendatei)

/** Ein Punkt der Checkliste (pakete/baurecht/daten/checkliste.json, elemente). */
export interface ChecklistenElement {
  id: string; thema?: string; art?: string; typ?: string; feld?: string; vorlage?: string; mass?: string; operator?: string; messweise?: string;
  nurBedingung?: boolean;
  /** Ja/Nein- oder Wahl-Punkt, der den Knoten ändert, wenn seine Antwort `wenn` ist: mit `art` eine ivhb:auswahl (art, mass, schwelle),
   *  mit `setze` eine andere Vorlage oder ein anderes Mass (z. B. Dachaufbauten bei Attika = Flachdach-Aufbauten). */
  bedingung_aus?: { punkt: string; wenn: string; art?: string; mass?: string; schwelle?: number | string; setze?: { vorlage?: string; mass?: string } };
  [k: string]: unknown;
}
/** Eine Zelle: Punkt und die (eine) Antwort, wie die Mehrheit einer Serie. */
export interface Zelle { punkt: string; mehrheit: { ergebnis: string; wert: unknown; wertRoh?: unknown; fundstelle?: string | null; zitat?: unknown } | null }

const q = (s: unknown) => `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\u0000-\u001f\u007f]+/g, ' ')}"`;
const dez = (x: unknown) => `"${Number(x)}"^^xsd:decimal`;
/** Teil eines Dateinamens bzw. einer IRI: ohne Akzente, sonst nur Buchstaben und Ziffern. */
export const nameTeil = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '_');
/** Zuschlag-Knoten je Vorlage (mehrere Punkte, ein Knoten), sonst ein Knoten je Punkt. */
const knotenName = (e: ChecklistenElement) => (e.art === 'Zuschlag' && e.vorlage ? e.vorlage.replace('ivhb:ZH_', '').replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase() : e.id);

/** Vermerk am Zonenknoten: das Soll kommt aus der Atlas-Antwort (die Regel Einstufen_KernzoneUnbekannt liest ihn, wie bei atlas.ts). */
export const ATLAS_QUELLE = 'Baurechtsbot (Atlas)';

/**
 * Zellen (eine Antwort je Punkt) → Zonendatei in der Form des Skills zonenwert:
 *   - «wert»                        Knoten je Punkt (Zuschläge: ein Knoten je Vorlage), Zitat als rdfs:comment, Fundstelle, rd:pruefstand «entwurf»;
 *   - «ausdruecklich_nicht_begrenzt» derselbe Knoten mit ivhb:entfaellt true und der Fundstelle (Messparameter: rd:nichtValidiert);
 *   - «nicht_geregelt»              rd:nichtGeregelt [ rd:punkt ; rd:quelle ] am Zonenknoten;
 *   - «unklar» (und jedes andere Wort, ein unlesbarer Wert) rd:nichtValidiert [ rd:punkt ] am Zonenknoten.
 * Ja/Nein-Punkte (nurBedingung) geben keinen eigenen Eintrag. Rechtsgrundlage und Wortlaut in erlasse.ttl schreibt zoneTtl nicht (Handarbeit).
 */
export function zoneTtl({ gemeinde, zone, testfall_id }: { gemeinde: string; zone: string; testfall_id?: string }, zellen: readonly Zelle[], elemente: readonly ChecklistenElement[]): { text: string; knoten: number } {
  const zid = `rd:Zone_${nameTeil(gemeinde)}_${nameTeil(zone)}`;
  const el = Object.fromEntries(elemente.map((e) => [e.id, e]));
  const knoten = new Map<string, { e: ChecklistenElement; felder: string[]; punkte: string[]; entfaellt: string[]; fundstellen: Set<string>; zitate: Set<string> }>();
  const nichtGeregelt: string[] = [], nichtValidiert: string[] = [];
  const knotenVon = (e: ChecklistenElement) => {
    const k = knotenName(e);
    if (!knoten.has(k)) knoten.set(k, { e, felder: [], punkte: [], entfaellt: [], fundstellen: new Set(), zitate: new Set() });
    return knoten.get(k)!;
  };
  const vermerke = (n: ReturnType<typeof knotenVon>, m: NonNullable<Zelle['mehrheit']>) => {
    if (m.fundstelle) n.fundstellen.add(m.fundstelle);
    if (typeof m.zitat === 'string' && m.zitat.trim()) n.zitate.add(m.zitat.trim());
  };
  for (const z of zellen) {
    const e = el[z.punkt];
    const m = z.mehrheit;
    if (!e || !m || e.nurBedingung) continue;
    if (m.ergebnis === 'nicht_geregelt') { nichtGeregelt.push(z.punkt); continue; }
    if (m.ergebnis === 'ausdruecklich_nicht_begrenzt' && e.art !== 'Messparameter') { const n = knotenVon(e); n.entfaellt.push(z.punkt); vermerke(n, m); continue; }
    if (m.ergebnis !== 'wert') { nichtValidiert.push(z.punkt); continue; }
    // Messparameter wie in kontext2.zonen: ivhb:parameter (Wörter) bzw. ivhb:wert (Zahl)
    if (e.art === 'Messparameter' && e.typ !== 'zahl') {
      const w = (Array.isArray(m.wertRoh) ? m.wertRoh : [m.wertRoh ?? String(m.wert).replace(/^.*m:/, '')]).map(String).filter(Boolean);
      if (!w.length) { nichtValidiert.push(z.punkt); continue; }
      const n = knotenVon(e);
      n.felder.push(`ivhb:parameter ${w.map(q).join(' , ')}`);
      n.punkte.push(z.punkt);
      vermerke(n, m);
      continue;
    }
    const wert = typeof m.wertRoh === 'number' ? m.wertRoh : Number(String(m.wert).replace(/^.*z:/, ''));
    if (!Number.isFinite(wert)) { nichtValidiert.push(z.punkt); continue; }
    const n = knotenVon(e);
    n.felder.push(`ivhb:${e.feld ?? 'wert'} ${dez(wert)}`);
    n.punkte.push(z.punkt);
    vermerke(n, m);
  }
  // Bedingung aus einem Ja/Nein- oder Wahl-Punkt der Checkliste (e.bedingung_aus), nicht aus dem Zitat: ivhb:auswahl und/oder andere
  // Vorlage bzw. anderes Mass (setze). Der Punkt selbst (nurBedingung) gibt keinen eigenen Knoten; ohne Antwort «wert» = wenn keine Bedingung.
  for (const [, n] of knoten) {
    const b = n.e.bedingung_aus;
    if (!b || !n.felder.length) continue;
    const m = zellen.find((z) => z.punkt === b.punkt)?.mehrheit;
    const w = m?.ergebnis === 'wert' ? String(m.wertRoh ?? String(m.wert).replace(/^.*m:/, '')).trim().toLowerCase() : null;
    // Bedingung unklar oder ohne Antwort: Wert bleibt (Standard), der Bedingungspunkt wird als nicht validiert markiert.
    if (w === null && !nichtValidiert.includes(b.punkt)) nichtValidiert.push(b.punkt);
    if (w !== b.wenn) continue;
    if (b.setze) n.e = { ...n.e, ...b.setze };
    if (b.art) n.felder.unshift(`ivhb:auswahl [ ivhb:art ${b.art} ; ivhb:mass ${b.mass} ; ivhb:schwelle ${b.schwelle} ]`);
    n.punkte.push(b.punkt);
  }
  // Ein Knoten mit Wert UND «ausdruecklich_nicht_begrenzt» (z. B. Schwelle genannt, Anteil «keine») widerspricht sich: Werte bleiben, der Rest nichtValidiert.
  for (const [, n] of knoten) if (n.felder.length && n.entfaellt.length) nichtValidiert.push(...n.entfaellt.splice(0));
  const zonenKnoten = [`${zid} a ivhb:Bauzone`, `ivhb:zonenCode ${q(zone)}`, `rd:gemeinde ${q(gemeinde)}`, `rd:quelle ${q(ATLAS_QUELLE)}`,
    ...nichtGeregelt.map((p) => `rd:nichtGeregelt [ rd:punkt ${q(p)} ; rd:quelle "Atlas-Antwort: in der BZO nicht gefunden" ]`),
    ...nichtValidiert.map((p) => `rd:nichtValidiert [ rd:punkt ${q(p)} ]`)];
  const zeilen = [
    '@prefix ivhb: <https://w3id.org/ivhb#> .', '@prefix rd: <https://w3id.org/ivhb/regeldatei#> .', '@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .',
    '@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .', '',
    `# ${gemeinde} ${zone} (${testfall_id}): Werte aus Atlas-Antworten nach der Checkliste. Entwurf, nicht gegen die BZO geprüft.`,
    '# Rechtsgrundlage und Wortlaut (erlasse.ttl) fehlen: Handarbeit nach dem Skill zonenwert.', '',
    zonenKnoten.join(' ;\n  ') + ' .', '',
  ];
  for (const [k, n] of knoten) {
    const { e } = n;
    const kopf = [`${zid}__${k} a ivhb:${e.art}`, 'ivhb:festgelegtIn ivhb:BauUndZonenordnung', `ivhb:inZone ${zid}`,
      ...(e.art === 'Messparameter' ? [...(e.vorlage ? [`ivhb:vorlage ${e.vorlage}`] : []), `ivhb:fuerMessweise ${e.messweise}`]
        : [e.vorlage ? `ivhb:vorlage ${e.vorlage}` : `ivhb:fuerMass ${e.mass}`])];
    if (e.art === 'Grenzwert' && e.operator && n.felder.length) kopf.push(`ivhb:operator ${e.operator}`);
    const inhalt = n.felder.length ? n.felder : ['ivhb:entfaellt true'];
    const kommentar = n.zitate.size ? [`rdfs:comment ${q(`Atlas-Antwort, Wortlaut nicht geprüft: ${[...n.zitate].map((z) => `«${z}»`).join(' ')}`)}@de`] : [];
    const fundstelle = n.fundstellen.size ? [`ivhb:fundstelle ${q([...n.fundstellen].join('; '))}`] : [];
    zeilen.push([...kopf, ...inhalt, ...kommentar, ...fundstelle, `rd:punkt ${[...n.punkte, ...n.entfaellt].map(q).join(' , ')}`, 'rd:pruefstand "entwurf"']
      .join(' ;\n  ') + ' .', '');
  }
  return { text: zeilen.join('\n'), knoten: knoten.size };
}

// ------------------------------------------------------------------------------------------------ Prompt füllen

/** Felder einer Parzelle wie in den Testfällen (pakete/baurecht/daten/checkliste-zonen-6.json). */
export interface PromptParzelle {
  adresse: string; nummer: string | number; egrid: string; e: number | string; n: number | string; gemeinde: string; zone?: string; bez?: string;
  testfall_id?: string; nachfrage?: string; [k: string]: unknown;
}

/** Vorlagen mit Platzhaltern ({ADRESSE}, {PARZELLENZEILEN}, {NACHFRAGE}, …): dieselben Sätze wie im Viewer (parcelLine, zonenSatz), die
 *  Parzellenzeilen als ein Block. {NACHFRAGE}: Feld «nachfrage_teilN» des Testfalls (Kopf «teil: N»), sonst «nachfrage». */
export function rendernPlatzhalter(vorlage: { text: string; teil?: string | number | null; datei?: string }, p: PromptParzelle): string {
  const gemeinde = String(p.gemeinde).replace(/\s*\(ZH\)\s*$/, '');
  const code = p.zone && p.bez && !p.bez.includes(p.zone) ? ` (${p.zone})` : '';
  const zeilen = [
    `Amtliche Vermessung: Parzelle Nr. ${p.nummer}, EGRID ${p.egrid}, Koordinaten LV95 (EPSG:2056) E ${Number(p.e).toFixed(1)} / N ${Number(p.n).toFixed(1)}. Nutze sie zusätzlich zur Adresse, um die Parzelle eindeutig zu bestimmen.`,
    ...(p.adresse.includes(gemeinde) ? [] : [`Politische Gemeinde: ${gemeinde}. Der Ort in der Adresse ist ein Ortsteil bzw. Postort; suche die Adresse im Zweifel auch mit «${gemeinde}» als Ort.`]),
    `Zone laut kantonaler Nutzungsplanung (GIS-ZH): ${p.bez || p.zone}${code} 100 %. Verwende die Werte dieser Zone aus der BZO.`,
  ];
  const nachfrage = ((vorlage.teil && p[`nachfrage_teil${vorlage.teil}`]) || p.nachfrage) as string | undefined;
  if (vorlage.text.includes('{NACHFRAGE}') && !nachfrage) throw new Error(`${vorlage.datei}: {NACHFRAGE} im Text, aber Testfall ${p.testfall_id} ohne Feld «nachfrage».`);
  return vorlage.text.split('{ADRESSART}').join('Adresse').split('{SCHREIBVARIANTEN}').join('Findest du die Adresse nicht, versuche Schreibvarianten. ')
    .split('{ADRESSE}').join(p.adresse).split('{PARZELLENZEILEN}').join(zeilen.join('\n')).split('{NACHFRAGE}').join(nachfrage ?? '');
}

// ------------------------------------------------------------------------------------------------ Teile zusammenführen

/** Ein Aufruf (Teil) einer Zone und Wiederholung: Lauf-ID, Prompt und Teil, `antwort` = Rohantwort (Text) von Atlas. */
export interface TeilLauf { run_id: string; prompt_id: string; prompt_teil?: string | number | null; antwort: unknown }

export interface Konflikt {
  testfall_id?: string; wiederholung: number; punkt: string; zugeteilt: string | null;
  werte: Array<{ teil: TeilLauf['prompt_teil']; ergebnis: string; wert: unknown }>; genommen: unknown;
}

export interface ZonendateiAusTeilen {
  /** Die Zonendatei (ohne Zeilenumbruch am Ende). */
  text: string;
  knoten: number;
  konflikte: Konflikt[];
  /** Punkte der Antworten, die die Checkliste nicht kennt (weggelassen). */
  fremd: string[];
  /** Teile mit lesbarer Antwort ohne Punkte (Fehlerantwort von Atlas). */
  fehlerantworten: Array<{ run_id: string; prompt_teil: TeilLauf['prompt_teil']; fehler: string }>;
  warnungen: string[];
}

/**
 * Die Teile einer Zone und Wiederholung (z. B. P2-v052 Teil 1 und 2, P2-v050 Teil 3) zu einer Zonendatei. Nennen zwei Teile denselben
 * Punkt, gewinnt der Teil, dem der Punkt zugeteilt ist (`teile`: {"3": [Punkt-IDs oder Themen]}); ohne Zuteilung gilt er bei gleichem Wert,
 * bei verschiedenen Werten fällt er weg (konflikte). Ein Teil ohne lesbare Antwort wirft. Die Lauf-IDs und Prompts stehen im Kopfkommentar.
 */
export function zonendateiAusTeilen(zone: { gemeinde: string; zone: string; testfall_id?: string }, wiederholung: number, laeufe: readonly TeilLauf[],
  elemente: readonly ChecklistenElement[], teile: Record<string, string[]> | null = null): ZonendateiAusTeilen {
  if (!laeufe.length) throw new Error('keine Teile');
  const warnungen: string[] = [];
  const el = Object.fromEntries(elemente.map((e) => [e.id, e]));
  const teilVon = (punkt: string) => teile ? Object.keys(teile).find((k) => teile[k].includes(punkt) || teile[k].includes(String(el[punkt]?.thema))) : undefined;
  const tf = zone.testfall_id;
  if (laeufe.length > 1 && new Set(laeufe.map((x) => x.prompt_teil ?? null)).size !== laeufe.length) throw new Error(`${tf} r${wiederholung}: ${laeufe.length} Läufe ohne verschiedene prompt_teil`);
  const fehlerantworten: ZonendateiAusTeilen['fehlerantworten'] = [];
  const jeLauf = laeufe.map((x) => {
    const antwort = leseCheckAntwort(x.antwort);
    if (!antwort) throw new Error(`${x.run_id}: keine lesbare Antwort`);
    if (!antwort.punkte.length) {
      const roh = typeof x.antwort === 'string' ? (() => { try { return JSON.parse(x.antwort as string)?.fehler; } catch { return undefined; } })() : undefined;
      const fehler = String(antwort.fehler ?? roh ?? '').slice(0, 120);
      fehlerantworten.push({ run_id: x.run_id, prompt_teil: x.prompt_teil ?? null, fehler });
      warnungen.push(`${x.run_id} (${tf} r${wiederholung}): 0 Punkte, Fehlerantwort: ${fehler}`);
    }
    return { x, antwort };
  });
  const zelleAus = (p: CheckPunkt): Zelle => ({ punkt: p.punkt, mehrheit: { ergebnis: p.ergebnis, wert: p.ergebnis === 'wert' ? normalisiereWert(p.wert) : p.ergebnis, wertRoh: p.wert, fundstelle: p.fundstelle, zitat: p.zitat } });
  const konflikte: Konflikt[] = [];
  let zellen: Zelle[];
  if (jeLauf.length === 1) zellen = jeLauf[0].antwort.punkte.map(zelleAus);
  else {
    const je = new Map<string, Array<{ teil: TeilLauf['prompt_teil']; zelle: Zelle }>>();
    for (const { x, antwort } of jeLauf) for (const p of antwort.punkte) { if (!je.has(p.punkt)) je.set(p.punkt, []); je.get(p.punkt)!.push({ teil: x.prompt_teil, zelle: zelleAus(p) }); }
    zellen = [];
    for (const [punkt, l] of je) {
      if (l.length === 1) { zellen.push(l[0].zelle); continue; }
      const zu = teilVon(punkt), gewinner = zu !== undefined ? l.find((y) => String(y.teil) === zu) : undefined;
      const gleich = l.every((y) => JSON.stringify(y.zelle.mehrheit!.wert) === JSON.stringify(l[0].zelle.mehrheit!.wert) && y.zelle.mehrheit!.ergebnis === l[0].zelle.mehrheit!.ergebnis);
      if (gewinner) zellen.push(gewinner.zelle);
      else if (gleich) zellen.push(l[0].zelle);
      const konflikt: Konflikt = { testfall_id: tf, wiederholung, punkt, zugeteilt: zu ?? null, werte: l.map((y) => ({ teil: y.teil, ergebnis: y.zelle.mehrheit!.ergebnis, wert: y.zelle.mehrheit!.wertRoh })), genommen: gewinner ? gewinner.teil : gleich ? 'gleich' : 'keiner' };
      if (!gewinner || !gleich) {
        konflikte.push(konflikt);
        if (!gewinner && !gleich) warnungen.push(`${tf} r${wiederholung} ${punkt}: Teile verschieden (${konflikt.werte.map((w) => w.teil + '=' + w.wert).join(', ')}), ohne Zuteilung: weggelassen`);
      }
    }
    const rang = Object.fromEntries(elemente.map((e, i) => [e.id, i]));   // Reihenfolge der Checkliste (wie eine ganze Antwort)
    zellen.sort((p, q2) => (rang[p.punkt] ?? 1e9) - (rang[q2.punkt] ?? 1e9));
  }
  const fremd = zellen.filter((z) => !el[z.punkt]).map((z) => z.punkt);
  if (fremd.length) warnungen.push(`${tf} r${wiederholung}: ${fremd.length} Punkte nicht in der Checkliste, weggelassen: ${fremd.join(', ')}`);
  const ids = laeufe.map((x) => x.run_id).join(' + ');
  const prompts = [...new Set(laeufe.map((x) => x.prompt_id + (laeufe.length > 1 && x.prompt_teil ? ' Teil ' + x.prompt_teil : '')))].join(' + ');
  const { text, knoten } = zoneTtl(zone, zellen, elemente)
    .text.replace('Werte aus Atlas-Antworten nach der Checkliste.', `Werte aus Atlas-Antworten nach der Checkliste (${ids}, ${prompts}, Wiederholung ${wiederholung}).`)
    .split('\n').reduce((o, l) => { o.text += l + '\n'; o.knoten += / a ivhb:(Grenzwert|Zuschlag|Messparameter) ;/.test(l) ? 1 : 0; return o; }, { text: '', knoten: 0 });
  return { text: text.replace(/\n$/, ''), knoten, konflikte, fremd, fehlerantworten, warnungen };
}
