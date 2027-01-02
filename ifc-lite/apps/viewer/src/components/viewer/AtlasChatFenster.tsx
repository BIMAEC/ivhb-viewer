/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * «Atlas-Chat»: questions on the building law of the parcel to the Baurechtsbot Atlas, as in Revit. A panel of the sidebar
 * like «Information» (`atlas` in `lib/panels/registry.ts`), opened from its icon in the rail or the ribbon button. The
 * parcel is taken from the model's georeference (EGRID of the parcel under the building) and can be overwritten. Each
 * question is one Atlas query (~40 s). The conversation lives in a store: it stays when another panel is shown and while
 * the viewer is open, and a question running keeps running.
 */

import { useEffect, useMemo, useRef } from 'react';
import { create } from 'zustand';
import { Loader2, LocateFixed, LogIn, LogOut, MessageCircleQuestion, Send, Square, Trash2, X } from 'lucide-react';
import { useViewerStore } from '@/store';
import { atlasWiederZeigen, schliesseSeitenpanel } from '@/lib/panels/seitenpanelSchliessen';
import { useEinKlick } from './KernPruefung';
import { AtlasFrage } from './AtlasFrage';
import { fassadenNamen } from '@/lib/baurecht-kern/atlasEntscheide';
import { hauptwohnseiteZeilen, vorsprungZeilen } from '@/lib/pruefergebnis/atlasFrage';
import { bereinigeAntwort } from '@/lib/pruefergebnis/atlasBereinigen';
import { AtlasMarkdown } from './AtlasMarkdown';
import { modellZiele } from './atlasZiele';
import { zeigeHinweisElemente } from './IvhbRueckmeldung';
import type { FokusZiel } from '@/lib/pruefergebnis/atlasLinks';
import { nameImModell, usePaketAnzeige } from './PruefergebnisAnsicht';
import { useKernLauf } from '@/lib/baurecht-kern/paket';
import { abmelden, anmelden, useAtlasAuth } from '@/lib/atlas/auth';
import { frageAtlas, metaZeile, neueSession, type Rueckfrage } from '@/lib/atlas/chatApi';
import { type ChatNachricht } from '@/lib/chat/atlasChat';
import { parzelleAusGeoref } from '@/lib/chat/parzelleAusGeoref';

interface ChatZustand {
  parzelle: string;
  hinweis: string | null;
  sucht: boolean;
  /** The parcel was typed in: the georeference does not overwrite it. */
  vonHand: boolean;
  /** The models the parcel was determined for. */
  fuerModelle: string;
  frage: string;
  verlauf: ChatNachricht[];
  laeuft: boolean;
  fehler: string | null;
  /** API.1: die Frage, die am Fehler scheiterte, und der Verlauf davor (für «Erneut versuchen») */
  wiederholen: { text: string; verlauf: ChatNachricht[] } | null;
  abbruch: AbortController | null;
  /** Atlas keeps the conversation under this id; a new one for a new parcel or an emptied chat. */
  sessionId: string;
  status: string | null;
  rueckfragen: Rueckfrage[];
  setze: (z: Partial<ChatZustand>) => void;
  ausGeoref: (modelle: string) => Promise<void>;
  senden: (text?: string) => Promise<void>;
  /** API.1: die gescheiterte Frage noch einmal senden */
  erneut: () => Promise<void>;
}

