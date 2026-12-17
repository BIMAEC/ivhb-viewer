/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The Baurecht panel of the sidebar (`baurecht` in `lib/panels/registry.ts`, Liane 2026-11-26). ALT.1/D42 (David 1.12.: «ja, alle
 * fenster und panel umstellen auf unseren prüfweg»): it shows the last run of the Prüfkern (useKernLauf: «Prüfen A», «Prüfen B»,
 * «Baurecht prüfen», the autostart ?baurecht=1) and nothing of the viewer's own check, which is gone.
 * UI.1 (David 03.12.: «vereine das prüfergebnis mit der baurechtsprüfung rechts»): the one place for the result. The window
 * «Prüfergebnis» is gone; its parts are here (PruefergebnisAnsicht): the buttons «Prüfen A/B» with the state of the run, the
 * counts, «Ergebnis nach IVHB» with the 3D buttons (IvhbRueckmeldung), «Nicht prüfbar», the Hinweise grouped, all rows of the
 * Prüfpaket, «Für Tests», and the exports HTML, PDF and BCF in the head. «Atlas fragen» (UI.1 Nachtrag): questions on the result
 * to Atlas, with the result and the selected elements as context (AtlasFrage, prompt P5-v001).
 * Mounted without `eingebettet` (in `ViewerLayout`) it only opens the panel when a run delivers a result.
 */

import { useEffect, useMemo, useState } from 'react';
import { Download, X } from 'lucide-react';
import { useViewerStore } from '@/store';
import { useBCF } from '@/hooks/useBCF';
import { downloadBlob, sanitizeFilename } from '@/lib/export/download';
import { useKernLauf } from '@/lib/baurecht-kern/paket';
import { bcfAusPaketJeFall } from '@/lib/baurecht-kern/bcf';
import { boxVonGuidAus } from '@/lib/baurecht-kern/bcfBoxen';
import { listBuildings } from '@/hooks/baurechtBuildings';
import { gatherModelStores } from '@/hooks/gatherModelStores';
import { IVHB_URL } from '@/lib/ivhb/ivhbGliederung';
import { KernPruefungBlock, PruefenKnoepfe, useEinKlick } from './KernPruefung';
import { baurechtZuruecksetzen, IvhbRueckmeldung, RueckmeldungExportKnoepfe, useIvhbKapitel, ZuruecksetzenKnopf } from './IvhbRueckmeldung';
import { Abschnitt, oeffnePruefergebnis, PaketErgebnis, PaketFuerTests, PaketUebersicht, usePaketAnzeige } from './PruefergebnisAnsicht';
import { oeffneAtlas } from './AtlasChatFenster';
import { Button } from '@/components/ui/button';

const FINGER = '[&_button:not(:disabled)]:cursor-pointer [&_a]:cursor-pointer [&_summary]:cursor-pointer [&_label]:cursor-pointer [&_input[type=checkbox]]:cursor-pointer [&_[role=button]]:cursor-pointer';

