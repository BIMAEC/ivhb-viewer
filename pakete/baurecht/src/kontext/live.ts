/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Der Kontext live aus den Geodiensten, mit denselben Funktionen, die der
 * Viewer beim Einklick ruft (einKlick.ts vorlauf, useBaurechtCheck, KernPruefung.tsx):
 *   1. Anker: Mitte des Modells in LV95 (Kasten aller Netze; der Viewer nimmt die Mitte der Geometrie, resolveAnchorLv95);
 *   2. Parzelle: fetchParcelGeoJsonText (api3 identify am Anker, mit Nachbarparzellen), Ring der Zielparzelle (extractExteriorRing);
 *   3. Zone: fetchZonesForRing (WFS GIS-ZH ogd-0156), die grösste; Variante A: die Zonendatei dazu (zonendateiFuer);
 *      katasterFlaeche = parzellenFlaecheM2 auf 2 Stellen (baurechtCompliance.ts: toFixed(2));
 *   4. Geodienste: umgebungHolen (WFS GIS-ZH, Strassengebiet, Abstandslinien); Bodenbedeckung leer: einmal wiederholt, sonst `leer`;
 *   5. Terrain (terrainStac) und Nachbargebäude (nachbarnAusUmrissen, K1b) als Rückrufe: der Kern ruft sie mit den Umrissen seiner
 *      Baukörper. Bis K1a suchte die CLI die Nachbarn um die konvexe Hülle der Netze (umrissDerNetze), der Viewer um seinen Umriss.
 * Netz: nur api3.geo.admin.ch, data.geo.admin.ch, maps.zh.ch. Ohne Atlas.
 * Jeder Abruf steht mit Quelle, Adresse, Zeit und SHA-256 der Antwort in quellen.abrufe (protokoll.ts).
 */

import type { Geodienst, GeodienstSchluessel } from '../index.ts';
import { convexHull, type Pt } from './geometrie2d.ts';
import { extractExteriorRing, fetchParcelGeoJsonText } from './parzelle.ts';
import { fetchZonesForRing, type ParcelZones } from './nutzungsplanung.ts';
import { fetchBodenbedeckung, type Nachbargebaeude } from './bodenbedeckung.ts';
import { nachbarnAusUmrissen, type ErsetztesGebaeude, type NachbarAntwort } from './nachbarn.ts';
import { jeHoechstens, QUELLE_EBENE, umgebungHolen, WFS_GLEICHZEITIG, wfsAbfrageMit, wfsTyp } from './umgebung.ts';
import { PROJEKTIERT_EBENEN, projektiertAus, QUELLE_PROJEKTIERT, type Projektiert, type ProjektiertArt } from './projektiert.ts';
import { protokollFetch, QUELLE, type Abruf } from './protokoll.ts';
import { hoehenbezugDerKacheln, terrainStac, type TerrainAntwort, type TerrainWerkzeuge } from './terrain.ts';
import { zonendateiFuer } from './zonendatei.ts';
import { artVon, type QuellenStatus } from './ausfall.ts';
import { ADRESS_RAND_M, adressenJeEgid, kastenUm, mitAdressen, mitStrassen, strassenImKasten } from './verweise.ts';

/** Ein Netz in LV95 (wie Netz aus netzeAusLite mit IfcMapConversion): Typ und Punkte x, y, z hintereinander. */
export interface NetzLv95 { typ: string; V: ArrayLike<number> }

/** Wie FOOTPRINT_EXCLUDE_TYPES im Viewer (gebaeudeMessung.ts). */
export const UMRISS_OHNE_TYPEN: ReadonlySet<string> = new Set(['IfcSite', 'IfcSpace']);

export interface LiveOptionen {
  /** Zonendateien (Text, Zone steht in der Datei) für Variante A; ohne Treffer bleibt zonen leer und steht in fehler */
  zonendateien?: readonly string[];
  /** proj4 und geotiff für das Terrain; ohne sie kein Terrain-Rückruf */
  terrain?: TerrainWerkzeuge;
}

