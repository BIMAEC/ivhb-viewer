/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { nacheinander, vorlauf, _setzeAtlasAbstandZurueck, NUR_ERSTE_ZONE, ATLAS_ABSTAND_MS, ATLAS_429_WARTEN_MS, ATLAS_VERSUCHE, atlasLimitText, type Quellen } from './einKlick';
import { AtlasIvhbError } from '@/lib/atlas/ivhbApi';
import { bPrompts } from '@/lib/atlas/atlasCheckliste';
import { fetchAtlasZweiteilig, type FetchEinzeln } from '@/lib/atlas/atlasZweiteilig';

/** Künstliche Uhr: warte() rückt die Zeit vor, ohne echt zu warten. */
function uhr() {
  let t = 1_000_000;
  return { jetzt: () => t, warte: async (ms: number) => { t += ms; }, vor: (ms: number) => { t += ms; } };
}

describe('nacheinander (TS.V11b: Atlas nie zwei Anfragen zugleich, Abstand einstellbar (TF.6: 0), bei 429 nach Retry-After, höchstens 3 Versuche)', () => {
  beforeEach(() => _setzeAtlasAbstandZurueck());

  it('TF.6: kein eigener Abstand (das Limit hält der Relay); bei 429 ohne Retry-After 6 s, höchstens 3 Versuche', () => {
    assert.equal(ATLAS_ABSTAND_MS, 0);
    assert.equal(ATLAS_429_WARTEN_MS, 6_000);
    assert.equal(ATLAS_VERSUCHE, 3);
    assert.equal(atlasLimitText(15_000), 'Atlas-Limit erreicht (8 pro Minute, Konto mit Liane geteilt): 15 s warten');
  });

  it('TF.6: mit dem Standard folgt der zweite Teil ohne Pause', async () => {
    const u = uhr();
    const log: number[] = [];
    const einzeln = (async (_a: string, o: { prompt?: string }) => { log.push(u.jetzt()); u.vor(20_000); return { address: '', jsonLd: '{"@graph":[]}', promptVersion: 'x', requestId: o.prompt ?? '', durationMs: 20_000 }; }) as unknown as FetchEinzeln;
    const pausen: number[] = [];
    await fetchAtlasZweiteilig('', ['p1', 'p2'], {}, nacheinander(einzeln, (ms) => pausen.push(ms), undefined, u));
    assert.equal(log[1]! - log[0]!, 20_000);
    assert.deepEqual(pausen, []);
  });

  it('schickt zwei Teile nacheinander mit 6 s Abstand, nie gleichzeitig', async () => {
    const u = uhr();
    let offen = 0, maxOffen = 0;
    const log: Array<[string, number]> = [];
    const einzeln = (async (_a: string, o: { prompt?: string }) => {
      offen++; maxOffen = Math.max(maxOffen, offen); log.push([o.prompt ?? '', u.jetzt()]);
      u.vor(20_000); await Promise.resolve(); offen--;
      return { address: '', jsonLd: '{"@graph":[]}', promptVersion: 'x', requestId: o.prompt ?? '', durationMs: 20_000 };
    }) as unknown as FetchEinzeln;
    const pausen: number[] = [];
    await fetchAtlasZweiteilig('', ['p1', 'p2'], {}, nacheinander(einzeln, (ms) => pausen.push(ms), 6_000, u));
    assert.equal(maxOffen, 1);
    assert.deepEqual(log.map((x) => x[0]), ['p1', 'p2']);
    assert.equal(log[1][1] - log[0][1], 20_000 + 6_000);
    assert.deepEqual(pausen, [6_000]);
  });

  it('hält den Abstand auch zum Klick davor und nach einem Fehler', async () => {
    const u = uhr();
    const zeiten: number[] = [];
    const einzeln = (async () => { zeiten.push(u.jetzt()); throw new Error('429'); }) as unknown as FetchEinzeln;
    const f = nacheinander(einzeln, () => {}, 6_000, u);
    await assert.rejects(f('', {}));
    u.vor(1_000);
    await assert.rejects(f('', {}));
    assert.equal(zeiten[1] - zeiten[0], 6_000);
  });

  const antwort = (o: { prompt?: string }) => ({ address: '', jsonLd: '{"@graph":[]}', promptVersion: 'x', requestId: o.prompt ?? '', durationMs: 0 });
  const limit = (retryAfterMs?: number) => new AtlasIvhbError('upstream', 'HTTP 429', 429, { retryAfterMs });

  it('429 mit Retry-After: so lange warten, dann erneut; ohne Retry-After 6 s', async () => {
    const u = uhr();
    const zeiten: number[] = [];
    const folge = [limit(15_000), limit(undefined)];
    const einzeln = (async (_a: string, o: { prompt?: string }) => {
      zeiten.push(u.jetzt());
      const f = folge.shift();
      if (f) throw f;
      return antwort(o);
    }) as unknown as FetchEinzeln;
    const pausen: number[] = [];
    const r = await nacheinander(einzeln, (ms) => pausen.push(ms), 6_000, u)('', { prompt: 'p1' } as never);
    assert.equal(r.requestId, 'p1');
    assert.equal(zeiten.length, 3);
    assert.deepEqual(pausen, [15_000, 6_000]);
    assert.deepEqual([zeiten[1] - zeiten[0], zeiten[2] - zeiten[1]], [15_000, 6_000]);
  });

  it('dreimal 429: klare Meldung (AtlasIvhbError 429, versuche 3), kein vierter Versuch; anderer Fehler: kein zweiter', async () => {
    const u = uhr();
    let aufrufe = 0;
    const immer429 = (async () => { aufrufe++; throw limit(); }) as unknown as FetchEinzeln;
    await assert.rejects(nacheinander(immer429, () => {}, ATLAS_ABSTAND_MS, u)('', {}),
      (e: unknown) => e instanceof AtlasIvhbError && e.status === 429 && e.versuche === 3 && /3 Versuchen/.test(e.message));
    assert.equal(aufrufe, 3);
    let andere = 0;
    const fehler500 = (async () => { andere++; throw new AtlasIvhbError('upstream', 'HTTP 500', 500); }) as unknown as FetchEinzeln;
    await assert.rejects(nacheinander(fehler500, () => {}, ATLAS_ABSTAND_MS, u)('', {}), /500/);
    assert.equal(andere, 1);
  });
});

