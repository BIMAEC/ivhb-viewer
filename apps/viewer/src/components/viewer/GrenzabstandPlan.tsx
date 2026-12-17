/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Site plan of the Grenzabstand in the panel. The drawing itself is `planAlsSvg` (lib/geo/grenzabstandPlanSvg.ts), the same
 * one the export of the comparison writes with fixed colours; here it carries the theme classes of the app.
 */

import { useId, useMemo } from 'react';
import { planAlsSvg, type GrenzabstandPlanDaten } from '@/lib/geo/grenzabstandPlanSvg';

export { planAusschnitt, type GrenzabstandPlanDaten } from '@/lib/geo/grenzabstandPlanSvg';

export function GrenzabstandPlan({ daten }: { daten: GrenzabstandPlanDaten }) {
  // Several plans can stand in one page (Grenzabstand and Baulinien): the clip path needs an id of its own.
  const clipId = `grenzabstand-plan-clip-${useId().replace(/[^A-Za-z0-9_-]/g, '')}`;
  const svg = useMemo(() => planAlsSvg(daten, { darstellung: 'app', clipId }), [daten, clipId]);
  if (svg === '') return null;
  // The text is built by `planAlsSvg` from numbers and escaped labels; nothing of it comes from markup.
  return <div dangerouslySetInnerHTML={{ __html: svg }} />;
}