export interface LiveKontext {
  geodienste: Partial<Record<GeodienstSchluessel, Geodienst[]>>;
  ohneWaldabstandslinie?: boolean;
  ohneGewaesserabstandslinie?: boolean;
  katasterFlaeche?: string;
  zonen?: string;
  /** ERS.2: projektierte Linien und Flächen im Kasten (nur Hinweis, Kontext.projektiert) */
  projektiert?: Projektiert[];
  /** TIN als Text; mit `hinweise`, wenn eine Kachel nicht in LN02 vorlag (TS.H2, Kontext.terrain) */
  terrain?: (umrisse: string[]) => Promise<string | TerrainAntwort>;
  /** Nachbargebäude zu den Umrissen der Baukörper (Kontext.nachbarn) */
  nachbarn: (umrisse: string[]) => Promise<NachbarAntwort>;
  /** Geodienste ohne Bodenbedeckung, je Schlüssel der Grund (Kontext.leer); API.1: auch Ebenen ohne Antwort */
  leer?: Partial<Record<GeodienstSchluessel, string>>;
  /** API.1: Ebenen, die auch nach einer Wiederholung nicht antworteten (Kontext.ausfaelle); nur bei einem Ausfall */
  ausfaelle?: QuellenStatus[];
  /** Woher die Werte kommen, für die Ausgabe */
  quellen: {
    anker: { e: number; n: number };
    parzelle: { egrid?: string; label?: string; ring: Pt[] };
    zonen: ParcelZones;
    zonendatei?: { gemeinde: string; code: string };
    /** nach dem Rückruf: die Umrisse des Kerns und die Nachbarn dazu */
    umrisse?: string[];
    nachbarn?: Nachbargebaeude[];
    /** ERS.1: die weggelassenen Gebäude auf der eigenen Parzelle (EGID, Umriss LV95), für das Ausblenden im Viewer */
    ersetzt?: ErsetztesGebaeude[];
    kasten?: readonly number[];
    /** Abrufprotokoll (Quelle, Adresse, Zeit, Status, SHA-256); Terrain und Nachbarn kommen beim Rückruf dazu */
    abrufe: Abruf[];
    /** EGIDs mit mehreren Gebäudeadressen (darum ohne Verweis auf die Adresse) */
    mehrdeutigeAdressen?: string[];
    /** API.1: Stand je Ebene der Geodienste (ok, Fehler, Zeitüberschreitung) */
    status?: QuellenStatus[];
  };
  fehler: string[];
}

/** Mitte des Kastens aller Netzpunkte (x, y). */
export function ankerDerNetze(netze: readonly NetzLv95[]): { e: number; n: number } {
  let e0 = Infinity, n0 = Infinity, e1 = -Infinity, n1 = -Infinity;
  for (const m of netze) {
    for (let i = 0; i + 2 < m.V.length; i += 3) {
      const x = m.V[i], y = m.V[i + 1];
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      e0 = Math.min(e0, x); n0 = Math.min(n0, y); e1 = Math.max(e1, x); n1 = Math.max(n1, y);
    }
  }
  if (!Number.isFinite(e0)) throw new Error('Kontext live: keine Netzpunkte');
  return { e: (e0 + e1) / 2, n: (n0 + n1) / 2 };
}

/** Konvexe Hülle der Netzpunkte (x, y) ohne UMRISS_OHNE_TYPEN. */
export function umrissDerNetze(netze: readonly NetzLv95[]): Pt[] {
  const pkt: Pt[] = [];
  for (const m of netze) {
    if (UMRISS_OHNE_TYPEN.has(m.typ)) continue;
    for (let i = 0; i + 2 < m.V.length; i += 3) if (Number.isFinite(m.V[i]) && Number.isFinite(m.V[i + 1])) pkt.push([m.V[i], m.V[i + 1]]);
  }
  return convexHull(pkt);
}

/** KOR.9 (David 15.12.): der Ort ist nicht prüfbar (ausserhalb des Kantons Zürich, keine Parzelle, keine Zone) oder ein Dienst fällt aus.
 *  Die CLI schreibt dann ein Ergebnis mit dieser Meldung statt abzubrechen; der Viewer zeigt die Meldung. */
