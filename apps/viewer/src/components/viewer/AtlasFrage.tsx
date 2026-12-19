/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * UI.1 «Atlas fragen» in the Baurecht panel: a question on the Prüfresultat goes to Atlas with the prompt P5-v002 (FRAGE_PROMPT_ID), the result
 * of the check and, if wanted, the selected elements (lib/pruefergebnis/atlasFrage.ts). Through the relay /api/atlas-ivhb as
 * Prüfen B and the Atlas chat; the key stays in the relay. One click is one Atlas query: no retry after an error; HTTP 429
 * (10 queries a minute for the whole account) gets its own message. Every query is logged with prompt ID and hashes (shown
 * under the answer, in the console, as JSONL to download). The answer changes no verdict.
 */
import { useMemo } from 'react';
import { create } from 'zustand';
import { Download, Loader2, Send } from 'lucide-react';
import { extractPropertiesOnDemand, extractQuantitiesOnDemand } from '@ifc-lite/parser';
import { useViewerStore } from '@/store';
import { AtlasIvhbError } from '@/lib/atlas/ivhbApi';
import { fetchAtlasUeberChat } from '@/lib/atlas/atlasUeberChat';
import { anmeldenImFenster, useAtlasAuth } from '@/lib/atlas/auth';
import { holeVorlage, sha256Hex } from '@/lib/rdf/promptVorlagen';
import { downloadBlob } from '@/lib/export/download';
import { baueFragePrompt, FRAGE_PROMPT_ID, MAX_ELEMENTE, type FrageKopf, type FrageProtokoll, type GewaehltesElement } from '@/lib/pruefergebnis/atlasFrage';
import type { Pruefergebnis } from '@/lib/pruefergebnis/pruefergebnis';
import { AtlasMarkdown } from './AtlasMarkdown';
import { useIvhbKapitel, zeigeFassade, zeigeHinweisElemente } from './IvhbRueckmeldung';
import { modellZiele } from './atlasZiele';
import { bereinigeAntwort } from '@/lib/pruefergebnis/atlasBereinigen';
import { fassadenZiele, vorsprungZiele, zielMengen, type FokusZiel } from '@/lib/pruefergebnis/atlasLinks';

interface FrageAntwort { frage: string; antwort?: string; protokoll: FrageProtokoll }

interface FrageZustand {
  frage: string;
  mitAuswahl: boolean;
  laeuft: boolean;
  fehler: string | null;
  verlauf: FrageAntwort[];
  setze: (z: Partial<FrageZustand>) => void;
}

export const useAtlasFrage = create<FrageZustand>((set) => ({
  frage: '',
  mitAuswahl: true,
  laeuft: false,
  fehler: null,
  verlauf: [],
  setze: (z) => set(z),
}));

const MENGE: Record<number, string> = { 0: 'm', 1: 'm²', 2: 'm³', 3: 'Stück', 4: 'kg', 5: 's' };

const wertText = (v: unknown): string => {
  if (v === null || v === undefined) return '–';
  if (typeof v === 'number') return String(Math.round(v * 1000) / 1000);
  if (Array.isArray(v)) return v.map(wertText).join(', ');
  return String(v);
};

/** The selected elements with their properties and quantities (at most MAX_ELEMENTE are read), and how many are selected. */
export function gewaehlteElemente(): { elemente: GewaehltesElement[]; gesamt: number } {
  const s = useViewerStore.getState();
  const auswahl = s.selectedEntities.length > 0 ? s.selectedEntities : s.selectedEntity ? [s.selectedEntity] : [];
  const aus: GewaehltesElement[] = [];
  for (const { modelId, expressId } of auswahl.slice(0, MAX_ELEMENTE)) {
    const store = s.models.get(modelId)?.ifcDataStore ?? s.ifcDataStore;
    if (!store) continue;
    const eigenschaften: Array<[string, string]> = [];
    const masse: Array<[string, string]> = [];
    try {
      for (const pset of extractPropertiesOnDemand(store, expressId)) for (const p of pset.properties) eigenschaften.push([`${pset.name}.${p.name}`, wertText(p.value)]);
      for (const qset of extractQuantitiesOnDemand(store, expressId)) for (const q of qset.quantities) masse.push([`${qset.name}.${q.name}`, `${wertText(q.value)}${MENGE[q.type] ? ` ${MENGE[q.type]}` : ''}`]);
    } catch {
      // an element without readable sets is sent with type, name and GUID only
    }
    aus.push({
      guid: store.entities.getGlobalId(expressId) ?? `#${expressId}`,
      typ: store.entities.getTypeName(expressId) ?? 'unbekannt',
      name: store.entities.getName(expressId) || undefined,
      eigenschaften,
      masse,
    });
  }
  return { elemente: aus, gesamt: auswahl.length };
}

