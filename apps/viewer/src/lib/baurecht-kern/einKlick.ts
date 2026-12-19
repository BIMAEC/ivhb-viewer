/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * TS.V11 (David 27.11.: «nur 2 Elemente: Prüfen Variante A oder B, und dann soll die Prüfung durchrasseln»): der Vorlauf eines
 * Klicks, bevor der Prüfkern läuft. Er holt, was bisher das Fenster «Baurecht prüfen» lieferte, ohne dass jemand es öffnet:
 *   1. Parzelle aus der Georeferenz (Anker des Modells, Kataster geo.admin.ch), mit Nachbarparzellen;
 *   2. Zone der Parzelle (Nutzungsplanung GIS-ZH), nur zur Anzeige und für den Atlas-Prompt;
 *   3. nur Variante B: Sollwerte von Atlas über den Relay, TS.B51 wie die Auswertung v051 (lib/atlas/atlasCheckliste.ts): drei Teile
 *      P2-v054/1, P2-v054/2, P2-v054/3 nach der Checkliste (pakete/baurecht/daten/checkliste.json), Zusammenführung und Umwandler des Kerns;
 *      TS.V11b: nacheinander, nie zwei zugleich, mindestens 6 s Abstand zwischen zwei Atlas-Anfragen, auch über Klicks hinweg
 *      (David 07.12.: so schnell wie das Limit erlaubt, 10 pro Minute); antwortet der Relay mit 429, so lange warten, wie Retry-After
 *      sagt (sonst 6 s), höchstens 3 Versuche, dann eine klare Meldung;
 *   4. ALT.1 (D41): der Kontext für den Kern direkt aus 1. und 2. (Vorlauf.kontext: erste Zone, Parzellenfläche, Parzellenring), wie
 *      kontextLive des Kerns; die alte Prüfung des Viewers (runBaurechtCheck) läuft nicht mehr mit.
 * Das Urteil fällt danach allein der Kern (KernPruefung.tsx; Soll A: sollFuer, Soll B: Vorlauf.sollB); hier wird nichts gemessen oder geurteilt.
 */

import { resolveAnchorLv95 } from '@/lib/geo/anker-lv95';
import { fetchParcelGeoJsonText } from '@/lib/geo/cadastral-fetch';
import { parseParcelGeoJson, type ParcelFeature } from '@/lib/geo/parcel-geojson';
import { fetchZonesForRing, type ParcelZones } from '@/lib/geo/nutzungsplanung';
import { fetchGemeindeAt } from '@/lib/geo/gemeinde-fetch';
import type { FetchEinzeln } from '@/lib/atlas/atlasZweiteilig';
import { bPrompts, bZonendatei, leseCheckAntwort, B_SERIE, B_CHECKLISTE_VERSION } from '@/lib/atlas/atlasCheckliste';
import { fetchAddressNearPoint } from '@/lib/geo/address-fetch';
import { AtlasIvhbError } from '@/lib/atlas/ivhbApi';
import { fetchAtlasUeberChat } from '@/lib/atlas/atlasUeberChat';
import { beobachte } from './warten';
import { sha256Hex } from '@/lib/rdf/promptVorlagen';
import { useViewerStore } from '@/store';
import { gatherModelStores } from '@/hooks/gatherModelStores';
import type { Variante, VorlaufKontext } from './kontext';

export interface Vorlauf {
  /** ALT.1: Zone, Parzellenfläche und Parzellenring für den Kontext des Kerns */
  kontext: VorlaufKontext;
  /** Kurz für die Anzeige, z. B. «Parzelle 4042 (CH815107867706), Zone W2/30». */
  parzelle: string;
  /** ALT.1/D42: EGRID der Zielparzelle im Kataster (für den Abgleich mit ?egrid= des Autostarts), wenn bekannt */
  egrid?: string;
  hinweise: string[];
  /** UMG.1: Ringe der Nachbarparzellen (LV95) aus derselben Katasterantwort, nur für die Anzeige */
  nachbarParzellen: Array<ParcelFeature['ring']>;
  /** TS.B51: Variante B, das Soll (Zonendatei aus den drei Teilen, wie b-v045) für den Kern. */
  sollB?: { text: string; quelle: string };
}

