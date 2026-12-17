/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * pruefung UPD.2 (David 2.12.2026 «Lt + ist okay, aber wir brauchen unser ids»): the German view of the IDS result, as in the
 * Revit tab «Prüfung» (IfcCheck.Build). A panel of its own next to LTplus's IDS panel, which stays as LTplus has it: same IDS
 * document, same run, same report (useIDS reads the store), only drawn differently. Export, correction and isolation are LTplus's.
 */
import { useMemo } from 'react';
import { ExternalLink, FileCheck2, RefreshCw, X } from 'lucide-react';
import type { IDSEntityResult, IDSSpecificationResult } from '@ifc-lite/ids';
import { useIDS } from '@/hooks/useIDS';
import { cn } from '@/lib/utils';
import { useViewerStore } from '@/store';
import { SoModellieren } from './RichtlinieHost';

const HOECHSTENS = 100;
const STATUS = {
  pass: ['OK', 'bg-green-700 text-white'],
  fail: ['FEHLER', 'bg-red-700 text-white'],
  not_applicable: ['NICHT PRÜFBAR', 'bg-muted text-foreground'],
} as const;
const FILTER = { all: 'Alle', failed: 'Fehler', passed: 'Erfüllt' } as const;
type Filter = keyof typeof FILTER;

/** Found values and the problem of an element, prepared as the Revit add-in does. */
export function beschreibe(e: IDSEntityResult): { label: string; werte: string; problem: string } {
  const werte = e.requirementResults.flatMap((r) => (r.status === 'pass' && r.actualValue ? [r.actualValue] : []));
  const probleme = e.requirementResults.flatMap((r) => (r.status === 'pass' ? [] : [r.failureReason || r.checkedDescription]));
  return { label: `${e.entityType} ${e.entityName || `#${e.expressId}`}`, werte: werte.join(' · '), problem: probleme.join('; ') };
}

function Element({ e, onClick }: { e: IDSEntityResult; onClick: () => void }) {
  const { label, werte, problem } = useMemo(() => beschreibe(e), [e]);
  return (
    <button type="button" onClick={onClick} aria-label={`${label} - ${e.passed ? 'erfüllt' : 'nicht erfüllt'}`}
      className="w-full rounded-md p-2 text-left hover:bg-muted/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary">
      <div className={cn('text-sm font-semibold', e.passed ? 'text-green-700 dark:text-green-400' : 'text-red-700 dark:text-red-400')}>
        {e.passed ? '✓' : '✗'}&nbsp; {label}
      </div>
      {werte && <div className="mt-0.5 break-words text-xs text-foreground/80">{werte}</div>}
      {!e.passed && problem && <div className="mt-0.5 break-words text-xs text-red-600 dark:text-red-400">{problem}</div>}
      {e.globalId && <div className="mt-0.5 text-[11px] text-muted-foreground">GlobalId {e.globalId}</div>}
    </button>
  );
}

function Spezifikation({ r, filter, zeige }: { r: IDSSpecificationResult; filter: Filter; zeige: (e: IDSEntityResult) => void }) {
  const [text, farbe] = STATUS[r.status];
  const { identifier, name } = r.specification;
  const elemente = r.entityResults.filter((e) => filter === 'all' || e.passed === (filter === 'passed'));
  const meldungen = [r.error, r.cardinalityResult?.passed === false ? r.cardinalityResult.message : undefined].filter((m) => m !== undefined);
  return (
    <details open className="rounded-md border" data-testid="ids-spezifikation" data-status={r.status}>
      <summary className="cursor-pointer p-3">
        <span className="break-words text-sm font-medium">{identifier && !name.startsWith(identifier) ? `${identifier} · ` : ''}{name}</span>{r.status === 'fail' && <SoModellieren ids={identifier} />}
        <span className={cn('ml-2 rounded px-1.5 py-0.5 text-xs font-semibold', farbe)}>{text}</span>
        {r.specification.description && <p className="mt-1 break-words text-xs text-muted-foreground">{r.specification.description}</p>}
        <p className="mt-1 text-xs text-muted-foreground">{r.passedCount} von {r.applicableCount} Elementen erfüllt</p>
      </summary>
      <div className="max-h-64 overflow-auto border-t">
        {filter !== 'passed' && meldungen.map((m) => <div key={m} className="p-2 text-xs text-red-600 dark:text-red-400">✗&nbsp; {m}</div>)}
        {elemente.slice(0, HOECHSTENS).map((e) => <Element key={`${e.modelId}:${e.expressId}`} e={e} onClick={() => zeige(e)} />)}
        {elemente.length > HOECHSTENS && (
          <div className="p-2 text-center text-xs text-muted-foreground">{HOECHSTENS} von {elemente.length} Elementen angezeigt</div>
        )}
        {elemente.length === 0 && meldungen.length === 0 && (
          <div className="p-3 text-center text-sm text-muted-foreground">
            Keine {filter === 'failed' ? 'fehlerhaften ' : filter === 'passed' ? 'erfüllten ' : ''}Elemente
          </div>
        )}
      </div>
    </details>
  );
}

export function IdsPruefPanel({ onClose }: { onClose?: () => void }) {
  const { report, loading, error, document: dokument, filterMode, setFilterMode, focusEntity, runValidation } = useIDS();
  const s = report?.summary;
  const knopf = 'rounded p-1 hover:bg-muted disabled:opacity-50';
  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-background text-foreground" data-testid="ids-pruef-panel">
      <div className="flex select-none items-center gap-2 border-b px-3 py-2">
        <FileCheck2 className="h-4 w-4" />
        <span className="min-w-0 flex-1 truncate text-sm font-semibold" title={dokument?.info.title}>IDS-Prüfung</span>
        <button type="button" className={knopf} disabled={!dokument || loading} title="Neu prüfen" aria-label="Neu prüfen"
          onClick={() => { void runValidation(); }}><RefreshCw className="h-4 w-4" /></button>
        <button type="button" className={knopf} title="IDS-Fenster des Viewers (Export, Korrektur, Isolieren)" aria-label="IDS-Fenster des Viewers"
          onClick={() => useViewerStore.getState().openPanelInHome('validation', 'ribbon')}><ExternalLink className="h-4 w-4" /></button>
        {onClose && <button type="button" className={knopf} title="Schliessen" aria-label="Schliessen" onClick={onClose}><X className="h-4 w-4" /></button>}
      </div>
      {error && <div className="border-b p-3 text-sm text-red-600 dark:text-red-400">{typeof error === 'string' ? error : error.labelKey}</div>}
      {loading && <div className="border-b p-3 text-sm text-muted-foreground">Die IDS wird geprüft …</div>}
      {!report && !loading && (
        <div className="p-3 text-sm text-muted-foreground">Noch kein Ergebnis. Im Register «Analysieren» oder im Baurecht-Panel auf «IDS-Prüfung» klicken.</div>
      )}
      {report && s && (
        <>
          <div className="border-b bg-muted/30 p-3">
            <div className="text-sm font-medium" data-testid="ids-summe">
              {s.passedSpecifications} von {s.totalSpecifications} Spezifikationen erfüllt{s.failedSpecifications > 0 && ` · ${s.failedSpecifications} mit Fehlern`}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              Elemente geprüft {s.totalEntitiesChecked}, erfüllt {s.totalEntitiesPassed}, nicht erfüllt {s.totalEntitiesFailed}
            </div>
            <div className="mt-2 flex gap-1">
              {(Object.keys(FILTER) as Filter[]).map((f) => (
                <button key={f} type="button" aria-pressed={filterMode === f} onClick={() => setFilterMode(f)}
                  className={cn('rounded border px-2 py-0.5 text-xs', filterMode === f && 'bg-primary text-primary-foreground')}>{FILTER[f]}</button>
              ))}
            </div>
          </div>
          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto overflow-x-hidden p-2">
            {report.specificationResults.map((r) => (
              <Spezifikation key={r.specification.id} r={r} filter={filterMode} zeige={(e) => focusEntity(e.modelId, e.expressId)} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
