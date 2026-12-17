/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** Baurecht fork (UPD.2): ribbon buttons with the fork's fixed German labels on LTplus's RibbonContent* primitives (no catalogue keys). */
import type { ComponentProps } from 'react';
import { RibbonContentLargeButton, RibbonContentSmallButton } from './primitives';

type Knopf = Omit<ComponentProps<typeof RibbonContentLargeButton>, 'contentLabel' | 'contentSource' | 'contentId'> & { label: string };

export function RibbonLargeButton({ label, ...rest }: Knopf) {
  return <RibbonContentLargeButton {...rest} data-ribbon-extension={`baurecht:${label}`} contentLabel={label} contentSource="extension" contentId={`baurecht:${label}`} />;
}

export function RibbonSmallButton({ label, ...rest }: Knopf) {
  return <RibbonContentSmallButton {...rest} data-ribbon-extension={`baurecht:${label}`} contentLabel={label} contentSource="extension" contentId={`baurecht:${label}`} />;
}