/** Eigenschaften der Zielparzelle im GeoJSON des Katasters (wie targetParcelOf im Dialog). */
function zielVon(text: string): { nummer?: string; egrid?: string } {
  const fc = JSON.parse(text) as { features?: Array<{ properties?: { is_target_parcel?: unknown; egrid?: unknown; label?: unknown } }> };
  const p = fc.features?.find((f) => f.properties?.is_target_parcel === true)?.properties;
  return {
    nummer: typeof p?.label === 'string' ? p.label.replace(/^[A-Z]{2}\s+/, '') : undefined,
    egrid: typeof p?.egrid === 'string' ? p.egrid : undefined,
  };
}

/** Abstand zwischen zwei Atlas-Anfragen. TF.6 (David 16.12.: «warum 6 s Pause?»): 0, das Limit hält der Relay (RL.1: höchstens 8 pro
 *  gleitender Minute, sonst 429 mit Retry-After); vorher 6 s je Teil (10 pro Minute, David 07.12.), doppelt zum Relay. */
export const ATLAS_ABSTAND_MS = 0;
/** Wartezeit nach 429, wenn der Relay kein Retry-After schickt. */
export const ATLAS_429_WARTEN_MS = 6_000;
/** Text, wenn der Relay das Limit meldet (TF.6). */
export const atlasLimitText = (ms: number) => `Atlas-Limit erreicht (8 pro Minute, Konto mit Liane geteilt): ${Math.max(1, Math.round(ms / 1000))} s warten`;
/** Höchstens so viele Versuche je Anfrage, wenn der Relay mit 429 (Limit) antwortet. */
export const ATLAS_VERSUCHE = 3;
let letzteAtlasAnfrage = 0;
let atlasKette: Promise<unknown> = Promise.resolve();

/**
 * TS.V11b: macht aus der Einzelabfrage eine, die Anfragen nacheinander schickt: die nächste erst, wenn die vorige beantwortet ist
 * und seit ihrem Ende `abstandMs` vergangen sind. Antwortet der Relay mit HTTP 429, wartet sie so lange, wie sein Header Retry-After
 * sagt (fehlt er: `ATLAS_429_WARTEN_MS`), und versucht es erneut, höchstens `ATLAS_VERSUCHE`-mal; danach ein AtlasIvhbError 429 mit `versuche`.
 * Andere Fehler gehen sofort an den Aufrufer. `wartet` meldet die Wartezeit für die Anzeige.
 */
export function nacheinander(
  einzeln: FetchEinzeln,
  wartet: (ms: number) => void = () => {},
  abstandMs = ATLAS_ABSTAND_MS,
  uhr: { jetzt: () => number; warte: (ms: number) => Promise<void> } = { jetzt: Date.now, warte: (ms) => new Promise((r) => setTimeout(r, ms)) },
): FetchEinzeln {
  return (address, options) => {
    const lauf = atlasKette.catch(() => undefined).then(async () => {
      const rest = letzteAtlasAnfrage ? letzteAtlasAnfrage + abstandMs - uhr.jetzt() : 0;
      if (rest > 0) { wartet(rest); await uhr.warte(rest); }
      try {
        for (let versuch = 1; ; versuch++) {
          try { return await einzeln(address, options); } catch (e) {
            const fehler = e as { status?: number; retryAfterMs?: number } | null;
            if (fehler?.status !== 429) throw e;
            if (versuch >= ATLAS_VERSUCHE) {
              throw new AtlasIvhbError('upstream', `Atlas meldet das Abfragelimit (HTTP 429) auch nach ${versuch} Versuchen.`, 429, { versuche: versuch });
            }
            const ms = fehler.retryAfterMs ?? ATLAS_429_WARTEN_MS;
            wartet(ms); await uhr.warte(ms);
          }
        }
      } finally { letzteAtlasAnfrage = uhr.jetzt(); }
    });
    atlasKette = lauf;
    return lauf;
  };
}

