/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Baurecht fork (UI.6, David 12.12.2026): the privacy notes of this viewer, only what the code shows (hosts that are really called).
 * Stands in for ifc-lite's PrivacyPanel (its notes on the assistant, its action log and its analytics do not describe this viewer).
 */
import { SettingsGroup } from './SettingsGroup';

const Ext = ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href} target="_blank" rel="noopener noreferrer" className="underline">{children}</a>;

export function BaurechtDatenschutz() {
  return (
    <div className="space-y-4 text-xs leading-relaxed text-muted-foreground">
      <SettingsGroup title="Das Modell">
        <p>Das IFC-Modell wird im Browser verarbeitet. Der Viewer lädt es nicht auf einen Server hoch; Geometrie und Daten bleiben auf diesem Gerät.</p>
        <p>Ausnahme: Öffnen Sie ein Modell über den Cloud-Speicher (Dropbox, OneDrive), wird es von diesem Dienst heruntergeladen.</p>
      </SettingsGroup>

      <SettingsGroup title="Abrufe bei der Baurechtsvorprüfung">
        <p>Beim Prüfen holt der Viewer den Kontext der Parzelle aus öffentlichen Geodiensten. Gesendet werden Koordinaten bzw. die Parzellennummer (EGRID) und Ausschnitte um das Gebäude, nicht das Modell.</p>
        <ul className="list-disc space-y-1 pl-5">
          <li><span className="font-medium text-foreground">api3.geo.admin.ch</span> (swisstopo, Bund): Parzelle, Gemeinde, Adresse.</li>
          <li><span className="font-medium text-foreground">data.geo.admin.ch</span> (swisstopo): Terrainmodell swissALTI3D.</li>
          <li><span className="font-medium text-foreground">wms.geo.admin.ch</span> (swisstopo): Luftbild der Umgebung, nur wenn es eingeblendet wird.</li>
          <li><span className="font-medium text-foreground">maps.zh.ch</span> (GIS-ZH, Kanton Zürich): Zonenplan, Gebäude und Bodenbedeckung.</li>
          <li><span className="font-medium text-foreground">w3id.org/ivhb</span>: Ontologie und Zonendateien (nur lesen, es wird nichts gesendet).</li>
        </ul>
      </SettingsGroup>

      <SettingsGroup title="Karte und Adresssuche">
        <p>Die Karte bei der Georeferenzierung lädt Kartenkacheln von <span className="font-medium text-foreground">basemaps.cartocdn.com</span> (Daten von OpenStreetMap). Die Adresssuche dort sendet den Suchtext an <span className="font-medium text-foreground">nominatim.openstreetmap.org</span>. Beides geschieht nur, wenn die Karte angezeigt oder gesucht wird.</p>
      </SettingsGroup>

      <SettingsGroup title="Atlas">
        <p>Atlas (Baurechtsbot von Squaretech) wird nur auf Knopfdruck gefragt und nur, wenn Sie sich mit Ihrem eigenen Atlas-Konto angemeldet haben. Ihr Browser sendet direkt an Atlas (Anmeldung: <span className="font-medium text-foreground">auth.squaretech.ch</span>; Fragen: ein Server von Atlas in der Schweiz auf <span className="font-medium text-foreground">azurecontainerapps.io</span>). Dazwischen steht kein Server von ivhb-check.ch.</p>
        <p>Gesendet werden die Adresse oder der EGRID und die Frage; bei der Prüfung mit Atlas (Variante B) die Fragen zu den Werten der BZO. Bei «Atlas fragen» zu einem Ergebnis gehen dazu das Prüfresultat und die Angaben zu den gewählten Bauteilen mit. Das IFC-Modell bleibt im Browser. Die Anmeldung wird nur für diesen Tab gespeichert.</p>
      </SettingsGroup>

      <SettingsGroup title="Analyse und Telemetrie">
        <p>Der Code von ifc-lite enthält eine optionale Produktanalyse (PostHog) und ein Skript für Seitenaufrufe (Vercel). Beide senden nur, wenn der Viewer mit einem Analyse-Schlüssel gebaut bzw. auf Vercel betrieben wird. Auf ivhb-check.ch sind beide ausgeschaltet, es werden keine Nutzungsdaten gesendet.</p>
      </SettingsGroup>

      <SettingsGroup title="Auf diesem Gerät gespeichert">
        <p>Einstellungen, die Liste «Zuletzt geöffnet» und ein Aktionsprotokoll (zum Beispiel «Modell geladen», ohne Modellinhalt und Dateinamen) bleiben in diesem Browser. Sie lassen sich über die Browsereinstellungen löschen.</p>
      </SettingsGroup>

      <p>
        Der Viewer basiert auf <Ext href="https://github.com/LTplus-AG/ifc-lite">ifc-lite</Ext> (MPL-2.0).
      </p>
    </div>
  );
}
