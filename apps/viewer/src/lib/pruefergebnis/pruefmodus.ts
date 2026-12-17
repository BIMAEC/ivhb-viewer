/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * VW.P «Prüfmodus» (David 26.11.2026, prototype): hides everything the check does not need (IFC editing, mutations,
 * export, authoring). What stays: the model, the Prüfergebnis (UI.1: in the Baurecht panel; report, the four states), selection and section.
 * UI.1 (David 11.12.2026): on at every start; `?pruefmodus=0` starts without it; the ribbon button toggles it.
 * ZB.5: the choice is not stored (no localStorage).
 */
import { create } from 'zustand';
import { useViewerStore, type RibbonTabId } from '@/store';
import { eventKey, isTextEntryTarget } from '@/lib/keyboard-event';
import { EVENT_OPEN_COMMAND_PALETTE } from '@/lib/tours/events';
import type { WorkspacePanelId } from '@/lib/panels/registry';

/** UI.1: the fork's own ribbon tab (components/viewer/BaurechtRegister.tsx); LTplus's tab id type does not know it. */
export const BAURECHT_TAB = 'baurecht' as RibbonTabId;
/** VAL.1 (David 16.12.): «Baurecht validieren» als eigenes Register (weitere Zonen menschenvalidiert hinzufügen) */
export const VALIDIEREN_TAB = 'validieren' as RibbonTabId;

/** Ribbon tabs that stay in Prüfmodus: File (open a model), Baurechtsprüfung, Home (select, measure, section, scene), View. */
export const PRUEFMODUS_TABS: readonly RibbonTabId[] = ['file', BAURECHT_TAB, VALIDIEREN_TAB, 'home', 'view'];

/** Side-rail panels that stay in Prüfmodus: the model tree (selection), the element information and (UI.1) the Baurecht panel
 *  with the result, which took over from the window «Prüfergebnis». */
export const PRUEFMODUS_PANELS: readonly WorkspacePanelId[] = ['hierarchy', 'properties', 'baurecht', 'atlas', 'idsPruefung'];

/** On unless the address says `?pruefmodus=0`; nothing is remembered between starts (ZB.5). */
export function pruefmodusStart(suche: string): boolean {
  return new URLSearchParams(suche).get('pruefmodus') !== '0';
}

/** The tab to show: the active one if it is allowed, else Home. */
export function sichtbarerTab(aktiv: RibbonTabId, pruefmodus: boolean): RibbonTabId {
  return !pruefmodus || PRUEFMODUS_TABS.includes(aktiv) ? aktiv : 'home';
}

export const usePruefmodus = create<{ an: boolean; setAn: (an: boolean) => void }>((set) => ({
  an: typeof window === 'undefined' ? false : pruefmodusStart(window.location.search),
  setAn: (an) => set({ an }),
}));

/**
 * ZB.5: keys that change the model or start editing, blocked in Prüfmodus: undo/redo of mutations (Ctrl+Z), duplicate (Ctrl+D), the
 * command palette (Ctrl+K), edit mode (M, before UPD.2 also E), split (K), rotate (R). Delete/Backspace and Space only hide the selection in the view, they stay; so do the navigation keys.
 */
export function tasteGesperrt(key: string, ctrl: boolean): boolean {
  if (ctrl) return key === 'z' || key === 'y' || key === 'd' || key === 'k';
  return key === 'm' || key === 'e' || key === 'k' || key === 'r';
}

/** Tools that stay in Prüfmodus (Home: select, walk, measure, section, annotate); any other tool falls back to select. */
export const PRUEFMODUS_WERKZEUGE: readonly string[] = ['select', 'walk', 'measure', 'section', 'annotate'];

/** The parts of the viewer store a run of the own check («Baurecht prüfen», viewer measurement) leaves in the 3D view. */
export interface AnsichtZuruecksetzen {
  setPendingColorUpdates: (m: Map<number, [number, number, number, number]>) => void;
  setGhostExceptEntities: (ids: Set<number> | null) => void;
  /** ZB.5: edit mode off and an editing tool back to select. Optional so the view-only callers stay valid. */
  setEditEnabled?: (an: boolean) => void;
  activeTool?: string;
  setActiveTool?: (t: never) => void;
}

/**
 * ZB.2 (David 26.11.2026): when Prüfmodus is switched on, nothing of the viewer's own measurement may stay in the view. Clears the
 * colours (an empty map clears the overlays, as useLens does) and the ghosting. UMG.6 (David 3.12.: «den prüfmodus anpassen, dort soll
 * man die umgebung weiterhin sehen»): the surroundings stay (terrain, cadastre and lines, neighbours, parcel numbers, the aerial image
 * switch); only removing the model clears them (overlay3d.ts).
 */
export function pruefmodusAufraeumen(s: AnsichtZuruecksetzen): void {
  s.setPendingColorUpdates(new Map());
  s.setGhostExceptEntities(null);
  s.setEditEnabled?.(false);
  if (s.activeTool !== undefined && !PRUEFMODUS_WERKZEUGE.includes(s.activeTool)) (s.setActiveTool as ((t: string) => void) | undefined)?.('select');
}

/**
 * UPD.2: locks editing while Prüfmodus is on, from outside LTplus's dispatcher and menus: the editing keys and Alt+digit (panels) are
 * stopped in the capture phase (text fields keep them), the palette event too, and the store's one edit rule (canCollabEdit) says no.
 * Returns the function that lifts the lock.
 */
export function pruefmodusSperren(): () => void {
  const taste = (e: KeyboardEvent) => {
    const key = eventKey(e);
    if (key === null || isTextEntryTarget(e)) return;
    if (!e.altKey && !tasteGesperrt(key, e.ctrlKey || e.metaKey) || e.altKey && !/^(Digit|Numpad)d$/.test(e.code)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  const palette = (e: Event) => e.stopImmediatePropagation();
  const { canCollabEdit } = useViewerStore.getState();
  useViewerStore.setState({ canCollabEdit: () => false });
  window.addEventListener('keydown', taste, { capture: true });
  window.addEventListener(EVENT_OPEN_COMMAND_PALETTE, palette, { capture: true });
  return () => {
    useViewerStore.setState({ canCollabEdit });
    window.removeEventListener('keydown', taste, { capture: true });
    window.removeEventListener(EVENT_OPEN_COMMAND_PALETTE, palette, { capture: true });
  };
}
