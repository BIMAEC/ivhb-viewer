/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Baurecht fork (UI.5, David 12.12.2026): the tour of the Baurechtsprüfung, short, in German, without technical names. It stands in
 * for the tours of ifc-lite: the fork adds it to the registry (ribbon/BaurechtGruppe.tsx) and starts it from the register.
 */

import { BAURECHT_TAB, VALIDIEREN_TAB } from '@/lib/pruefergebnis/pruefmodus';
import { TOUR_ANCHORS, type TourAnchorId } from '../anchors';
import { nextStep } from '../controller';
import type { TourDefinition } from '../types';

/** Anchors in the register «Baurechtsprüfung» (set in ribbon/BaurechtGruppe.tsx). */
export const BAURECHT_ANKER = {
  erklaerung: 'baurecht-erklaerung' as TourAnchorId,
  modellierung: 'baurecht-modellierung' as TourAnchorId,
  vorpruefung: 'baurecht-vorpruefung' as TourAnchorId,
  zone: 'baurecht-zone' as TourAnchorId,
  panel: 'baurecht-panel' as TourAnchorId,
};

// David 18.12.: die Karte steht links neben dem Fenster der Ergebnisse (am Fenster selbst verankert), nicht darüber
const ergebnisse = BAURECHT_ANKER.panel;

export const BAURECHT_TOUR: TourDefinition = {
  id: 'baurecht',
  title: 'Rundgang Baurechtsvorprüfung',
  description: 'Modell öffnen, vorbereiten, prüfen und die Ergebnisse lesen.',
  minutes: 2,
  version: 1,
  steps: [
    {
      id: 'laden', kind: 'action', anchor: TOUR_ANCHORS.emptyStateCard, placement: 'right',
      title: 'Modell öffnen',
      body: 'Eine georeferenzierte IFC-Datei öffnen oder ins Fenster ziehen.',
      expectsModelLoad: true,
      // David 18.12.: jeder Schritt braucht «Weiter», auch der, der auf das Öffnen eines Modells wartet
      action: { label: 'Weiter', run: () => nextStep() },
      gate: { predicate: (s) => s.models.size > 0 && !s.loading && !s.geometryStreamingActive, hintAfterMs: 30_000 },
    },
    {
      id: 'register', kind: 'passive', anchor: BAURECHT_ANKER.erklaerung, placement: 'bottom',   // an der Knopfreihe, damit die Karte (mit Kreuz) unter dem Register liegt, nicht darunter verdeckt
      title: 'Register Baurechtsvorprüfung',
      body: 'Hier liegen alle Schritte der Prüfung.',
      prepare: (store) => { store.setState({ ribbonCollapsed: false }); store.getState().setRibbonTab(BAURECHT_TAB); },
    },
    {
      id: 'modellierung', kind: 'passive', anchor: BAURECHT_ANKER.modellierung, placement: 'bottom',
      title: 'Modellierungsrichtlinie und IDS',
      body: 'Die Richtlinie und die IDS-Datei zeigen, welche Angaben das Modell enthalten muss.',
      prepare: (store) => store.getState().setRibbonTab(BAURECHT_TAB),
    },
    {
      id: 'validierung', kind: 'passive', anchor: BAURECHT_ANKER.vorpruefung, placement: 'bottom',
      title: 'IDS-Validierung',
      body: 'Sie zeigt, welche Angaben im Modell noch fehlen.',
      prepare: (store) => store.getState().setRibbonTab(BAURECHT_TAB),
    },
    {
      id: 'pruefen', kind: 'passive', anchor: BAURECHT_ANKER.vorpruefung, placement: 'bottom',
      title: 'Baurechtsvorprüfung starten',
      body: 'Der Knopf «Baurechtsvorprüfung» startet die Prüfung. Gemeinde und Zone erscheinen im Kopf des Ergebnisses.',
      prepare: (store) => store.getState().setRibbonTab(BAURECHT_TAB),
    },
    {
      id: 'zone', kind: 'passive', anchor: BAURECHT_ANKER.zone, placement: 'bottom',
      title: 'Baurecht validieren',
      body: 'Hat die Zone einer Parzelle noch keine Zonendatei, fragt dieses Register Atlas nach den Werten. Sie lesen jeden Punkt gegen die BZO und bestätigen ihn. Das geht auch ohne Modell, mit einer Adresse.',
      prepare: (store) => store.getState().setRibbonTab(VALIDIEREN_TAB),
    },
    {
      id: 'ergebnisse', kind: 'passive', anchor: ergebnisse, placement: 'left', panel: 'baurecht',
      prepare: (store) => store.getState().showWorkspacePanel('baurecht', 'programmatic'),
      title: 'Ergebnisse',
      body: 'Rechts (Waage-Symbol) stehen die Prüfungen nach IVHB. Ein Klick auf eine Prüfung zeigt sie in 3D.',
    },
    {
      id: 'hinweise', kind: 'passive', anchor: ergebnisse, placement: 'left', panel: 'baurecht',
      prepare: (store) => store.getState().showWorkspacePanel('baurecht', 'programmatic'),
      title: 'Hinweise',
      body: 'Die Hinweise sind klickbar und heben die betroffenen Bauteile hervor.',
    },
    {
      id: 'erklaerung', kind: 'passive', anchor: BAURECHT_ANKER.erklaerung, placement: 'bottom',
      title: 'Erklärung',
      body: 'Was geprüft wird, die Farben und die Grenzen stehen in der Erklärung. Daneben zeigt «CLI / MCP», wie die Prüfung ohne Viewer läuft und wie ein KI-Assistent Modelle abfragt.',
      prepare: (store) => store.getState().setRibbonTab(BAURECHT_TAB),
    },
  ],
};