export class KontextNichtPruefbar extends Error {
  readonly art: 'ausserhalb' | 'keineParzelle' | 'keineZone' | 'dienst';
  constructor(message: string, art: KontextNichtPruefbar['art']) { super(message); this.name = 'KontextNichtPruefbar'; this.art = art; }
}
const KANTONE: Record<string, string> = { AG: 'Aargau', AI: 'Appenzell Innerrhoden', AR: 'Appenzell Ausserrhoden', BE: 'Bern', BL: 'Basel-Landschaft', BS: 'Basel-Stadt',
  FR: 'Freiburg', GE: 'Genf', GL: 'Glarus', GR: 'Graubünden', JU: 'Jura', LU: 'Luzern', NE: 'Neuenburg', NW: 'Nidwalden', OW: 'Obwalden', SG: 'St. Gallen',
  SH: 'Schaffhausen', SO: 'Solothurn', SZ: 'Schwyz', TG: 'Thurgau', TI: 'Tessin', UR: 'Uri', VD: 'Waadt', VS: 'Wallis', ZG: 'Zug', ZH: 'Zürich' };

/** API.1: `f`, bei einem Fehler, den `wiederholen` annimmt, einmal wiederholt. */
async function nochmal<T>(f: () => Promise<T>, wiederholen: (e: unknown) => boolean): Promise<T> {
  try { return await f(); } catch (e) { if (!wiederholen(e)) throw e; return f(); }
}

