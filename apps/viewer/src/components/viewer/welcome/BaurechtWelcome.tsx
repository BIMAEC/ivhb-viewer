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
      <button type="button" className="font-medium text-primary underline underline-offset-2" onClick={() => startTour('baurecht', 'invite')}>Rundgang starten</button>
    </p>
  );
}

// MCP.1 (David 15.12.): «diese erklärung kürzen», «nicht doppelt haben»: der eine Text der Erklärung, im Startbildschirm und im
// Fenster «Erklärung» (statt public/erklaerung/index.html); mit Links zu Modellierungsrichtlinie, IDS-Datei, Register, Rundgang und /mcp.
const LINK = 'font-medium text-primary underline underline-offset-2';
// ST.5 (David 19.12.): Titel und Fuss (Hinweis, Herkunft) über die ganze Breite; ohne Spalten wirkt column-span nicht.
const GANZ = '[column-span:all]';
// ST.5: Karte GIS-ZH «Stand Umsetzung Harmonisierung der Baubegriffe in den Gemeinden (IVHB)», Quelle der Liste in lib/geo/ivhbHarmonisierung
const HARMONISIERUNG_KARTE = 'https://maps.zh.ch/?topic=AreIVHBZH';

// ST.3 (David 19.12.): «darf ruhig breiter sein die erklärung auf der startseite, so das man nicht scrollen muss»: auf der Startseite ab
// xl zwei Spalten, etwas engere Zeilen und Abstände; Überschrift bleibt bei ihrem Absatz, Absätze und Listenpunkte werden nicht geteilt.
// ST.4: Spaltenzahl nach der Breite des Felds (Container-Abfrage), nie nach einer festen Höhe: so entsteht keine Spalte, die rechts überläuft.
// Breitere Felder bekommen mehr Zeilenabstand und ab @5xl 15 px Schrift, damit der Text die Höhe der linken Spalte besser füllt.
const SPALTEN = '@2xl:columns-2 @6xl:columns-3 @2xl:gap-8 @2xl:space-y-0 @2xl:leading-snug @2xl:[&>*]:mb-2 @4xl:leading-relaxed @4xl:[&>*]:mb-3 @5xl:text-[15px] '
  + '[&_h3]:break-after-avoid [&_li]:break-inside-avoid [&_p]:break-inside-avoid';

