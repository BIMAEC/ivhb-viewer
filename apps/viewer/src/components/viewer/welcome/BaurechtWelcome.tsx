/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Baurecht fork (UI.7, David 12.12.2026): the start screen. Right of «Modell öffnen» a short version of the Erklärung (instead of
 * the ifc-lite layer picture) and the line «Neu hier? Rundgang starten» (instead of the ifc-lite link line). MCP.1: BaurechtErklaerung
 * is also the window «Erklärung» (one source).
 */
import { startTour } from '@/lib/tours/controller';
import { RICHTLINIE_SEITE } from '@/lib/richtlinie/richtlinie';
import { BAURECHT_TAB, VALIDIEREN_TAB } from '@/lib/pruefergebnis/pruefmodus';
import { useViewerStore } from '@/store';
import { ladeIdsHerunter } from '../IdsFuerPruefung';

export function BaurechtNeuHier() {
  return (
    <p className="mt-6 text-xs text-muted-foreground">
      Neu hier?{' '}
      <button type="button" className="font-medium text-primary underline-offset-2 hover:underline" onClick={() => startTour('baurecht', 'invite')}>Rundgang starten</button>
      {' · '}
      <a className="font-medium text-primary underline-offset-2 hover:underline" href="/zone" target="_blank" rel="noopener">Baurecht validieren (ohne Modell)</a>
    </p>
  );
}

// MCP.1 (David 15.12.): «diese erklärung kürzen», «nicht doppelt haben»: der eine Text der Erklärung, im Startbildschirm und im
// Fenster «Erklärung» (statt public/erklaerung/index.html); mit Links zu Modellierungsrichtlinie, IDS-Datei, Register, Rundgang und /mcp.
const LINK = 'font-medium text-primary underline-offset-2 hover:underline';

/** Die Erklärung der Prüfung. `onClose`: im Fenster, das sich vor Rundgang und Registerwechsel schliesst. */
export function BaurechtErklaerung({ onClose }: { onClose?: () => void } = {}) {
  const zumRegister = () => { onClose?.(); useViewerStore.getState().setRibbonTab(BAURECHT_TAB); };
  const Knopf = ({ onClick, children }: { onClick: () => void; children: React.ReactNode }) => (
    <button type="button" className={LINK} onClick={onClick}>{children}</button>
  );
  return (
    <div className="space-y-3 text-sm leading-relaxed" data-baurecht-erklaerung="">
      <h2 className="text-lg font-semibold">Baurechtsprüfung</h2>
      <p className="text-muted-foreground">Die Prüfung misst Ihr IFC-Modell und vergleicht die Werte mit IVHB, PBG/ABV Zürich und der BZO Ihrer Gemeinde. Begriffe und Regeln: <a className="underline" href="https://w3id.org/ivhb" target="_blank" rel="noopener noreferrer">w3id.org/ivhb</a>.</p>
      <section>
        <h3 className="font-medium">So gehen Sie vor</h3>
        <ol className="list-decimal space-y-0.5 pl-5 text-muted-foreground">
          <li>Georeferenziertes IFC-Modell öffnen (nach den <a className={LINK} href={RICHTLINIE_SEITE} target="_blank" rel="noopener">Modellanforderungen</a>; Angaben in der <Knopf onClick={ladeIdsHerunter}>IDS-Datei</Knopf>).</li>
          <li><Knopf onClick={zumRegister}>IDS-Validierung</Knopf>: zeigt fehlende Angaben.</li>
          <li><Knopf onClick={zumRegister}>Baurechtsprüfung</Knopf>: holt Parzelle, Zone, Nachbarn und Terrain aus den Geodiensten und prüft.</li>
        </ol>
      </section>
      <section>
        <h3 className="font-medium">Ergebnis lesen</h3>
        <ul className="list-disc space-y-0.5 pl-5 text-muted-foreground">
          <li><b>verletzt</b> / <b>erfüllt</b>: Grenzwert nicht eingehalten / eingehalten.</li>
          <li><b>nicht geprüft</b>: Grenzwert, Angabe oder Plan fehlt – heisst nicht «in Ordnung».</li>
          <li><b>Hinweis</b>: selbst ansehen, kein Urteil.</li>
        </ul>
        <p className="mt-1 text-muted-foreground">Ein Klick auf eine Prüfung zeigt die Messlinie im 3D.</p>
      </section>
      <section>
        <h3 className="font-medium">Zonenwerte</h3>
        <p className="text-muted-foreground">Verifiziert für Bassersdorf, Dürnten, Elgg, Embrach, Neftenbach und Richterswil. Für andere Zonen schlägt Atlas Werte vor, die ein Mensch an der BZO prüft: Register <Knopf onClick={() => { onClose?.(); useViewerStore.getState().setRibbonTab(VALIDIEREN_TAB); }}>Baurecht validieren</Knopf>.</p>
      </section>
      <section>
        <h3 className="font-medium">Grenzen der Prüfung</h3>
        <ul className="list-disc space-y-0.5 pl-5 text-muted-foreground">
          <li>Terrain: swissALTI3D (swisstopo) wird als massgebendes Terrain angenommen; Abweichungen (z. B. frühere Aufschüttungen) sind nicht berücksichtigt.</li>
          <li>Volumen: mit einem Höhenraster angenähert.</li>
          <li>Kniestock: ab Oberkante Geschossplatte gemessen, kann zu klein sein.</li>
          <li>Ausnützung: Ausnahmen nach § 10 ABV (z. B. unbeheizte verglaste Balkone) werden nicht abgezogen – eher zu streng.</li>
          <li>Grundstücksfläche: aus dem Kataster, ohne Abzug von Erschliessungsflächen – Ziffern eher zu günstig.</li>
          <li>Reihenhäuser: Abstände entfallen nur an Seiten mit angebautem Nachbargebäude.</li>        </ul>
      </section>
      <p className="rounded border-2 border-foreground px-3 py-2 font-medium">Nicht amtlich. Diese Vorprüfung ersetzt weder die Baubewilligung noch die Beurteilung durch die Baubehörde oder eine Fachperson.</p>
      <p>
        <Knopf onClick={() => { onClose?.(); startTour('baurecht', 'invite'); }}>Rundgang starten</Knopf>
        {' · '}
        {/* «/mcp/», weil BaurechtRegister Links mit href="/mcp" (ifc-lite) ausblendet */}
        <a className={LINK} href="/mcp/" target="_blank" rel="noopener">CLI und MCP</a>
      </p>
    </div>
  );
}

export function BaurechtWelcomeErklaerung() {
  return (
    <div className="max-h-[calc(100vh-14rem)] min-h-0 overflow-y-auto pr-2" data-welcome-erklaerung="">
      <BaurechtErklaerung />
    </div>
  );
}
