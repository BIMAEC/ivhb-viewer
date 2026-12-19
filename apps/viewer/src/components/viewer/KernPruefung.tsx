/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * TS.V: «Prüfen» mit dem Prüfkern @pruefung/baurecht im Web-Worker, auf dem schon geladenen Modell (Kopie von store.source).
 * Variante A: Soll aus der Zonendatei der Gemeinde; Variante B: Zonendatei aus den drei Atlas-Teilen des Vorlaufs. Den Kontext holt
 * der Viewer im Vorlauf (lib/baurecht-kern/einKlick.ts, kontext.ts; ALT.1: ohne die alte Prüfung). Der Kern misst selbst; ein
 * Messgraph als Datei und eine Kontext-Datei (test/kette/kontext_py.py) ersetzen das, für den Vergleich mit der CLI.
 * Das Ergebnis geht als Prüfpaket in das Baurecht-Panel rechts (useKernLauf; UI.1: das Fenster «Prüfergebnis» ist dort aufgegangen).
 * TS.V11 (David 27.11.): ein Knopf «Prüfen» im Ribbon (UI.1, PruefenKnopf), ein Klick macht alles (Vorlauf in lib/baurecht-kern/einKlick.ts,
 * dann der Kern) und öffnet das Baurecht-Panel; Dateien und die Knöpfe auf dem letzten Lauf stehen dort zugeklappt unter «Für Tests».
 */