/** Nur für Tests: Stand der Atlas-Abstände zurücksetzen. */
export function _setzeAtlasAbstandZurueck(): void { letzteAtlasAnfrage = 0; atlasKette = Promise.resolve(); }

const zonenText = (z: ParcelZones | null) =>
  z?.zonen.length ? z.zonen.map((x) => `${x.bezeichnung || x.code}${z.zonen.length > 1 ? ` ${Math.round(x.anteil * 100)} %` : ''}`).join(', ') : undefined;
/** KOR.4 (David 11.12.): für den Kopf «Elgg · Zone W2A» */
const zonenKopf = (z: ParcelZones) =>
  `${z.zonen[0].gemeinde ? `${z.zonen[0].gemeinde} · ` : ''}Zone ${z.zonen.map((x) => `${x.code || x.bezeichnung}${z.zonen.length > 1 ? ` ${Math.round(x.anteil * 100)} %` : ''}`).join(', ')}`;

/** Die Quellen des Vorlaufs; in Tests ersetzbar (kein Netz, kein Viewer). */
export interface Quellen {
  /** Wirft, wenn kein Modell mit IFC-Bytes und Geometrie geladen ist. */
  modell: () => void;
  /** LV95 aus der Georeferenz; wirft ohne Georeferenz. */
  lv95: () => Promise<{ e: number; n: number }>;
  parzelleText: (lv95: { e: number; n: number }) => Promise<string>;
  zonen: (ring: ParcelFeature['ring']) => Promise<ParcelZones | null>;
  gemeinde: (lv95: { e: number; n: number }) => Promise<string | undefined>;
  /** TS.B51: Gebäudeadresse (GWR) auf der Parzelle, für den Prompt wie im Runner; undefined, wenn keine. */
  adresse: (lv95: { e: number; n: number }, egrid: string) => Promise<string | undefined>;
  /** Eine Atlas-Anfrage (Relay); der Vorlauf schickt die Teile über nacheinander(). */
  atlas: FetchEinzeln;
  /** Abstand zwischen zwei Atlas-Anfragen (Tests: 0). */
  atlasAbstandMs: number;
}

/** TS.V11b: vor Parzelle, Zone und Atlas: ist ein Modell mit IFC-Bytes und Geometrie geladen? */
export function modellGeladen(): void {
  const state = useViewerStore.getState();
  const stores = gatherModelStores(state);
  const wahl = stores.find((x) => x.modelId === state.activeModelId) ?? stores[0];
  if (!wahl || wahl.store.source.byteLength === 0) throw new Error('Kein Modell geladen: zuerst ein IFC-Modell öffnen, dann prüfen.');
  if (!state.models.get(wahl.modelId)?.geometryResult?.meshes?.length) throw new Error('Das Modell lädt noch (keine Geometrie): warten, bis es fertig geladen ist, dann prüfen.');
}

const meldung = (e: unknown) => (e instanceof Error ? e.message : String(e));
/** API.1: `f`, bei einem Fehler, den `wiederholen` annimmt, einmal wiederholt. */
export async function einmalWiederholt<T>(f: () => Promise<T>, wiederholen: (e: unknown) => boolean): Promise<T> {
  try { return await f(); } catch (e) { if (!wiederholen(e)) throw e; return f(); }
}