/** Die Erklärung der Prüfung. `onClose`: im Fenster, das sich vor Rundgang und Registerwechsel schliesst. `spalten`: Startseite (ab xl zweispaltig). */
export function BaurechtErklaerung({ onClose, spalten }: { onClose?: () => void; spalten?: boolean } = {}) {
  const zumRegister = () => { onClose?.(); useViewerStore.getState().setRibbonTab(BAURECHT_TAB); };
  const Knopf = ({ onClick, children }: { onClick: () => void; children: React.ReactNode }) => (
    <button type="button" className={LINK} onClick={onClick}>{children}</button>
  );
  return (
    <div className={`space-y-3 text-sm leading-relaxed ${spalten ? SPALTEN : ''}`} data-baurecht-erklaerung="">
      <h2 className={`text-lg font-semibold ${GANZ}`}>Baurechtsvorprüfung</h2>
      <p className="text-muted-foreground">Die Prüfung misst Ihr IFC-Modell und vergleicht die Werte mit IVHB, PBG/ABV Zürich und der BZO Ihrer Gemeinde. Begriffe und Regeln: <a className="underline" href="https://w3id.org/ivhb" target="_blank" rel="noopener noreferrer">w3id.org/ivhb</a>.</p>
      {/* ST.1 (David 19.12.): Geltung, KI-Prüfung mit Atlas, Verifizieren, Datenschutz und Herkunft auf der Startseite */}
      <p className="text-muted-foreground"><b>Geltung:</b> aktuell nur im Kanton Zürich und nur für <a className={LINK} href={HARMONISIERUNG_KARTE} target="_blank" rel="noopener noreferrer">Gemeinden, deren BZO nach der IVHB harmonisiert ist</a>.</p>
      <section>
        <h3 className="font-medium">So gehen Sie vor</h3>
        <ol className="list-decimal space-y-0.5 pl-5 text-muted-foreground">
          {/* ST.3: der Rundgang zuerst (dieselbe Funktion wie «Rundgang starten» unter der Karte) */}
          <li>Neu hier? <Knopf onClick={() => { onClose?.(); startTour('baurecht', 'invite'); }}>Rundgang starten</Knopf>: führt Schritt für Schritt durch die Prüfung.</li>
          <li>Georeferenziertes IFC-Modell öffnen (nach den <a className={LINK} href={RICHTLINIE_SEITE} target="_blank" rel="noopener">Modellanforderungen</a>; Angaben in der <Knopf onClick={ladeIdsHerunter}>IDS-Datei</Knopf>).</li>
          <li><Knopf onClick={zumRegister}>IDS-Validierung</Knopf>: zeigt fehlende Angaben.</li>
          <li><Knopf onClick={zumRegister}>Baurechtsvorprüfung</Knopf>: holt Parzelle, Zone, Nachbarn und Terrain aus den Geodiensten und prüft.</li>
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
        <p className="text-muted-foreground">Für verifizierte Zonen gilt eine geprüfte Zonendatei (Bassersdorf, Dürnten, Elgg, Embrach, Neftenbach und Richterswil). Für alle anderen Zonen macht Atlas eine KI-generierte Prüfung: Die Werte sind ein Vorschlag, kein Urteil.</p>
        <p className="mt-1 text-muted-foreground">Wer will, prüft die Werte von Atlas an der BZO im Zonen-Validator (Register <Knopf onClick={() => { onClose?.(); useViewerStore.getState().setRibbonTab(VALIDIEREN_TAB); }}>Baurecht validieren</Knopf>) und kann verifizierte Zonen für andere beitragen.</p>
      </section>
      <section>
        <h3 className="font-medium">Atlas und Datenschutz</h3>
        <p className="text-muted-foreground">Atlas ist der Baurechts-Chatbot von Squaretech. Er liest die BZO der Gemeinde und schlägt Werte mit Fundstelle vor. Dafür braucht es eine Anmeldung bei Atlas.</p>
        <p className="mt-1 text-muted-foreground">An Atlas gehen nur die Frage und die Parzelle (Adresse oder EGRID, Zone), bei Prüfungen dazu ein Auszug des Prüfresultats. Die IFC-Datei und die 3D-Geometrie bleiben in Ihrem Browser. Die Anfragen gehen direkt aus Ihrem Browser an Atlas (Squaretech), nicht über einen Server von uns.</p>
      </section>
      <section>
        {/* LK.1: Anleitung auf der eigenen Seite «/mcp/» («/mcp/», weil BaurechtRegister Links mit href="/mcp" ausblendet); IVHB-IFC-Checker ist nicht öffentlich */}
        <h3 className="font-medium">Mit KI verwenden</h3>
        <p className="text-muted-foreground">Die Prüfung läuft auch ohne Viewer: über die Kommandozeile (CLI) und als MCP-Werkzeug für KI-Assistenten wie Claude Desktop oder Claude Code. Der Assistent startet die Prüfung einer IFC-Datei selbst und liest das Ergebnis. <a className={LINK} href="/mcp/" target="_blank" rel="noopener">Anleitung MCP / CLI</a></p>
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
      <p className={`rounded border-2 border-foreground px-3 py-2 font-medium ${GANZ}`}>Nicht amtlich. Diese Vorprüfung ersetzt weder die Baubewilligung noch die Beurteilung durch die Baubehörde oder eine Fachperson.</p>
      <p className={`text-muted-foreground ${GANZ}`}>Masterarbeit im <a className={LINK} href="https://www.fhnw.ch/de/architektur-bau-geomatik/studium/angebot/studiengaenge/master-in-virtual-design-and-construction-vdc" target="_blank" rel="noopener noreferrer">MSc VDC</a>, Fachhochschule Nordwestschweiz (FHNW) · Praxispartner: <a className={LINK} href="https://squaretech.ch/" target="_blank" rel="noopener noreferrer">Squaretech</a>.</p>
    </div>
  );
}

export function BaurechtWelcomeErklaerung() {
  return (
    <div className="@container h-full min-w-0" data-welcome-erklaerung="">
      <BaurechtErklaerung spalten />
    </div>
  );
}
