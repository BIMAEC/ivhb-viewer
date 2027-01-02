/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * UI.1 (David 03.12.2026: «das prüfergebnis als seite mit vorschau sieht doof aus. und die hinweise sind nicht gut lesbar.
 * vereine das prüfergebnis mit der baurechtsprüfung rechts»): what the window «Prüfergebnis» (VA.1, PruefergebnisDialog) showed
 * now sits in the Baurecht panel on the right (BaurechtCheckGraphPanel). This module holds the parts:
 * - `usePaketAnzeige`: the package the panel shows: the last run of the Prüfkern, or one loaded from `?ergebnis=`, a file or the
 *   Prüfdienst (as the dialog did; the viewer measures and judges nothing here);
 * - `oeffnePruefergebnis`: opens the panel (the buttons and the autostart called the dialog before);
 * - `PruefergebnisLader`: `?ergebnis=` and the kern run into `usePaketAnzeige` (mounted once in BaurechtHost);
 * - `PaketErgebnis`: counts, basis, R3, Hinweise (grouped, lib/pruefergebnis/hinweise.ts) and the table of all rows;
 * - `PaketFuerTests`: the tools of «Für Tests» (packages of the Prüfdienst, file, colouring, lines on the terrain).
 */

import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { create } from 'zustand';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useViewerStore } from '@/store';
import { gatherModelStores } from '@/hooks/gatherModelStores';
import { elementUrteile, lesePaket, seitenLinien, zaehle, zeilen, type Pruefergebnis, type Urteil, type Zustand } from '@/lib/pruefergebnis/pruefergebnis';
import { HinweisText } from './HinweisText';
import { gegliederteHinweise, gegliederteR3, HINWEIS_WEG, pruefungZuHinweis, type HinweisGruppe } from '@/lib/pruefergebnis/hinweise';
import { RechtsgrundlageText } from './RechtsgrundlageText';
import { useOntologie } from '@/lib/rdf/ontologieOnline';
import { massName, raumAnzeigeName, raumNamenAusStruktur } from '@/lib/ivhb/massNamen';
import { zielbildZonendatei } from '@/lib/rdf/zielbildPruefung';
import { zoneIstLokal } from '@/lib/rdf/ontologieOnline';
import { LOKALE_ZONE_TEXT } from '@/lib/rdf/lokaleZonen';
import { gewaehltesModell, GRUNDLAGE_TITEL, ladePaketZumModell, modellName, VERMERK, type Grundlage, zonengraphFuerModell, pruefstaende } from '@/lib/pruefergebnis/grundlage';
import { allePunkte, liesTerrainlinien, linienListen, terrainMesh } from '@/lib/pruefergebnis/terrainlinien';
import type { IfcDataStore } from '@ifc-lite/parser';
import { selectAnchorGeoref } from '@/lib/geo/useAnchorGeoreference';
import { totalYupOffset } from '@/lib/geo/coordinate-frame';
import { reprojectLv95ToPoint } from '@/lib/geo/lv95';
import { projectedPointToViewer } from '@/lib/geo/projected-to-viewer';
import { metersToMapUnits } from '@/lib/geo/cesium-placement';
import { TERRAIN_OVERLAY_EXPRESS_ID } from '@/lib/geo/terrain-mesh';
import { umgebung3dSetzen } from '@/lib/baurecht-kern/overlay3d';
import { useKernLauf } from '@/lib/baurecht-kern/paket';
import { SoModellieren } from './RichtlinieHost';
import { zeigeHinweisElemente } from './IvhbRueckmeldung';
import { vereinigteRechtsgrundlagen } from '@/lib/ivhb/rechtsgrundlage';
import { ZEICHEN, type ZeichenArt } from '@/lib/ivhb/zeichen';
import { ONTOLOGIE_HINWEIS } from '@/lib/rdf/ontologieOnline';

/** Terrain of DL.1: light grey-green, half transparent, so the model and the lines stay visible. */
const TERRAIN_FARBE: [number, number, number, number] = [0.62, 0.7, 0.55, 0.55];

/** ZB.2: nicht geregelt and nicht anwendbar are no verdict: neutral grey, so red, green and yellow keep their meaning (ZB.1 point 4). */
export const FARBE: Record<Zustand, string> = { 'erfüllt': '#16a34a', verletzt: '#dc2626', 'nicht prüfbar': ZEICHEN.nichtPruefbar.farbe, 'nicht geregelt': '#6b7280', 'nicht anwendbar': '#6b7280', 'keine Linie vorhanden': '#6b7280' };
/** The states of NZ.1 as table filter (default: all shown). */
// «nicht anwendbar» steht je Abschnitt unter «Ergebnis nach IVHB» (David 16.12.)
const GRUPPEN = ['geprüft', 'nicht geregelt', 'keine Linie vorhanden', 'nicht prüfbar'] as const;   // AL.2: keine Linie vorhanden
type Gruppe = (typeof GRUPPEN)[number];
const gruppeVon = (z: Zustand): Gruppe => (z === 'erfüllt' || z === 'verletzt' ? 'geprüft' : (z as Gruppe));
const RGBA: Record<Urteil, [number, number, number, number]> = { 'erfüllt': [0, 1, 0, 0.85], verletzt: [1, 0, 0, 0.85], 'nicht prüfbar': [1, 0.7, 0, 0.85] };
const zahl = (n?: number) => (n === undefined ? '–' : Number.isInteger(n) ? String(n) : n.toFixed(2));