const QUELLEN: Quellen = {
  modell: modellGeladen,
  lv95: resolveAnchorLv95,
  // API.1: Parzelle und Zone ohne Antwort einmal wiederholt; danach ein Fehler mit Dienst und Grund (nicht still «keine Zone»)
  parzelleText: (lv95) => einmalWiederholt(() => beobachte('Parzelle', 'geo.admin.ch', () => fetchParcelGeoJsonText(lv95)), (e) => /nicht erreichbar/.test(meldung(e)))
    .catch((e) => { throw /nicht erreichbar/.test(meldung(e)) ? new Error(`Parzelle (geo.admin.ch) nicht erreichbar, einmal wiederholt: ${meldung(e)}`) : e; }),
  zonen: (ring) => einmalWiederholt(() => beobachte('Zonenplan', 'maps.zh.ch', () => fetchZonesForRing(ring)), () => true)
    .catch((e) => { throw new Error(`Zonenplan (maps.zh.ch) nicht erreichbar, einmal wiederholt: ${meldung(e)}`); }),
  gemeinde: (lv95) => beobachte('Gemeinde', 'geo.admin.ch', () => fetchGemeindeAt(lv95)).then((g) => g.name).catch(() => undefined),
  adresse: (lv95, egrid) => beobachte('Adresse', 'geo.admin.ch', () => fetchAddressNearPoint(lv95, { targetEgrid: egrid })).then((a) => a.address).catch(() => undefined),
  atlas: (adresse, o) => beobachte('Sollwerte', 'Atlas', () => fetchAtlasUeberChat(adresse, { ...o, json: true })),
  atlasAbstandMs: ATLAS_ABSTAND_MS,
};

/** TS.B51b: Anfang des Hinweises, wenn B bei mehreren Zonen nur die erste prüft (KernPruefung zeigt ihn sichtbar an). */
export const NUR_ERSTE_ZONE = 'nur Zone mit dem grössten Anteil geprüft: ';

/**
 * Vorlauf eines Klicks. `schritt` meldet den Stand für die Anzeige. Wirft mit einem Grund in Klartext, wenn etwas fehlt.
 */
