# IVHB-Prüfviewer (ivhb-check.ch)

Prototyp aus der Masterarbeit MSc Virtual Design and Construction (FHNW, HS 2026): Baurechtsprüfung eines IFC-Modells
mit der «IVHB Grundontologie für IFC-Prüfung + Erweiterungen Kanton Zürich».

**Viewer öffnen:** https://ivhb-check.ch/ (Prototyp, Stand 17.12.2026, Mittag)

## Inhalt
| Was | Wo |
|---|---|
| Modellierungsrichtlinie IFC, interaktiv in 3D mit Downloads | https://ivhb-check.ch/richtlinie/3d/index.html |
| Richtlinie (Word) | `apps/viewer/public/richtlinie/Modellierungsrichtlinie_IFC_Baugesetz.docx` |
| IDS der Richtlinie (aus der Ontologie erzeugt) | `docs/ids/erzeugt/`, online https://ivhb-check.ch/richtlinie/ivhb-pruefung-erzeugt.ids |
| Prüfkern (TypeScript) | `pakete/baurecht/` |
| Ontologie und Gemeinde-Zonen | https://w3id.org/ivhb |

Zwei Demomodelle (A: Satteldach, B: Attika) stehen auf dem Startbildschirm; Dateien in `apps/viewer/public/demo/`.

## Was der Prototyp kann
- **Prüfen A** (Zonendateien aus der Ontologie) läuft vollständig im Browser.
- **Prüfen B** (Baurechtsbot Atlas) braucht eine Atlas-Anmeldung; online erst verfügbar, wenn die Adresse bei Atlas freigegeben ist.
- Die Resultate sind eine Vorprüfung ohne Rechtswirkung.

## Selbst bauen
```
pnpm install --frozen-lockfile
pnpm build:wasm:fetch
pnpm turbo build --filter='@ifc-lite/viewer^...'
node tools/pages/semantik-platzhalter.mjs
cd apps/viewer
PRUEF_BAURECHT_SRC="$PWD/../../pakete/baurecht/src" npx vite build
```

## Autorinnen und Autoren, Lizenz
Liane Keller (@DPPIP3), David Müller (@BIMAEC). Fragen und Fehler bitte als GitHub-Issue.

Der Viewer baut auf [IFClite](https://github.com/LTplus-AG/ifc-lite) von LTplus AG auf (MPL-2.0, siehe `LICENSE`;
ursprüngliche Beschreibung in `README-IFClite.md`). Der Prüfkern steht ebenfalls unter MPL-2.0.
Die Ontologie steht unter CC BY 4.0.
