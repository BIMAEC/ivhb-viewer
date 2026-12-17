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
import { Compass } from 'lucide-react';
import { Parser } from 'n3';
import * as kern from '@pruefung/baurecht';
import { fetchAtlasUeberChat } from '@/lib/atlas/atlasUeberChat';
import { anmelden, useAtlasAuth } from '@/lib/atlas/auth';
import {
  antwortenJson, beantwortet, bzoUnvollstaendig, fehlendeTeile, grundVon, freigabeMoeglich, freigeben, frageLaeufe, LAEUFE, richtigMoeglich, vergleiche, zaehle, zaehleBestaetigt,
  type AtlasAbfrage, type Bestaetigung, type Lauf, type Wahl, type Zeile,
} from '@/lib/atlas/zonenErkunden';
import { vergleichsquellen, type Vergleich } from '@/lib/atlas/zonenErkundenQuellen';
import { adresseZuLv95, ermittleZone, type NeueZone } from '@/lib/atlas/zonenErkundenZone';
import { ladeOntologie } from '@/lib/rdf/ontologieOnline';
import { useViewerStore } from '@/store';
import { entferneLokal, ladeLokale, speichereLokal, type LokaleZone } from '@/lib/rdf/lokaleZonen';
import { AtlasMarkdown } from './AtlasMarkdown';
import { PanelUeber } from './ribbon/BaurechtGruppe';
import { RibbonLargeButton } from './ribbon/BaurechtKnopf';

/** Die Abfrage über den Atlas-Chat mit Anmeldung (ATL.3): der Prompt geht hin, das JSON kommt heraus. */
const abfrageChat: AtlasAbfrage = async (prompt) => (await fetchAtlasUeberChat('', { prompt })).jsonLd;

const SPEICHER = 'baurecht.zoneErkunden.';
const schluesselVon = (z: NeueZone) => `${SPEICHER}${kern.zonenSchluessel(z.gemeinde, z.code)}`;
interface Gespeichert { laeufe: Lauf[]; bestaetigungen: Record<string, Bestaetigung> }
const lies = (k: string): Gespeichert | null => { try { return JSON.parse(localStorage.getItem(k) ?? 'null') as Gespeichert | null; } catch { return null; } };
const speichere = (k: string, g: Gespeichert) => { try { localStorage.setItem(k, JSON.stringify(g)); } catch { /* Speicher voll: dann bleibt es im Fenster */ } };

function herunterladen(name: string, text: string, typ: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: `${typ};charset=utf-8` }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const WAHLEN: ReadonlyArray<{ wahl: Wahl; text: string }> = [{ wahl: 'richtig', text: 'richtig' }, { wahl: 'anders', text: 'anders' }, { wahl: 'nicht_geregelt', text: 'nicht geregelt' }];

function Zeilenkopf({ z }: { z: Zeile }) {
  return (
    <>
      <div className="line-clamp-3 font-medium" title={z.frage}>{z.frage?.replace(/, [≥≤=].*$/, '') ?? z.punkt}</div>
      <div className="text-[10px] text-muted-foreground">{z.punkt}</div>
    </>
  );
}