export function BaurechtCheckGraphPanel({ eingebettet = false, onClose }: { eingebettet?: boolean; onClose?: () => void } = {}) {
  const lauf = useKernLauf((s) => s.lauf);
  const atlasOffen = useViewerStore((s) => s.sidebarActivePanel === 'atlas' || s.sidebarSecondaryPanel === 'atlas');
  // David 16.12.: Atlas ist beim Öffnen der Prüfung unten schon offen, klein; schliessen lässt er sich
  useEffect(() => {
    const st = useViewerStore.getState();
    if (st.sidebarActivePanel !== 'baurecht' || st.sidebarSecondaryPanel) return;
    st.setSidebarSplitRatio(0.65);
    st.setSidebarSecondaryPanel('atlas');
  }, []);
  const vorlauf = useEinKlick((s) => s.vorlauf);
  const { paket, fehler } = usePaketAnzeige();
  // KOR.4: die Titel der Prüfungen; ihre Hinweise stehen bei ihnen, nicht unten
  const kapitel = useIvhbKapitel();
  const punktTitel = useMemo(() => kapitel.flatMap((c) => c.punkte.map((p) => p.titel)), [kapitel]);
  const { captureSnapshot } = useBCF();
  const [bcfLaeuft, setBcfLaeuft] = useState(false);

  // A new result opens the panel in the sidebar (oeffnePruefergebnis: without breaking a split)
  useEffect(() => {
    if (!eingebettet && paket) oeffnePruefergebnis();
  }, [eingebettet, paket]);

  // the IVHB chapters and the 3D buttons need the run of the Prüfkern; a package from a file or the Prüfdienst has only the rows
  const vomKern = !!lauf && paket === lauf.ergebnis;
  const adresse = (vomKern ? vorlauf?.parzelle : undefined) ?? paket?.kopf.modell ?? '';
  const zone = vomKern && lauf ? `Variante ${lauf.variante} · ${lauf.quelle}` : paket ? 'Paket des Prüfdienstes' : '';

  if (!eingebettet) return null;
  const bcf = async () => {
    if (!paket) return;
    // the current view, as the BCF of the rooms (IvhbRueckmeldung); without a view a neutral one, so the file is still written
    const v = useViewerStore.getState().cameraCallbacks.getViewpoint?.();
    const kamera = v
      ? { position: v.position, target: v.target, up: v.up, fov: v.fov ?? Math.PI / 4, isOrthographic: false }
      : { position: { x: 0, y: 50, z: 50 }, target: { x: 0, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 }, fov: Math.PI / 4, isOrthographic: false };
    setBcfLaeuft(true);
    try {
      const snapshot = (await captureSnapshot()) ?? undefined;
      // BCF.1: extent of the affected parts for the second view of each topic (render space of the first model)
      const state = useViewerStore.getState();
      const meshes = [...state.models.values()][0]?.geometryResult?.meshes ?? [];
      const store = gatherModelStores(state)[0]?.store;
      const haeuser = store?.spatialHierarchy ? listBuildings(store.spatialHierarchy.project) : [];
      const idVon = new Map<string, number>();
      if (store) for (const m of meshes) { const g = store.entities.getGlobalId(m.expressId); if (g) idVon.set(g, m.expressId); }
      const bauteilName = (g: string) => { const id = idVon.get(g); const n = id === undefined ? '' : store?.entities.getName(id); return n ? `${n} (${g.slice(0, 6)})` : undefined; };
      const boxVonGuid = store ? boxVonGuidAus(meshes, (id) => store.entities.getGlobalId(id) || undefined, haeuser) : new Map();
      const blob = await bcfAusPaketJeFall(paket, { parzelle: vomKern ? vorlauf?.parzelle : undefined, variante: vomKern && lauf ? lauf.variante : '–', quelle: zone }, kamera, snapshot, (g) => boxVonGuid.get(g), bauteilName);
      downloadBlob(blob, `${sanitizeFilename(`Baurecht-Pruefung ${adresse}`.slice(0, 80))}.bcfzip`);
    } finally {
      setBcfLaeuft(false);
    }
  };

  return (
    <div className={`flex h-full min-h-0 flex-col overflow-hidden bg-background text-foreground ${FINGER}`} data-testid="baurecht-panel">
      <div className="border-b px-3 py-2">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <div className="text-base font-semibold leading-tight">Baurecht-Prüfung</div>
            {paket && <div className="mt-0.5 text-xs text-foreground/80" data-testid="baurecht-panel-kopf">{adresse}</div>}
          </div>
          <button
            type="button"
            aria-label="Panel schliessen"
            // UI.4: das Schliessen des angedockten Panels tat nichts (closePanel kennt es nicht): dann die rechte Seite einklappen
            onClick={() => { onClose?.(); baurechtZuruecksetzen(); const st = useViewerStore.getState(); if (st.sidebarActivePanel === 'baurecht' && st.sidebarSecondaryPanel !== 'baurecht') st.setRightPanelCollapsed(true); }}
            className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1" data-testid="baurecht-export">
          <PruefenKnoepfe />
          {paket && (<>
            {vomKern && <ZuruecksetzenKnopf />}
            {vomKern && <RueckmeldungExportKnoepfe adresse={adresse} zone={zone} />}
            <button
              type="button"
              onClick={() => void bcf()}
              disabled={bcfLaeuft}
              className="flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs hover:bg-muted disabled:opacity-50"
              data-testid="baurecht-bcf"
              title="BCF-Datei: ein Thema je Verletzung (mit Ansicht auf die Bauteile), je nicht prüfbarem Fall und je Hinweis, dazu ein Übersichtsthema"
            >
              <Download className="h-3.5 w-3.5" />
              BCF
            </button>
          </>)}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="border-b px-3 py-2">
          <KernPruefungBlock fuerTests={<PaketFuerTests />} />
          {fehler && <p className="mt-1 text-xs text-red-600" data-testid="pruefergebnis-fehler">Fehler: {fehler}</p>}
        </div>
        {paket && <PaketUebersicht paket={paket} punktTitel={punktTitel} />}
        {paket && vomKern && (
          <Abschnitt titel="Ergebnis nach" testid="abschnitt-ivhb"
            zusatz={<a href={IVHB_URL} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2" title="Interkantonale Vereinbarung über die Harmonisierung der Baubegriffe (PDF)">IVHB</a>}>
            <IvhbRueckmeldung />
          </Abschnitt>
        )}
        {paket && !atlasOffen && (
          <div className="border-b px-3 py-2">
            <Button type="button" size="sm" variant="outline" className="h-7 px-3 text-xs" onClick={oeffneAtlas} data-testid="panel-atlas">
              Atlas fragen
            </Button>
          </div>
        )}
        {paket && <PaketErgebnis paket={paket} punktTitel={punktTitel} />}
      </div>
    </div>
  );
}