/** Der Kontext live; wirft KontextNichtPruefbar, wenn Parzelle oder Zone fehlen oder die Parzelle ausserhalb des Kantons Zürich liegt (wie der Einklick des Viewers). */
export async function kontextLive(netze: readonly NetzLv95[], o: LiveOptionen = {}): Promise<LiveKontext> {
  const fehler: string[] = [];
  const anker = ankerDerNetze(netze);
  if (!(anker.e > 2_480_000 && anker.e < 2_840_000 && anker.n > 1_070_000 && anker.n < 1_300_000)) {
    throw new Error(`Kontext live: Anker ausserhalb der Schweiz (LV95 E ${Math.round(anker.e)} / N ${Math.round(anker.n)}), Georeferenz fehlt?`);
  }
  const abrufe: Abruf[] = [];
  const pf = (q: string) => protokollFetch(abrufe, QUELLE + q);
  let text: string;
  const nichtErreichbar = (e: unknown) => (e instanceof Error ? e.message : String(e)).startsWith('geo.admin.ch nicht erreichbar');
  try { text = await nochmal(() => fetchParcelGeoJsonText(anker, pf('geoadmin-cadastralwebmap')), nichtErreichbar); }   // API.1
  catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    throw nichtErreichbar(e) ? new KontextNichtPruefbar(`Parzellenabfrage (${m}; ${artVon(e) === 'zeitueberschreitung' ? 'Zeitüberschreitung, ' : ''}einmal wiederholt)`, 'dienst')
      : new KontextNichtPruefbar(`Parzellenabfrage: ${m}`, 'keineParzelle');
  }
  const fc = JSON.parse(text) as { features: Array<{ properties: { is_target_parcel?: boolean; egrid?: string; label?: string }; geometry: unknown }> };
  const ziel = fc.features.find((f) => f.properties.is_target_parcel === true);
  const ring = ziel ? extractExteriorRing(ziel.geometry) : null;
  if (!ziel || !ring) throw new KontextNichtPruefbar(`Kontext live: am Anker (LV95 E ${Math.round(anker.e)} / N ${Math.round(anker.n)}) keine Parzelle`, 'keineParzelle');
  const kanton = /^([A-Z]{2}) /.exec(ziel.properties.label ?? '')?.[1];   // Label des Katasters: «<Kanton> <Nummer>»
  if (kanton && kanton !== 'ZH') throw new KontextNichtPruefbar(`Parzelle ${ziel.properties.label} liegt im Kanton ${KANTONE[kanton] ?? kanton} (Kataster), ausserhalb des Kantons Zürich: nicht prüfbar`, 'ausserhalb');
  let zonen: Awaited<ReturnType<typeof fetchZonesForRing>>;
  try { zonen = await nochmal(() => fetchZonesForRing(ring, { noCache: true, fetchImpl: pf('giszh-ogd-0156') }), () => true); }   // API.1
  catch (e) { throw new KontextNichtPruefbar(`Zonenabfrage (GIS-ZH, ogd-0156) nicht erreichbar, einmal wiederholt: ${e instanceof Error ? e.message : String(e)}`, 'dienst'); }
  if (!zonen?.zonen.length) throw new KontextNichtPruefbar(`Kontext live: keine Zone (Nutzungsplanung GIS-ZH) auf Parzelle ${ziel.properties.label ?? '?'}`, 'keineZone');
  const z = zonen.zonen[0];
  const datei = o.zonendateien ? zonendateiFuer(o.zonendateien, z.gemeinde, z.code) : undefined;
  if (o.zonendateien && !datei) fehler.push(`zonen: keine Zonendatei für ${z.gemeinde} ${z.code}`);
  const u = await umgebungHolen(ring, undefined, wfsAbfrageMit((e) => protokollFetch(abrufe, QUELLE_EBENE[e])));
  fehler.push(...u.fehler);
  // Strassengebiet -> Strasse im amtlichen Verzeichnis (ESID), je Name nur eindeutig; Fehler nur in `fehler`
  if (u.kasten && u.geodienste.strassengebiet?.length) {
    try { u.geodienste.strassengebiet = mitStrassen(u.geodienste.strassengebiet, await strassenImKasten(u.kasten, pf('geoadmin-strassenverzeichnis'))); }
    catch (e) { fehler.push(`strassenverzeichnis: ${String(e)}`); }
  }
  // ERS.2: projektierte Linien und Flächen im selben Kasten; eine Ebene ohne Antwort steht in `fehler`, nie Abbruch
  let projektiert: Projektiert[] | undefined;
  if (u.kasten) {
    // WFS.2: gleichzeitig (höchstens WFS_GLEICHZEITIG), Ergebnis und Fehler in der Reihenfolge von PROJEKTIERT_EBENEN
    const kasten = u.kasten;
    const jeArt = await jeHoechstens(WFS_GLEICHZEITIG, Object.keys(PROJEKTIERT_EBENEN) as ProjektiertArt[], async (art) => {
      try { return { p: projektiertAus(art, await wfsTyp(PROJEKTIERT_EBENEN[art], kasten, protokollFetch(abrufe, QUELLE_PROJEKTIERT[art]))) }; }
      catch (e) { return { f: `projektiert ${art}: ${String(e)}` }; }
    });
    projektiert = jeArt.flatMap((x) => x.p ?? []);
    fehler.push(...jeArt.flatMap((x) => (x.f ? [x.f] : [])));
  }
  const ausfaelle = (u.status ?? []).filter((s) => s.status !== 'ok');
  const quellen: LiveKontext['quellen'] = { anker, parzelle: { egrid: ziel.properties.egrid, label: ziel.properties.label, ring }, zonen, abrufe, ...(u.status ? { status: u.status } : {}),
    ...(datei ? { zonendatei: { gemeinde: datei.gemeinde, code: datei.code } } : {}), ...(u.kasten ? { kasten: u.kasten } : {}) };
  const nachbarn = async (umrisse: string[]) => {
    const r = await nachbarnAusUmrissen(umrisse, ring, (p, opt) => fetchBodenbedeckung(p, { ...opt, fetchImpl: pf('giszh-ogd-0401') }));
    quellen.umrisse = umrisse; quellen.nachbarn = r.nachbarn;
    if (r.ersetzt) quellen.ersetzt = r.ersetzt;
    fehler.push(...(r.fehler ?? []));
    // Gebäudeadresse (EGAID) je AV-Gebäude mit EGID, nur bei genau einer Adresse; Fehler nur in `fehler`, nie Abbruch
    const kasten = kastenUm((r.nachbarn ?? []).filter((n) => n.egid).flatMap((n) => n.umriss), ADRESS_RAND_M);
    if (kasten && r.avGebaeude.length) {
      try {
        const m = mitAdressen(r.avGebaeude, await adressenJeEgid(kasten, pf('geoadmin-gebaeudeadressen')));
        r.avGebaeude = m.gebaeude;
        // auch an die Nachbarn: die CLI schreibt avGebaeude der Kontext-Datei aus quellen.nachbarn (avGebaeudeEintraege)
        const adr = new Map(m.gebaeude.flatMap((g) => (g.merkmale?.egid && g.merkmale.adresse ? [[g.merkmale.egid, g.merkmale.adresse] as const] : [])));
        r.nachbarn = r.nachbarn?.map((n) => (n.egid && adr.has(n.egid) ? { ...n, adresse: adr.get(n.egid) } : n));
        quellen.nachbarn = r.nachbarn;
        if (m.mehrdeutig.length) quellen.mehrdeutigeAdressen = m.mehrdeutig;
      } catch (e) { fehler.push(`gebaeudeadressen: ${String(e)}`); }
    }
    return r;
  };
  // Die Parzelle trägt ihre EGRID (api3 identify, egris_egrid) als feste Kennung (kontextAlsRdf: urn:egrid:<EGRID>)
  const egrid = ziel.properties.egrid;
  if (egrid && u.geodienste.parzelle?.[0]) u.geodienste.parzelle[0] = { ...u.geodienste.parzelle[0], merkmale: { ...u.geodienste.parzelle[0].merkmale, egrid } };
  return {
    geodienste: u.geodienste,
    ...(u.ohneWaldabstandslinie !== undefined ? { ohneWaldabstandslinie: u.ohneWaldabstandslinie } : {}),
    ...(u.ohneGewaesserabstandslinie !== undefined ? { ohneGewaesserabstandslinie: u.ohneGewaesserabstandslinie } : {}),
    katasterFlaeche: zonen.parzellenFlaecheM2.toFixed(2),
    ...(datei ? { zonen: datei.text.replace(/\r\n/g, '\n') } : {}),
    ...(projektiert ? { projektiert } : {}),
    ...(o.terrain ? { terrain: async (umrisse: string[]) => {
      const hinweise: string[] = [];                                               // TS.H2: Kacheln nicht in LN02
      let hoehenbezug: string[] = [];                                              // Höhensystem der Kacheln
      // Kasten um Parzelle und Baukörper, Rand wie bisher
      // (RAND_M); für Hangneigung und Falllinie über das Grundstück (messen/hangneigung.ts). Raster und Diagonale bleiben landesweit gleich.
      const parzelle = `POLYGON((${ring.map(([e, n]) => `${e} ${n}`).join(', ')}))`;
      // API.1: ohne Antwort einmal wiederholt; danach bricht die Prüfung mit dem Grund ab (kein Urteil ohne Terrain)
      const hole = () => terrainStac([...umrisse, parzelle], { ...(o.terrain as TerrainWerkzeuge), protokoll: abrufe }, (h) => { if (!hinweise.includes(h)) hinweise.push(h); },
        (k) => { hoehenbezug = hoehenbezugDerKacheln(k); });
      let tin: string;
      try { tin = await nochmal(hole, () => true); }
      catch (e) {
        throw new KontextNichtPruefbar(`Terrain (swissALTI3D, data.geo.admin.ch) nicht erreichbar${artVon(e) === 'zeitueberschreitung' ? ' (Zeitüberschreitung)' : ''}, `
          + `einmal wiederholt: ${e instanceof Error ? e.message : String(e)}`, 'dienst');
      }
      return { tin, ...(hinweise.length ? { hinweise } : {}), ...(hoehenbezug.length ? { hoehenbezug } : {}) };
    } } : {}),
    nachbarn,
    ...(u.leer ? { leer: u.leer } : {}),
    ...(ausfaelle.length ? { ausfaelle } : {}),
    quellen,
    fehler,
  };
}