import { useEffect, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { useViewerStore } from '@/store';
import { gatherModelStores } from '@/hooks/gatherModelStores';
import { pruefeImWorker, type KontextDaten } from '@/lib/baurecht-kern/pruefeImWorker';
import { kontextAusVorlauf, sollFuer, terrainStac, terrainVorwaermen, type Variante } from '@/lib/baurecht-kern/kontext';
import { ladeOntologie, useOntologie } from '@/lib/rdf/ontologieOnline';
import { EBENE_NAME, nachbarnAusUmrissen, umgebungHolen, wfsAbfrage, type NachbarAntwort } from '@/lib/baurecht-kern/umgebung';
import { netzeAusGeometrie } from '@/lib/baurecht-kern/netze';
import { alsPruefergebnis, useKernLauf } from '@/lib/baurecht-kern/paket';
import { umgebungLaden, umgebungLeeren, umgebungNachladen, zeichneUmgebung, type UmgebungDaten } from '@/lib/baurecht-kern/umgebungAnzeige';
import { umgebung3dSignal } from '@/lib/baurecht-kern/overlay3d';
import { vorlauf, NUR_ERSTE_ZONE, type Vorlauf } from '@/lib/baurecht-kern/einKlick';
import { AtlasIvhbError } from '@/lib/atlas/ivhbApi';
import { anmeldenImFenster } from '@/lib/atlas/auth';
import { create } from 'zustand';
import { Check } from '@/icons';
import { Scale } from 'lucide-react';
import { RibbonLargeButton } from './ribbon/BaurechtKnopf';
import { oeffnePruefergebnis } from './PruefergebnisAnsicht';
import { baulinienAusWkt } from '@/lib/baurecht-kern/grenzLinien';
import { ausfallText } from '@pruefung/baurecht';
import { AusfallBand, dienstFehler } from './AusfallBand';
import { beobachte, LAUF_LANG_MS, useWarten, warteText } from '@/lib/baurecht-kern/warten';

/** Felder einer Kontext-Datei, die über postMessage gehen (Terrain als Text bleibt draussen, der Rückruf liefert es). */
function kontextAusDatei(text: string): { kontext: KontextDaten; terrain?: string } {
  const k = JSON.parse(text) as Record<string, unknown>;
  const { terrain, quellen: _q, messwerte: _m, ...rest } = k;
  return { kontext: rest as KontextDaten, terrain: typeof terrain === 'string' ? terrain : undefined };
}

/** Ein Fehler in Klartext für die Anzeige (Atlas-Fehler mit Grund statt Code). */
function klartext(err: unknown, variante?: Variante): string {
  if (err instanceof AtlasIvhbError) {
    const grund: Partial<Record<AtlasIvhbError['kind'], string>> = {
      unauthorized: 'Für die Zone aus Atlas bitte anmelden.',
      timeout: 'Atlas hat nicht rechtzeitig geantwortet. In einer Minute nochmals versuchen.',
      network: 'Der Relay für Atlas ist nicht erreichbar (läuft der Viewer über den Dev-Server?).',
      upstream: err.status === 429
        ? `Atlas meldet das Abfragelimit (HTTP 429; höchstens 8 Anfragen pro Minute, Konto mit Liane geteilt)${err.versuche ? `, auch nach ${err.versuche} Versuchen` : ''}. Später nochmals prüfen.`
        : `Atlas hat mit einem Fehler geantwortet (HTTP ${err.status ?? '?'}).`,
      'invalid-response': 'Die Antwort von Atlas liess sich nicht lesen.',
    };
    return `Variante ${variante ?? 'B'}: ${grund[err.kind] ?? err.message}`;
  }
  return err instanceof Error ? err.message.split('\n')[0] : String(err);
}

/** TS.V11: Stand des Ein-Klick-Laufs; die Knöpfe sitzen im Ribbon, das Baurecht-Panel zeigt Stand, Fehler und Ergebnis (UI.1). */
export const useEinKlick = create<{
  laeuft?: Variante; schritt?: string; fehler?: string;
  /** API.1 Nachtrag: Beginn des laufenden Laufs (Date.now) und seine Nummer; «Erneut versuchen» bei einem hängenden Lauf erhöht sie,
   *  dann schreibt der alte Lauf nichts mehr */
  seit?: number; nr: number;
  /** API.1 Nachtrag: den laufenden Lauf aufgeben (ohne Ergebnis) */
  aufgeben: () => void;
  /** ATL.5: der Lauf scheiterte an der Atlas-Anmeldung; der Knopf «Mit Atlas anmelden» wiederholt ihn */
  anmelden?: { wahl: Variante | 'auto'; egrid?: string };
  /** ALT.1: der letzte Vorlauf (Parzelle, Zone, bei B das Soll), für die Knöpfe unter «Für Tests» */
  vorlauf?: Vorlauf;
  setze: (s: Partial<{ laeuft: Variante; schritt: string; fehler: string; seit: number; vorlauf: Vorlauf; anmelden: { wahl: Variante | 'auto'; egrid?: string } }>) => void;
  /** TS.V11b: belegt den Lauf in einem Schritt (Prüfen und Setzen ohne Lücke); false, wenn schon einer läuft. */
  belege: (v: Variante) => boolean;
}>((set, get) => ({
  nr: 0,
  setze: (s) => set(s),
  belege: (v) => {
    if (get().laeuft) return false;
    set({ laeuft: v, schritt: 'Modell wird geprüft …', fehler: undefined, anmelden: undefined, seit: Date.now(), nr: get().nr + 1 });
    return true;
  },
  aufgeben: () => set({ laeuft: undefined, schritt: undefined, seit: undefined, nr: get().nr + 1 }),
}));

interface TestDateien { ausDatei: boolean; messgraph?: { name: string; text: string }; kontextDatei?: { name: string; text: string } }

/** Der Kern auf dem Modell mit dem Vorlauf `v`; `test`: Dateien aus «Für Tests» (Messgraph, Kontext). Legt das Paket in useKernLauf. */
export async function kernAufLauf(variante: Variante, v: Vorlauf | undefined, t0: number, hinweise: string[], test?: TestDateien, gilt: () => boolean = () => true): Promise<void> {
  umgebungLeeren();
  await ladeOntologie();   // HOST.2: Zonendateien aus dem Netz, vor der Wahl des Solls
  const mitDatei = !!test?.ausDatei;
  const kDatei = test?.kontextDatei;
  // TS.B51: Soll B aus dem Vorlauf (drei Teile nach der Checkliste, wie die Auswertung v051); ALT.1: Soll A zur Zone des Vorlaufs
  const sollVon = (x: Variante) => (v ? sollFuer(v.kontext.zone, x, v.sollB) : { grund: 'erst «Prüfen A» oder «Prüfen B» laufen lassen', quelle: '' });
  const state = useViewerStore.getState();
  const stores = gatherModelStores(state);
  const wahl = stores.find((s) => s.modelId === state.activeModelId) ?? stores[0];
  if (!wahl || wahl.store.source.byteLength === 0) throw new Error('Kein Modell mit IFC-Bytes geladen.');
  const name = (state.models.get(wahl.modelId)?.name ?? 'modell').replace(/\.ifc$/i, '');
  const messwerte = mitDatei ? test?.messgraph?.text : undefined;
  let kontext: KontextDaten;
  let terrain: ((u: string[]) => Promise<string>) | undefined;
  let nachbarn: ((u: string[]) => Promise<NachbarAntwort>) | undefined;
  let quelle: string;
  if (kDatei) {
    const d = kontextAusDatei(kDatei.text);
    kontext = { ...d.kontext, ...(messwerte !== undefined ? { messwerte } : {}) };
    if (variante === 'B') {
      const s = sollVon('B');
      if (!s.text) throw new Error(`Variante B: ${s.grund}`);
      kontext.zonen = s.text;
      quelle = s.quelle;
    } else quelle = `Kontext-Datei ${kDatei.name}`;
    if (d.terrain) { const tin = d.terrain; terrain = async () => tin; }
  } else {
    const s = sollVon(variante);
    if (!s.text || !v) {
      const z = v?.kontext.zone;
      throw new Error(variante === 'A' && v
        ? `Variante A: für die Zone ${z?.code ?? '?'} in ${z?.gemeinde ?? '?'} gibt es keine freigegebene Zonendatei. Variante B (Atlas) nehmen.`
        : `Variante ${variante}: ${s.grund}`);
    }
    quelle = s.quelle;
    kontext = kontextAusVorlauf(v.kontext, s.text, name, messwerte);
    // Geodienste nur, wenn der Kern misst (sonst gehen sie nicht ins Urteil ein); das Terrain ist ein Rückruf (Netz nur auf Anfrage)
    if (!mitDatei) {
      // API.1 (GRZ.1): das Terrain schon jetzt holen, parallel zu Umgebung und Rezepten (gemerkt; fällt STAC aus, wartet der Lauf nicht noch einmal)
      void beobachte('Terrain swissALTI3D', 'data.geo.admin.ch', () => terrainVorwaermen(v.kontext.ring));
      if (v.kontext.ring.length) {
        // wie kontext_py: WFS GIS-ZH um die eigene Liegenschaft ± 60 m. avGebaeude (K1b, wie die CLI): der Kern fragt mit den
        // Umrissen seiner Baukörper (nachbarnAusUmrissen)
        const ring = v.kontext.ring;
        // API.1 Nachtrag: je Ebene als offene Quelle geführt («warte auf maps.zh.ch (Baulinien) … 12 s»)
        const g = await umgebungHolen(ring, undefined, (e, k) => beobachte(EBENE_NAME[e], 'maps.zh.ch', () => wfsAbfrage(e, k)));
        kontext.geodienste = g.geodienste;
        if (g.leer) kontext.leer = g.leer;
        // API.1: Ebenen ohne Antwort (auch nach einer Wiederholung): der Kern meldet sie als Hinweis, der Block oben als gelbes Band
        const aus = (g.status ?? []).filter((s) => s.status !== 'ok');
        if (aus.length) kontext.ausfaelle = aus;
        nachbarn = async (u) => {
          const a = await beobachte('Nachbargebäude', 'maps.zh.ch', () => nachbarnAusUmrissen(u, ring));
          hinweise.push(...(a.fehler ?? []), `Nachbargebäude: ${a.avGebaeude.length} (aus ${u.length} Umrissen der Baukörper)`);
          return a;
        };
        if (g.ohneWaldabstandslinie !== undefined) kontext.ohneWaldabstandslinie = g.ohneWaldabstandslinie;
        if (g.ohneGewaesserabstandslinie !== undefined) kontext.ohneGewaesserabstandslinie = g.ohneGewaesserabstandslinie;
        hinweise.push(...g.fehler, `Geodienste: ${Object.entries(g.geodienste).map(([k, v]) => `${k} ${v.length}`).join(', ')}`);
      } else hinweise.push('Geodienste: keine Parzelle im Lauf');
    }
    const ringT = v.kontext.ring;
    terrain = (u) => beobachte('Terrain swissALTI3D', 'data.geo.admin.ch', () => terrainStac(u, ringT));   // KT.2: Terrain über Parzelle und Baukörper, wie die CLI (KT.1)
  }
  let netze_ms: number | undefined;
  if (!mitDatei) {
    const tN = performance.now();
    const g = state.models.get(wahl.modelId)?.geometryResult;
    if (!g?.meshes?.length) throw new Error('Messen im Kern: das Modell hat keine Netze (Geometrie nicht geladen).');
    const n = netzeAusGeometrie(g);
    if (n.nurInstanziert) hinweise.push(`Messen: ${n.nurInstanziert} Elemente nur als GPU-Instanz, ohne Netz im Messen`);
    kontext.netze = n.daten;
    netze_ms = performance.now() - tN;
  }
  const tK = performance.now();
  // Eine echte Kopie: source.slice ist oft nur eine Ansicht (subarray), und pruefeImWorker überträgt den Buffer.
  const bytes = new Uint8Array(wahl.store.source.slice(0, wahl.store.source.byteLength));
  // UMG.1: die Anzeige nimmt, was der Kern auf seine Rückfragen bekommt (kein zweiter Abruf)
  const umg: UmgebungDaten = { parzelle: kontext.geodienste?.parzelle, gebaeude: kontext.geodienste?.avGebaeude,
    nachbarParzellen: mitDatei || kDatei ? undefined : v?.nachbarParzellen, abstandslinien: kontext.geodienste };
  const terrainMit = terrain && (async (u: string[]) => (umg.tin = await terrain(u)));
  const nachbarnMit = nachbarn && (async (u: string[]) => { const a = await nachbarn(u); umg.gebaeude = a.avGebaeude; umg.ersetzt = a.ersetzt?.map((g) => g.umriss); return a; });
  // David 17.12.: die Umgebung der Anzeige lädt neben dem Prüfen; mit Dateien (Vergleich, Tests) kein Netz
  const netz = !mitDatei && !kDatei;
  const signal = umgebung3dSignal(), laedt = netz ? umgebungLaden(umg) : undefined;
  const e = await pruefeImWorker(bytes, kontext, terrainMit, undefined, nachbarnMit);
  // David 17.12.: der Gewässerraum wird nicht gezeigt (Panel, 3D, Atlas), die Gewässerabstandslinie reicht; der Kern rechnet unverändert
  const ohneRaum = <T,>(l: T[]) => l.filter((x) => (x as { mass?: string }).mass !== 'gewaesserraumUeberschneidung');
  e.paket = { ...e.paket, urteile: ohneRaum(e.paket.urteile), r3: ohneRaum(e.paket.r3), hinweise: ohneRaum(e.paket.hinweise), zustaende: ohneRaum(e.paket.zustaende) };
  const sperr = (art: string) => e.darstellung?.anzeige?.flaechen.filter((f) => f.art === art).flatMap((f) => f.ringe.map((r) => r.map((x): [number, number] => [x[0], x[1]]))) ?? [];
  umg.sperrflaechen = { waldabstandslinien: sperr('wald'), gewaesserabstandslinien: sperr('gewaesser') };
  if (!netz) hinweise.push(...await zeichneUmgebung(wahl.modelId, umg));
  if (e.geo3dSha256) hinweise.push(`geo3d.ttl sha256 ${e.geo3dSha256.slice(0, 16)}`);
  const ergebnis = alsPruefergebnis(e.paket, messwerte, { modell: name, grundlage: variante === 'B' ? 'atlas' : 'zonengraph', quelle, zone: kDatei ? undefined : v?.kontext.zone });
  if (!gilt()) return;   // API.1 Nachtrag: ein aufgegebener Lauf schreibt kein Ergebnis
  useKernLauf.getState().setze({
    fuer: wahl.store.source,
    paket: e.paket,
    ergebnis,
    variante, quelle, hinweise,
    zeiten: { gesamt_ms: performance.now() - t0, kontext_ms: tK - t0, laden_ms: e.zeiten.laden_ms, pruefe_ms: e.zeiten.pruefe_ms,
      ...(netze_ms !== undefined ? { netze_ms } : {}) },
    geo3dSha256: e.geo3dSha256,
    darstellung: e.darstellung,
    ...(v?.kontext.ring.length ? { parzelle: v.kontext.ring as Array<[number, number]> } : {}),
    ...(umg.abstandslinien?.verkehrsbaulinien?.length ? { baulinien: baulinienAusWkt(umg.abstandslinien.verkehrsbaulinien.map((x) => x.wkt)) as Array<Array<[number, number]>> } : {}),
  });
  // UMG.3: nach dem Urteil und ohne darauf zu warten gezeichnet. Danach ersetzt ein neuer Lauf mit demselben `ergebnis` den alten (die
  // Fenster öffnen nur bei einem neuen `ergebnis`); ist inzwischen ein anderer Lauf da, nichts.
  if (laedt) {
    void umgebungNachladen(wahl.modelId, umg, undefined, undefined, signal, laedt).then((neu) => {
      const { lauf, setze } = useKernLauf.getState();
      if (neu && lauf?.ergebnis === ergebnis) setze({ ...lauf, hinweise: [...lauf.hinweise, ...neu] });
    });
  }
}

/**
 * TS.V11 (David 27.11.): die zwei Knöpfe im Ribbon. Ein Klick öffnet das Baurecht-Panel (dort steht der Stand) und macht
 * alles: Parzelle, Zone, bei B Atlas, Kontext, Messen und Prüfen im Kern; das Ergebnis erscheint im selben Panel.
 */
/**
 * Ein Klick: Vorlauf, dann der Kern; öffnet das Baurecht-Panel und zeigt dort Stand, Fehler und Ergebnis (UI.1).
 * ALT.1/D42: auch der Autostart aus dem Revit-Add-in (?baurecht=1&egrid=, hooks/baurechtAutostart.ts) startet hier. `egrid`: die
 * Parzelle, die das Add-in meint; weicht die Parzelle aus der Georeferenz ab, bricht der Lauf mit Grund ab, statt eine andere zu prüfen.
 */
export async function pruefeEinKlick(wahl: Variante | 'auto', o: { egrid?: string } = {}): Promise<void> {
  const { setze, belege } = useEinKlick.getState();
  let variante: Variante = wahl === 'B' ? 'B' : 'A';
  if (!belege(variante)) return;
  const nr = useEinKlick.getState().nr;
  const gilt = () => useEinKlick.getState().nr === nr;   // API.1 Nachtrag: nach «Erneut versuchen» gilt nur der neue Lauf
  const schritt = (s: string) => { if (gilt()) setze({ laeuft: variante, schritt: s }); };
  const t0 = performance.now();
  oeffnePruefergebnis();
  try {
    umgebungLeeren();
    let v = await vorlauf(variante, schritt);
    if (wahl === 'auto') {
      await ladeOntologie();
      // UI.1: ohne Zonendatei der Gemeinde die Sollwerte von Atlas (eigener Vorlauf mit den Atlas-Abfragen)
      if (!sollFuer(v.kontext.zone, 'A').text) {
        variante = 'B';
        v = await vorlauf(variante, schritt);
      }
    }
    if (o.egrid && v.egrid !== o.egrid) {
      throw new Error(`Die EGRID aus dem Aufruf (${o.egrid}) ist nicht die Parzelle aus der Georeferenz des Modells (${v.parzelle}). `
        + 'Geprüft wird nur die Parzelle, auf der das Modell steht: Georeferenz im Modell oder EGRID im Aufruf prüfen.');
    }
    if (!gilt()) return;
    setze({ laeuft: variante, schritt: 'Modell wird geprüft …', vorlauf: v });
    await kernAufLauf(variante, v, t0, [v.parzelle, ...v.hinweise], undefined, gilt);
    if (!gilt()) return;
    setze({ laeuft: undefined, schritt: undefined, seit: undefined });
    oeffnePruefergebnis();
  } catch (err) {
    if (!gilt()) return;
    setze({ laeuft: undefined, schritt: undefined, seit: undefined, fehler: klartext(err, variante),
      ...(err instanceof AtlasIvhbError && err.kind === 'unauthorized' ? { anmelden: { wahl, egrid: o.egrid } } : {}) });
    oeffnePruefergebnis();
  }
}

/** ATL.5: login in its own window (call directly in the click: popup blocker), then the same run again with the person's login. */
export async function anmeldenUndPruefen(anmeldung = anmeldenImFenster): Promise<void> {
  const wunsch = useEinKlick.getState().anmelden;
  if (!wunsch) return;
  try {
    await anmeldung();
  } catch (err) {
    useEinKlick.getState().setze({ fehler: klartext(err) });
    return;
  }
  await pruefeEinKlick(wunsch.wahl, { egrid: wunsch.egrid });
}

/** UI.1: whether the last run was made on the loaded model. */
function ergebnisDa(): boolean {
  const state = useViewerStore.getState();
  const stores = gatherModelStores(state);
  const wahl = stores.find((s) => s.modelId === state.activeModelId) ?? stores[0];
  const lauf = useKernLauf.getState().lauf;
  return !!wahl && !!lauf && lauf.fuer === wahl.store.source;
}

/** UI.1 (David 11.12.): the one «Prüfen». A result for the loaded model is shown, not computed again; `neu` computes it again. */
export async function pruefen(o: { neu?: boolean } = {}): Promise<void> {
  if (!o.neu && ergebnisDa()) { oeffnePruefergebnis(); return; }
  await pruefeEinKlick('auto');
}

const PRUEFEN_TOOLTIP = 'Parzelle aus der Georeferenz, Zone aus dem Zonenplan. Sollwerte aus der Zonendatei der Gemeinde; ohne Zonendatei von Atlas (KI-Vorprüfung). Ein zweiter Klick zeigt das Ergebnis.';

/**
 * UI.24 (David 12.12.): welche Fassung geprüft wird, wenn mehrere Modelle geladen sind. Der Kern prüft das aktive Modell
 * (kernAufLauf: `activeModelId`, sonst das erste); die Auswahl setzt das aktive Modell. Bei einem Modell nichts.
 */
export function FassungWahl() {
  const models = useViewerStore((s) => s.models);
  const aktiv = useViewerStore((s) => s.activeModelId);
  const setActiveModel = useViewerStore((s) => s.setActiveModel);
  const ids = [...models.entries()].filter(([, m]) => m.ifcDataStore?.source?.byteLength).map(([id, m]) => [id, m.name] as const);
  if (ids.length < 2) return null;
  const wahl = ids.some(([id]) => id === aktiv) ? aktiv! : ids[0][0];
  return (
    <label className="flex flex-col items-start gap-0.5 self-center px-1 text-[10px] text-muted-foreground" data-testid="fassung-wahl">
      Fassung
      <select value={wahl} onChange={(e) => setActiveModel(e.target.value)} title="Welches Modell geprüft wird"
        className="h-7 max-w-[11rem] rounded border border-input bg-background px-1 text-xs text-foreground">
        {ids.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>
  );
}

export function PruefenKnopf() {
  const laeuft = useEinKlick((s) => s.laeuft);
  return (
    <RibbonLargeButton icon={Scale} label={laeuft ? 'Prüft …' : 'Baurechtsvorprüfung'} disabled={!!laeuft} onClick={() => void pruefen()}
      tooltip={PRUEFEN_TOOLTIP} data-testid="kern-pruefen" />
  );
}

const mitTestbereich = () => typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('fuertests');

/** `fuerTests`: was das Panel zusätzlich in «Für Tests» stellt (Pakete des Prüfdienstes, Einfärben, Terrainlinien). */
/** David 16.12.: «Prüfen» und «Neu prüfen» stehen oben in der Kopfzeile des Panels. */
export function PruefenKnoepfe() {
  const lauf = useKernLauf((s) => s.lauf);
  const laeuft = useEinKlick((s) => s.laeuft);
  return (
    <>
      <Button type="button" size="sm" className="h-7 px-3 text-xs" disabled={!!laeuft} onClick={() => void pruefen()} data-testid="fenster-pruefen" title={PRUEFEN_TOOLTIP}>
        {laeuft ? 'Prüft …' : 'Prüfen'}
      </Button>
      {lauf && !laeuft && (
        <button type="button" className="text-xs text-primary underline underline-offset-2" onClick={() => void pruefen({ neu: true })} data-testid="fenster-neu-pruefen">
          Neu prüfen
        </button>
      )}
    </>
  );
}

/** API.1 Nachtrag: worauf der Lauf wartet, je Sekunde neu; nach LAUF_LANG_MS das gelbe Band mit den offenen Quellen und «Erneut versuchen». */
export function WarteAnzeige() {
  const offen = useWarten((s) => s.offen);
  const seit = useEinKlick((s) => s.seit);
  const [jetzt, setJetzt] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setJetzt(Date.now()), 1000); return () => clearInterval(t); }, []);
  const zeilen = warteText(offen, jetzt);
  const lang = seit !== undefined && jetzt - seit > LAUF_LANG_MS;
  return (
    <>
      {zeilen.map((z) => <p key={z} className="text-muted-foreground" data-testid="kern-warte">warte auf {z}</p>)}
      {lang && (
        <AusfallBand testid="kern-lang" erneut={() => { useEinKlick.getState().aufgeben(); void pruefen({ neu: true }); }}
          text={`Die Prüfung dauert länger als ${LAUF_LANG_MS / 1000} s. ${zeilen.length ? `Noch offen: ${zeilen.join(', ')}.` : 'Keine Quelle mehr offen, der Kern rechnet.'}`} />
      )}
    </>
  );
}

