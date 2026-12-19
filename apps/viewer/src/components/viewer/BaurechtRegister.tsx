/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * UI.1 (David 11.12.2026): the own ribbon tab «Baurechtsprüfung», hung in from the fork so that LTplus's ribbon files stay as they
 * are: the tab is added to RIBBON_TABS when this module loads, and its buttons are drawn into the (empty) band of that tab.
 */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { registerEnglish, type TranslationKey } from '@/i18n';
import { BAURECHT_TAB, VALIDIEREN_TAB } from '@/lib/pruefergebnis/pruefmodus';
import { useViewerStore } from '@/store';
import { BaurechtKnoepfe, ValidierenKnoepfe } from './ribbon/BaurechtGruppe';
import { RIBBON_TABS } from './ribbon/ribbon-tabs';
import { Scale } from 'lucide-react';
import { RichtlinieHost } from './RichtlinieHost';
import { RICHTLINIE_SEITE } from '@/lib/richtlinie/richtlinie';
import { WORKSPACE_PANELS } from '@/lib/panels/registry';

const TITEL = 'Baurechtsvorprüfung';
// the tab strip and the band's aria label look their text up by key
registerEnglish({ [TITEL]: TITEL, 'ribbon.tab.baurecht': TITEL } as Partial<Record<TranslationKey, string>>);
// UI.1 (David 11.12.): das Register ganz rechts
if (!RIBBON_TABS.some((t) => t.id === BAURECHT_TAB)) RIBBON_TABS.push({ id: BAURECHT_TAB, labelKey: TITEL as TranslationKey });
// VAL.1 (David 16.12.): «Baurecht validieren» als eigenes Register rechts daneben
const VALIDIEREN = 'Baurecht validieren';
registerEnglish({ [VALIDIEREN]: VALIDIEREN, 'ribbon.tab.validieren': VALIDIEREN } as Partial<Record<TranslationKey, string>>);
if (!RIBBON_TABS.some((t) => t.id === VALIDIEREN_TAB)) RIBBON_TABS.push({ id: VALIDIEREN_TAB, labelKey: VALIDIEREN as TranslationKey });

// KOR.4 (David 11.12.): in der Seitenleiste dasselbe Icon wie im Ribbon (Waage); hier, damit registry.ts (LTplus) unverändert bleibt
const baurechtPanel = WORKSPACE_PANELS.find((p) => p.id === 'baurecht');
if (baurechtPanel) (baurechtPanel as { Icon: unknown }).Icon = Scale;

/** UI.1 (David 11.12.): Befehle von LTplus, die für die Prüfung nichts tun, ausgeblendet (nicht gelöscht); über die Befehls-Id. */
export const AUSGEBLENDETE_BEFEHLE = [
  'view:centreline', 'view:site-context', 'view:lighting', 'view:flood-check', 'view:render', 'view:spacemouse',
  'model:derive-structural', 'vis:structural-both', 'vis:structural-analytical', 'vis:structural-physical', 'vis:structuralGlyphs',
  'vis:toggle-presentation', 'view:follow-work',
  // UI.3 (David 12.12.): Föderationseinrichtung und Modell-Tags
  'file:save-federation-setup', 'file:open-federation-setup', 'file:model-tags',
];
/** UI.3 (David 12.12.): alle Export-Befehle der Gruppe «Export» im Register Datei */
const EXPORT_BEFEHLE = ['ifc', 'anonymized', 'modified-ifc', 'glb', 'kmz', 'ion', 'usd', '3dm', 'cityjson', 'energy', 'landxml-terrain', 'csv', 'json', 'screenshot', 'pdf', 'render-still'];
/** UI.3 (David 12.12.): Einstellungen: Zusammenarbeit und experimentelle Funktionen (Radix-Tab-Kennung endet auf den Namen) */
const EINSTELLUNGEN_AUS = ['collaboration', 'feature-flags'];
/** UI.5 (David 12.12.): Statusleiste (Präsentieren, Link ifclite.dev; der Vermerk im Kopf hat kein aria-label und bleibt) und Startbildschirm (Leer beginnen, weitere Dateiformate ausser IFC, Hinweis «Neu hier?») */
const WEITERE_SELEKTOREN = [
  'button[aria-pressed][title^="Präsentation ("]',
  'a[href="https://ifclite.dev"][aria-label]',
  'button:has(> svg.lucide-package-plus)',
  '[data-welcome-formats] > div:not(:first-child)',
  '[data-welcome-learn-line]',
  'a[href="/mcp"]:not([title="In neuem Tab öffnen"])',   // MCP.1: nur der ifc-lite-Link, nicht «In neuem Tab öffnen» im Fenster CLI / MCP
];
/** die Gruppen, die damit leer sind */
// TB.1 (David 16.12.): auch «Kontext» (alle Knöpfe ausgeblendet); der Trennstrich vor einer ausgeblendeten Gruppe geht mit
const LEERE_GRUPPEN = ['Kontext', 'Context', 'Tragwerk', 'Oberfläche', 'Structural', 'Interface', 'Export'];
if (typeof document !== 'undefined' && !document.getElementById('baurecht-ausgeblendet')) {
  const stil = document.createElement('style');
  stil.id = 'baurecht-ausgeblendet';
  stil.textContent = [...WEITERE_SELEKTOREN, ...AUSGEBLENDETE_BEFEHLE.map((id) => `[data-command-id="${id}"]`), ...EXPORT_BEFEHLE.map((id) => `[data-export-command="${id}"]`), ...EINSTELLUNGEN_AUS.map((n) => `[data-settings-dialog] [role=tab][id$="-trigger-${n}"]`), ...LEERE_GRUPPEN.map((g) => `.ribbon-band-frame [role=group][aria-label="${g}"]`), ...LEERE_GRUPPEN.map((g) => `.ribbon-band-frame [aria-hidden="true"].bg-divider:has(+ [role=group][aria-label="${g}"])`)].join(',\n') + ' { display: none !important; }';
  document.head.appendChild(stil);
  // TB.1 (David 16.12.): die Register des Menübands in der normalen Schrift, nicht Monospace
  const schrift = document.createElement('style');
  schrift.id = 'baurecht-registerschrift';
  schrift.textContent = '[role=tablist][aria-label="Menüband-Registerkarten"] [role=tab] { font-family: var(--font-sans, Archivo, ui-sans-serif, system-ui, sans-serif) !important; }';
  document.head.appendChild(schrift);
}

