/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { Readable } from 'node:stream';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import { loadEnv, type Plugin } from 'vite';
import {
  createAtlasIvhbRelayHandler,
  loadAtlasIvhbRelayConfig,
} from '../../../server/sources/atlas-ivhb-relay';

/** The relay itself refuses more than 50 000 bytes; the same ceiling here, before the body is read in full. */
const MAX_BODY_BYTES = 50_000;

/**
 * Serve `/api/atlas-ivhb` in dev with the SAME handler production uses (same
 * reasoning as `dalux-relay.ts`: no second implementation that can drift).
 *
 * Configuration comes from `process.env` and from `.env`/`.env.local` files
 * (all keys, not only `VITE_*` — the key must never reach the client bundle,
 * so it is deliberately NOT prefixed `VITE_`):
 *
 *   ATLAS_IVHB_API_KEY=...        # optional; otherwise the UI sends its own
 *   ATLAS_IVHB_API_URL=...        # required: https URL of the bauvorschriften endpoint (no built-in default)
 */
export function atlasIvhbRelayRoute(): Plugin {
  return {
    name: 'ifc-lite-atlas-ivhb-relay',
    configureServer(server) {
      const env = { ...loadEnv(server.config.mode, server.config.envDir || server.config.root, ''), ...process.env };
      const handler = createAtlasIvhbRelayHandler(loadAtlasIvhbRelayConfig(env), {
        fetchImpl: (...args) => fetch(...args),
      });

      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? '').split('?')[0];
        if (path !== '/api/atlas-ivhb') return next();

        void (async () => {
          try {
            const chunks: Buffer[] = [];
            let size = 0;
            for await (const chunk of req) {
              const buf = chunk as Buffer;
              size += buf.length;
              if (size > MAX_BODY_BYTES) {
                res.statusCode = 413;
                res.end(JSON.stringify({ error: 'Request-Body zu gross.' }));
                return;
              }
              chunks.push(buf);
            }

            const headers = new Headers();
            for (const [k, v] of Object.entries(req.headers)) {
              if (typeof v === 'string') headers.set(k, v);
              else if (Array.isArray(v)) headers.set(k, v.join(', '));
            }
            const host = req.headers.host ?? 'localhost';
            const method = req.method ?? 'POST';
            const response = await handler(
              new Request(`http://${host}${req.url}`, {
                method,
                headers,
                body: method === 'GET' || method === 'HEAD' ? undefined : Buffer.concat(chunks),
              }),
            );
            res.statusCode = response.status;
            response.headers.forEach((value, key) => res.setHeader(key, value));
            if (response.body) Readable.fromWeb(response.body as WebReadableStream).pipe(res);
            else res.end();
          } catch (err) {
            res.statusCode = 502;
            res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));
          }
        })();
      });
    },
  };
}