/** Ein Kataster-GeoJSON mit der Zielparzelle (Quadrat 20 m) und einer Nachbarparzelle. */
const PARZELLE = JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature',
  properties: { is_target_parcel: true, egrid: 'CH000000000001', label: 'ZH 4042' },
  geometry: { type: 'Polygon', coordinates: [[[2690000, 1230000], [2690020, 1230000], [2690020, 1230020], [2690000, 1230020], [2690000, 1230000]]] } },
  { type: 'Feature', properties: { egrid: 'CH000000000002', label: 'ZH 4043' },
    geometry: { type: 'Polygon', coordinates: [[[2690020, 1230000], [2690040, 1230000], [2690040, 1230020], [2690020, 1230020], [2690020, 1230000]]] } }] });

function fakes(atlas?: Quellen['atlas']) {
  const atlasAufrufe: string[] = [];
  let offen = 0, maxOffen = 0;
  const q: Partial<Quellen> = {
    modell: () => {},
    lv95: async () => ({ e: 2690010, n: 1230010 }),
    parzelleText: async () => PARZELLE,
    zonen: async () => ({ zonen: [{ code: 'W2/30', bezeichnung: 'Zweigeschossige Wohnzone', anteil: 1 }], parzellenFlaecheM2: 400 }) as never,
    gemeinde: async () => 'Richterswil',
    adresse: async () => 'Hirzlistrasse 12, 8805 Richterswil',
    atlasAbstandMs: 0,
    atlas: atlas ?? ((async (_a: string, o: { prompt?: string }) => {
      offen++; maxOffen = Math.max(maxOffen, offen); atlasAufrufe.push(o.prompt ?? '');
      await new Promise((r) => setTimeout(r, 5)); offen--;
      // TS.B51: Antwort nach der Checkliste (JSON mit punkte), je Teil (Reihenfolge der Aufrufe) ein Punkt
      const teil = atlasAufrufe.length;
      const punkte = teil === 1 ? [{ punkt: 'grenzabstand_klein', ergebnis: 'wert', wert: 5, fundstelle: 'Art. 9' }]
        : teil === 2 ? [{ punkt: 'vollgeschosse', ergebnis: 'wert', wert: 2, fundstelle: 'Art. 8' }]
        : [{ punkt: 'baumasse_mindest', ergebnis: 'wert', wert: 1.2, fundstelle: 'Art. 59' }];
      return { address: '', modus: 'prompt', jsonLd: JSON.stringify({ gelesen: [], punkte }), promptVersion: 'x', requestId: `r${atlasAufrufe.length}`, durationMs: 5 };
    }) as unknown as Quellen['atlas']),
  };
  return { q, atlasAufrufe, maxOffen: () => maxOffen };
}