export const useAtlasChatStore = create<ChatZustand>((set, get) => ({
  parzelle: '',
  hinweis: null,
  sucht: false,
  vonHand: false,
  fuerModelle: '',
  frage: '',
  verlauf: [],
  laeuft: false,
  fehler: null,
  wiederholen: null,
  abbruch: null,
  sessionId: neueSession(),
  status: null,
  rueckfragen: [],
  setze: (z) => set(z),
  ausGeoref: async (modelle) => {
    set({ sucht: true, fuerModelle: modelle });
    try {
      const p = await parzelleAusGeoref();
      set({ parzelle: p.wert, hinweis: p.hinweis, vonHand: false });
    } catch (e) {
      // No georeference: the parcel of the last check, if there is one.
      const grund = e instanceof Error ? e.message : String(e);
      // ALT.1/D42: the parcel of the last «Prüfen A/B» (EGRID of the pre-run), no longer of the viewer's own check
      const ausPruefung = useEinKlick.getState().vorlauf?.egrid ?? '';
      if (ausPruefung) set({ parzelle: ausPruefung, hinweis: `${grund} Parzelle aus der letzten Prüfung übernommen.` });
      else set({ hinweis: `${grund} Bitte Adresse oder EGRID eingeben.` });
    } finally {
      set({ sucht: false });
    }
  },
  senden: async (text) => {
    const { frage, laeuft, parzelle, verlauf, sessionId } = get();
    const f = (text ?? frage).trim();
    if (!f || laeuft) return;
    // The parcel is optional (guideline questions need none); when given, the first question of a conversation carries it.
    const message = verlauf.length === 0 && parzelle.trim() ? `Parzelle: ${parzelle.trim()}\n\n${f}` : f;
    const abbruch = new AbortController();
    set({ fehler: null, wiederholen: null, frage: '', laeuft: true, abbruch, status: null, rueckfragen: [], verlauf: [...verlauf, { rolle: 'frage', text: f }] });
    let angefangen = false;
    const letzte = (n: (x: ChatNachricht) => Partial<ChatNachricht>) =>
      set((s) => ({ verlauf: s.verlauf.map((x, i) => (i === s.verlauf.length - 1 ? { ...x, ...n(x) } : x)) }));
    try {
      const antwort = await frageAtlas(message, sessionId, {
        onStatus: (t) => set({ status: t }),
        onToken: (t) => {
          if (!angefangen) {
            angefangen = true;
            set((s) => ({ verlauf: [...s.verlauf, { rolle: 'antwort', text: t }] }));
          } else letzte((x) => ({ text: x.text + t }));
        },
      }, abbruch.signal);
      const fertig = { text: antwort.answer, meta: metaZeile(antwort.response_meta) };
      if (angefangen) letzte(() => fertig);
      else set((s) => ({ verlauf: [...s.verlauf, { rolle: 'antwort', ...fertig }] }));
      set({ rueckfragen: antwort.clarification_questions ?? [] });
    } catch (e) {
      const abgebrochen = e instanceof Error && e.name === 'AbortError';
      set({ fehler: abgebrochen ? 'Abgebrochen.' : e instanceof Error ? e.message : String(e), wiederholen: abgebrochen ? null : { text: f, verlauf } });
    } finally {
      set({ laeuft: false, abbruch: null, status: null });
    }
  },
  erneut: async () => {
    const w = get().wiederholen;
    if (!w || get().laeuft) return;
    set({ verlauf: w.verlauf, wiederholen: null, fehler: null });   // die gescheiterte Frage (und eine halbe Antwort) weg, dann neu
    await get().senden(w.text);
  },
}));

/**
 * Opens the Atlas window in the sidebar without breaking a split (UI.1: the ribbon and the Baurecht panel open the same one).
 * David 17.12.: es ist immer dasselbe eine Fenster (auch über das Symbol rechts); ist es schon offen, erhält es den Eingabefokus.
 */
export function oeffneAtlas(): void {
  atlasWiederZeigen();
  const st = useViewerStore.getState();
  if (st.rightPanelCollapsed) st.setRightPanelCollapsed(false);
  if (st.sidebarMode !== 'expanded') st.setSidebarMode('expanded');
  // auf dem Smartphone zeigt das Blatt nur ein Fenster: dort keine Teilung
  if (st.isMobile) st.showWorkspacePanel('atlas');
  else if (st.sidebarActivePanel !== 'atlas' && st.sidebarSecondaryPanel !== 'atlas') {
    if (st.sidebarActivePanel === 'baurecht') { st.setSidebarSplitRatio(0.65); st.setSidebarSecondaryPanel('atlas'); }
    else st.showWorkspacePanel('atlas');
  }
  if (typeof window !== 'undefined') window.setTimeout(() => document.querySelector<HTMLTextAreaElement>('textarea[data-atlas-frage]')?.focus(), 100);
}