/** The package the Baurecht panel shows, and where it came from (`url` for the lines on the terrain next to it). */
export const usePaketAnzeige = create<{
  paket?: Pruefergebnis; url?: string; fehler?: string;
  setze: (s: { paket?: Pruefergebnis; url?: string; fehler?: string }) => void;
}>((set) => ({ setze: (s) => set(s) }));

/**
 * Opens the Baurecht panel in the sidebar, without breaking a split: where it is shown already (top or bottom half) nothing
 * changes; next to the Atlas chat it goes into the lower half. Called by «Prüfen A/B», «Prüfergebnis», «Baurecht prüfen», the
 * autostart and a new result.
 */
export function oeffnePruefergebnis(): void {
  const st = useViewerStore.getState();
  if (st.rightPanelCollapsed) st.setRightPanelCollapsed(false);
  if (st.sidebarActivePanel === 'baurecht' || st.sidebarSecondaryPanel === 'baurecht') return;
  if (st.sidebarActivePanel === 'atlas') st.setSidebarSecondaryPanel('baurecht');
  else st.showWorkspacePanel('baurecht');
}

/** Same rule as ?model= (ViewerLayout): only same-origin URLs are fetched. */
function gleicherUrsprung(url: string): string | undefined {
  try {
    const u = new URL(url, window.location.href);
    return u.origin === window.location.origin ? u.href : undefined;
  } catch {
    return undefined;
  }
}

/** Reads a package text into the panel; a wrong file shows its reason. */
function nimm(text: string, url?: string) {
  try {
    usePaketAnzeige.getState().setze({ paket: lesePaket(text), url, fehler: undefined });
  } catch (e) {
    usePaketAnzeige.getState().setze({ ...usePaketAnzeige.getState(), fehler: e instanceof Error ? e.message : String(e) });
  }
}

/** `?ergebnis=<same-origin URL>` (VA.1) and each new kern run into the panel; mounted once (BaurechtHost). */
export function PruefergebnisLader() {
  const geladen = useRef(false);
  useEffect(() => {
    if (geladen.current) return;
    geladen.current = true;
    const url = new URLSearchParams(window.location.search).get('ergebnis');
    if (!url) return;
    oeffnePruefergebnis();
    const href = gleicherUrsprung(url);
    if (!href) { usePaketAnzeige.getState().setze({ fehler: '?ergebnis= abgelehnt: nur Adressen dieses Viewers.' }); return; }
    fetch(href).then((r) => (r.ok ? r.text() : Promise.reject(new Error(`${r.status} ${r.statusText}`))))
      .then((t) => nimm(t, href), (e) => usePaketAnzeige.getState().setze({ fehler: `Laden fehlgeschlagen: ${e}` }));
  }, []);
  // TS.V: a run of the Prüfkern shows its package (it replaces one loaded before)
  const ergebnis = useKernLauf((s) => s.lauf?.ergebnis);
  useEffect(() => {
    if (ergebnis) usePaketAnzeige.getState().setze({ paket: ergebnis, url: undefined, fehler: undefined });
  }, [ergebnis]);
  return null;
}