/** One query. Never retried: an error is shown and logged, the user asks again by clicking. */
async function frageSenden(paket: Pruefergebnis, kopf: FrageKopf, name: (guid: string) => string | undefined): Promise<void> {
  if (!useAtlasFrage.getState().frage.trim() || useAtlasFrage.getState().laeuft) return;
  // ATL.3: not logged in: the login window opens here (still in the click), the question is sent after it.
  if (!useAtlasAuth.getState().angemeldet) {
    useAtlasFrage.setState({ fehler: null });
    try {
      await anmeldenImFenster();
    } catch (e) {
      useAtlasFrage.setState({ fehler: e instanceof Error ? e.message : String(e) });
      return;
    }
    if (!useAtlasAuth.getState().angemeldet) return;
  }
  const st = useAtlasFrage.getState();
  const frage = st.frage.trim();
  if (!frage || st.laeuft) return;
  const vorlage = holeVorlage(FRAGE_PROMPT_ID);
  const { elemente, gesamt } = st.mitAuswahl ? gewaehlteElemente() : { elemente: [], gesamt: 0 };
  const prompt = baueFragePrompt(vorlage.text, { kopf, paket, elemente, gewaehltGesamt: gesamt, frage, name });
  const protokoll: FrageProtokoll = {
    zeit: new Date().toISOString(), promptId: vorlage.id, promptSha256: vorlage.sha256, gesendetSha256: sha256Hex(prompt), zeichen: prompt.length,
    modell: paket.kopf.modell, egrid: kopf.egrid, elemente: elemente.length, frage, ergebnis: 'fehler',
  };
  st.setze({ laeuft: true, fehler: null });
  let eintrag: FrageAntwort;
  try {
    const a = await fetchAtlasUeberChat(kopf.egrid ? '' : (kopf.parzelle ?? ''), { egrid: kopf.egrid, prompt });
    eintrag = { frage, antwort: a.jsonLd, protokoll: { ...protokoll, ergebnis: 'ok', http: 200, requestId: a.requestId, atlasPromptVersion: a.promptVersion, dauerMs: a.durationMs } };
    useAtlasFrage.setState({ frage: '' });
  } catch (e) {
    const status = e instanceof AtlasIvhbError ? e.status : undefined;
    const text = status === 429
      ? 'Atlas: zu viele Anfragen (höchstens 30 pro Minute und Person). Bitte kurz warten und dann neu fragen.'
      : e instanceof Error ? e.message : String(e);
    eintrag = { frage, protokoll: { ...protokoll, http: status, fehler: text } };
    useAtlasFrage.setState({ fehler: text });
  }
  console.info('[atlas-frage]', JSON.stringify(eintrag.protokoll));
  useAtlasFrage.setState((s) => ({ laeuft: false, verlauf: [...s.verlauf, eintrag] }));
}

const sekunden = (ms?: number) => (ms === undefined ? '' : ` · ${Math.round(ms / 100) / 10} s`);