/**
 * ATL.12 (David 18.12.): wer Atlas fragt, soll wissen, worauf er sich einlässt und was weitergeleitet wird. Beschrieben ist, was der
 * Viewer wirklich schickt: die Frage und die Parzelle (chatApi.frageAtlas, prompt aus atlasFrage.baueFragePrompt bzw. checkliste), mit
 * Prüfresultat dessen Auszug und die gewählten Bauteile (höchstens MAX_ELEMENTE); die IFC-Datei und die Geometrie nie. Die Anfragen
 * gehen mit dem Zugang der Person direkt an ATLAS_API (Squaretech), ohne Server von uns.
 */
export function AtlasHinweis({ offen }: { offen: boolean }) {
  return (
    <details open={offen} className="border-b bg-muted/30 px-3 py-1.5 text-[11px] leading-snug text-muted-foreground" data-testid="atlas-hinweis">
      <summary className="cursor-pointer select-none font-medium text-foreground/80">Was ist Atlas, und was wird dorthin gesendet?</summary>
      <div className="mt-1 space-y-1">
        <p>Atlas ist ein Baurechts-Assistent von Squaretech mit Zugriff auf die Erlasse: ein externer Dienst mit eigenem Konto. Seine Antworten können falsch sein und sind keine rechtsverbindliche Beurteilung.</p>
        <p>Gesendet werden deine Frage und die Parzelle (Adresse oder EGRID, Zone). Bei einer Frage zum Prüfresultat kommt ein Auszug davon dazu: Modellname, Urteile, Hinweise, Namen von Geschossen, Räumen und Bauteilen sowie die gewählten Bauteile mit ihren Eigenschaften (höchstens 5). Bei «Prüfen B» gehen auch Parzellennummer und Koordinaten der Parzelle mit.</p>
        <p>Nicht gesendet werden die IFC-Datei und die 3D-Geometrie; sie bleiben in deinem Browser.</p>
        <p>Die Anfragen gehen direkt aus deinem Browser an Atlas, nicht über einen Server von uns. Du meldest dich mit deinem Atlas-Konto an.</p>
      </div>
    </details>
  );
}

/** UI.9 (David 23.12.: «atlas kann man nicht wegklicken, das kreuz geht nicht»): das Kreuz in der Seitenleiste, oben, unten oder allein (seitenpanelSchliessen). */
export function AtlasChatSeitenleiste({ onClose }: { onClose: () => void }) {
  return <AtlasChatPanel onClose={() => schliesseSeitenpanel('atlas', onClose)} />;
}

