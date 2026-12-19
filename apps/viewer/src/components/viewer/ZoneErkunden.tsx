/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * UI.31 «Neue Zone erkunden» (Fahrplan Schritt 3, David 15.12.2026): in einem eigenen Fenster Atlas dreimal nach den Werten einer Zone
 * ohne Zonendatei fragen, die Übereinstimmung je Punkt sehen, jeden Punkt gegen BZO, Kanton und IVHB bestätigen und mit «Freigeben» die
 * Zonendatei (Prüfstand «durchgesehen») herunterladen. So wie die 6 Zonen verifiziert wurden: Atlas erzeugt, Menschen lesen gegen.
 * Die Logik steht in lib/atlas/zonenErkunden.ts; hier nur Anzeige und Knöpfe. Atlas läuft über den Atlas-Chat mit Anmeldung (kein Schlüssel).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { bereinigeAntwort } from '@/lib/pruefergebnis/atlasBereinigen';
import { ChevronDown, ChevronRight, Compass, Info, MessageCircleQuestion } from 'lucide-react';
import type { ReactNode } from 'react';
import { Zeichen } from './PruefergebnisAnsicht';
import { ZEICHEN, type ZeichenArt } from '@/lib/ivhb/zeichen';
import { Parser } from 'n3';
import * as kern from '@pruefung/baurecht';
import { CHECK_THEMEN } from '@/lib/atlas/atlasCheckliste';
import { fetchAtlasUeberChat } from '@/lib/atlas/atlasUeberChat';
import { anmelden, useAtlasAuth } from '@/lib/atlas/auth';
import {
  antwortenJson, beispiel, gemeint, istTabelle, beantwortet, bzoUnvollstaendig, fehlendeTeile, grundVon, freigabeMoeglich, freigeben, frageLaeufe, LAEUFE, bezeichnung, bzoQuelle, nachThema, quelleZuFundstelle, richtigMoeglich, sammleQuellen, vergleiche, wertAnzeige, zitateEinmal, zaehle, zaehleBestaetigt,
  type AtlasAbfrage, type Bestaetigung, type Lauf, type QuellenZeile, type Wahl, type Zeile,
} from '@/lib/atlas/zonenErkunden';
import { vergleichsquellen, type Vergleich } from '@/lib/atlas/zonenErkundenQuellen';
import { adresseZuLv95, ermittleZone, type NeueZone } from '@/lib/atlas/zonenErkundenZone';
import { ladeOntologie } from '@/lib/rdf/ontologieOnline';
import { useViewerStore } from '@/store';
import { entferneLokal, ladeLokale, speichereLokal, type LokaleZone } from '@/lib/rdf/lokaleZonen';
import { AtlasMarkdown } from './AtlasMarkdown';
import { PanelUeber } from './ribbon/BaurechtGruppe';
import { RibbonLargeButton } from './ribbon/BaurechtKnopf';
import { AtlasChatPanel, useAtlasChatStore } from './AtlasChatFenster';
import { liesAntwortenJson } from '@/lib/atlas/zonenErkundenAntworten';
import { zielbildZonendatei } from '@/lib/rdf/zielbildPruefung';
import { atlasFrageZurZeile, chatZustandFuerFrage } from '@/lib/atlas/zonenErkundenFrage';
import { zonenIssueUrl } from '@/lib/atlas/zonenErkundenIssue';
import { harmonisierungsHinweis } from '@/lib/atlas/zonenErkundenGemeinde';
import { B_SERIE } from '@/lib/atlas/atlasCheckliste';
import { neueSession } from '@/lib/atlas/chatApi';

/** Die Abfrage über den Atlas-Chat mit Anmeldung (ATL.3): der Prompt geht hin, das JSON kommt heraus. */
const abfrageChat: AtlasAbfrage = async (prompt) => { const a = await fetchAtlasUeberChat('', { prompt }); return { text: a.jsonLd, quellen: a.quellen }; };

const SPEICHER = 'baurecht.zoneErkunden.';
/** ZV.17: die Beispielzone (Parzelle 906, Niederhasli, W2) über den EGRID */
const BEISPIEL_EGRID = 'CH474277893974';
const schluesselVon = (z: NeueZone) => `${SPEICHER}${kern.zonenSchluessel(z.gemeinde, z.code)}`;
interface Gespeichert { laeufe: Lauf[]; bestaetigungen: Record<string, Bestaetigung> }
const lies = (k: string): Gespeichert | null => { try { return JSON.parse(localStorage.getItem(k) ?? 'null') as Gespeichert | null; } catch { return null; } };
const vergiss = (k: string) => { try { localStorage.removeItem(k); } catch { /* nichts zu tun */ } };
const speichere = (k: string, g: Gespeichert) => { try { localStorage.setItem(k, JSON.stringify(g)); } catch { /* Speicher voll: dann bleibt es im Fenster */ } };

function herunterladen(name: string, text: string, typ: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: `${typ};charset=utf-8` }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const WAHLEN: ReadonlyArray<{ wahl: Wahl; text: string }> = [{ wahl: 'richtig', text: 'richtig' }, { wahl: 'anders', text: 'anders' }, { wahl: 'nicht_geregelt', text: 'nicht geregelt' }];