export function AtlasFrage({ paket, kopf, name }: { paket: Pruefergebnis; kopf: FrageKopf; name: (guid: string) => string | undefined }) {
  const { frage, mitAuswahl, laeuft, fehler, verlauf, setze } = useAtlasFrage();
  const gewaehlt = useViewerStore((s) => (s.selectedEntities.length > 0 ? s.selectedEntities.length : s.selectedEntity ? 1 : 0));
  const ohneParzelle = !kopf.egrid && (kopf.parzelle ?? '').trim().length < 3;
  // ATL.7: die mitgeschickten Namen in der Antwort als Links ins 3D
  const models = useViewerStore((s) => s.models);
  const kapitel = useIvhbKapitel();
  const ziele = useMemo(() => zielMengen(modellZiele(useViewerStore.getState()), fassadenZiele(kopf.fassaden), vorsprungZiele(kopf.vorsprung, name)), [models, kopf.fassaden, kopf.vorsprung, name]);
  const zeige = (z: FokusZiel) => { if (z.seite) zeigeFassade(kapitel, z.seite); else if (z.guids) zeigeHinweisElemente(z.guids); };

  return (
    <div className="space-y-2" data-testid="atlas-frage">
      <p className="text-[13px] leading-snug text-foreground/80">
        Frage zum Prüfresultat an Atlas. Das Resultat wird mitgeschickt; die Antwort ändert kein Urteil.
      </p>
      <textarea
        value={frage}
        onChange={(e) => setze({ frage: e.target.value })}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); if (!laeuft && !ohneParzelle) void frageSenden(paket, kopf, name); } }}
        rows={2}
        placeholder="z. B. Warum ist der Grenzabstand verletzt, und was kann ich tun?"
        className="w-full resize-y rounded-md border bg-background px-2 py-1.5 text-sm"
        data-testid="atlas-frage-text" data-atlas-frage
        disabled={laeuft}
      />
      <label className="flex items-center gap-2 text-[13px]">
        <input type="checkbox" checked={mitAuswahl} onChange={(e) => setze({ mitAuswahl: e.target.checked })} data-testid="atlas-frage-auswahl" />
        Gewählte Bauteile mitschicken ({gewaehlt === 0 ? 'keine gewählt' : `${Math.min(gewaehlt, MAX_ELEMENTE)} von ${gewaehlt}`})
      </label>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => void frageSenden(paket, kopf, name)}
          disabled={laeuft || !frage.trim() || ohneParzelle}
          className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-50"
          data-testid="atlas-frage-senden"
          title="Ein Klick ist eine Atlas-Abfrage (rund 30 bis 60 s). Bei einem Fehler wird nicht wiederholt."
        >
          {laeuft ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          {laeuft ? 'Atlas antwortet …' : 'Atlas fragen'}
        </button>
      </div>
      {ohneParzelle && <p className="text-xs text-foreground/70">Parzelle unbekannt: zuerst «Prüfen» ausführen.</p>}
      {fehler && <p className="text-[13px] text-red-700" data-testid="atlas-frage-fehler">{fehler}</p>}
      {verlauf.length > 0 && (
        <ol className="space-y-2" data-testid="atlas-frage-verlauf">
          {[...verlauf].reverse().map((v, i) => (
            <li key={verlauf.length - i} className="rounded-md border bg-background px-2.5 py-2 [overflow-wrap:anywhere]">
              <div className="text-sm font-medium leading-snug">{v.frage}</div>
              {v.antwort
                ? <div className="mt-1 text-[13px] leading-snug"><AtlasMarkdown text={bereinigeAntwort(v.antwort, v.frage)} ziele={ziele} zeige={zeige} /></div>
                : <div className="mt-1 text-[13px] text-red-700">Keine Antwort: {v.protokoll.fehler}</div>}
              <div className="mt-1.5 text-[11px] leading-snug text-foreground/70" data-testid="atlas-frage-quelle">
                {v.antwort ? 'Quelle: Atlas (Baurechtsbot)' : 'Anfrage an Atlas'}{v.protokoll.atlasPromptVersion ? `, Version ${v.protokoll.atlasPromptVersion}` : ''}
                {v.protokoll.requestId ? `, Anfrage ${v.protokoll.requestId}` : ''}{sekunden(v.protokoll.dauerMs)} · Prompt {v.protokoll.promptId} (sha256 {v.protokoll.promptSha256.slice(0, 12)}…),
                gesendet {v.protokoll.zeichen} Zeichen (sha256 {v.protokoll.gesendetSha256.slice(0, 12)}…), {v.protokoll.elemente} Bauteile · nicht geprüft, ändert kein Urteil
              </div>
            </li>
          ))}
        </ol>
      )}
      {verlauf.length > 0 && (
        <button
          type="button"
          className="flex items-center gap-1 text-xs font-medium text-primary hover:underline"
          onClick={() => downloadBlob(new Blob([verlauf.map((v) => JSON.stringify({ ...v.protokoll, antwort: v.antwort ?? null })).join('\n') + '\n'], { type: 'application/x-ndjson' }), `atlas-fragen-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.jsonl`)}
          data-testid="atlas-frage-protokoll"
        >
          <Download className="h-3.5 w-3.5" /> Protokoll (JSONL)
        </button>
      )}
    </div>
  );
}
