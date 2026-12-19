/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * pruefung IDS.2 (David 1.12.2026, Konzept docs/konzepte/ids-extraktor.md, Abschnitt 6); UI.1: eine Variante «IDS-Prüfung».
 * Nimmt die aus der Ontologie erzeugte IDS (pruefung docs/ids/erzeugt/ivhb-pruefung-erzeugt.ids, Erzeuger
 * pakete/baurecht/cli/ids.mjs aus erkennung.ttl und merkmale.ttl), dieselbe Datei wie die CLI, direkt als ?raw und nie als Kopie;
 * lädt sie mit loadIdsContent (über useIDS().loadIDS) ins IDS-Fenster und startet useIDS().runValidation() auf dem geladenen
 * Modell. Die IDS informiert und ändert kein Prüfurteil. Datei und Test: lib/ids/idsPruefung.ts.
 */
import { useEffect, useState } from 'react';
import { Download, FileCheck2 } from 'lucide-react';
import { IDS_PRUEFUNG, heute, mitDatum } from '@/lib/ids/idsPruefung';
import { useIDS } from '@/hooks/useIDS';
import { RibbonLargeButton } from './ribbon/BaurechtKnopf';
import { useViewerStore } from '@/store';

/** Lädt die IDS der Prüfung als Datei herunter; Version und Datum = Tag des Downloads (IDSD.1), sonst Text unverändert. */
export function ladeIdsHerunter(): void {
  const url = URL.createObjectURL(new Blob([mitDatum(IDS_PRUEFUNG.xml, heute())], { type: 'application/xml' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = IDS_PRUEFUNG.datei;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** UI.1: the one «IDS-Prüfung»: loads the IDS of the check, runs it on the model and shows the German IDS panel (not a toggle). */
function useIdsPruefung(): { starte: () => void; laeuft: boolean } {
  // Farben setzt das IDS-Fenster (seine eigene useIDS-Instanz), nicht dieser Knopf
  const { loadIDS, runValidation, setLocale, document: idsDokument, loading } = useIDS({ autoApplyColors: false });
  const [warte, setWarte] = useState(false);
  // runValidation liest das Dokument aus dem Render: erst prüfen, wenn das geladene Dokument im Store steht
  useEffect(() => {
    if (!warte || !idsDokument) return;
    setWarte(false);
    void runValidation();
  }, [warte, idsDokument, runValidation]);
  return {
    laeuft: loading || warte,
    starte: () => { useViewerStore.getState().openPanelInHome('idsPruefung', 'ribbon'); setLocale('de'); loadIDS(IDS_PRUEFUNG.xml); setWarte(true); },
  };
}

const IDS_TOOLTIP = 'Das Modell gegen die IDS der Prüfung (aus der Ontologie, dieselbe Datei wie die CLI) prüfen. Informiert, ändert kein Urteil.';

/** Ribbon: «IDS-Prüfung». */
export function IdsRibbonKnopf() {
  const { starte, laeuft } = useIdsPruefung();
  return <RibbonLargeButton icon={FileCheck2} label="IDS-Validierung" disabled={laeuft} tooltip={IDS_TOOLTIP} data-testid="ids-fuer-pruefung" onClick={starte} />;
}

/** Ribbon: the IDS for modelling, as a file (next to the Richtlinie). */
export function IdsSpeichernKnopf() {
  return (
    <RibbonLargeButton icon={Download} label="IDS" tooltip={`${IDS_PRUEFUNG.datei} (IDS für die Modellierung) herunterladen`}
      data-testid="ids-fuer-pruefung-speichern" onClick={ladeIdsHerunter} />
  );
}