const hinweisText = (z: Pick<Zeile, 'frage' | 'punkt'>): string => `${z.frage?.replace(/[«»]/g, '').replace(/, [≥≤=].*$/, '') ?? ''}\n(${z.punkt})`.trim();

const uebereinstimmung = (z: Zeile): string => {
  const ohneAntwort = z.gesamt > z.von ? ` (${z.gesamt - z.von} ohne Antwort${z.teil ? ` zu Teil ${z.teil}` : ''})` : '';
  if (z.klasse === 'ohne') return `von keinem der ${z.gesamt} Läufe beantwortet`;
  if (z.klasse === 'uneinig') return `die Läufe nennen verschiedene Werte${ohneAntwort}`;
  if (z.keinZitat) return `kein Wert und kein Zitat in ${z.von} von ${z.gesamt} Läufen${ohneAntwort}`;
  return `${z.anzahl} von ${z.gesamt} ${z.gesamt === 1 ? 'Lauf' : 'Läufen'}${ohneAntwort}`;
};

/** Das Zeichen der Zeile, wie im Prüfergebnis: übernommen = grün, nicht geregelt oder ohne Wert = grau, abweichend oder unklar = orange. */
export const zeichenVonZeile = (z: Zeile): ZeichenArt =>
  z.klasse === 'ohne' || z.klasse === 'unklar' ? 'nichtPruefbar'
    : z.keinZitat || z.mehrheit.ergebnis === 'nicht_geregelt' ? 'offen'
      : z.klasse === 'einig' && (z.mehrheit.ergebnis === 'wert' || z.mehrheit.ergebnis === 'ausdruecklich_nicht_begrenzt') ? 'ok' : 'knapp';

function ZeileAnsicht({ z, v, b, setze, offen, umschalten, quelle, atlasFragen }: {
  atlasFragen?: () => void; z: Zeile; v: Vergleich; quelle?: { titel: string; url: string; genau: boolean }; b: Bestaetigung | undefined; setze: (b: Bestaetigung | undefined) => void; offen: boolean; umschalten: () => void;
}) {
  const ok = beantwortet(z, b);
  const art = zeichenVonZeile(z);
  const zitate = zitateEinmal(z);
  const Pfeil = offen ? ChevronDown : ChevronRight;
  return (
    <div className="border-t first:border-t-0" data-testid="zone-zeile" data-punkt={z.punkt} data-zeichen={art}>
      <div className={`flex items-start gap-2 px-2 py-1.5 hover:bg-muted/40 ${ok ? 'bg-green-50/60' : ''}`}>
        <Zeichen art={art} titel={uebereinstimmung(z)} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <button type="button" aria-expanded={offen} onClick={umschalten} title={hinweisText(z)} className="flex items-center gap-1 text-left text-xs font-medium">
              <Pfeil className="h-3 w-3 shrink-0 text-muted-foreground" />{bezeichnung(z)}
            </button>
            <span className="inline-flex" title={[gemeint(z), v.definition && `IVHB: ${v.definition}`, beispiel(z.punkt)].filter(Boolean).join('\n\n')} aria-label="Was ist gemeint?" data-testid="zone-info"><Info className="h-3 w-3 text-muted-foreground" /></span>
            <span className="text-xs font-semibold" style={{ color: ZEICHEN[art].farbe }} data-testid="zone-wert">{wertAnzeige(z)}</span>
          </div>
          <p className="mt-0.5 text-[11px] text-muted-foreground" data-testid="zone-einig">
            {uebereinstimmung(z)}
            {z.fundstellen.length > 0 && <> · {quelle ? <a className="underline underline-offset-2" href={quelle.url} target="_blank" rel="noopener noreferrer" title={quelle.genau ? quelle.titel : `${quelle.titel} (das Dokument der BZO; Atlas nennt den Artikel nicht einzeln)`}>{z.fundstellen.join('; ')}</a> : z.fundstellen.join('; ')}</>}
          </p>
        </div>
        <div className="shrink-0 text-[11px]">
          {atlasFragen && <button type="button" onClick={atlasFragen} data-testid="zone-atlas-fragen" title="Frage vorbereiten und den Atlas-Chat öffnen (es wird nichts gesendet)" className="mb-0.5 flex items-center gap-1 rounded border px-1 hover:bg-muted"><MessageCircleQuestion className="h-3 w-3" />Atlas fragen</button>}
          {WAHLEN.map(({ wahl, text }) => (
            <label key={wahl} className={`flex items-center gap-1 whitespace-nowrap ${wahl === 'richtig' && !richtigMoeglich(z) ? 'opacity-40' : ''}`}>
              <input type="radio" name={`w-${z.punkt}`} checked={b?.wahl === wahl} disabled={wahl === 'richtig' && !richtigMoeglich(z)}
                onChange={() => setze({ ...b, wahl })} />{text}
            </label>
          ))}
          {b?.wahl === 'anders' && (
            <input type="text" aria-label={`Wert für ${bezeichnung(z)}`} placeholder={z.typ === 'zahl' ? `Wert${z.einheit && z.einheit !== 'Zahl' ? ` (${z.einheit})` : ''}` : 'Wörter, mit Komma'} value={b.wert ?? ''}
              className={`w-full rounded border px-1 ${beantwortet(z, b) ? '' : 'border-red-400'}`} onChange={(e) => setze({ ...b, wahl: 'anders', wert: e.target.value })} />
          )}
        </div>
      </div>
      {offen && (
        <div className="space-y-1 border-t bg-muted/30 py-1.5 pl-8 pr-2 text-[11px]">
          <div data-testid="zone-gemeint"><b>Gemeint:</b> {gemeint(z)}{v.definition ? <span className="text-muted-foreground"> · IVHB: {v.definition}</span> : null}{beispiel(z.punkt) ? <div className="text-muted-foreground">{beispiel(z.punkt)}</div> : null}</div>
          {zitate.length ? <div><b>Zitat laut Atlas:</b>{zitate.map((t) => <div key={t} className={`max-w-full overflow-x-auto${istTabelle(t) ? '' : ' italic'}`}><AtlasMarkdown text={istTabelle(t) ? t : `«${t.trim()}»`} /></div>)}</div> : <div className="text-muted-foreground">Atlas nennt kein Zitat.</div>}
          <div className="text-muted-foreground">
            Werte der Läufe: {z.laeufe.map((x) => x.anzeige).join(' · ')}
            {v.kanton ? <> · Kanton (PBG/ABV): {v.kanton}</> : null}
            {v.begriff ? <> · IVHB: {v.begriff}{v.messweise ? `, ${v.messweise}` : ''}{v.ivhbStelle ? `, ${v.ivhbStelle}` : ''}</> : null}
          </div>
          <label className="mr-4 inline-flex items-center gap-1">Fundstelle bestätigen
            <input type="text" className="w-56 rounded border px-1" value={b?.fundstelle ?? ''} placeholder={z.fundstellen[0] ?? 'z. B. Art. 12 BZO'}
              onChange={(e) => b && setze({ ...b, fundstelle: e.target.value })} disabled={!b} />
          </label>
          <label className="inline-flex items-center gap-1">Bemerkung
            <input type="text" className="w-72 rounded border px-1" value={b?.bemerkung ?? ''} onChange={(e) => b && setze({ ...b, bemerkung: e.target.value })} disabled={!b} />
          </label>
        </div>
      )}
    </div>
  );
}

