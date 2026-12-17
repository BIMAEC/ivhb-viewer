/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Extension point of "Site context": further layers that a host adds as
 * checkboxes under the built-in categories and loads with the same "Load site
 * context" click. The section only lists them, passes the request (anchor,
 * centre, radius, the built-in categories chosen) and shows a status line each
 * extension sets; fetching and drawing are the extension's own.
 */

import { create } from 'zustand';
import type { SiteContextLayerKind } from '@ifc-lite/site-context';

export interface SiteContextExtensionRequest {
  anchorModelId: string;
  /** Centre of the request, LV95 (EPSG:2056), metres. */
  centre: { x: number; y: number };
  radius: number;
  /** The built-in categories loaded in the same click. */
  categories: readonly SiteContextLayerKind[];
}

export interface SiteContextExtension {
  id: string;
  label: string;
  /** Checked when the section first shows. */
  defaultOn?: boolean;
  load: (request: SiteContextExtensionRequest) => Promise<void>;
}

const registry: SiteContextExtension[] = [];

/** Register once at start-up; a second registration with the same id is ignored. */
export function registerSiteContextExtension(extension: SiteContextExtension): void {
  if (!registry.some((e) => e.id === extension.id)) registry.push(extension);
}

export const siteContextExtensions = (): readonly SiteContextExtension[] => registry;

/** One status line per extension (loading, counts, why something is missing). */
export const useSiteContextExtensionStatus = create<Record<string, string | undefined>>(() => ({}));
export function setSiteContextExtensionStatus(id: string, text: string | undefined): void {
  useSiteContextExtensionStatus.setState({ [id]: text });
}
