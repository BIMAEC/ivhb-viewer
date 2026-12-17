/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Minimal ambient declaration for `n3` — the package ships no `.d.ts` and
 * `@types/n3` isn't installed. Only the `Writer`/`Parser` surface actually
 * used by `lib/rdf/shaclSerialize.ts` (Turtle round-trip for the Soll-Graph
 * editor) is declared; both classes are RDF/JS-compliant (their quads and
 * terms satisfy `@rdfjs/types`), which is why `Quad` from that package can
 * be used here directly instead of `any`.
 */
declare module 'n3' {
  import type { Quad } from '@rdfjs/types';

  export class Parser {
    constructor(options?: { baseIRI?: string; format?: string });
    /** Synchronous form (no callback): parses `input` and returns all quads,
     *  throwing a `SyntaxError` with a line/column-annotated message on
     *  malformed Turtle. */
    parse(input: string): Quad[];
  }

  export class Writer {
    constructor(options?: { prefixes?: Record<string, string>; format?: string });
    addQuad(quad: Quad): void;
    addQuads(quads: readonly Quad[]): void;
    /** String mode (no output stream passed to the constructor): `result`
     *  carries the full serialized text, invoked synchronously. */
    end(callback: (error: Error | null, result: string) => void): void;
  }

  /** TS.V: der Prüfkern (workers/baurecht.worker.ts) bekommt DataFactory und Store als Werkzeug; er beschreibt sie selbst. */
  export const DataFactory: Record<string, (...args: never[]) => unknown>;
  export class Store {
    constructor(quads?: readonly Quad[]);
    readonly size: number;
    getQuads(s: unknown, p: unknown, o: unknown, g: unknown): Quad[];
  }
}
