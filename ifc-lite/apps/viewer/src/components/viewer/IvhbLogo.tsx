/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** Baurecht fork (David 02.01.2027): the logo, with white letters on the dark theme. Only the one that fits the theme is displayed. */
export function IvhbLogo({ alt, className }: { alt: string; className: string }) {
  return (
    <>
      <img src="/ivhb-check-logo.svg" alt={alt} className={`${className} dark:hidden`} draggable={false} />
      <img src="/ivhb-check-logo-dunkel.svg" alt={alt} className={`${className} hidden dark:block`} draggable={false} />
    </>
  );
}
