/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Baurecht fork (David 12.12.2026): the Info panel (key ?). «Über» names our viewer, «Lernen» points to our Rundgang and the
 * Erklärung, the header button explains the MCP server. The link to the third-party licences and the package list stay in `AboutTab`
 * (third-party licences) and are reused from there.
 */
import { useState } from 'react';
import { ExternalLink, Route, BookOpen } from 'lucide-react';
import { startTour } from '@/lib/tours/controller';
import { ONTOLOGIE_BASIS } from '@/lib/rdf/ontologieOnline';
import { PROTOTYP_VERSION } from '@/lib/prototyp-version';
import { ErklaerungFenster, PanelUeber } from './ribbon/BaurechtGruppe';
import { LizenzTeil } from './KeyboardShortcutsDialogTabs';

const Ext = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-muted-foreground transition-colors hover:text-foreground">{children}<ExternalLink className="h-3 w-3" /></a>
);

/** Kurzfassung der Ontologie-Version: die letzte Stelle der Basis-Adresse (1.0), sonst die ganze Basis */
const ONTOLOGIE_VERSION = ONTOLOGIE_BASIS.replace(/\/+$/, '').split('/').pop() ?? ONTOLOGIE_BASIS;
const MERKMALE = ['IFC2x3', 'IFC4', 'IFC4X3', 'IDS', 'Messungen', 'Schnitte', 'Eigenschaften'];

export function BaurechtAbout() {
  return (
    <div className="space-y-3">
      <div className="border-b pb-2 text-center">
        <h3 className="text-xl font-bold">ivhb-check.ch</h3>
        <p className="mt-0.5 text-xs text-muted-foreground">Version {PROTOTYP_VERSION} &middot; Ontologie {ONTOLOGIE_VERSION} &middot; Grundlage ifc-lite {__APP_VERSION__}</p>
        <p className="mt-1 text-xs text-muted-foreground">Liane Keller, David Müller &ndash; MSc VDC, FHNW, HS 2026</p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs">
        {/* LK.1: IVHB-IFC-Checker ist nicht öffentlich; das Prüfmodul liegt öffentlich in ivhb-check */}
        <Ext href="https://github.com/BIMAEC/ivhb-check/blob/main/docs/technik.md#aufbau">Prüfmodul</Ext>
        <Ext href="https://github.com/BIMAEC/ivhb-check">Viewer</Ext>
        <Ext href="https://w3id.org/ivhb">Ontologie</Ext>
        <Ext href="https://www.ifclite.com/">ifc-lite (Original von LTplus, im Browser)</Ext>
      </div>
      <p className="text-center text-xs text-muted-foreground">
        Lizenzen: Ontologie CC BY 4.0, Prüfmodul MPL-2.0, Viewer MPL-2.0 (Fork von ifc-lite).
        Basiert auf <a href="https://github.com/LTplus-AG/ifc-lite" target="_blank" rel="noopener noreferrer" className="underline hover:text-foreground">ifc-lite</a>.
      </p>
      <div className="flex flex-wrap justify-center gap-1 border-t pt-2">
        {MERKMALE.map((m) => <span key={m} className="rounded-full bg-muted/60 px-2 py-0.5 text-2xs text-muted-foreground">{m}</span>)}
      </div>
      <LizenzTeil />
    </div>
  );
}

export function BaurechtLernen({ onClose }: { onClose: () => void }) {
  const [ganz, setGanz] = useState(false);
  return (
    <div className="space-y-4 text-sm">
      <section>
        <h3 className="flex items-center gap-1.5 font-medium"><Route className="h-4 w-4" />Rundgang</h3>
        <p className="mt-1 text-muted-foreground">Ein kurzer Rundgang führt durch die Schritte der Baurechtsvorprüfung: Modell öffnen, IDS-Validierung, Prüfung, Ergebnisse.</p>
        <button type="button" className="mt-1.5 font-medium text-primary underline-offset-2 hover:underline" onClick={() => { onClose(); startTour('baurecht', 'learn'); }}>Rundgang starten</button>
      </section>
      <section>
        <h3 className="flex items-center gap-1.5 font-medium"><BookOpen className="h-4 w-4" />Erklärung</h3>
        <p className="mt-1 text-muted-foreground">Die ganze Erklärung zeigt, was die Prüfung misst, wie sie vorgeht und was die Ergebnisse bedeuten.</p>
        <button type="button" className="mt-1.5 font-medium text-primary underline-offset-2 hover:underline" onClick={() => setGanz(true)}>Ganze Erklärung</button>
      </section>
      {ganz && <ErklaerungFenster onClose={() => { setGanz(false); onClose(); }} />}
    </div>
  );
}

/** Kopfknopf: kurze Erklärung zum MCP-Server (Aussagen aus packages/mcp/README.md) */
export function BaurechtMcpKnopf() {
  const [offen, setOffen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOffen(true)} className="inline-flex min-w-0 items-center gap-1.5 border border-input px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent">
        <span className="truncate">Mit KI-Assistent abfragen</span>
      </button>
      {offen && (
        <PanelUeber titel="Mit KI-Assistent abfragen" onClose={() => setOffen(false)}>
          <iframe title="CLI und MCP" src="/mcp" className="min-h-0 flex-1 border-0 bg-black" />
        </PanelUeber>
      )}
    </>
  );
}