/** Eine Kachel wie im Prüfergebnis (Zeichen, Zahl, Wort). */
/** Die Meldung eines Laufs: Standardtabelle der Parzelle weg, Tabellen als Tabellen; lange Tabellen eingeklappt. */
function GrundAnsicht({ lauf, text }: { lauf: number; text: string }) {
  const sauber = bereinigeAntwort(text, 'Tabelle');
  const mitTabelle = /^\s*\|/m.test(sauber);
  return (
    <div data-testid="zone-gruende" className="text-[11px]">
      <b>Lauf {lauf}:</b>
      {mitTabelle && sauber.length > 400
        ? <details><summary className="cursor-pointer underline underline-offset-2">Tabelle anzeigen</summary><div className="max-w-full overflow-x-auto"><AtlasMarkdown text={sauber} /></div></details>
        : <div className="max-w-full overflow-x-auto"><AtlasMarkdown text={sauber} /></div>}
    </div>
  );
}

function Kachel({ zahl, text, art }: { zahl: number; text: string; art: ZeichenArt }) {
  return (
    <div className="rounded-md border px-2 py-1.5 text-center">
      <div className="flex items-center justify-center gap-1">
        <Zeichen art={art} />
        <span className="text-lg font-semibold tabular-nums leading-none" style={{ color: ZEICHEN[art].farbe }}>{zahl}</span>
      </div>
      <div className="mt-0.5 text-xs">{text}</div>
    </div>
  );
}

/** Ein Thema wie ein Kapitel im Prüfergebnis: Rahmen, Kopfzeile mit Pfeil und Zahl der Punkte rechts, Zeilen darunter. */
function ThemaAnsicht({ titel, anzahl, children }: { titel: string; anzahl: number; children: ReactNode }) {
  const [auf, setAuf] = useState(true);
  const Pfeil = auf ? ChevronDown : ChevronRight;
  return (
    <div className="rounded-md border" data-testid="zone-thema">
      <button type="button" aria-expanded={auf} onClick={() => setAuf(!auf)} className="flex w-full items-center gap-2 px-2 py-1.5 text-left hover:bg-muted/40">
        <Pfeil className="h-3.5 w-3.5 shrink-0" />
        <span className="text-xs font-semibold">{titel}</span>
        <span className="ml-auto whitespace-nowrap text-[11px] text-muted-foreground">{anzahl} {anzahl === 1 ? 'Punkt' : 'Punkte'}</span>
      </button>
      {auf && <div className="border-t">{children}</div>}
    </div>
  );
}

/**
 * David 17.12.: wie weit die Validierung ist. Nur echte Schritte und Zählungen (Fragen an Atlas aus der Statuszeile, bestätigte Punkte), keine Prozente.
 */