export async function vorlauf(variante: Variante, schritt: (s: string) => void, quellen: Partial<Quellen> = {}): Promise<Vorlauf> {
  const q = { ...QUELLEN, ...quellen };
  const hinweise: string[] = [];
  q.modell();
  schritt('Parzelle wird gesucht …');
  let lv95: { e: number; n: number };
  try { lv95 = await q.lv95(); } catch (err) {
    throw new Error(`Modell ohne brauchbare Georeferenz: ${err instanceof Error ? err.message : String(err)} Ohne Standort lassen sich Parzelle und Zone nicht bestimmen.`);
  }
  const text = await q.parzelleText(lv95);
  const parcels = parseParcelGeoJson(text);
  const ziel = parcels.find((p) => p.isTargetParcel);
  if (!ziel) throw new Error(`Am Standort des Modells (LV95 E ${Math.round(lv95.e)} / N ${Math.round(lv95.n)}) liegt keine Parzelle im Kataster.`);
  const { nummer, egrid } = zielVon(text);
  let parzelle = `Parzelle ${nummer ?? '?'}${egrid ? ` (${egrid})` : ''}`;
  schritt('Zone wird gesucht …');
  // TF.6 Fix 2 (David 16.12.: «ja Zone nach grösstem Anteil»): grösster Anteil zuerst, wie der Kern (kontext/nutzungsplanung.ts);
  // vorher die Reihenfolge des Dienstes GIS-ZH
  const roh = await q.zonen(ziel.ring);
  const zonen = roh ? { ...roh, zonen: [...roh.zonen].sort((a, b) => b.anteil - a.anteil) } : roh;
  const zt = zonenText(zonen);
  if (!zt) throw new Error(`Zone nicht gefunden: für ${parzelle} liefert die Nutzungsplanung GIS-ZH keine Zone (ausserhalb des Kantons Zürich oder Dienst nicht erreichbar). Ohne Zone keine Prüfung.`);
  parzelle += `, ${zonenKopf(zonen!)}`;
  // ALT.1: der Kontext des Kerns aus Parzelle und erster Zone, wie kontextLive (pakete/baurecht/src/kontext/live.ts)
  const z0Kontext = zonen!.zonen[0];
  const kontext: VorlaufKontext = {
    zone: { gemeinde: z0Kontext.gemeinde, code: z0Kontext.code },
    katasterFlaeche: zonen!.parzellenFlaecheM2.toFixed(2),
    ring: ziel.ring,
  };
  let sollB: Vorlauf['sollB'];
  if (variante === 'B') {
    if (!egrid) throw new Error('Variante B: die Parzelle hat im Kataster keine EGRID, Atlas lässt sich damit nicht eindeutig fragen.');
    const gemeinde = await q.gemeinde(lv95);
    if (!gemeinde) throw new Error(`Variante B: für ${parzelle} ist die politische Gemeinde nicht bekannt (geo.admin.ch), ohne sie kein Prompt.`);
    // TS.B51b (Review B51): B fragt Atlas nur für EINE Zone, die erste, die GIS-ZH für die Parzelle liefert (Reihenfolge des
    // Dienstes, nicht nach Anteil sortiert). Eine Parzelle mit mehreren Zonen ist damit nur teilweise geprüft; die Anzeige sagt es
    // («nur erste Zone geprüft: …»). Die Testfälle (pakete/baurecht/daten/checkliste-zonen-6.json) nehmen dagegen Zone und Adresse
    // aus dem Testfall; gleich ist der Prompt nur, wenn erste Zone und GWR-Adresse (fetchAddressNearPoint) mit dem Testfall übereinstimmen.
    const z0 = zonen!.zonen[0];
    if (zonen!.zonen.length > 1) hinweise.push(`${NUR_ERSTE_ZONE}${z0.bezeichnung || z0.code} (${zonen!.zonen.length} Zonen auf der Parzelle: ${zt})`);
    // TS.B51: wie ein Testfall des Runners (adresse, nummer, egrid, e, n, gemeinde, zone, bez); ohne Gebäudeadresse die Parzelle
    const adresse = await q.adresse(lv95, egrid);
    const prompts = bPrompts({
      adresse: adresse ?? `Parzelle ${nummer ?? '?'}, ${gemeinde}`, nummer: nummer ?? '?', egrid,
      e: Math.round(lv95.e * 10) / 10, n: Math.round(lv95.n * 10) / 10, gemeinde, zone: z0.code, bez: z0.bezeichnung,
    });
    const atlas = nacheinander(q.atlas, (ms) => schritt(`${parzelle} · ${atlasLimitText(ms)}, dann 10 bis 40 s …`), q.atlasAbstandMs);
    const antworten: Array<{ teil: number; run_id: string; antwort: string }> = [];
    for (const [i, p] of prompts.entries()) {
      schritt(`${parzelle} · Atlas Teil ${i + 1} von ${prompts.length} (${p.vorlage.id}), 10 bis 40 s …`);
      const a = await atlas(adresse ?? '', { egrid, prompt: p.text });
      const teil = p.vorlage.teil ?? i + 1;
      // wie b-v045: ohne lesbare Antwort keine Zonendatei; hier gleich nach dem Teil, damit keine weiteren Aufrufe verbraucht werden
      if (!leseCheckAntwort(a.jsonLd)) throw new Error(`Variante B: Atlas Teil ${teil} (${p.vorlage.id}): keine lesbare Antwort (${a.jsonLd.slice(0, 120)})`);
      antworten.push({ teil, run_id: a.requestId ?? `viewer-${p.vorlage.id}-t${teil}`, antwort: a.jsonLd });
      hinweise.push(`Atlas ${p.vorlage.id} Teil ${teil}: Vorlage ${p.vorlage.sha256.slice(0, 12)}, gerendert ${sha256Hex(p.text).slice(0, 12)}, ${Math.round(a.durationMs / 1000)} s`);
    }
    const z = bZonendatei({ gemeinde, zone: z0.code, testfall_id: egrid }, antworten);
    hinweise.push(...z.warnungen);
    if (z.konflikte.length) hinweise.push(`Teile: ${z.konflikte.length} Punkte doppelt (${z.konflikte.map((k) => `${k.punkt} → ${String(k.genommen)}`).join(', ')})`);
    sollB = { text: z.text, quelle: `Atlas ${B_SERIE} (3 Teile, Checkliste ${B_CHECKLISTE_VERSION}, ${z.knoten} Grenzwerte)` };
  }
  const nachbarParzellen = parcels.filter((p) => !p.isTargetParcel).map((p) => p.ring);
  return { kontext, parzelle, nachbarParzellen, ...(egrid ? { egrid } : {}), hinweise, ...(sollB ? { sollB } : {}) };
}