function ZeileAnsicht({ z, v, b, setze, offen, umschalten, nichtGefunden }: {
  z: Zeile; v: Vergleich; nichtGefunden: string; b: Bestaetigung | undefined; setze: (b: Bestaetigung | undefined) => void; offen: boolean; umschalten: () => void;
}) {
  const ok = beantwortet(z, b);
  const abweichend = z.klasse !== 'einig';   // auch «1/1»: nur ein Lauf
  const zitate = [...new Set(z.laeufe.map((x) => x.zitat).filter(Boolean))] as string[];
  return (
    <>
      <tr className={`border-t align-top ${ok ? 'bg-green-50/60' : ''}`} data-testid="zone-zeile" data-punkt={z.punkt}>
        <td className="px-2 py-1 [overflow-wrap:anywhere]"><button type="button" className="text-left hover:underline" onClick={umschalten} title="Zitat, Fundstelle und Bemerkung">{offen ? '▾' : '▸'} <Zeilenkopf z={z} /></button></td>
        {Array.from({ length: LAEUFE }, (_, i) => <td key={i} className="px-2 py-1 whitespace-nowrap" data-testid={`zone-l${i + 1}`}>{z.laeufe[i]?.anzeige ?? ''}</td>)}
        <td className={`px-2 py-1 whitespace-nowrap ${abweichend ? 'font-medium text-amber-700' : ''}`} data-testid="zone-einig">{z.klasse === 'ohne' ? '–' : `${z.klasse === 'uneinig' ? 'uneinig' : `${z.anzahl}/${z.von}`}${abweichend ? ' ⚠' : ''}`}</td>
        <td className="px-2 py-1 [overflow-wrap:anywhere]">{z.klasse === 'ohne' ? <span className="text-amber-700">{nichtGefunden}</span> : z.fundstellen.length ? z.fundstellen.join('; ') : '–'}</td>
        <td className="px-2 py-1 [overflow-wrap:anywhere]">{v.kanton ?? '–'}</td>
        <td className="px-2 py-1 [overflow-wrap:anywhere]">{v.begriff ?? '–'}{v.messweise ? <div className="text-muted-foreground">{v.messweise}</div> : null}{v.ivhbStelle ? <div className="text-muted-foreground">{v.ivhbStelle}</div> : null}</td>
        <td className="px-2 py-1">
          {WAHLEN.map(({ wahl, text }) => (
            <label key={wahl} className={`flex items-center gap-1 whitespace-nowrap ${wahl === 'richtig' && !richtigMoeglich(z) ? 'opacity-40' : ''}`}>
              <input type="radio" name={`w-${z.punkt}`} checked={b?.wahl === wahl} disabled={wahl === 'richtig' && !richtigMoeglich(z)}
                onChange={() => setze({ ...b, wahl })} />{text}
            </label>
          ))}
          {b?.wahl === 'anders' && (
            <input type="text" aria-label={`Wert für ${z.punkt}`} placeholder={z.typ === 'zahl' ? `Wert${z.einheit ? ` (${z.einheit})` : ''}` : 'Wörter, mit Komma'} value={b.wert ?? ''}
              className={`w-full rounded border px-1 ${beantwortet(z, b) ? '' : 'border-red-400'}`} onChange={(e) => setze({ ...b, wahl: 'anders', wert: e.target.value })} />
          )}
        </td>
      </tr>
      {offen && (
        <tr className="bg-muted/30 text-[11px]">
          <td colSpan={8} className="px-4 py-2">
            {zitate.length ? <div className="mb-1"><b>Zitat laut Atlas (nicht geprüft):</b>{zitate.map((t) => <div key={t} className="max-w-full overflow-x-auto"><AtlasMarkdown text={t} /></div>)}</div> : <div className="mb-1 text-muted-foreground">Atlas nennt kein Zitat.</div>}
            <label className="mr-4 inline-flex items-center gap-1">Fundstelle bestätigen
              <input type="text" className="w-56 rounded border px-1" value={b?.fundstelle ?? ''} placeholder={z.fundstellen[0] ?? 'z. B. Art. 12 BZO'}
                onChange={(e) => b && setze({ ...b, fundstelle: e.target.value })} disabled={!b} />
            </label>
            <label className="inline-flex items-center gap-1">Bemerkung
              <input type="text" className="w-72 rounded border px-1" value={b?.bemerkung ?? ''} onChange={(e) => b && setze({ ...b, bemerkung: e.target.value })} disabled={!b} />
            </label>
          </td>
        </tr>
      )}
    </>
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

  // Kanton und IVHB brauchen die geladene Ontologie: sie lädt beim Öffnen vielleicht noch oder ist ausgefallen, dann alle 3 s erneut versuchen
  useEffect(() => {
    let weg = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const los = () => ladeOntologie().then((o) => { if (!weg) setQuellen(() => vergleichsquellen(o.dateien.map((d) => d.turtle))); }, () => { if (!weg) timer = setTimeout(los, 3000); });
    void los();
    return () => { weg = true; clearTimeout(timer); };
  }, []);
  useEffect(() => { if (zone && laeufe.length) speichere(schluesselVon(zone), { laeufe, bestaetigungen }); }, [zone, laeufe, bestaetigungen]);

  const zeilen = useMemo(() => vergleiche(laeufe), [laeufe]);
  const z = zaehle(zeilen, laeufe);
  const bestaetigt = zaehleBestaetigt(zeilen, bestaetigungen);
  const bereit = freigabeMoeglich(zeilen, bestaetigungen);
  const teilweise = bzoUnvollstaendig(laeufe);
  const fehlt = fehlendeTeile(laeufe);

  // ohne Modell: die Zone kommt von einer Adresse oder Parzelle; mit Modell von der Parzelle des Modells
  const zoneSuchen = async (mitAdresse = false) => {
    setFehler(''); setErgebnis(''); setLaeuft(true);
    try {
      let ort: { e: number; n: number } | undefined;
      if (mitAdresse) { setStand('Adresse wird gesucht …'); ort = await adresseZuLv95(adresse); }
      const n = await ermittleZone(setStand, ort);
      setZone(n);
      const alt = lies(schluesselVon(n));
      setLaeufe(alt?.laeufe ?? []); setBestaetigungen(alt?.bestaetigungen ?? {});
      setStand('');
    } catch (e) { setFehler(e instanceof Error ? e.message : String(e)); setStand(''); } finally { setLaeuft(false); }
  };

  const abfragen = async () => {
    if (!zone) return;
    setFehler(''); setErgebnis(''); setLaeuft(true); setBestaetigungen({});
    abbruch.current = new AbortController();
    try { setLaeufe(await frageLaeufe(zone.prompts, abfrageChat, { stand: setStand, abbruch: abbruch.current.signal })); }
    catch (e) { setFehler(e instanceof Error ? e.message : String(e)); } finally { setLaeuft(false); setStand(''); }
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
    <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden p-3 text-xs" data-testid="zone-erkunden">
      <div className="flex flex-wrap items-center gap-2">
        <input type="text" value={adresse} onChange={(e) => setAdresse(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && adresse.trim() && !laeuft) void zoneSuchen(true); }}
          placeholder="Adresse oder Parzelle, z. B. Hauptstrasse 1, Elgg" className="min-w-[16rem] flex-1 rounded border bg-background px-2 py-1" data-testid="zone-adresse" />
        <button type="button" className="rounded border px-2 py-1 hover:bg-muted disabled:opacity-50" disabled={laeuft || !adresse.trim()} onClick={() => void zoneSuchen(true)} data-testid="zone-suchen-adresse">
          Zone der Adresse ermitteln
        </button>
        {hatModell && (
          <button type="button" className="rounded border px-2 py-1 hover:bg-muted disabled:opacity-50" disabled={laeuft} onClick={() => void zoneSuchen()} data-testid="zone-suchen">
            Zone des Modells ermitteln
          </button>
        )}
        {zone && !zone.hatDatei && (
          angemeldet
            ? <button type="button" className="rounded bg-primary px-2 py-1 text-primary-foreground disabled:opacity-50" disabled={laeuft} onClick={abfragen} data-testid="zone-abfragen">Atlas abfragen ({LAEUFE} Läufe)</button>
            : <button type="button" className="rounded bg-primary px-2 py-1 text-primary-foreground" onClick={() => void anmelden()}>Mit Atlas anmelden</button>
        )}
        {laeuft && abbruch.current && <button type="button" className="rounded border px-2 py-1 hover:bg-muted" onClick={() => abbruch.current?.abort()}>Abbrechen</button>}
        <span className="text-muted-foreground" data-testid="zone-stand">{stand}</span>
      </div>
      {!zone?.hatDatei && <ValidierFortschritt stand={stand} gelesen={laeufe.length > 0} bestaetigt={bestaetigt} punkte={z.punkte} erzeugt={!!ergebnis} />}
      <div className="flex flex-wrap items-center gap-2" data-testid="zone-lokal">
        <label className="cursor-pointer rounded border px-2 py-1 hover:bg-muted">Zonendatei laden (.ttl)
          <input type="file" accept=".ttl" className="hidden" data-testid="zone-datei" onChange={(e) => { void ladeDatei(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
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
      {zone && <div className="font-medium" data-testid="zone-kopf">{zone.parzelle || `${zone.gemeinde} · Zone ${zone.code}`}{zone.hatDatei ? '' : ' (keine Zonendatei)'}</div>}
      {zone?.hinweise.map((h) => <div key={h} className="text-amber-700">{h}</div>)}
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
          {teilweise && (
            <div className="rounded border border-amber-300 bg-amber-50 px-2 py-1 text-amber-900" data-testid="zone-unvollstaendig">
              Atlas kennt die BZO dieser Gemeinde nur teilweise; Zonendatei unvollständig. Auch «n.g.» kann hier «nicht gefunden» heissen.
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2" data-testid="zone-zaehlung">
            <span>
              {z.laeufe} Läufe · {z.punkte} Punkte: {z.einig} einig ({z.einigWert} mit Wert, {z.einigNichtGeregelt} nicht geregelt) · {z.mehrheit} Mehrheit · {z.uneinig} uneinig · {z.ohne} ohne Antwort
              {fehlt ? ` · ${fehlt}` : ''}
            </span>
            <span className="font-medium">{bestaetigt} von {z.punkte} bestätigt</span>
          </div>
          {laeufe.some((l) => !l.gelesen) && (
            <ul className="max-h-24 overflow-auto text-red-700" data-testid="zone-gruende">
              {laeufe.filter((l) => !l.gelesen).map((l) => <li key={l.lauf}>Lauf {l.lauf}: {grundVon(l)}</li>)}
            </ul>
          )}
          <div className="min-h-0 flex-1 overflow-auto rounded border">
            <table className="w-full table-fixed border-collapse text-left">
              <colgroup>{['22%', '4%', '4%', '4%', '6%', '12%', '16%', '14%', '18%'].map((w, i) => <col key={i} style={{ width: w }} />)}</colgroup>
              <thead className="sticky top-0 z-10 bg-muted text-[11px]">
                <tr>
                  {['Punkt', 'L1', 'L2', 'L3', 'einig', 'BZO (laut Atlas)', 'Kanton (PBG/ABV)', 'IVHB', 'Bestätigung'].map((h) => <th key={h} className="px-2 py-1 font-medium">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {zeilen.map((r) => (
                  <ZeileAnsicht key={r.punkt} z={r} v={quellen?.(r) ?? {}} nichtGefunden={teilweise ? 'nicht gefunden – BZO unvollständig bei Atlas' : 'nicht gefunden'}
                    b={bestaetigungen[r.punkt]} offen={offen === r.punkt} umschalten={() => setOffen(offen === r.punkt ? null : r.punkt)}
                    setze={(b) => setBestaetigungen((alt) => { const n = { ...alt }; if (b) n[r.punkt] = b; else delete n[r.punkt]; return n; })} />
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="rounded border px-2 py-1 hover:bg-muted" data-testid="zone-json"
              onClick={() => zone && herunterladen(`${kern.nameTeil(zone.gemeinde)}-${kern.nameTeil(zone.code)}.antworten.json`, antwortenJson({ gemeinde: zone.gemeinde, zone: zone.code }, laeufe, zeilen, bestaetigungen), 'application/json')}>
              Antworten speichern (JSON)
            </button>
            <button type="button" className="rounded bg-primary px-2 py-1 text-primary-foreground disabled:opacity-40" disabled={!bereit} onClick={() => void gebeFrei()} data-testid="zone-freigeben"
              title={bereit ? 'Zonendatei prüfen und herunterladen' : `${z.punkte - bestaetigt} Punkte noch nicht beantwortet`}>
              Freigeben → Zonendatei herunterladen
            </button>
            {!bereit && <span className="text-muted-foreground">aktiv, wenn alle Punkte beantwortet sind</span>}
          </div>
        </>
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