export function ValidierFortschritt({ stand, gelesen, bestaetigt, punkte, erzeugt }: { stand: string; gelesen: boolean; bestaetigt: number; punkte: number; erzeugt: boolean }) {
  const frage = /^Lauf (\d+) von (\d+), Teil (\d+) von (\d+)/.exec(stand)?.slice(1).map(Number);
  const nr = erzeugt ? 5 : gelesen ? 3 : frage ? 2 : 1;
  const balken = nr === 2 && frage ? { wert: (frage[0] - 1) * frage[3] + frage[2] - 1, von: frage[1] * frage[3], text: `Frage ${(frage[0] - 1) * frage[3] + frage[2]} von ${frage[1] * frage[3]} läuft` }
    : nr === 3 ? { wert: bestaetigt, von: punkte, text: `${bestaetigt} von ${punkte} Punkten bestätigt` } : null;
  return (
    <div className="space-y-1" data-testid="zone-fortschritt">
      <ol className="flex flex-wrap gap-x-4 gap-y-1">
        {['Zone ermitteln', 'Atlas fragen', 'Werte an der BZO bestätigen', 'Zonendatei erzeugen'].map((s, i) => (
          <li key={s} aria-current={i + 1 === nr ? 'step' : undefined} className={i + 1 === nr ? 'font-medium' : 'text-muted-foreground'}>
            {i + 1 < nr ? '✓' : `${i + 1}.`} {s}
          </li>
        ))}
      </ol>
      {balken && (
        <div className="flex items-center gap-2">
          <progress className="h-2 w-64 accent-primary" value={balken.wert} max={Math.max(balken.von, 1)} aria-label={balken.text} />
          <span>{balken.text}</span>
        </div>
      )}
    </div>
  );
}

