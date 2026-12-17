/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { istHarmonisiert } from './ivhbHarmonisierung';

test('the new law applies only in municipalities with a harmonised BZO in force', () => {
  assert.equal(istHarmonisiert(294), true, 'Elgg: in Kraft seit 24.6.2023');
  assert.equal(istHarmonisiert(137), true, 'Oberrieden: in Kraft seit 26.1.2026');
  assert.equal(istHarmonisiert(137, new Date('2025-12-31')), false, 'Oberrieden before the Inkraftsetzung');
  assert.equal(istHarmonisiert(261), false, 'Stadt Zürich: not harmonised');
  assert.equal(istHarmonisiert(undefined), false);
});
