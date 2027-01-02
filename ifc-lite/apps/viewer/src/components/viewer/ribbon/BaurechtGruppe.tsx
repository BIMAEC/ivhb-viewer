/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** Baurecht fork (UPD.2): the fork's group on the Analyze tab, kept apart from LTplus's AnalyzeTab (one mount there). */
import { lazy, Suspense, useState } from 'react';
import { createPortal } from 'react-dom';
import { oeffneRichtlinie } from '@/lib/richtlinie/richtlinie';
import { BookOpen, CircleHelp, ExternalLink, GitCompareArrows, MessageCircleQuestion, Terminal, X } from 'lucide-react';
import { registerEnglish, type TranslationKey } from '@/i18n';
import { WORKSPACE_PANELS } from '@/lib/panels/registry';
import { TOUR_REGISTRY } from '@/lib/tours/registry';
import { useViewerStore } from '@/store';
import { BAURECHT_ANKER, BAURECHT_TOUR } from '@/lib/tours/tours/baurecht';
import { IdsRibbonKnopf, IdsSpeichernKnopf } from '../IdsFuerPruefung';
import { FassungWahl, PruefenKnopf } from '../KernPruefung';
import { ValidierenErklaerung, ZoneErkundenKnopf } from '../ZoneErkunden';
import { BaurechtErklaerung } from '../welcome/BaurechtWelcome';
import { oeffneAtlas } from '../AtlasChatFenster';
import { RibbonLargeButton } from './BaurechtKnopf';
import { RibbonGroup, RibbonGroupDivider } from './primitives';

// The fork's panel titles are fixed German text used as their own key: give the catalogue that text.
for (const { id, titleKey } of WORKSPACE_PANELS) {
  if (id === 'baurecht' || id === 'atlas' || id === 'idsPruefung') registerEnglish({ [titleKey]: titleKey } as Partial<Record<TranslationKey, string>>);
}

/** Opens the 3D Modellierungsrichtlinie (static HTML in `public/richtlinie/3d`) in a panel over the viewer (RichtlinieHost). */
function RichtlinieKnopf() {
  return (
    <RibbonLargeButton icon={BookOpen} label="Modellierungsrichtlinie" tooltip="Modellierungsrichtlinie (3D) als Fenster über der Ansicht öffnen"
      onClick={() => oeffneRichtlinie()} />
  );
}

// UI.5 (David 12.12.): the tour of the Baurechtsprüfung is added here so that the registry (LTplus) stays as it is
if (!TOUR_REGISTRY.some((t) => t.id === BAURECHT_TOUR.id)) (TOUR_REGISTRY as unknown as unknown[]).unshift(BAURECHT_TOUR);