describe('vorlauf (TS.V11b)', () => {
  beforeEach(() => _setzeAtlasAbstandZurueck());

  it('A fragt Atlas nie', async () => {
    const f = fakes();
    const v = await vorlauf('A', () => {}, f.q);
    assert.equal(f.atlasAufrufe.length, 0);
    assert.ok(v.parzelle.includes('Parzelle 4042 (CH000000000001), Zone W2/30'), v.parzelle);
  });

  it('ALT.1: der Kontext kommt aus Parzelle und erster Zone', async () => {
    const f = fakes();
    const v = await vorlauf('A', () => {}, f.q);
    assert.equal(v.kontext.zone.code, 'W2/30');
    assert.equal(v.kontext.katasterFlaeche, '400.00');   // wie kontextLive des Kerns: parzellenFlaecheM2.toFixed(2)
    assert.ok(v.kontext.ring.length >= 3);
    assert.deepEqual(v.nachbarParzellen.map((r) => r[0]), [[2690020, 1230000]]);   // UMG.1: nur die Nachbarn, ohne weiteren Abruf
  });

  it('B schickt höchstens eine Atlas-Anfrage zugleich', async () => {
    const f = fakes();
    // Abstand im Test 0 (atlasAbstandMs): die Kette bleibt, nur ohne Wartezeit
    const echt = f.q.atlas!;
    let anfragen = 0;
    f.q.atlas = ((a: string, o: never) => { anfragen++; return echt(a, o); }) as Quellen['atlas'];
    await vorlauf('B', () => {}, f.q).catch(() => undefined);
    assert.ok(anfragen >= 1);
    assert.equal(f.maxOffen(), 1);
  });

  it('B fragt in drei Teilen P2-v054/1, P2-v054/2, P2-v054/3, das Soll ist die Zonendatei des Kerns (AP.2: Form wie der Skill zonenwert)', async () => {
    const f = fakes();
    const gesendet: Array<{ adresse: string; egrid?: string; prompt?: string }> = [];
    const echt = f.q.atlas!;
    f.q.atlas = ((a: string, o: { egrid?: string; prompt?: string }) => { gesendet.push({ adresse: a, ...o }); return echt(a, o as never); }) as Quellen['atlas'];
    const v = await vorlauf('B', () => {}, f.q);
    const vorlagen = bPrompts({ adresse: 'Hirzlistrasse 12, 8805 Richterswil', nummer: '4042', egrid: 'CH000000000001', e: 2690010, n: 1230010,
      gemeinde: 'Richterswil', zone: 'W2/30', bez: 'Zweigeschossige Wohnzone' });
    assert.deepEqual(gesendet.map((g) => g.prompt), vorlagen.map((p) => p.text));
    assert.ok(gesendet.every((g) => g.adresse === 'Hirzlistrasse 12, 8805 Richterswil' && g.egrid === 'CH000000000001'));
    assert.equal(f.maxOffen(), 1);
    assert.ok(v.sollB, 'sollB');
    assert.match(v.sollB.text, /rd:Zone_Richterswil_W2_30__grenzabstand_klein a ivhb:Grenzwert/);
    assert.match(v.sollB.text, /__vollgeschosse a ivhb:Grenzwert/);
    assert.match(v.sollB.text, /__baumasse_mindest a ivhb:Grenzwert/);
    assert.ok(v.sollB.text.includes('Werte aus Atlas-Antworten nach der Checkliste (r1 + r2 + r3, P2-v054 Teil 1 + P2-v054 Teil 2 + P2-v054 Teil 3, Wiederholung 1)'), v.sollB.text.split('\n')[5]);
    assert.match(v.sollB.text, /rd:quelle "Baurechtsbot \(Atlas\)"/);
    assert.ok(!/rd:pruefstand "atlas/.test(v.sollB.text));
    assert.match(v.sollB.quelle, /^Atlas P2-v054 \(3 Teile, Checkliste v14, /);
  });

  it('ZV.10, ZV.12: B sendet P2-v054, jede neue Regel genau einmal; Quelle «Atlas P2-v054». Der Zonen-Validator nimmt dieselben Prompts aus diesem Vorlauf', async () => {
    const f = fakes();
    const gesendet: string[] = [];
    const echt = f.q.atlas!;
    f.q.atlas = ((a: string, o: { prompt?: string }) => { gesendet.push(o.prompt ?? ''); return echt(a, o as never); }) as Quellen['atlas'];
    const v = await vorlauf('B', () => {}, f.q);
    assert.match(v.sollB!.quelle, /^Atlas P2-v054 /);
    assert.equal(gesendet.length, 3);
    for (const regel of ['Lehne keinen Teil ab; setze für jeden Punkt einzeln', '«unklar» nur dann, wenn die Stelle gefunden ist', 'den Wert der eigenen Zone nach ihrer Stellung zuordnen', '«zitat» als Markdown-Tabelle mit Zeilenumbrüchen']) {
      assert.ok(gesendet.every((p) => p.split(regel).length === 2), `${regel}: genau einmal`);
    }
    for (const t of [1, 2, 3]) assert.ok(v.hinweise.some((h) => h.startsWith(`Atlas P2-v054 Teil ${t}:`)), v.hinweise.join(' | '));
  });

  it('TS.B51b: B auf einer Parzelle mit zwei Zonen fragt nur die erste und sagt es («nur erste Zone geprüft»); mit einer Zone kein Hinweis', async () => {
    const eine = await vorlauf('B', () => {}, fakes().q);
    assert.ok(!eine.hinweise.some((h) => h.startsWith(NUR_ERSTE_ZONE)));
    _setzeAtlasAbstandZurueck();
    const f = fakes();
    const gesendet: string[] = [];
    const echt = f.q.atlas!;
    f.q.atlas = ((a: string, o: { prompt?: string }) => { gesendet.push(o.prompt ?? ''); return echt(a, o as never); }) as Quellen['atlas'];
    f.q.zonen = async () => ({ zonen: [{ code: 'W2/30', bezeichnung: 'Zweigeschossige Wohnzone', anteil: 0.7 }, { code: 'K', bezeichnung: 'Kernzone', anteil: 0.3 }], parzellenFlaecheM2: 400 }) as never;
    const v = await vorlauf('B', () => {}, f.q);
    assert.ok(v.hinweise.includes(`${NUR_ERSTE_ZONE}Zweigeschossige Wohnzone (2 Zonen auf der Parzelle: Zweigeschossige Wohnzone 70 %, Kernzone 30 %)`), v.hinweise.join(' | '));
    assert.equal(gesendet.length, 3);
    assert.ok(gesendet.every((p) => !p.includes('Kernzone')));
    assert.match(v.sollB!.text, /rd:Zone_Richterswil_W2_30__/);
  });

  it('TF.6 Fix 2: die Zone mit dem grössten Anteil, auch wenn GIS-ZH sie nicht zuerst liefert (A und B)', async () => {
    const f = fakes();
    const gesendet: string[] = [];
    const echt = f.q.atlas!;
    f.q.atlas = ((a: string, o: { prompt?: string }) => { gesendet.push(o.prompt ?? ''); return echt(a, o as never); }) as Quellen['atlas'];
    f.q.zonen = async () => ({ zonen: [{ code: 'K', bezeichnung: 'Kernzone', anteil: 0.3 }, { code: 'W2/30', bezeichnung: 'Zweigeschossige Wohnzone', anteil: 0.7 }], parzellenFlaecheM2: 400 }) as never;
    const a = await vorlauf('A', () => {}, f.q);
    assert.equal(a.kontext.zone.code, 'W2/30');
    _setzeAtlasAbstandZurueck();
    const b = await vorlauf('B', () => {}, f.q);
    assert.equal(b.kontext.zone.code, 'W2/30');
    assert.ok(b.hinweise.includes(`${NUR_ERSTE_ZONE}Zweigeschossige Wohnzone (2 Zonen auf der Parzelle: Zweigeschossige Wohnzone 70 %, Kernzone 30 %)`), b.hinweise.join(' | '));
    assert.ok(gesendet.every((p) => !p.includes('Kernzone')));
  });

  it('TS.B51: eine unlesbare Atlas-Antwort bricht B ab, keine Prüfung', async () => {
    let aufrufe = 0;
    const f = fakes((async () => { aufrufe++; return { address: '', modus: 'prompt', jsonLd: 'Rechtssuche fehlgeschlagen', requestId: 'x', durationMs: 1 }; }) as unknown as Quellen['atlas']);
    await assert.rejects(vorlauf('B', () => {}, f.q), /Teil 1 \(P2-v054\): keine lesbare Antwort/);
    assert.equal(aufrufe, 1);   // Abbruch nach Teil 1, Teil 2 und 3 werden nicht mehr gefragt
  });

  it('ohne Modell: Abbruch vor Parzelle, Zone und Atlas', async () => {
    const f = fakes();
    let parzelle = 0;
    f.q.modell = () => { throw new Error('Kein Modell geladen: zuerst ein IFC-Modell öffnen, dann prüfen.'); };
    f.q.parzelleText = async () => { parzelle++; return PARZELLE; };
    await assert.rejects(vorlauf('B', () => {}, f.q), /Kein Modell geladen/);
    assert.equal(parzelle, 0);
    assert.equal(f.atlasAufrufe.length, 0);
  });

  it('ohne Georeferenz: klare Meldung, kein Atlas', async () => {
    const f = fakes();
    f.q.lv95 = async () => { throw new Error('Keine Georeferenzierung im Modell gefunden.'); };
    await assert.rejects(vorlauf('B', () => {}, f.q), /Modell ohne brauchbare Georeferenz/);
    assert.equal(f.atlasAufrufe.length, 0);
  });

  it('Zone nicht gefunden: Abbruch, kein Atlas, keine Prüfung', async () => {
    const f = fakes();
    f.q.zonen = async () => null;
    await assert.rejects(vorlauf('B', () => {}, f.q), /^Error: Zone nicht gefunden: für Parzelle 4042/);
    assert.equal(f.atlasAufrufe.length, 0);
  });
});
