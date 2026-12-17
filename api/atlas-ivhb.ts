/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import {
  createAtlasIvhbRelayHandler,
  loadAtlasIvhbRelayConfig,
} from '../server/sources/atlas-ivhb-relay.js';

// Node runtime on purpose: the upstream needs ~40 s per address and the Edge
// runtime must start responding within 25 s. `maxDuration` is set in
// vercel.json (`functions`).
const handler = createAtlasIvhbRelayHandler(loadAtlasIvhbRelayConfig(process.env), {
  fetchImpl: fetch,
});

export function POST(request: Request): Promise<Response> {
  return handler(request);
}

export function OPTIONS(request: Request): Promise<Response> {
  return handler(request);
}