/** UI.3 (David 12.12.): a panel over the viewer with a close button (Erklärung, CLI / MCP). */
/** UI.3 (David 15.12.): `neuerTab` = Adresse der Seite, dann steht oben der Knopf «In neuem Tab öffnen». */
export function PanelUeber({ titel, onClose, neuerTab, children }: { titel: string; onClose: () => void; neuerTab?: string; children: React.ReactNode }) {
  return createPortal(
    // David 02.01.2027: auch aus dem Info-Fenster (modal) heraus bedienbar: dieses sperrt sonst Klicks und Mausrad ausserhalb von sich
    <div className="pointer-events-auto fixed inset-x-4 bottom-8 top-24 z-[1000] flex flex-col overflow-hidden rounded-md border bg-background shadow-2xl" onWheel={(e) => e.stopPropagation()} onTouchMove={(e) => e.stopPropagation()} role="dialog" aria-label={titel}>
      <div className="flex items-center justify-between border-b px-3 py-1.5 text-sm font-medium">
        {titel}
        <span className="flex items-center gap-1">
          {neuerTab && <a href={neuerTab} target="_blank" rel="noopener" className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-xs font-normal hover:bg-muted" title="In neuem Tab öffnen"><ExternalLink className="h-3.5 w-3.5" />In neuem Tab öffnen</a>}
          <button type="button" aria-label="Schliessen" title="Schliessen" className="rounded p-1 hover:bg-muted" onClick={onClose}><X className="h-4 w-4" /></button>
        </span>
      </div>
      {children}
    </div>,
    document.body,
  );
}

/** MCP.1 (David 15.12.): the explanation in a panel over the viewer, the same text as on the start screen (BaurechtErklaerung, one source). */
export function ErklaerungFenster({ onClose }: { onClose: () => void }) {
  return (
    <PanelUeber titel="Erklärung" onClose={onClose}>
      <div className="min-h-0 flex-1 overflow-auto bg-background"><div className="mx-auto max-w-[720px] px-6 py-6"><BaurechtErklaerung onClose={onClose} /></div></div>
    </PanelUeber>
  );
}

/** UI.3 (David 12.12.): the button «Erklärung». */
function ErklaerungKnopf() {
  const [offen, setOffen] = useState(false);
  return (
    <>
      <RibbonLargeButton icon={CircleHelp} label="Erklärung" tooltip="Was geprüft wird, Ablauf, Farben und Grenzen" data-tour={BAURECHT_ANKER.erklaerung} onClick={() => setOffen(true)} />
      {offen && <ErklaerungFenster onClose={() => setOffen(false)} />}
    </>
  );
}


// UI.3 (David 15.12.): die Seite «CLI / MCP» kommt als Teil des Viewers (nicht mehr als iframe, der den ganzen Viewer ein zweites Mal lud) und hell
const McpSeite = lazy(() => import('../../mcp/BaurechtMcpSeite').then((m) => ({ default: m.BaurechtMcpSeite })));

/** UI.4 (David 12.12.): short note on the check without the viewer (CLI) and on the MCP server of ifc-lite; from the READMEs and the CLI usage text. */
function CliKnopf() {
  const [offen, setOffen] = useState(false);
  return (
    <>
      <RibbonLargeButton icon={Terminal} label="CLI / MCP" tooltip="Prüfung ohne Viewer (CLI) und MCP-Server zum Abfragen von IFC-Modellen" onClick={() => setOffen(true)} />
      {offen && (
        <PanelUeber titel="CLI / MCP" neuerTab="/mcp" onClose={() => setOffen(false)}>
          <div className="min-h-0 flex-1 overflow-auto bg-white">
            <Suspense fallback={<div className="p-6 text-sm text-neutral-500">Lädt …</div>}><McpSeite eingebettet /></Suspense>
          </div>
        </PanelUeber>
      )}
    </>
  );
}

/** UI.1: a group with a small heading under its buttons. */
function Abschnitt({ titel, anker, ohneText, liste, children }: { titel: string; anker?: string; ohneText?: boolean; liste?: boolean; children: React.ReactNode }) {
  if (liste) {
    return (
      <section>
        <h3 className="mb-1.5 text-xs font-medium text-muted-foreground">{titel}</h3>
        <div className="grid grid-cols-2 gap-2 [&_button]:h-14 [&_button]:w-full [&_button]:border [&_button]:border-border [&_button]:text-xs">{children}</div>
      </section>
    );
  }
  return (
    // David 17.12.: das Band ist 48 px hoch; die Knöpfe 36 px, damit die Überschrift darunter Platz hat und nichts überlappt
    <div className="flex h-full shrink-0 flex-col items-center justify-start" data-tour={anker}>
      <RibbonGroup label={titel} className="!h-9 shrink-0 [&_button]:!h-9 [&_button]:!min-h-0 [&_button]:!gap-0 [&_button]:!py-0.5">{children}</RibbonGroup>
      <span className="pt-0.5 text-[9px] leading-none text-muted-foreground" aria-hidden={ohneText}>{ohneText ? '\u00a0' : titel}</span>
    </div>
  );
}

/** UI.23 (David 12.12.): Einstieg in das Panel «Modelle vergleichen» (zwei Fassungen eines Modells: Bauteile geändert, neu, entfernt); TB.1 (David 16.12.): im Register Datei statt Ansicht. */
export function VersionenGruppe() {
  return (
    <Abschnitt titel="Versionen">
      <RibbonLargeButton icon={GitCompareArrows} label="Modelle vergleichen" tooltip="Zwei Fassungen eines Modells vergleichen: Bauteile geändert, neu, entfernt"
        onClick={() => useViewerStore.getState().openPanelInHome('compare', 'ribbon')} />
    </Abschnitt>
  );
}

/** UI.1: the buttons of the register «Baurechtsprüfung» (BaurechtRegister). `liste`: als Blatt ohne Menüband (HandyRegister), Vorprüfung zuerst. */
export function BaurechtKnoepfe({ liste }: { liste?: boolean }) {
  const erklaerung = <Abschnitt titel="Erklärung" ohneText liste={liste}><ErklaerungKnopf /><CliKnopf /></Abschnitt>;
  const modellierung = <Abschnitt titel="Modellierung" anker={BAURECHT_ANKER.modellierung} liste={liste}><RichtlinieKnopf /><IdsSpeichernKnopf /></Abschnitt>;
  const vorpruefung = (
    <Abschnitt titel="Vorprüfung" anker={BAURECHT_ANKER.vorpruefung} liste={liste}>{liste ? <><PruefenKnopf /><IdsRibbonKnopf /></> : <><IdsRibbonKnopf /><PruefenKnopf /></>}
      <RibbonLargeButton icon={MessageCircleQuestion} label="Atlas" tooltip="Atlas-Chat: Fragen zum Baurecht" onClick={oeffneAtlas} />
      <FassungWahl /></Abschnitt>
  );
  if (liste) return <>{vorpruefung}{modellierung}{erklaerung}</>;
  return (
    // UI.1 (David 11.12.): Erklärung | Modellierung (Richtlinie, IDS) | Vorprüfung (IDS-Validierung, Baurechtsprüfung)
    <>
      {erklaerung}
      <RibbonGroupDivider />
      {modellierung}
      <RibbonGroupDivider />
      {vorpruefung}
    </>
  );
}

/** VAL.1 (David 16.12.): the register «Baurecht validieren»: the button and, beside it, what the register is for. Works without a model. */
export function ValidierenKnoepfe({ liste }: { liste?: boolean }) {
  if (liste) return <Abschnitt titel="Baurecht validieren" liste><ZoneErkundenKnopf /></Abschnitt>;
  return (
    <>
      {/* TB.1 (David 16.12.): ohne Überschrift darunter, der Knopf heisst schon «Baurecht validieren» */}
      <div className="flex h-full shrink-0" data-tour={BAURECHT_ANKER.zone}><RibbonGroup label="Baurecht validieren"><ZoneErkundenKnopf /></RibbonGroup></div>
      <RibbonGroupDivider />
      <div className="flex h-full max-w-[640px] shrink-0 items-center overflow-y-auto px-3"><ValidierenErklaerung className="text-[11px] leading-snug" /></div>
    </>
  );
}

/** LTplus's AnalyzeTab mounts this; UI.1 moved the buttons into their own register, so it adds nothing there. */
export function BaurechtGruppe() {
  return null;
}