/** David 16.12.: die Kacheln oben springen zu ihrem Abschnitt; `n` zählt jeden Klick. */
export const useSprung = create<{ ziel?: string; gruppe?: string; n: number; springe: (ziel: string, gruppe?: string) => void }>((set) => ({
  n: 0,
  springe: (ziel, gruppe) => set((s) => ({ ziel, gruppe, n: s.n + 1 })),
}));
/** Nach dem Aufklappen zum Ziel rollen. */
// nur den Rollbereich des Panels bewegen (scrollIntoView würde die ganze Seite mitverschieben)
export const rolleZu = (auswahl: string) => setTimeout(() => {
  const el = document.querySelector<HTMLElement>(auswahl);
  let box = el?.parentElement;
  while (box && !/auto|scroll/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
  if (el && box) box.scrollTo({ top: box.scrollTop + el.getBoundingClientRect().top - box.getBoundingClientRect().top, behavior: 'smooth' });
}, 80);

export function Zeichen({ art, titel, klasse = 'h-4 w-4 text-[10px]' }: { art: ZeichenArt; titel?: string; klasse?: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white ${klasse}`} style={{ background: ZEICHEN[art].farbe }} title={titel} data-zeichen={art}>
      {ZEICHEN[art].symbol}
    </span>
  );
}

/** A section with a title that folds its content away; the title is ordinary text size, with the number of entries. */
export function Abschnitt({ titel, zusatz, anzahl, offen = true, farbe, testid, children }: {
  titel: string; /** steht neben dem Titel, ausserhalb des Knopfs (z. B. ein Link) */ zusatz?: ReactNode; anzahl?: number; offen?: boolean; farbe?: string; testid?: string; children: ReactNode;
}) {
  const [auf, setAuf] = useState(offen);
  const Pfeil = auf ? ChevronDown : ChevronRight;
  const sprung = useSprung((s) => s.n);
  useEffect(() => {
    if (!testid || useSprung.getState().ziel !== testid) return;
    setAuf(true);
    rolleZu(`[data-testid="${testid}"]`);
  }, [sprung, testid]);
  return (
    <section className="border-b px-3 py-2" data-testid={testid}>
      <div className="flex items-center gap-1 text-sm font-semibold">
      <button type="button" className={`flex ${zusatz ? '' : 'w-full '}items-center gap-1.5 text-left text-sm font-semibold hover:text-primary`} aria-expanded={auf} onClick={() => setAuf(!auf)}>
        <Pfeil className="h-4 w-4 shrink-0" />
        <span>{titel}</span>
        {anzahl !== undefined && (
          <span className="ml-auto rounded-full px-2 py-0.5 text-xs font-medium" style={{ background: farbe ? `${farbe}1f` : 'hsl(var(--muted))', color: farbe }}>{anzahl}</span>
        )}
      </button>
      {zusatz}
      </div>
      {auf && <div className="mt-2">{children}</div>}
    </section>
  );
}

/** ZB.5: a better name for a GUID in a Hinweis: the name of the element in the loaded model (with «Gebäude», «Geschoss», «Raum»). */
export function nameImModell(guid: string): string | undefined {
  const art: Record<string, string> = { IFCBUILDING: 'Gebäude', IFCBUILDINGSTOREY: 'Geschoss', IFCSPACE: 'Raum', IFCSITE: 'Grundstück' };
  for (const { store } of gatherModelStores(useViewerStore.getState())) {
    const id = store.entities.getExpressIdByGlobalId(guid);
    if (id < 0) continue;
    const typ = (store.entities.getTypeName(id) ?? '').toUpperCase();
    const n = store.entities.getName(id);
    const a = art[typ] ?? typ.replace(/^IFC/, '');
    // UI.1: no IFC id as a name
    // KOR.4: «LongName (Name)» aus der räumlichen Struktur
    if (typ === 'IFCSPACE') { const r = raumAnzeigeName(raumNamenAusStruktur(store.spatialHierarchy?.project).get(id)?.longName, n); return r ? `Raum «${r}»` : 'Raum ohne Namen'; }
    return n ? `${a} «${n}»` : a;
  }
  return undefined;
}

/** David 16.12.: die Bauteile eines Hinweises mit Namen: «Raum «Empfang» (EG)», namenlos «Raum 2 (EG)», mehrere «3 Räume». */
function bauteilText(guids: readonly string[]): { text: string; guids: string[] } {
  const ART: Record<string, string> = { IFCSPACE: 'Raum', IFCBUILDINGSTOREY: 'Geschoss', IFCWALL: 'Wand', IFCWALLSTANDARDCASE: 'Wand', IFCROOF: 'Dach', IFCSLAB: 'Decke', IFCWINDOW: 'Fenster', IFCDOOR: 'Tür' };
  const treffer: Array<{ guid: string; typ: string; text: string }> = [];
  for (const { store } of gatherModelStores(useViewerStore.getState())) {
    const namen = raumNamenAusStruktur(store.spatialHierarchy?.project);
    for (const g of guids) {
      const id = store.entities.getExpressIdByGlobalId(g);
      if (id < 0) continue;
      const typ = (store.entities.getTypeName(id) ?? '').toUpperCase();
      if (typ === 'IFCBUILDING' || typ === 'IFCSITE' || typ === 'IFCPROJECT') continue;
      const sid = store.spatialHierarchy?.elementToStorey.get(id);
      const geschoss = sid === undefined ? '' : (namen.get(sid)?.name ?? '');
      let name = typ === 'IFCSPACE' ? raumAnzeigeName(namen.get(id)?.longName, store.entities.getName(id)) : store.entities.getName(id);
      const art = ART[typ] ?? 'Bauteil';
      if (typ === 'IFCSPACE' && !name) {
        const ohne = (store.getEntitiesByType('IfcSpace')).filter((e) => store.spatialHierarchy?.elementToStorey.get(e.expressId) === sid);
        treffer.push({ guid: g, typ: art, text: `Raum ${ohne.findIndex((e) => e.expressId === id) + 1}${geschoss ? ` (${geschoss})` : ''}` });
        continue;
      }
      name = typ === 'IFCBUILDINGSTOREY' ? (store.entities.getName(id) ?? '') : name;
      treffer.push({ guid: g, typ: art, text: typ === 'IFCBUILDINGSTOREY' ? `Geschoss ${name}` : `${art}${name ? ` «${name}»` : ''}${geschoss ? ` (${geschoss})` : ''}` });
    }
  }
  const arten = [...new Set(treffer.map((t) => t.typ))];
  const viele: Record<string, string> = { Raum: 'Räume', Geschoss: 'Geschosse', Wand: 'Wände', Dach: 'Dächer', Decke: 'Decken', Fenster: 'Fenster', Tür: 'Türen', Bauteil: 'Bauteile' };
  const text = treffer.length === 0 ? '' : treffer.length === 1 ? treffer[0]!.text : `${treffer.length} ${arten.length === 1 ? viele[arten[0]!] : 'Bauteile'}`;
  return { text, guids: treffer.map((t) => t.guid) };
}

/** David 16.12.: ein Hinweis wie eine Prüfzeile (Zeichen, Titel fett, darunter Wert und Satz), ohne Ortsangabe. */
function GruppeAnsicht({ g, art }: { g: HinweisGruppe; art: ZeichenArt }) {
  const bauteile = bauteilText([...new Set(g.zeilen.flatMap((z) => z.guids ?? []))]);
  const guids = bauteile.guids;
  const elemente = g.zeilen.flatMap((z) => z.elemente ?? []);
  const details = [...new Set(g.zeilen.flatMap((z) => z.details ?? []))];
  const werte = [...new Set([g.thema.startsWith(bauteile.text) || elemente.length ? '' : bauteile.text, ...g.zeilen.map((z) => z.detail)].filter(Boolean))];
  const saetze = [...new Set([...g.zeilen.flatMap((z) => z.saetze), ...g.saetze])];
  return (
    <li className={`flex min-w-0 items-start gap-2 border-t px-2 py-1.5 [overflow-wrap:anywhere] first:border-t-0 ${guids.length ? 'cursor-pointer hover:bg-muted/40' : ''}`}
      data-testid="hinweis-zeile" title={guids.length ? 'Anklicken: im 3D hervorheben' : undefined}
      onClick={(e) => { if (guids.length && !(e.target as HTMLElement).closest('a, button, details')) zeigeHinweisElemente(guids); }}>
      <Zeichen art={art} />
      <div className="min-w-0 flex-1">
        <div className="text-xs font-medium"><HinweisText text={g.thema} elemente={elemente} zeige={zeigeHinweisElemente} /><SoModellieren hinweis={`${g.thema} ${werte.join(' ')} ${saetze.join(' ')}`} /></div>
        {werte.length > 0 && <div className="text-xs">{werte.join(' · ')}</div>}
        {saetze.map((s, j) => <p key={j} className="mt-0.5 text-[11px] text-muted-foreground"><HinweisText text={s} elemente={elemente} zeige={zeigeHinweisElemente} /></p>)}
        {details.length > 0 && (
          <details className="mt-0.5 text-[11px] text-muted-foreground" data-testid="hinweis-details">
            <summary className="cursor-pointer underline underline-offset-2" onClick={(e) => e.stopPropagation()}>Einzelheiten</summary>
            {details.map((d) => <p key={d} className="mt-1">{d}</p>)}
          </details>
        )}
      </div>
    </li>
  );
}

function GruppenListe({ gruppen, art, testid }: { gruppen: HinweisGruppe[]; art: ZeichenArt; testid: string }) {
  return (
    <ul className="rounded-md border" data-testid={testid}>
      {gruppen.map((g) => <GruppeAnsicht key={g.thema} g={g} art={art} />)}
    </ul>
  );
}

function SeitenPlan({ p }: { p: Pruefergebnis }) {
  const linien = useMemo(() => seitenLinien(p), [p]);
  if (linien.length === 0) return null;
  const xs = linien.flatMap((l) => l.punkte.map((q) => q[0])), ys = linien.flatMap((l) => l.punkte.map((q) => q[1]));
  const x0 = Math.min(...xs) - 3, x1 = Math.max(...xs) + 3, y0 = Math.min(...ys) - 3, y1 = Math.max(...ys) + 3;
  const pkt = (q: [number, number]) => `${(q[0] - x0).toFixed(2)},${(y1 - q[1]).toFixed(2)}`;
  return (
    <svg viewBox={`0 0 ${(x1 - x0).toFixed(2)} ${(y1 - y0).toFixed(2)}`} className="mb-2 h-32 w-32 rounded border" data-testid="pruefergebnis-plan">
      {linien.map((l) => {
        const m = l.punkte.reduce((a, q) => [a[0] + q[0] / l.punkte.length, a[1] + q[1] / l.punkte.length], [0, 0]) as [number, number];
        const [mx, my] = pkt(m).split(',').map(Number);
        return (
          <g key={l.fokus}>
            <polyline points={l.punkte.map(pkt).join(' ')} fill="none" stroke={FARBE[l.urteil]} strokeWidth={0.6} data-urteil={l.urteil} />
            <text x={mx} y={my} fontSize={1.8} textAnchor="middle" dominantBaseline="middle">{l.nr}</text>
          </g>
        );
      })}
    </svg>
  );
}

/** All rows of the package (verdicts, R3, states), with the filter of the dialog and the plan of the sides. */
function AlleZeilen({ paket }: { paket: Pruefergebnis }) {
  const [zeige, setZeige] = useState<Set<Gruppe>>(() => new Set(GRUPPEN));
  const z = zaehle(paket);
  const alle = useMemo(() => zeilen(paket).filter((r) => r.urteil !== 'nicht anwendbar'), [paket]);
  const reihen = useMemo(() => alle.filter((r) => zeige.has(gruppeVon(r.urteil))), [alle, zeige]);
  const anzahl: Record<Gruppe, number> = { 'geprüft': z.pruefknoten, 'nicht geregelt': z.nichtGeregelt, 'keine Linie vorhanden': z.keineLinie, 'nicht prüfbar': z.nichtPruefbar };
  const sprung = useSprung((s) => s.n);
  useEffect(() => { const g = useSprung.getState().gruppe as Gruppe | undefined; if (g && GRUPPEN.includes(g)) setZeige(new Set([g])); }, [sprung]);
  const schalte = (g: Gruppe) => setZeige((alt) => { const n = new Set(alt); if (n.has(g)) n.delete(g); else n.add(g); return n; });
  return (
    <div className="text-xs">
      <SeitenPlan p={paket} />
      <div className="mb-1 grid grid-cols-3 gap-1.5" data-testid="pruefergebnis-filter">
        {GRUPPEN.map((g) => (
          <label key={g} className={`cursor-pointer rounded-md border px-2 py-1.5 text-center ${zeige.has(g) ? '' : 'opacity-40'}`}>
            <input type="checkbox" className="sr-only" checked={zeige.has(g)} onChange={() => schalte(g)} data-testid={`filter-${g.replace(/ /g, '-')}`} />
            <div className="flex items-center justify-center gap-1">
              {g === 'nicht prüfbar' && <Zeichen art="nichtPruefbar" />}
              <span className="text-lg font-semibold tabular-nums leading-none">{anzahl[g]}</span>
            </div>
            <div className="mt-0.5 text-xs">{g}</div>
          </label>
        ))}
      </div>
      <p className="mb-2 text-muted-foreground">{reihen.length} von {alle.length} Zeilen</p>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-xs" data-testid="baurecht-panel-urteile">
          <thead className="sticky top-0 bg-background">
            <tr className="border-b text-left"><th className="py-1 pr-2">Prüfgrösse</th><th className="pr-2 text-right">Ist</th><th className="pr-2 text-right">Grenze</th><th className="pr-2">Zustand</th><th className="pr-2" title="Rechtsgrundlage des Grundwerts (ivhb:rechtsgrundlage): Gesetzesstelle mit Link oder Begründung">Rechtsgrundlage</th><th>Grund</th></tr>
          </thead>
          <tbody>
            {reihen.map((r, i) => (
              <tr key={`${r.mass}${r.fokus}${i}`} className="border-b align-top">
                <td className="py-1 pr-2">{r.mass ? massName(r.mass) : '–'}</td>
                <td className="pr-2 text-right tabular-nums">{zahl(r.ist)}</td>
                <td className="pr-2 text-right tabular-nums">{zahl(r.grenze)}</td>
                <td className="pr-2 font-medium" style={{ color: FARBE[r.urteil] }}>{r.urteil}</td>
                <td className="pr-2" data-testid="zeile-rechtsgrundlage">{r.fundstelle || r.rechtsgrundlage ? <RechtsgrundlageText rg={vereinigteRechtsgrundlagen({ fundstellen: r.fundstelle ? [r.fundstelle] : [], rechtsgrundlagen: r.rechtsgrundlage })} /> : ''}</td>
                <td className="text-foreground/80">{r.grund ?? ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** The counts of the package in words, the basis of the limits (ZB.2) and, small, where the package comes from. */
export function PaketUebersicht({ paket, punktTitel = [] }: { paket: Pruefergebnis; punktTitel?: readonly string[] }) {
  useOntologie();   // HOST.2: die Zeile «Zonengraph …» braucht die Zonendateien aus dem Netz
  const z = zaehle(paket);
  const springe = useSprung((s) => s.springe);
  // HZU.1: die Kachel zählt alle Hinweise; sie springt zu denen bei den Prüfungen, sonst zu den allgemeinen
  const hinweise = paket.hinweise.filter((h) => !HINWEIS_WEG.test(h.text));
  const beiPruefung = hinweise.some((h) => pruefungZuHinweis(h, punktTitel).length > 0);
  const kachel = (n: number, text: string, art: ZeichenArt, testid: string, ziel: () => void) => (
    <button type="button" disabled={n === 0} onClick={ziel} title={n ? 'Zum Abschnitt springen' : undefined}
      className="rounded-md border px-2 py-1.5 text-center enabled:hover:bg-muted/40" data-testid={testid}>
      <div className="flex items-center justify-center gap-1">
        <Zeichen art={art} />
        <span className={`text-lg font-semibold tabular-nums leading-none ${art === 'nichtPruefbar' ? 'dark:brightness-[2.4]' : ''}`} style={{ color: ZEICHEN[art].farbe }}>{n}</span>
      </div>
      <div className="mt-0.5 text-xs underline-offset-2">{text}</div>
    </button>
  );
  // UI.1: one line, the zone and where its limits come from; «durchgesehen» only when every value of the zone file says so (ZB.2).
  const zoneLauf = paket.kopf.zone;   // the zone of the run; only a package without one (Prüfdienst) goes by the model name
  const zg = zoneLauf ? zielbildZonendatei(zoneLauf.gemeinde, zoneLauf.code) : zonengraphFuerModell(paket.kopf.modell);
  const zonenName = zoneLauf ? `${zoneLauf.gemeinde} ${zoneLauf.code}` : zg ? `${zg.gemeinde} ${zg.code}` : 'unbekannt';
  const staende = zg ? pruefstaende(zg.text) : {};
  const alleGesehen = Object.keys(staende).length > 0 && Object.keys(staende).every((k) => k === 'durchgesehen' || k === 'bestaetigt');
  const lokal = zg && zoneIstLokal(zg.gemeinde, zg.code);   // UI.33
  const quelle = paket.kopf.grundlage === 'atlas' ? 'Atlas, unverbindlich'
    : lokal ? LOKALE_ZONE_TEXT
    : !zg ? 'Prüfstand unbekannt' : alleGesehen ? 'Zonendatei, gegen BZO durchgesehen' : 'Zonendatei, Entwurf';
  const nichtRelevant = [
    { n: z.nichtGeregelt, text: 'nicht geregelt', testid: 'zahl-nicht-geregelt', ziel: () => springe('abschnitt-alle', 'nicht geregelt') },
    { n: z.nichtAnwendbar, text: 'nicht anwendbar', testid: 'zahl-nicht-anwendbar', ziel: () => springe('abschnitt-ivhb', 'nicht anwendbar') },
    { n: z.keineLinie, text: 'keine Linie', testid: 'zahl-keine-linie', ziel: () => springe('abschnitt-alle', 'keine Linie vorhanden') },
  ].filter((x) => x.n > 0);
  return (
    <div className="space-y-2 px-3 py-2" data-testid="pruefergebnis-kopf">
      <div className="grid grid-cols-4 gap-1.5">
        {kachel(z.verletzt, 'verletzt', 'verletzt', 'zahl-verletzt', () => springe('verletzt'))}
        {kachel(z.erfuellt, 'erfüllt', 'ok', 'zahl-erfuellt', () => springe('abschnitt-ivhb'))}
        {kachel(z.nichtPruefbar, 'nicht prüfbar', 'nichtPruefbar', 'zahl-nicht-pruefbar', () => springe('abschnitt-r3'))}
        {kachel(hinweise.length, 'Hinweise', 'hinweis', 'zahl-hinweise', () => springe(beiPruefung ? 'hinweise' : 'abschnitt-hinweise'))}
      </div>
      {/* David 16.12.: was kein Urteil trägt, als eine graue Zeile statt drei Kacheln */}
      {nichtRelevant.length > 0 && (
        <p className="text-[11px] text-muted-foreground" data-testid="pruefergebnis-nicht-relevant">
          {nichtRelevant.reduce((s, x) => s + x.n, 0)} nicht relevant (
          {nichtRelevant.map((x, i) => (
            <Fragment key={x.text}>
              {i > 0 && ' · '}
              <button type="button" className="underline underline-offset-2" title="Zum Abschnitt springen" data-testid={x.testid} onClick={x.ziel}>{x.n} {x.text}</button>
            </Fragment>
          ))}
          )
        </p>
      )}
      <p className="rounded border px-2 py-1 text-xs" data-testid="pruefergebnis-grundlage">
        <span className="font-medium">Prüfgrundlage:</span> Modell {paket.kopf.modell} · Zone {zonenName} · {quelle}{ONTOLOGIE_HINWEIS ? <> · <span className="font-medium">{ONTOLOGIE_HINWEIS}</span></> : null}
      </p>
    </div>
  );
}

/**
 * Below the IVHB chapters: R3 (nicht prüfbar), the Hinweise about the model, the Hinweise on rules not checked, and all rows
 * (UI.1: one place, readable: grouped by topic and place, ordinary text size, sentences on their own line, long lists folded).
 */
export function PaketErgebnis({ paket, punktTitel = [] }: { paket: Pruefergebnis; /** KOR.4: Titel der Prüfungen, deren Hinweise dort stehen */ punktTitel?: readonly string[] }) {
  const h = useMemo(() => gegliederteHinweise(paket, nameImModell, punktTitel), [paket, punktTitel]);
  const r3 = useMemo(() => gegliederteR3(paket, nameImModell), [paket]);
  const n = (gs: HinweisGruppe[]) => gs.reduce((s, g) => s + g.anzahl, 0);
  const z = zaehle(paket);
  return (
    <>
      {r3.length > 0 && (
        <Abschnitt titel="Nicht prüfbar" anzahl={paket.r3.length} farbe={FARBE['nicht prüfbar']} testid="abschnitt-r3">
          <p className="mb-2 text-xs text-foreground/80">Hier fehlt etwas im Modell oder in den Daten; das Mass ist nicht beurteilt.</p>
          <GruppenListe gruppen={r3} art="nichtPruefbar" testid="r3-liste" />
        </Abschnitt>
      )}
      {/* KOR.4 (David 11.12.): die Hinweise einer Prüfung stehen bei ihr; hier nur, was zu keiner Prüfung gehört */}
      {h.zumModell.length + h.nichtGeprueft.length > 0 && (
        <Abschnitt titel="Allgemeine Hinweise" anzahl={n(h.zumModell) + n(h.nichtGeprueft)} farbe={ZEICHEN.hinweis.farbe} testid="abschnitt-hinweise">
          {h.zumModell.length > 0 && <GruppenListe gruppen={h.zumModell} art="hinweis" testid="hinweise-liste" />}
          {h.nichtGeprueft.length > 0 && (
            <>
              <p className="mb-2 mt-2 text-xs text-foreground/80">Nicht oder nur teilweise geprüft: bitte am Plan oder im Gesuch prüfen.</p>
              <GruppenListe gruppen={h.nichtGeprueft} art="nichtPruefbar" testid="nicht-geprueft-liste" />
            </>
          )}
        </Abschnitt>
      )}
      <Abschnitt titel="Alle Zeilen" anzahl={z.pruefknoten + z.nichtPruefbar + z.nichtGeregelt + z.keineLinie} offen={false} testid="abschnitt-alle">
        <AlleZeilen paket={paket} />
      </Abschnitt>
    </>
  );
}

/**
 * ZB.2/ZB.5: name of the loaded model: the one chosen, else the active or selected model of the federation, else the only one,
 * else ?model=. With several models and none chosen, an error asking for a choice. The name is checked (modellName).
 */
function geladenesModell(wahl?: string): { name: string } | { fehler: string } {
  const s = useViewerStore.getState();
  const modelle = [...s.models.values()].map((m) => ({ id: m.id, name: m.name }));
  const m = modelle.find((x) => x.id === wahl) ?? gewaehltesModell(modelle, s.activeModelId, s.selectedEntity?.modelId);
  if (!m && modelle.length > 1) return { fehler: `${modelle.length} Modelle geladen: bitte oben das Modell wählen, zu dem das Paket gehört.` };
  const n = m?.name ?? new URLSearchParams(window.location.search).get('model') ?? undefined;
  if (!n) return { fehler: 'Kein Modell geladen: erst ein Modell öffnen.' };
  try { return { name: modellName(n) }; } catch (e) { return { fehler: e instanceof Error ? e.message : String(e) }; }
}

/** «Für Tests» (TS.V11): the package of the Prüfdienst for the loaded model, a package file, colouring, lines on the terrain. */
export function PaketFuerTests() {
  const { paket, url } = usePaketAnzeige();
  const [gefaerbt, setGefaerbt] = useState<{ gefunden: number; von: number; bauteile: number } | undefined>();
  const [linien, setLinien] = useState<{ segmente: number; dreiecke: number; gemeinde: string } | undefined>();
  const [grundlage, setGrundlage] = useState<Grundlage>('zonengraph');
  // ZB.5 (7): with several federated models, the model the package belongs to is chosen here
  const modelle = useViewerStore((s) => s.models);
  const [modellWahl, setModellWahl] = useState<string | undefined>();
  const fehler = (f: string) => usePaketAnzeige.getState().setze({ ...usePaketAnzeige.getState(), fehler: f });

  /** ZB.2: the package of the Prüfdienst for the loaded model (the viewer does not measure; without a package nothing is judged). */
  const ladeZumModell = async () => {
    const modell = geladenesModell(modellWahl);
    if ('fehler' in modell) { usePaketAnzeige.getState().setze({ fehler: modell.fehler }); return; }
    const r = await ladePaketZumModell(modell.name, grundlage, (u) => fetch(u), window.location.href);
    if ('fehler' in r) { usePaketAnzeige.getState().setze({ fehler: r.fehler }); return; }
    usePaketAnzeige.getState().setze({ paket: r.paket, url: r.href, fehler: undefined });
    setGefaerbt(undefined);
  };

  const faerbe = () => {
    if (!paket) return;
    const state = useViewerStore.getState();
    const urteile = elementUrteile(paket);
    const farben = new Map<number, [number, number, number, number]>();
    let gefunden = 0;
    for (const { modelId, store } of gatherModelStores(state)) {
      // IfcBuilding and IfcBuildingStorey have no mesh: their verdict goes to the elements they contain. The more specific focus
      // wins (building, then storey, then the element itself), as in the own check before VA.1.
      const ebenen: Array<Array<[number[], Urteil]>> = [[], [], []];
      for (const [guid, u] of urteile) {
        const id = store.entities.getExpressIdByGlobalId(guid);
        if (id < 0) continue;
        gefunden++;
        const typ = store.entities.getTypeName(id) ?? '';
        const h = store.spatialHierarchy;
        if (/^IfcBuildingStorey$/i.test(typ)) ebenen[1].push([h?.getStoreyElements(id) ?? [], u]);
        else if (/^IfcBuilding$/i.test(typ)) ebenen[0].push([store.getEntitiesByType('IfcBuildingStorey').flatMap((s) => h?.getStoreyElements(s.expressId) ?? []), u]);
        else ebenen[2].push([[id], u]);
      }
      for (const ebene of ebenen) for (const [ids, u] of ebene) for (const id of ids) farben.set(state.toGlobalId(modelId, id), RGBA[u]);
    }
    state.setGhostExceptEntities(new Set(farben.keys()));
    state.setPendingColorUpdates(farben);
    setGefaerbt({ gefunden, von: urteile.size, bauteile: farben.size });
  };

  /** DL.1: lines on the terrain (display only). The package names the file relative to itself; loaded from a URL it is fetched
   *  next to the package, otherwise from the second file field. */
  const zeigeLinien = async (text?: string) => {
    try {
      let t = text;
      if (t === undefined) {
        if (!paket?.terrainlinien || !url) throw new Error('Terrainlinien: Datei wählen (das Paket wurde nicht über eine Adresse geladen).');
        const href = gleicherUrsprung(new URL(paket.terrainlinien.datei, url).href);
        if (!href) throw new Error('Terrainlinien: nur Adressen dieses Viewers.');
        const r = await fetch(href);
        if (!r.ok) throw new Error(`Terrainlinien: ${r.status} ${r.statusText}`);
        t = await r.text();
      }
      const d = liesTerrainlinien(t);
      const state = useViewerStore.getState();
      const anchor = selectAnchorGeoref({
        models: state.models,
        legacyDataStore: state.ifcDataStore as IfcDataStore | null,
        legacyCoordinateInfo: state.geometryResult?.coordinateInfo,
        anchorModelIdOverride: state.anchorModelIdOverride,
        georefMutations: state.georefMutations,
      });
      if (!anchor) throw new Error('Terrainlinien: das Modell hat keine Georeferenz.');
      const off = totalYupOffset(anchor.coordinateInfo);
      const origin = { x: -off.x, y: -off.y, z: -off.z };
      const { projectedCRS, lengthUnitScale } = anchor.eff;
      const punkte = allePunkte(d);
      const lage = await Promise.all(punkte.map(async ([e, n, h]) => {
        const p = await reprojectLv95ToPoint(e, n, projectedCRS, lengthUnitScale);
        return p ? projectedPointToViewer({ ...p, height: metersToMapUnits(h, projectedCRS, lengthUnitScale) }, anchor.eff, origin) : undefined;
      }));
      const karte = new Map(punkte.map(([e, n, h], i) => [`${e},${n},${h}`, lage[i]]));
      const ab = (e: number, n: number, h: number) => karte.get(`${e},${n},${h}`);
      const { eigene, andere, segmente } = linienListen(d, ab);
      const mesh = terrainMesh(d, ab, TERRAIN_FARBE, TERRAIN_OVERLAY_EXPRESS_ID);
      umgebung3dSetzen({ eigene, nachbarn: andere, gelaende: mesh });
      setLinien({ segmente, dreiecke: mesh.indices.length / 3, gemeinde: d.gemeinde });
    } catch (e) {
      fehler(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="mt-1 space-y-2">
      <div className="space-y-1 rounded-md border border-input p-2 text-xs" role="radiogroup" aria-label="Grundlage" data-testid="grundlage-auswahl">
        <div className="font-medium">Paket des Prüfdienstes (der Viewer misst nicht; Messwerte aus dem Paket)</div>
        <label className="flex items-center gap-2">
          <input type="radio" name="pruef-grundlage" checked={grundlage === 'zonengraph'} onChange={() => setGrundlage('zonengraph')} data-testid="grundlage-zonengraph" />
          <span>(a) {GRUNDLAGE_TITEL.zonengraph}</span>
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="pruef-grundlage" checked={grundlage === 'atlas'} onChange={() => setGrundlage('atlas')} data-testid="grundlage-atlas" />
          <span>(b) {GRUNDLAGE_TITEL.atlas} ({VERMERK.atlas})</span>
        </label>
        {modelle.size > 1 && (
          <label className="flex items-center gap-2">
            <span>Modell:</span>
            <select className="h-6 rounded border border-input bg-background px-1" value={modellWahl ?? ''} onChange={(e) => setModellWahl(e.target.value || undefined)} data-testid="paket-modell-wahl">
              <option value="">(aktives oder ausgewähltes Modell)</option>
              {[...modelle.values()].map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </label>
        )}
        <Button type="button" size="sm" className="h-6 px-2 text-xs" onClick={() => void ladeZumModell()} data-testid="paket-zum-modell">Paket zum geladenen Modell laden</Button>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span>Paket aus Datei:</span>
        <input type="file" accept=".json,application/json" className="text-xs" data-testid="pruefergebnis-datei"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) f.text().then((t) => nimm(t)); }} />
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Button type="button" size="sm" variant="outline" className="h-6 px-2 text-xs" disabled={!paket} onClick={faerbe} data-testid="pruefergebnis-einfaerben">Im Modell einfärben</Button>
        {gefaerbt && <span className="text-foreground/80">{gefaerbt.gefunden} von {gefaerbt.von} Fokus-Elementen im Modell gefunden, {gefaerbt.bauteile} Bauteile eingefärbt</span>}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Button type="button" size="sm" variant="outline" className="h-6 px-2 text-xs" disabled={!paket?.terrainlinien} onClick={() => zeigeLinien()} data-testid="terrainlinien-zeigen">
          Linien auf dem Terrain
        </Button>
        <span>oder Datei:</span>
        <input type="file" accept=".json,application/json" className="text-xs" data-testid="terrainlinien-datei"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) f.text().then(zeigeLinien); }} />
        {linien && <span className="text-foreground/80" data-testid="terrainlinien-stand">{linien.gemeinde}: {linien.segmente} Liniensegmente, Terrain {linien.dreiecke} Dreiecke (swissALTI3D, nur Anzeige)</span>}
      </div>
      {paket && (
        <p className="text-xs text-foreground/80" data-testid="pruefergebnis-herkunft">
          Paket: Dienst-Commit {paket.kopf.commit}{paket.kopf.sauber ? '' : ' (nicht sauber)'} · Ontologie {paket.kopf.ontologieHash} · Messwerte {paket.kopf.messwerte} ({paket.kopf.messwerteHash}) · {paket.kopf.zeit}
        </p>
      )}
    </div>
  );
}