function ZoneErkundenPanel() {
  const hatModell = useViewerStore((s) => s.models.size > 0);
  const [adresse, setAdresse] = useState('');
  const angemeldet = useAtlasAuth((s) => s.angemeldet);
  const [stand, setStand] = useState('');
  const [fehler, setFehler] = useState('');
  const [laeuft, setLaeuft] = useState(false);
  const [zone, setZone] = useState<NeueZone | null>(null);
  const [laeufe, setLaeufe] = useState<Lauf[]>([]);
  const [bestaetigungen, setBestaetigungen] = useState<Record<string, Bestaetigung>>({});
  const [offen, setOffen] = useState<string | null>(null);
  const [quellen, setQuellen] = useState<ReturnType<typeof vergleichsquellen> | null>(null);
  const [ergebnis, setErgebnis] = useState('');
  const abbruch = useRef<AbortController | null>(null);
  // ZV.11: der Atlas-Chat öffnet im Validator selbst (rechts daneben): das Fenster liegt über der Seitenleiste, und auf /zone gibt es keine
  const [chatOffen, setChatOffen] = useState(false);

  // Kanton und IVHB brauchen die geladene Ontologie: sie lädt beim Öffnen vielleicht noch oder ist ausgefallen, dann alle 3 s erneut versuchen
  useEffect(() => {
    let weg = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const los = () => ladeOntologie().then((o) => { if (!weg) setQuellen(() => vergleichsquellen(o.dateien.map((d) => d.turtle))); }, () => { if (!weg) timer = setTimeout(los, 3000); });
    void los();
    return () => { weg = true; clearTimeout(timer); };
  }, []);
  // nur fertig gelesene Läufe werden gespeichert (abgebrochene und fehlgeschlagene nicht)
  useEffect(() => {
    if (!zone) return;
    const fertig = laeufe.filter((l) => l.gelesen);
    if (fertig.length) speichere(schluesselVon(zone), { laeufe: fertig, bestaetigungen });
  }, [zone, laeufe, bestaetigungen]);

  const zeilen = useMemo(() => vergleiche(laeufe), [laeufe]);
  const z = zaehle(zeilen, laeufe);
  const bestaetigt = zaehleBestaetigt(zeilen, bestaetigungen);
  const bereit = freigabeMoeglich(zeilen, bestaetigungen);
  const teilweise = bzoUnvollstaendig(laeufe);
  const fehlt = fehlendeTeile(laeufe);
  const quellenListe = useMemo(() => sammleQuellen(laeufe), [laeufe]);

  // ohne Modell: die Zone kommt von einer Adresse oder Parzelle; mit Modell von der Parzelle des Modells
  const zoneSuchen = async (mitAdresse = false, text = adresse) => {
    setFehler(''); setErgebnis(''); setLaeuft(true);
    try {
      let ort: { e: number; n: number } | undefined;
      if (mitAdresse) { setStand('Adresse wird gesucht …'); ort = await adresseZuLv95(text); }
      const n = await ermittleZone(setStand, ort);
      setZone(n);
      const alt = lies(schluesselVon(n));
      setLaeufe(alt?.laeufe?.filter((l) => l.gelesen) ?? []); setBestaetigungen(alt?.bestaetigungen ?? {});
      setStand('');
    } catch (e) { setFehler(e instanceof Error ? e.message : String(e)); setStand(''); } finally { setLaeuft(false); }
  };

  const abfragen = async () => {
    if (!zone) return;
    setFehler(''); setErgebnis(''); setLaeuft(true); setBestaetigungen({}); setLaeufe([]); vergiss(schluesselVon(zone));
    abbruch.current = new AbortController();
    try { setLaeufe(await frageLaeufe(zone.prompts, abfrageChat, { stand: setStand, abbruch: abbruch.current.signal })); }
    catch (e) { setFehler(e instanceof Error ? e.message : String(e)); } finally { setLaeuft(false); setStand(''); }
  };

  const neuBeginnen = () => {
    if (!zone || !window.confirm(`Die gespeicherten Läufe und Bestätigungen für ${zone.gemeinde} ${zone.code} löschen?`)) return;
    vergiss(schluesselVon(zone)); setLaeufe([]); setBestaetigungen({}); setOffen(null); setErgebnis(''); setFehler('');
  };

  // UI.33: lokale Zonen (im Browser gespeichert), Hochladen, Entfernen
  const [lokale, setLokale] = useState<LokaleZone[]>(() => ladeLokale());
  const [lokalMeldung, setLokalMeldung] = useState('');
  const ladeDatei = async (datei: File | undefined) => {
    if (!datei) return;
    setLokalMeldung('');
    try {
      const onto = await ladeOntologie();
      const index = kern.ontologieIndex(onto.dateien.map((d) => d.turtle), Parser);
      const z = speichereLokal(await datei.text(), (x) => kern.pruefeZonendatei(x, index, Parser));
      setLokale(ladeLokale());
      const hosts = Object.keys(onto.zonen).some((k) => kern.zonenSchluessel(k.split('|')[0], k.split('|')[1]) === kern.zonenSchluessel(z.gemeinde, z.code));
      setLokalMeldung(`Zonendatei ${z.gemeinde} ${z.code} gespeichert.${hosts ? ' Es gibt eine veröffentlichte Zonendatei mit demselben Schlüssel: sie gilt, die lokale bleibt gespeichert.' : ''}`);
    } catch (e) { setLokalMeldung(e instanceof Error ? e.message : String(e)); }
  };

  // ZV.11: gespeicherte Antworten (Datei von «Antworten speichern (JSON)») wieder öffnen; die Zone braucht es vorher nicht
  const oeffneAntworten = async (datei: File | undefined) => {
    if (!datei) return;
    setFehler(''); setErgebnis('');
    try {
      const a = liesAntwortenJson(await datei.text());
      if (zone && kern.zonenSchluessel(zone.gemeinde, zone.code) !== kern.zonenSchluessel(a.zone.gemeinde, a.zone.zone)) {
        throw new Error(`Die Datei gehört zu ${a.zone.gemeinde} · Zone ${a.zone.zone}, ermittelt ist ${zone.gemeinde} · Zone ${zone.code}. Es wurde nichts überschrieben.`);
      }
      if (!zone) {
        await ladeOntologie();
        setZone({ gemeinde: a.zone.gemeinde, code: a.zone.zone, parzelle: '', prompts: [], hatDatei: !!zielbildZonendatei(a.zone.gemeinde, a.zone.zone), hinweise: [] });
      }
      setLaeufe(a.laeufe.filter((l) => l.gelesen)); setBestaetigungen(a.bestaetigungen); setOffen(null);
    } catch (e) { setFehler(e instanceof Error ? e.message : String(e)); }
  };

  const gebeFrei = async () => {
    if (!zone) return;
    setFehler(''); setErgebnis('');
    try {
      const onto = await ladeOntologie();
      const index = kern.ontologieIndex(onto.dateien.map((d) => d.turtle), Parser);
      const f = freigeben({ gemeinde: zone.gemeinde, zone: zone.code }, zeilen, bestaetigungen, (t) => kern.pruefeZonendatei(t, index, Parser));
      herunterladen(f.name, f.text, 'text/turtle');
      speichereLokal(f.text, (x) => kern.pruefeZonendatei(x, index, Parser));   // UI.33: gilt sofort im Viewer, ohne Hosting
      setLokale(ladeLokale());
      setErgebnis(`${f.name} heruntergeladen: ${f.bericht.fehler.length} Fehler, ${f.bericht.hinweise.length} Hinweise, ${f.bericht.fehlendeBegriffe.length} fehlende Begriffe, ${f.bericht.werte} Werte geprüft. Die Datei kommt über den Fachchat (Skill zonenwert) ins Repo.`);
    } catch (e) { setFehler(e instanceof Error ? e.message : String(e)); }
  };

  return (
    <div className="flex min-h-0 flex-1 overflow-hidden">
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 overflow-hidden p-3 text-xs" data-testid="zone-erkunden">
      <div className="flex flex-wrap items-center gap-2">
        <input type="text" value={adresse} onChange={(e) => setAdresse(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && adresse.trim() && !laeuft) void zoneSuchen(true); }}
          placeholder="Adresse, Parzelle oder EGRID, z. B. CH474277893974 (Niederhasli)" className="min-w-[16rem] flex-1 rounded border bg-background px-2 py-1" data-testid="zone-adresse" />
        <button type="button" className="rounded border px-2 py-1 hover:bg-muted disabled:opacity-50" disabled={laeuft || !adresse.trim()} onClick={() => void zoneSuchen(true)} data-testid="zone-suchen-adresse">
          Zone der Adresse ermitteln
        </button>
        <button type="button" className="rounded border px-2 py-1 hover:bg-muted disabled:opacity-50" disabled={laeuft} onClick={() => { setAdresse(BEISPIEL_EGRID); void zoneSuchen(true, BEISPIEL_EGRID); }} data-testid="zone-beispiel" title={`Füllt das Feld mit dem EGRID ${BEISPIEL_EGRID} und ermittelt die Zone`}>
          Beispiel: Niederhasli W2
        </button>
        {hatModell && (
          <button type="button" className="rounded border px-2 py-1 hover:bg-muted disabled:opacity-50" disabled={laeuft} onClick={() => void zoneSuchen()} data-testid="zone-suchen">
            Zone des Modells ermitteln
          </button>
        )}
        {zone && !zone.hatDatei && zone.prompts.length > 0 && (
          angemeldet
            ? <button type="button" className="rounded bg-primary px-2 py-1 text-primary-foreground disabled:opacity-50" disabled={laeuft} onClick={abfragen} data-testid="zone-abfragen">Atlas abfragen ({LAEUFE} Läufe)</button>
            : <button type="button" className="rounded bg-primary px-2 py-1 text-primary-foreground" onClick={() => void anmelden()}>Mit Atlas anmelden</button>
        )}
        {laeuft && abbruch.current && <button type="button" className="rounded border px-2 py-1 hover:bg-muted" onClick={() => abbruch.current?.abort()}>Abbrechen</button>}
        {zone && !laeuft && laeufe.length > 0 && <button type="button" className="rounded border px-2 py-1 hover:bg-muted" onClick={neuBeginnen} data-testid="zone-neu">Neu beginnen</button>}
        <span className="text-muted-foreground" data-testid="zone-stand">{stand}</span>
      </div>
      {!zone?.hatDatei && <ValidierFortschritt stand={stand} gelesen={laeufe.length > 0} bestaetigt={bestaetigt} punkte={z.punkte} erzeugt={!!ergebnis} />}
      <div className="flex flex-wrap items-center gap-2">
        <label className="cursor-pointer rounded border px-2 py-1 hover:bg-muted" title="Eine Datei von «Antworten speichern (JSON)»: Läufe und Bestätigungen kommen zurück">Gespeicherte Antworten öffnen (.json)
          <input type="file" accept=".json,application/json" className="hidden" data-testid="zone-antworten-datei" onChange={(e) => { void oeffneAntworten(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
      </div>
      {zone && <div className="font-medium" data-testid="zone-kopf">{zone.parzelle || `${zone.gemeinde} · Zone ${zone.code}`}{zone.hatDatei ? '' : ' (keine Zonendatei)'}</div>}
      {zone?.hinweise.map((h) => <div key={h} className="text-amber-700">{h}</div>)}
      {zone && harmonisierungsHinweis(zone.gemeinde) && <div className="rounded border border-amber-300 bg-amber-50 px-2 py-1 text-amber-800" data-testid="zone-harmonisierung">{harmonisierungsHinweis(zone.gemeinde)}</div>}
      {zone?.hatDatei && <div>Für {zone.gemeinde}, Zone {zone.code} gibt es schon eine Zonendatei: hier ist nichts zu erkunden.</div>}
      {zone && !zone.hatDatei && !laeufe.length && !laeuft && (
        <div className="text-muted-foreground">
          Atlas wird {LAEUFE} Läufe nacheinander gefragt, je Lauf in drei Teilen: {LAEUFE * 3} Fragen, rund 2 bis 4 Minuten.
          Danach lesen Sie jeden Punkt gegen die BZO und bestätigen ihn.
        </div>
      )}
      {!zone && !laeuft && <div className="text-muted-foreground">Für eine Parzelle, deren Zone noch keine Zonendatei hat. Eine Adresse oder Parzelle eingeben (ein Modell braucht es nicht), dann die Zone ermitteln.</div>}
      {fehler && <div className="rounded border border-red-300 bg-red-50 px-2 py-1 text-red-800" role="alert" data-testid="zone-fehler">{fehler}</div>}
      {ergebnis && <div className="rounded border border-green-300 bg-green-50 px-2 py-1 text-green-900" data-testid="zone-ergebnis">{ergebnis}</div>}
      {laeufe.length > 0 && (
        <>
          <p className="text-muted-foreground" data-testid="zone-gespeichert">Ergebnisse werden nur in diesem Browser gespeichert.</p>
          <p className="text-muted-foreground" data-testid="zone-hinweis">
            Diese Werte hat Atlas aus der BZO vorgeschlagen. Bitte mit den verlinkten Quellen abgleichen und im Zweifel bei der Gemeinde nachfragen.
            {bzoQuelle(quellenListe) && <> BZO-Dokument: <a className="text-primary underline underline-offset-2" href={bzoQuelle(quellenListe)!.url} target="_blank" rel="noopener noreferrer" data-testid="zone-bzo-link">{bzoQuelle(quellenListe)!.titel}</a>.</>}
          </p>
          <ol className="list-decimal space-y-0.5 rounded-md border bg-muted/30 py-1.5 pl-7 pr-2 text-[11px]" data-testid="zone-schritte">
            <li>Wert an der Quelle prüfen (Link in der Zeile).</li>
            <li>Stimmt er nicht oder ist er «unklar»: «anders» wählen und den richtigen Wert eintragen, oder «nicht geregelt» wählen.</li>
            <li>Am Ende «Freigeben → Zonendatei herunterladen».</li>
            <li>Danach unten «Zonendatei im Prüfer verwenden (.ttl)» wählen: Die Datei gilt dann für die Prüfung in diesem Browser.</li>
          </ol>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4" data-testid="zone-zaehlung">
            <Kachel zahl={z.einigWert} text="übernommen" art="ok" />
            <Kachel zahl={z.einigNichtGeregelt + z.einigKeinZitat} text="nicht geregelt" art="offen" />
            <Kachel zahl={z.unklar + z.ohne + z.einigUnklar} text="unklar – bitte prüfen" art="nichtPruefbar" />
            <Kachel zahl={z.mehrheit + z.uneinig} text="abweichend" art="knapp" />
          </div>
          <details className="rounded-md border px-2 py-1" data-testid="zone-quellen">
            <summary className="cursor-pointer select-none font-medium">Quellen von Atlas ({quellenListe.length} {quellenListe.length === 1 ? 'Dokument' : 'Dokumente'})</summary>
            {quellenListe.length === 0 ? <p className="mt-1 text-muted-foreground">Atlas hat keine Quellen genannt (oder die Läufe wurden vor dieser Anzeige gespeichert: neu abfragen).</p> : (
              <ul className="mt-1 max-h-40 space-y-0.5 overflow-auto">
                {quellenListe.map((q) => (
                  <li key={`${q.titel}|${q.stelle.join()}|${q.url ?? ''}`} title={q.auszug}>
                    {q.url ? <a className="text-primary underline underline-offset-2" href={q.url} target="_blank" rel="noopener noreferrer">{q.titel}</a> : <span>{q.titel}</span>}
                    {q.stelle.length > 0 && <span className="text-muted-foreground"> · {q.stelle.join(' · ')}</span>}
                    <span className="text-muted-foreground"> · in {q.laeufe} von {laeufe.length} Läufen, Teil {q.teile.join('/')}</span>
                  </li>
                ))}
              </ul>
            )}
          </details>
          <details className="rounded-md border px-2 py-1 text-muted-foreground" data-testid="zone-details">
            <summary className="cursor-pointer select-none">Details zu den Läufen</summary>
            <div className="mt-1 space-y-0.5">
              <div>{z.laeufe} Läufe · {z.punkte} Punkte{fehlt ? ` · ${fehlt}` : ''}</div>
              {teilweise && <div data-testid="zone-unvollstaendig">Atlas kennt die BZO dieser Gemeinde nur teilweise.</div>}
              {laeufe.filter((l) => !l.gelesen).map((l) => <GrundAnsicht key={l.lauf} lauf={l.lauf} text={grundVon(l)} />)}
              <div>Ohne Wert und ohne Zitat in allen Läufen gilt ein Punkt als «vermutlich nicht geregelt».</div>
            </div>
          </details>
          <div className="min-h-0 flex-1 space-y-1.5 overflow-auto">
            {nachThema(zeilen, CHECK_THEMEN).map((g) => (
              <ThemaAnsicht key={g.thema || 'weitere'} titel={g.titel} anzahl={g.zeilen.length}>
                {g.zeilen.map((r) => (
                  <ZeileAnsicht key={r.punkt} z={r} v={quellen?.(r) ?? {}} quelle={quelleZuFundstelle(r.fundstellen, quellenListe)}
                    atlasFragen={zone ? () => {
                      const v = quellen?.(r) ?? {};
                      const f = atlasFrageZurZeile(zone, r, { gemeint: gemeint(r), definition: v.definition, bisher: `${wertAnzeige(r)}${r.keinZitat ? ', ohne Zitat' : ''} (${uebereinstimmung(r)})` });
                      const st = useAtlasChatStore.getState();
                      st.setze(chatZustandFuerFrage(f, st, neueSession));
                      setChatOffen(true);
                    } : undefined}
                    b={bestaetigungen[r.punkt]} offen={offen === r.punkt} umschalten={() => setOffen(offen === r.punkt ? null : r.punkt)}
                    setze={(b) => setBestaetigungen((alt) => { const n = { ...alt }; if (b) n[r.punkt] = b; else delete n[r.punkt]; return n; })} />
                ))}
              </ThemaAnsicht>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="rounded border px-2 py-1 hover:bg-muted" data-testid="zone-json"
              onClick={() => zone && herunterladen(`${kern.nameTeil(zone.gemeinde)}-${kern.nameTeil(zone.code)}.antworten.json`, antwortenJson({ gemeinde: zone.gemeinde, zone: zone.code }, laeufe, zeilen, bestaetigungen), 'application/json')}>
              Antworten speichern (JSON)
            </button>
        <label className="cursor-pointer rounded border px-2 py-1 hover:bg-muted">Zonendatei im Prüfer verwenden (.ttl)
          <input type="file" accept=".ttl" className="hidden" data-testid="zone-datei" onChange={(e) => { void ladeDatei(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
            <button type="button" className="rounded bg-primary px-2 py-1 text-primary-foreground disabled:opacity-40" disabled={!bereit} onClick={() => void gebeFrei()} data-testid="zone-freigeben"
              title={bereit ? 'Zonendatei prüfen und herunterladen' : `${z.punkte - bestaetigt} Punkte noch nicht beantwortet`}>
              Freigeben → Zonendatei herunterladen
            </button>
            <span className="text-muted-foreground">{bestaetigt} von {z.punkte} Punkten bestätigt</span>
          </div>
          <div className="flex flex-wrap items-center gap-2" data-testid="zone-lokal">
        <span className="text-muted-foreground" data-testid="zone-lokal-meldung">{lokalMeldung}</span>
          </div>
      {lokale.length > 0 && (
        <ul className="rounded border px-2 py-1" data-testid="zone-lokale-liste">
          <li className="font-medium">Lokale Zonendateien (nur in diesem Browser, nicht veröffentlicht)</li>
          {lokale.map((z) => (
            <li key={`${z.gemeinde}|${z.code}`} className="flex items-center gap-2">
              <span>{z.gemeinde} · Zone {z.code}</span>
              <button type="button" className="rounded border px-1 hover:bg-muted" onClick={() => { entferneLokal(z.gemeinde, z.code); setLokale(ladeLokale()); }}>Entfernen</button>
            </li>
          ))}
        </ul>
      )}
          <details className="rounded-md border px-2 py-1" data-testid="zone-anleitung">
            <summary className="cursor-pointer select-none font-medium">Wie kommt die Zonendatei in den Prüfer?</summary>
            <div className="mt-1 space-y-2">
              <p>Die Datei heisst schon wie die anderen (z. B. <code>Elgg-W2A.ttl</code>).</p>
              <div>
                <b>Nur für dich</b>
                <p>Unter den Läufen «Zonendatei im Prüfer verwenden (.ttl)» wählen. Sie gilt dann in diesem Browser (lokal gespeichert, nicht veröffentlicht).</p>
              </div>
              <div data-testid="zone-fuer-andere">
                <b>Für andere freigeben</b>
                <p>
                  Ein Issue auf GitHub vorbereiten: Titel und Angaben sind schon ausgefüllt, die Person legt es selbst an (hier wird nichts gesendet).
                  Danach die Zonendatei (.ttl) und die Antworten (.json) an das Issue anhängen.
                </p>
                {zone && <a className="inline-block rounded border px-2 py-1 font-medium text-primary hover:bg-muted" href={zonenIssueUrl({ gemeinde: zone.gemeinde, zone: zone.code, parzelle: zone.parzelle || undefined, bestaetigt, punkte: z.punkte, serie: B_SERIE, datum: new Date().toISOString().slice(0, 10) })} target="_blank" rel="noopener noreferrer" data-testid="zone-issue-link">Issue auf GitHub vorbereiten</a>}
              </div>
              <div>
                <b>Oder direkt beitragen (Pull Request)</b>
                <ol className="list-decimal space-y-0.5 pl-5">
                  <li>Das Projekt BIMAEC/IVHB-IFC-Checker auf GitHub kopieren (Fork) und die Datei in <code>ontologie/gemeinden/zonen/</code> legen.</li>
                  <li>In <code>ontologie/gemeinden/gemeinden.ttl</code> zu jedem Wert die Gesetzesstelle mit Wortlaut eintragen; in <code>pakete/baurecht</code> <code>npm test</code> ausführen.</li>
                  <li>Einen Pull Request eröffnen, mit Gemeinde, Zone und den Quellen. <a className="font-medium text-primary underline-offset-2 hover:underline" href={BEITRAGEN_LINK} target="_blank" rel="noopener noreferrer">Mehr</a></li>
                </ol>
              </div>
            </div>
          </details>
        </>
      )}
    </div>
    {chatOffen && (
      <div className="flex min-h-0 w-[26rem] max-w-[45%] shrink-0 flex-col border-l" data-testid="zone-atlas-chat">
        <AtlasChatPanel onClose={() => setChatOffen(false)} />
      </div>
    )}
    </div>
  );
}

/** Der Knopf im Register «Baurechtsprüfung» (Vorprüfung); öffnet das Fenster. */
export function ZoneErkundenPanelOeffentlich() { return <ZoneErkundenPanel />; }

/** VAL.1 (David 16.12.: «eine eigene erklärung, dass es gedacht ist, um weitere zonen menschenvalidiert hinzuzufügen»);
 *  im Register «Baurecht validieren» und auf der Seite /zone. */
export const BEITRAGEN_LINK = 'https://github.com/BIMAEC/IVHB-IFC-Checker#neue-zone-beitragen';
export function ValidierenErklaerung({ className = '' }: { className?: string }) {
  return (
    <p className={`text-muted-foreground ${className}`} data-validieren-erklaerung="">
      Hier kommen weitere Zonen dazu, für die es noch keine verifizierte Zonendatei gibt. Atlas schlägt die Werte aus der BZO der
      Gemeinde vor. Ein Mensch prüft jeden Wert an der BZO (Fundstelle) und bestätigt oder korrigiert ihn. Bis dahin sind die Werte ein
      Vorschlag, kein Urteil; erst geprüfte Zonen gelten als verifiziert und können beigetragen werden: <a className="font-medium text-primary underline-offset-2 hover:underline" href={BEITRAGEN_LINK} target="_blank" rel="noopener noreferrer">Neue Zone beitragen</a>.
    </p>
  );
}

export function ZoneErkundenKnopf() {
  const [offen, setOffen] = useState(false);
  return (
    <>
      <RibbonLargeButton icon={Compass} label="Baurecht validieren" tooltip="Für eine Zone ohne Zonendatei: Atlas dreimal fragen, Punkte bestätigen, Zonendatei erzeugen" onClick={() => setOffen(true)} />
      {offen && <PanelUeber titel="Baurecht validieren" neuerTab="/zone" onClose={() => setOffen(false)}><ZoneErkundenPanel /></PanelUeber>}
    </>
  );
}
