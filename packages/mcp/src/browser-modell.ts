/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * pruefung TS.V8: im Browser ein Modell aus Bytes, die der Nutzer lokal geöffnet hat (wie loader.ts, aber ohne node:fs), und
 * ein Werkzeugaufruf mit demselben Ergebnisformat wie der MCP-Server (Fehler als isError mit structuredContent.code).
 */

import { IfcParser, unwrapIfcZipView } from '@ifc-lite/parser';
import { createBimContext } from '@ifc-lite/sdk';
import type { LoadedModel, ToolContext } from './context.js';
import { DEFAULT_CONFIG, InMemoryModelRegistry, NOOP_PROGRESS, SILENT_LOGGER } from './context.js';
import { HeadlessLikeBackend } from './headless-backend.js';
import { readOnlyScope } from './auth/scope.js';
import { ToolErrorCode, ToolExecutionError, toolError } from './errors.js';
import type { Tool } from './tools/types.js';
import type { CallToolResult } from './protocol/types.js';

/** Modell-ID wie loader.ts (deriveModelId): Endung weg, [a-z0-9_-]. */
function modellId(name: string): string {
  return name.replace(/\.(ifc|ifcxml|ifczip)$/i, '').replace(/[^a-zA-Z0-9_-]+/g, '_').toLowerCase() || 'model';
}

/** Höchstgrösse einer IFC im Browser, gewählt und entpackt (der Tab hält Bytes, Spalten und Geometrie im Speicher). */
export const IFC_HOECHSTENS = 512 * 1024 * 1024;

const zuGross = (was: string, g: number, grenze: number) =>
  new ToolExecutionError({ code: ToolErrorCode.INVALID_INPUT, message: `${was}: zu gross (${g} Bytes, höchstens ${grenze}).` });

/**
 * Summe der angegebenen entpackten Grössen im zentralen Verzeichnis eines ZIP (ohne zu entpacken), oder undefined, wenn es
 * kein ZIP-Ende gibt. ZIP64 (0xFFFFFFFF) zählt als unendlich. Gegen Zip-Bomben vor dem Entpacken; danach wird die echte
 * Grösse noch einmal geprüft, falls ein Archiv eine kleinere Grösse angibt.
 */
function zipEntpacktAngegeben(b: Uint8Array): number | undefined {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  for (let e = b.byteLength - 22; e >= Math.max(0, b.byteLength - 22 - 0xffff); e--) {
    if (v.getUint32(e, true) !== 0x06054b50) continue;
    const anzahl = v.getUint16(e + 10, true), start = v.getUint32(e + 16, true);
    if (anzahl === 0xffff || start === 0xffffffff) return Infinity;
    let p = start, summe = 0;
    for (let i = 0; i < anzahl; i++) {
      if (p + 46 > b.byteLength || v.getUint32(p, true) !== 0x02014b50) return Infinity;   // kaputtes Verzeichnis: nicht entpacken
      const g = v.getUint32(p + 24, true);
      if (g === 0xffffffff) return Infinity;
      summe += g;
      p += 46 + v.getUint16(p + 28, true) + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
    return summe;
  }
  return undefined;
}

/**
 * IFC-Bytes (z. B. aus einem <input type=file>) parsen und als LoadedModel zurückgeben. Kein Netz, keine Datei.
 * Grenze (Vorgabe IFC_HOECHSTENS) für die gewählten Bytes, für die im ZIP angegebenen und für die echt entpackten Bytes.
 */
export async function modellAusBytes(bytes: Uint8Array, name: string, modelId?: string, grenze = IFC_HOECHSTENS): Promise<LoadedModel> {
  if (bytes.byteLength > grenze) throw zuGross(`'${name}'`, bytes.byteLength, grenze);
  const istZip = bytes.byteLength >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
  if (istZip) {
    const angegeben = zipEntpacktAngegeben(bytes);
    if (angegeben !== undefined && angegeben > grenze) throw zuGross(`'${name}' entpackt (laut ZIP-Verzeichnis)`, angegeben, grenze);
  }
  const roh = new Uint8Array(await unwrapIfcZipView(bytes));
  if (roh.byteLength > grenze) throw zuGross(`'${name}' entpackt`, roh.byteLength, grenze);
  if (!new TextDecoder('ascii').decode(roh.subarray(0, Math.min(roh.byteLength, 256))).includes('ISO-10303-21')) {
    throw new Error(`'${name}' is not a valid IFC/STEP file`);
  }
  const ab = roh.buffer.slice(roh.byteOffset, roh.byteOffset + roh.byteLength) as ArrayBuffer;
  const store = await new IfcParser().parseColumnar(ab);
  store.fileSize = roh.byteLength;
  const id = modelId ?? modellId(name);
  const backend = new HeadlessLikeBackend(store, name, id);
  return { id, name, bim: createBimContext({ backend }), store, backend, loadedAt: Date.now() };
}

/** Kontext für Werkzeugaufrufe im Browser: eigenes Registry, Scope read-only (die Prüfwerkzeuge lesen nur). */
export function browserKontext(registry = new InMemoryModelRegistry()): ToolContext {
  return { registry, scope: readOnlyScope(), progress: NOOP_PROGRESS, log: SILENT_LOGGER, signal: new AbortController().signal,
    config: { ...DEFAULT_CONFIG, readOnly: true }, session: {} };
}

/** Ein Werkzeug aufrufen wie der Server (tools/call): ToolExecutionError wird zur Fehlerantwort mit code. */
export async function rufeWerkzeug(tools: Tool[], name: string, args: Record<string, unknown>, ctx: ToolContext): Promise<CallToolResult> {
  const t = tools.find((x) => x.name === name);
  if (!t) throw new Error(`Unbekanntes Werkzeug: ${name}`);
  try {
    return await t.handler(args, ctx);
  } catch (e) {
    if (e instanceof ToolExecutionError) return e.toToolResult();
    return toolError({ code: ToolErrorCode.INTERNAL_ERROR, message: e instanceof Error ? e.message : String(e) });
  }
}