/**
 * UI.7 (David 12.12.): IFCX und die Ebenen-Demo auf dem Startbildschirm: die Demo-Zeile wird ausgeblendet, die Dateitypen nennen nur
 * noch .ifc und .ifczip (Text-Ersatz, die Texte selbst stehen im Katalog von LTplus).
 */
function startbildschirmAufraeumen(): void {
  for (const b of document.querySelectorAll<HTMLButtonElement>('button')) {
    if (b.style.display !== 'none' && /^Ebenen-Demo\b/.test((b.textContent ?? '').trim())) b.style.display = 'none';
  }
  for (const dd of document.querySelectorAll('[data-welcome-formats] dd')) {
    for (const n of dd.childNodes) if (n.nodeType === 3 && n.nodeValue?.includes('.ifcx ')) n.nodeValue = n.nodeValue.replace('.ifcx ', '');
  }
  // UI.4 (David 15.12.): «IFC 4.3» statt «.ifczip», dazu der Link «Modellanforderungen» (Modellierungsrichtlinie im neuen Tab)
  for (const dl of document.querySelectorAll('[data-welcome-formats]')) {
    for (const n of dl.querySelectorAll('dd, dt, dd *, dt *')) for (const t of n.childNodes) if (t.nodeType === 3 && t.nodeValue) {
      if (/\.ifczip/.test(t.nodeValue)) t.nodeValue = t.nodeValue.replace(/\s*\.ifczip/, '');
      if (t.nodeValue.trim() === 'IFC') t.nodeValue = t.nodeValue.replace('IFC', 'IFC 4.3');
    }
    // ST.4 (David 19.12.): statt «.ifc» und einer eigenen Zeile «Modellanforderungen»: «IFC 4.3 gem. [Modellierungsanforderungen]»
    if (!dl.querySelector('[data-baurecht-modellanforderungen]')) {
      const dd = [...dl.querySelectorAll('dd')].find((d) => (d.textContent ?? '').trim() === '.ifc');
      if (dd) {
        for (const t of dd.childNodes) if (t.nodeType === 3 && t.nodeValue?.includes('.ifc')) t.nodeValue = t.nodeValue.replace('.ifc', 'gem. ');
        const a = document.createElement('a');
        a.href = RICHTLINIE_SEITE; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Modellierungsanforderungen';
        a.setAttribute('data-baurecht-modellanforderungen', '');
        a.className = 'font-medium text-primary underline underline-offset-2';
        dd.append(a);
      }
    }
  }
}
if (typeof document !== 'undefined' && typeof MutationObserver !== 'undefined') {
  let geplant = false;
  new MutationObserver(() => {
    if (geplant) return;
    geplant = true;
    requestAnimationFrame(() => { geplant = false; startbildschirmAufraeumen(); });
  }).observe(document.documentElement, { childList: true, subtree: true });
}

export function BaurechtRegister() {
  const tab = useViewerStore((s) => s.ribbonTab);
  const zu = useViewerStore((s) => s.ribbonCollapsed);
  const [ziel, setZiel] = useState<Element | null>(null);
  useEffect(() => {
    if ((tab !== BAURECHT_TAB && tab !== VALIDIEREN_TAB) || zu) { setZiel(null); return undefined; }
    // Radix mounts the band's content a render or more after the tab change (longer while a model loads): look now and
    // again whenever the ribbon changes, not just once
    const suche = () => setZiel(document.querySelector('.ribbon-band-frame .shell-ribbon-band > div'));
    suche();
    const ribbon = document.querySelector('[role=tablist]')?.parentElement?.parentElement ?? document.body;
    const waechter = new MutationObserver(suche);
    waechter.observe(ribbon, { childList: true, subtree: true });
    return () => waechter.disconnect();
  }, [tab, zu]);
  return <>{ziel ? createPortal(tab === VALIDIEREN_TAB ? <ValidierenKnoepfe /> : <BaurechtKnoepfe />, ziel) : null}<RichtlinieHost /></>;
}