export function KernPruefungBlock({ fuerTests }: { fuerTests?: ReactNode }) {
  const [messgraph, setMessgraph] = useState<{ name: string; text: string }>();
  const [kontextDatei, setKontextDatei] = useState<{ name: string; text: string }>();
  const [testLaeuft, setTestLaeuft] = useState<Variante>();
  // TS.V2: Vorgabe misst der Kern selbst (Netze des Modells); der Messgraph aus der Datei bleibt als Schalter für den Vergleich
  const [ausDatei, setAusDatei] = useState(false);
  const [testFehler, setTestFehler] = useState<string>();
  useOntologie();   // HOST.2: die Knöpfe unter «Für Tests» kennen das Soll erst mit den geladenen Zonendateien
  const lauf = useKernLauf((s) => s.lauf);
  const { laeuft: einKlickLaeuft, schritt, fehler, anmelden, vorlauf: letzterVorlauf } = useEinKlick();
  const laeuft = testLaeuft ?? einKlickLaeuft;

  const soll = (v: Variante) => (letzterVorlauf ? sollFuer(letzterVorlauf.kontext.zone, v, letzterVorlauf.sollB)
    : { grund: 'erst «Prüfen A» oder «Prüfen B» laufen lassen', quelle: '' });
  const bereit = (v: Variante) => (!ausDatei || !!messgraph) && (!!kontextDatei || !!soll(v).text);

  /** Für Tests: der Kern auf dem letzten Vorlauf (ALT.1), wahlweise mit Messgraph- oder Kontext-Datei. */
  const starte = async (variante: Variante) => {
    setTestLaeuft(variante);
    setTestFehler(undefined);
    try {
      await kernAufLauf(variante, letzterVorlauf, performance.now(), [], { ausDatei, messgraph, kontextDatei });
    } catch (err) {
      setTestFehler(klartext(err, variante));
    } finally {
      setTestLaeuft(undefined);
    }
  };

  const datei = (setzen: (d: { name: string; text: string }) => void) => async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const f = ev.target.files?.[0];
    if (f) setzen({ name: f.name, text: await f.text() });
  };
  const u = lauf?.paket.urteile ?? [];
  return (
    <div className="text-xs" data-testid="kern-pruefung">
      {!lauf && !schritt && !fehler && <p className="text-muted-foreground">Noch keine Prüfung: «Prüfen» klicken.</p>}
      {schritt && <p className="font-medium" data-testid="kern-schritt">{einKlickLaeuft === 'B' ? 'Mit Atlas: ' : ''}{schritt}</p>}
      {einKlickLaeuft && <WarteAnzeige />}
      {fehler && !dienstFehler(fehler) && <p className="text-red-600" data-testid="kern-fehler">{fehler}</p>}
      {/* API.1 (David 17.12.): ein Dienst antwortete nicht (auch nach einer Wiederholung): gelbes Band mit «Erneut versuchen» */}
      {fehler && dienstFehler(fehler) && !einKlickLaeuft && (
        <AusfallBand text={fehler} testid="kern-fehler" erneut={() => void pruefen({ neu: true })} />
      )}
      {lauf && !schritt && !!lauf.paket.ausfaelle?.length && (
        <AusfallBand text={ausfallText(lauf.paket.ausfaelle)} testid="kern-ausfall" erneut={() => void pruefen({ neu: true })} />
      )}
      {anmelden && !einKlickLaeuft && (
        <Button type="button" size="sm" className="mt-1 h-7 px-3 text-xs" onClick={() => void anmeldenUndPruefen()} data-testid="kern-atlas-anmelden">
          Mit Atlas anmelden
        </Button>
      )}
      {/* TS.B51b: B prüft bei mehreren Zonen nur die erste; das steht hier sichtbar, nicht nur in «Für Tests». UI.1: die
          Prüfgrundlage und die Zahlen stehen einmal, im Kopf des Ergebnisses (PaketUebersicht). */}
      {lauf && !schritt && lauf.hinweise.filter((h) => h.startsWith(NUR_ERSTE_ZONE)).map((h) => (
        <p key={h} className="font-medium text-amber-700" data-testid="kern-nur-erste-zone">{h}</p>
      ))}
      {mitTestbereich() && <details className="mt-2 rounded border border-input p-2" data-testid="fuer-tests">
        <summary className="cursor-pointer font-medium">Für Tests</summary>
        {fuerTests}
        <div className="mt-1 mb-1 font-medium">Prüfkern auf dem letzten Lauf (@pruefung/baurecht)</div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1">
            Messgraph (Turtle):
            <input type="file" accept=".ttl" className="text-[11px]" data-testid="kern-messgraph" onChange={datei(setMessgraph)} />
          </label>
          <label className="flex items-center gap-1" title="Vorgabe: der Kern misst selbst (Netze des Modells). Angekreuzt: Messgraph aus der Datei (Vergleich).">
            <input type="checkbox" checked={ausDatei} onChange={(e) => setAusDatei(e.target.checked)} data-testid="kern-aus-datei" />
            Messgraph aus Datei
          </label>
          <label className="flex items-center gap-1" title="Kontext wie test/kette/kontext_py.py (für den Vergleich mit der CLI); ohne Datei holt der Viewer ihn">
            Kontext (optional):
            <input type="file" accept=".json" className="text-[11px]" data-testid="kern-kontext" onChange={datei(setKontextDatei)} />
          </label>
          <Button type="button" size="sm" variant="outline" className="h-6 px-2 text-xs" disabled={!bereit('A') || !!laeuft} onClick={() => starte('A')}
            title={soll('A').grund ?? soll('A').quelle} data-testid="kern-pruefen-a">
            {testLaeuft === 'A' ? 'Prüft …' : 'Prüfen A (Zonendatei, letzter Lauf)'}
          </Button>
          <Button type="button" size="sm" variant="outline" className="h-6 px-2 text-xs" disabled={!bereit('B') || !!laeuft} onClick={() => starte('B')}
            title={soll('B').grund ?? soll('B').quelle} data-testid="kern-pruefen-b">
            {testLaeuft === 'B' ? 'Prüft …' : 'Prüfen B (Atlas, letzter Lauf)'}
          </Button>
        </div>
        {testFehler && <p className="text-red-600" data-testid="kern-test-fehler">Fehler: {testFehler}</p>}
        {lauf && (
          <p className="mt-1" data-testid="kern-ergebnis-test">
            R3 {lauf.paket.r3.length}, Hinweise {lauf.paket.hinweise.length}, Zustände {lauf.paket.zustaende.length}; Messgraph {lauf.paket.kopf.messgraph};
            offen {lauf.paket.offen.join(', ') || '–'} · Kontext {(lauf.zeiten.kontext_ms / 1000).toFixed(1)} s, Werkzeuge {(lauf.zeiten.laden_ms / 1000).toFixed(1)} s,
            Prüfen {(lauf.zeiten.pruefe_ms / 1000).toFixed(1)} s.
            {lauf.hinweise.map((h) => <span key={h} className="block text-amber-700">{h}</span>)}
          </p>
        )}
      </details>}
    </div>
  );
}
