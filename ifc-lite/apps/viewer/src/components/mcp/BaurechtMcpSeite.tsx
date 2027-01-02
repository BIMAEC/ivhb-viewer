/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Baurecht fork (David 12.12.2026): the page /mcp of the viewer in our version. Style of the ifc-lite page (dark stage, numbered sections,
 * cards, code blocks with a copy button), reduced to what the Baurechtsprüfung needs and with our example Modell_A.ifc. Facts only from
 * packages/mcp/README.md, packages/cli/README.md, README.md and the heads of cli/pruefe.mjs, cli/ids.mjs and cli/mcp.mjs. No fonts from outside:
 * system fonts. DL.1: CLI and MCP tool as ready files from public/cli (built by scripts/baue-cli.mjs). Also shown in a panel (iframe) of the viewer: «CLI / MCP», «Mit KI-Assistent abfragen».
 */
import { useState, type CSSProperties, type ReactNode } from 'react';
import { ArrowLeft, Check, Copy } from 'lucide-react';
import { useCopyToClipboard, useDocumentMeta } from './use-mcp-page';

// UI.3 (David 15.12.): weiss wie die übrigen Fenster (die Namen stammen noch von der dunklen Fassung)
const NIGHT = '#ffffff', NIGHT_2 = '#f6f6f6', PAPER = '#171717', PAPER_DIM = '#525252', ACCENT = '#1d4ed8', RULE = 'rgba(0, 0, 0, 0.12)';
const stage: CSSProperties = { background: NIGHT, color: PAPER, fontFamily: 'system-ui, "Segoe UI", sans-serif', minHeight: '100vh' };
const display: CSSProperties = { fontFamily: 'Georgia, "Times New Roman", serif', fontWeight: 400 };
const mono: CSSProperties = { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace' };

function Code({ id, children }: { id: string; children: string }): ReactNode {
  const { copy, copiedKey } = useCopyToClipboard();
  return (
    <div className="relative my-3 rounded-md border" style={{ background: NIGHT_2, borderColor: RULE }}>
      <pre className="overflow-x-auto p-4 pr-12 text-[13px] leading-relaxed" style={{ ...mono, color: PAPER }}><code>{children}</code></pre>
      <button type="button" aria-label="Kopieren" title="Kopieren" onClick={() => void copy(children, id)}
        className="absolute right-2 top-2 rounded p-1.5 hover:bg-white/10" style={{ color: copiedKey === id ? ACCENT : PAPER_DIM }}>
        {copiedKey === id ? <Check size={14} /> : <Copy size={14} />}
      </button>
    </div>
  );
}

function Section({ nr, eyebrow, title, children }: { nr: string; eyebrow: string; title: string; children: ReactNode }): ReactNode {
  return (
    <section className="border-t py-14" style={{ borderColor: RULE }}>
      <div className="mb-3 flex items-baseline gap-3">
        <span style={{ ...mono, color: ACCENT }} className="text-xs uppercase tracking-[0.22em]">§{nr}</span>
        <span style={{ ...mono, color: PAPER_DIM }} className="text-xs uppercase tracking-[0.2em]">{eyebrow}</span>
      </div>
      <h2 style={display} className="mb-6 text-4xl leading-tight tracking-tight">{title}</h2>
      <div className="space-y-3 text-[15px] leading-relaxed" style={{ color: PAPER }}>{children}</div>
    </section>
  );
}

const Card = ({ title, children }: { title: string; children: ReactNode }): ReactNode => (
  <div className="rounded-md border p-5" style={{ borderColor: RULE, background: NIGHT_2 }}>
    <div className="mb-2 text-base font-medium">{title}</div>
    <div className="text-sm leading-relaxed" style={{ color: PAPER_DIM }}>{children}</div>
  </div>
);

const Ext = ({ href, children }: { href: string; children: ReactNode }): ReactNode => (
  <a href={href} target="_blank" rel="noopener noreferrer" className="underline" style={{ color: ACCENT }}>{children}</a>
);

// MCP.1 (David 15.12.): das Prüfwerkzeug pakete/baurecht/cli/mcp.mjs (urteilt, Kontext live) und daneben ifc-lite-MCP (liest nur)
// DL.1 (David 19.12.): zwei fertige Dateien zum Herunterladen (/cli/), nichts weiter zu installieren ausser Node.js; beide in denselben Ordner legen
const PRUEF_DESKTOP = `{
  "mcpServers": {
    "baurecht": {
      "command": "node",
      "args": ["C:/Pruefung/ivhb-check-mcp.mjs"]
    }
  }
}`;
const PRUEF_CODE = 'claude mcp add baurecht -- node C:/Pruefung/ivhb-check-mcp.mjs';

const LITE_DESKTOP = `{
  "mcpServers": {
    "ifc-lite": {
      "command": "npx",
      "args": ["-y", "@ifc-lite/mcp", "/pfad/zu/Modell_A.ifc", "--read-only"]
    }
  }
}`;
const LITE_CODE = 'claude mcp add ifc-lite -- npx -y @ifc-lite/mcp /pfad/zu/Modell_A.ifc --read-only';

export function BaurechtMcpSeite({ eingebettet: imFenster = false }: { eingebettet?: boolean } = {}): ReactNode {
  useDocumentMeta('Baurechtsvorprüfung: CLI und MCP', NIGHT);
  const [tab, setTab] = useState<'desktop' | 'code'>('desktop');
  const eingebettet = imFenster || (typeof window !== 'undefined' && window.self !== window.top);
  const reiter = (
    <div className="mt-4 flex gap-2" role="tablist">
      {([['desktop', 'Claude Desktop'], ['code', 'Claude Code']] as const).map(([k, name]) => (
        <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
          className="rounded border px-3 py-1.5 text-sm" style={{ borderColor: tab === k ? ACCENT : RULE, color: tab === k ? ACCENT : PAPER }}>{name}</button>
      ))}
    </div>
  );
  return (
    <div style={{ ...stage, ...(eingebettet ? { minHeight: 0 } : {}) }}>
      <div className="mx-auto max-w-[860px] px-6 pb-20 pt-8">
        {!eingebettet && <a href="/" className="inline-flex items-center gap-2 text-sm hover:underline" style={{ color: PAPER_DIM }}><ArrowLeft size={14} />Zurück zum Viewer</a>}
        <header className="pb-12 pt-10">
          <div style={{ ...mono, color: ACCENT }} className="mb-3 text-xs uppercase tracking-[0.22em]">CLI und MCP</div>
          <h1 style={display} lang="de" className="hyphens-auto text-4xl leading-[1.05] tracking-tight [overflow-wrap:anywhere] md:text-5xl">Baurechtsvorprüfung auf der Kommandozeile und mit einem KI-Assistenten</h1>
          <p className="mt-5 max-w-[40rem] text-base leading-relaxed" style={{ color: PAPER_DIM }}>
            Dieselbe Prüfung wie im Viewer läuft auch ohne ihn: auf der Kommandozeile (CLI) und als MCP-Prüfwerkzeug, das ein KI-Assistent selbst aufruft.
          </p>
          <p className="mt-3 max-w-[40rem] text-sm font-medium">Das Prüfwerkzeug urteilt mit derselben Prüfung wie CLI und Viewer. Der MCP-Server von ifc-lite liest nur im Modell und hilft beim Nachschauen.</p>
        </header>

        <Section nr="01" eyebrow="Voraussetzungen und Installation" title="Einrichten">
          {/* DL.1 (David 19.12.): fertige Dateien statt Quellcode; das Repo IVHB-IFC-Checker bleibt nicht öffentlich */}
          <p>Gebraucht wird nur <b>Node.js 22 oder neuer</b> (nodejs.org). Zwei Dateien herunterladen und in <b>denselben Ordner</b> legen, zum Beispiel <code style={mono}>C:\Pruefung</code>. Es braucht weder git noch pnpm noch einen Ordner mit Bibliotheken: Prüfmodul, IFC-Leser und Oxigraph sind in der Datei enthalten.</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Card title="Kommandozeile (CLI)"><a href="/cli/ivhb-check-cli.mjs" download className="underline" style={{ color: ACCENT }}>ivhb-check-cli.mjs</a> (rund 34 MB). Prüft eine IFC-Datei und schreibt das Prüfpaket.</Card>
            <Card title="Prüfwerkzeug für den KI-Assistenten (MCP)"><a href="/cli/ivhb-check-mcp.mjs" download className="underline" style={{ color: ACCENT }}>ivhb-check-mcp.mjs</a> (rund 0,4 MB). Startet die CLI-Datei im selben Ordner, darum beide herunterladen.</Card>
          </div>
          <p>Ontologie und Zonen lädt die CLI bei jedem Start aus dem Netz (von w3id.org/ivhb, derselben Quelle wie der Viewer, neue Zonen gelten ohne neue Datei), den Kontext (Parzelle, Zone, Nachbargebäude, Terrain) holt sie live aus den Geodiensten. Die Prüfung braucht darum Netz; ohne Netz meldet sie «Ontologie konnte nicht geladen werden». Quellcode: Das Prüfmodul ist öffentlich (<Ext href="https://github.com/BIMAEC/ivhb-check/blob/main/docs/technik.md#aufbau">Prüfmodul im Repo ivhb-check</Ext>), ebenso die Ontologie (<Ext href="https://w3id.org/ivhb">w3id.org/ivhb</Ext>).</p>
        </Section>

        <Section nr="02" eyebrow="Kommandozeile" title="Demo A (Modell_A.ifc) mit der CLI prüfen">
          <p>Alle Beispiele auf dieser Seite nehmen die zwei Demomodelle der Startseite. Der Viewer liefert sie unter <code style={mono}>/demo/</code> aus, im Repo des Viewers liegen sie in <code style={mono}>apps/viewer/public/demo/</code>:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li><b>Demo A</b>: <Ext href="https://ivhb-check.ch/demo/Modell_A.ifc">Modell_A.ifc</Ext>, Einfamilienhaus mit Satteldach und Kleinbaute, Embrach, Parzelle 2750, Zone W3.</li>
            <li><b>Demo B</b>: <Ext href="https://ivhb-check.ch/demo/Modell_B.ifc">Modell_B.ifc</Ext>, Wohnhaus mit Flachdach und Attikageschoss, Elgg, Parzelle EL5324, Zone W2A.</li>
          </ul>
          <p>Die Dateien herunterladen und in den Arbeitsordner legen; die Befehle unten nennen sie ohne Pfad.</p>
          <div className="grid grid-cols-1 gap-4">
            <Card title="Baurechtsvorprüfung">
              Im Ordner mit den heruntergeladenen Dateien. Ohne <code style={mono}>--kontext</code> holt die CLI den Kontext live aus den Geodiensten und schreibt ihn neben das Prüfpaket. Das Prüfpaket enthält Urteile, Zustände, Hinweise und Zeiten.
              <Code id="pruefe">{'node ivhb-check-cli.mjs Modell_A.ifc --aus pruefpaket.json'}</Code>
              Denselben Lauf mit dem gespeicherten Kontext wiederholen (Ontologie und Zonen lädt die CLI weiterhin aus dem Netz):
              <Code id="pruefe-kontext">{'node ivhb-check-cli.mjs Modell_A.ifc --kontext pruefpaket.kontext.json --aus pruefpaket2.json'}</Code>
              <div className="mt-3 font-medium" style={{ color: PAPER }}>Ergebnis für Demo A (Lauf vom 19.12.2026, Kontext live)</div>
              Die CLI druckt am Ende eine Zeile:
              <Code id="pruefe-ausgabe">{'Modell_A.ifc: ok, fakten 5466, urteile 57 (verletzt 0), r3 0, hinweise 12, offen -, rueckfall-index 0, gesamt 20272.8 ms'}</Code>
              Das Prüfpaket nennt als Ort Parzelle ZH 2750 (Embrach, Zone W3). Es enthält 57 Urteile, keines verletzt, und 12 Hinweise, zum Beispiel zur Bodenplatte als vorspringendem Gebäudeteil beim Grenzabstand. Der Lauf dauerte rund 20 Sekunden. Die Zahlen ändern sich, wenn sich die Ontologie oder die Geodienste ändern.
            </Card>
          </div>
        </Section>

        <Section nr="03" eyebrow="MCP" title="Prüfwerkzeug für den KI-Assistenten">
          <p>Ein lokaler MCP-Server über stdio. Er startet die CLI-Datei im selben Ordner und gibt dem Assistenten das Ergebnis; das Prüfpaket liegt danach als Datei neben dem Modell. Er läuft nur auf dem eigenen Rechner, nicht im Netz.</p>
          {reiter}
          {tab === 'desktop' ? (
            <><p>In die Konfigurationsdatei von Claude Desktop (<code style={mono}>claude_desktop_config.json</code>; in Claude Desktop unter Einstellungen, Entwickler, «Konfiguration bearbeiten»). Den Pfad durch den Ordner ersetzen, in den <code style={mono}>ivhb-check-mcp.mjs</code> und <code style={mono}>ivhb-check-cli.mjs</code> gelegt wurden, und Claude Desktop neu starten:</p><Code id="pruef-desktop">{PRUEF_DESKTOP}</Code></>
          ) : (
            <><p>Für Claude Code (Pfad anpassen):</p><Code id="pruef-code">{PRUEF_CODE}</Code></>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Card title="pruefe">Prüft eine IFC-Datei (Pfad); Kontext live oder aus einer Kontextdatei. Gibt Ort, verletzte Urteile, R3-Gründe und Hinweise zurück. Rund 20 bis 40 Sekunden.</Card>
            <Card title="pruefpaket_lesen">Liest aus dem Prüfpaket Urteile, R3-Gründe, Hinweise oder Zustände, gefiltert nach Mass, Fokus und verletzt.</Card>
          </div>
        </Section>

        <Section nr="04" eyebrow="MCP" title="ifc-lite zum Nachschauen im Modell">
          <p>Der MCP-Server von ifc-lite liest das Modell; mit <code style={mono}>--read-only</code> kann der Assistent es nicht ändern. Er urteilt nicht.</p>
          {reiter}
          {tab === 'desktop' ? (
            <><p>In <code style={mono}>claude_desktop_config.json</code>, neben <code style={mono}>baurecht</code>:</p><Code id="lite-desktop">{LITE_DESKTOP}</Code></>
          ) : (
            <><p>Für Claude Code. Der erste Start lädt das Modell und dauert bis zu einer halben Minute; bei «Failed to connect» <code style={mono}>MCP_TIMEOUT=60000</code> setzen.</p><Code id="lite-code">{LITE_CODE}</Code></>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Card title="model_info">Modell und Schema.</Card>
            <Card title="query_entities">Bauteile abfragen, mit Filtern.</Card>
            <Card title="spatial_hierarchy">Projekt, Gelände, Gebäude, Geschosse.</Card>
            <Card title="georeferencing">Georeferenzierung des Modells.</Card>
          </div>
        </Section>

        <Section nr="05" eyebrow="Beispiel-Fragen" title="Fragen zu Demo A und Demo B">
          <p>Mit dem Prüfwerkzeug (Pfad zur heruntergeladenen Datei angeben):</p>
          <ul className="list-disc space-y-2 pl-5">
            <li>Demo A: «Prüfe Modell_A.ifc und nenne die verletzten Urteile mit Fundstelle.» Erwartet: 57 Urteile, keines verletzt.</li>
            <li>Demo A: «Welche Hinweise gibt das Prüfpaket zum Grenzabstand?»</li>
            <li>Demo B: «Prüfe Modell_B.ifc (Elgg, Parzelle EL5324, Zone W2A): Wie gross ist der Rücksprung der Attika, und hält die Fassadenhöhe das Mass der Zone ein?»</li>
          </ul>
          <p>Mit dem ifc-lite-Server zum Nachschauen im Modell:</p>
          <ul className="list-disc space-y-2 pl-5">
            <li>Demo A: «Welche Räume in Modell_A.ifc haben keine Nutzungsangabe?»</li>
            <li>Demo B: «Zeige die Geschosse von Modell_B.ifc mit ihren Höhen und nenne das Attikageschoss.»</li>
          </ul>
        </Section>

        <footer className="border-t pt-8 text-sm" style={{ borderColor: RULE, color: PAPER_DIM }}>
          Prüfmodul: <Ext href="https://github.com/BIMAEC/ivhb-check/blob/main/docs/technik.md#aufbau">github.com/BIMAEC/ivhb-check</Ext> · CLI und Prüfwerkzeug: <a href="/cli/ivhb-check-cli.mjs" download className="underline" style={{ color: ACCENT }}>ivhb-check-cli.mjs</a>, <a href="/cli/ivhb-check-mcp.mjs" download className="underline" style={{ color: ACCENT }}>ivhb-check-mcp.mjs</a> · Viewer: <Ext href="https://github.com/BIMAEC/ivhb-check">github.com/BIMAEC/ivhb-check</Ext> · Ontologie: <Ext href="https://w3id.org/ivhb">w3id.org/ivhb</Ext> · MCP-Server: <Ext href="https://github.com/LTplus-AG/ifc-lite">ifc-lite</Ext>
        </footer>
      </div>
    </div>
  );
}
