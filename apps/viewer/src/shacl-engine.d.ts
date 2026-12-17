/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** Minimal types for `shacl-engine` 1.1.3 (the package ships none): only what `lib/rdf/shaclPruefen.ts` uses. */
declare module 'shacl-engine' {
  import type { DatasetCore, Term } from '@rdfjs/types';

  export interface EngineResult {
    focusNode?: { term?: Term };
    path?: Array<{ predicates?: Term[] }>;
    severity?: Term;
    shape?: { ptr?: { term?: Term } };
    constraintComponent?: Term;
    message?: Term[];
    value?: { term?: Term };
  }
  export interface EngineReport {
    conforms: boolean;
    results: EngineResult[];
  }
  export class Validator {
    constructor(shapes: DatasetCore, options: { factory: unknown; validations?: unknown; targetResolvers?: unknown; [key: string]: unknown });
    validate(data: { dataset: DatasetCore; terms?: Term[] }): Promise<EngineReport>;
  }
}

declare module 'shacl-engine/sparql.js' {
  export const validations: Map<unknown, unknown>;
  export const targetResolvers: Map<unknown, unknown>;
}