/** The chat panel in the sidebar. */
export function AtlasChatPanel({ onClose }: { onClose?: () => void }) {
  const modelle = useViewerStore((s) => [...s.models.keys()].join('|'));
  const { parzelle, hinweis, sucht, vonHand, fuerModelle, frage, verlauf, laeuft, fehler, wiederholen, abbruch, status, rueckfragen, setze, ausGeoref, senden, erneut } = useAtlasChatStore();
  const { angemeldet, name } = useAtlasAuth();
  const ende = useRef<HTMLDivElement | null>(null);
  // Ohne Prüfresultat: die Namen des Modells (Geschosse, Räume, Balkon …) in der Antwort sind Links ins 3D; Fassaden gibt es erst mit einem Resultat
  const models = useViewerStore((s) => s.models);
  const ziele = useMemo(() => modellZiele(useViewerStore.getState()), [models]);
  const zeige = (z: FokusZiel) => { if (z.guids) zeigeHinweisElemente(z.guids); };

  // UI.1: with a result, the one Atlas window asks about it (the result and the selected elements go along)
  const lauf = useKernLauf((s) => s.lauf);
  const vorlauf = useEinKlick((s) => s.vorlauf);
  const paket = usePaketAnzeige((s) => s.paket);
  const vomKern = !!lauf && paket === lauf.ergebnis;
  const frageKopf = useMemo(
    () => ({ parzelle: vomKern ? vorlauf?.parzelle : undefined, egrid: vomKern ? vorlauf?.egrid : undefined,
      quelle: vomKern && lauf ? `Variante ${lauf.variante} · ${lauf.quelle}` : 'Paket des Prüfdienstes',
      hauptwohnseite: vomKern && lauf?.darstellung ? hauptwohnseiteZeilen(lauf.darstellung) : undefined,
      entscheide: vomKern ? lauf?.darstellung?.entscheide : undefined,
      fassaden: vomKern && lauf?.darstellung ? fassadenNamen(lauf.darstellung.seiten) : undefined,
      vorsprung: vomKern ? lauf?.darstellung?.vorsprung : undefined,
      vorsprungZeilen: vomKern && lauf?.darstellung ? vorsprungZeilen(lauf.darstellung.vorsprung, fassadenNamen(lauf.darstellung.seiten), nameImModell) : undefined }),
    [vomKern, vorlauf, lauf],
  );

  // When shown and for another model: the parcel from the georeference, unless one was typed in by hand.
  useEffect(() => {
    if (vonHand || modelle === '' || modelle === fuerModelle || sucht) return;
    void ausGeoref(modelle);
  }, [modelle, fuerModelle, vonHand, sucht, ausGeoref]);

  // In braces: newer browsers return a Promise from scrollIntoView, and React would take it for the cleanup function.
  useEffect(() => {
    ende.current?.scrollIntoView({ block: 'end' });
  }, [verlauf, laeuft]);

  const kopf = (
    <>
      <div className="flex select-none items-center gap-2 border-b px-3 py-2">
        <MessageCircleQuestion className="h-4 w-4" />
        <span className="flex-1 text-sm font-semibold">Atlas: Fragen zum Baurecht</span>
        {angemeldet && (
          <button type="button" onClick={abmelden} className="rounded p-1 hover:bg-muted" title={`Abmelden${name ? ` (${name})` : ''}`}>
            <LogOut className="h-4 w-4" />
          </button>
        )}
        {onClose && (
          <button type="button" onClick={onClose} className="rounded p-1 hover:bg-muted" title="Schliessen">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
      <AtlasHinweis offen={!angemeldet} />
    </>
  );

  if (paket) {
    return (
      <div className="flex h-full min-h-0 flex-col overflow-hidden bg-background text-foreground [&_button:not(:disabled)]:cursor-pointer [&_a]:cursor-pointer [&_label]:cursor-pointer" data-testid="atlas-fenster">
        {kopf}
        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
          <AtlasFrage paket={paket} kopf={frageKopf} name={nameImModell} />
        </div>
      </div>
    );
  }

  if (!angemeldet) {
    return (
      <div className="flex h-full min-h-0 flex-col overflow-hidden bg-background text-foreground [&_button:not(:disabled)]:cursor-pointer [&_a]:cursor-pointer [&_label]:cursor-pointer">
        {kopf}
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-4 text-center text-sm">
          <p className="text-xs text-muted-foreground">Für Fragen an Atlas ist ein eigenes Atlas-Konto nötig.</p>
          <button type="button" onClick={() => void anmelden()} className="flex items-center gap-1 rounded bg-primary px-3 py-1.5 text-primary-foreground">
            <LogIn className="h-4 w-4" /> Mit Atlas anmelden
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-background text-foreground [&_button:not(:disabled)]:cursor-pointer [&_a]:cursor-pointer [&_label]:cursor-pointer">
      {kopf}

      <div className="space-y-1 border-b px-3 py-2">
        <div className="flex items-center gap-1">
          <input
            value={parzelle}
            onChange={(e) => setze({ parzelle: e.target.value, vonHand: true, hinweis: null, ...(verlauf.length > 0 ? { verlauf: [], rueckfragen: [], sessionId: neueSession() } : {}) })}
            onKeyDown={(e) => e.stopPropagation()}
            placeholder="Parzelle: Adresse oder EGRID"
            maxLength={200}
            className="min-w-0 flex-1 rounded border bg-background px-2 py-1 text-xs"
            disabled={laeuft}
          />
          <button
            type="button"
            onClick={() => void ausGeoref(modelle)}
            disabled={sucht || laeuft}
            className="rounded border p-1 hover:bg-muted disabled:opacity-40"
            title="Parzelle aus der Georeferenz des Modells"
          >
            {sucht ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <LocateFixed className="h-3.5 w-3.5" />}
          </button>
        </div>
        <p className="text-[11px] text-muted-foreground">
          {sucht ? 'Parzelle wird aus der Georeferenz bestimmt …' : (hinweis ?? 'Atlas merkt sich das Gespräch; «Gespräch leeren» beginnt ein neues.')}
        </p>
      </div>

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto bg-muted/30 p-2 text-sm">
        {verlauf.length === 0 && !laeuft && (
          <p className="text-xs text-muted-foreground">
            Zum Beispiel: «Wie gross ist der Grenzabstand in dieser Zone?» oder «Zählt ein Dachgeschoss zur Ausnützung?».
          </p>
        )}
        {verlauf.map((n, i) => (
          <div key={i} className={n.rolle === 'frage' ? 'ml-6 rounded bg-primary/10 p-2' : 'mr-6 rounded bg-background p-2 shadow-sm'}>
            <div className="mb-0.5 text-[10px] font-medium uppercase text-muted-foreground">{n.rolle === 'frage' ? 'Du' : 'Atlas'}</div>
            {n.rolle === 'antwort' ? <AtlasMarkdown text={bereinigeAntwort(n.text, verlauf[i - 1]?.text)} ziele={ziele} zeige={zeige} /> : <div className="whitespace-pre-wrap break-words">{n.text}</div>}
            {n.meta && <div className="mt-1 text-[10px] text-muted-foreground">{n.meta}</div>}
          </div>
        ))}
        {laeuft && (
          <div className="mr-6 flex items-center gap-2 rounded bg-background p-2 text-xs text-muted-foreground shadow-sm">
            <Loader2 className="h-3 w-3 animate-spin" /> {status ?? 'Atlas antwortet …'}
          </div>
        )}
        {!laeuft && rueckfragen.map((q, i) => (
          <div key={i} className="mr-6 space-y-1 rounded bg-background p-2 shadow-sm">
            <div className="text-xs">{q.question}</div>
            <div className="flex flex-wrap gap-1">
              {(q.options ?? []).map((o) => (
                <button key={o} type="button" onClick={() => void senden(o)} className="rounded border px-2 py-0.5 text-xs hover:bg-muted">{o}</button>
              ))}
            </div>
          </div>
        ))}
        <div ref={ende} />
      </div>

      {fehler && !wiederholen && <p className="border-t px-3 py-1 text-xs text-destructive">{fehler}</p>}
      {/* API.1 (David 17.12.): Atlas antwortete nicht oder mit Fehler: gelbes Band mit «Erneut versuchen» (dieselbe Frage) */}
      {fehler && wiederholen && (
        <div role="alert" className="border-t border-amber-300 bg-amber-50 px-3 py-1.5 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100" data-testid="atlas-ausfall">
          <p>Atlas nicht erreichbar: {fehler}</p>
          <button type="button" onClick={() => void erneut()} disabled={laeuft}
            className="mt-1 rounded border border-amber-400 px-2 py-0.5 hover:bg-amber-100 disabled:opacity-50 dark:hover:bg-amber-900" data-testid="atlas-erneut">
            Erneut versuchen
          </button>
        </div>
      )}

      <form
        className="flex items-end gap-1 border-t p-2"
        onSubmit={(e) => {
          e.preventDefault();
          void senden();
        }}
      >
        <textarea data-atlas-frage
          value={frage}
          maxLength={2000}
          onChange={(e) => setze({ frage: e.target.value })}
          onKeyDown={(e) => {
            // Keys typed here must not reach the viewer's shortcuts.
            e.stopPropagation();
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void senden();
            }
          }}
          rows={2}
          placeholder="Frage zum Baurecht … (Enter senden)"
          className="flex-1 resize-none rounded border bg-background px-2 py-1 text-sm"
          disabled={laeuft}
        />
        {laeuft ? (
          <button type="button" onClick={() => abbruch?.abort()} className="rounded border p-2 hover:bg-muted" title="Abbrechen">
            <Square className="h-4 w-4" />
          </button>
        ) : (
          <button type="submit" disabled={!frage.trim()} className="rounded bg-primary p-2 text-primary-foreground disabled:opacity-40" title="Senden">
            <Send className="h-4 w-4" />
          </button>
        )}
        <button
          type="button"
          disabled={laeuft || verlauf.length === 0}
          onClick={() => setze({ verlauf: [], rueckfragen: [], fehler: null, sessionId: neueSession() })}
          className="rounded p-2 hover:bg-muted disabled:opacity-40"
          title="Gespräch leeren"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}
