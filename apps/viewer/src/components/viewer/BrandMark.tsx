/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { cn } from '@/lib/utils';

/** The panes and the roof of `@ifc-lite/brand/mark/mark.svg` (pinned by `BrandMark.test.tsx`). */
const PANES = 'M54.36 12.64L39.26 21.36L39.26 43.33L54.36 34.61ZM73.99 51.18L58.90 59.90L58.90 88.67L73.99 79.95ZM34.73 37.58L19.63 46.30L19.63 68.26L34.73 59.55ZM54.36 76.12L39.26 84.83L39.26 100.00L54.36 91.28ZM19.63 12.64L34.73 21.36L34.73 29.73L19.63 21.01ZM0.00 37.58L15.10 46.30L15.10 88.67L0.00 79.95ZM39.26 51.18L54.36 59.90L54.36 68.26L39.26 59.55ZM19.63 76.12L34.73 84.83L34.73 100.00L19.63 91.28ZM56.63 38.54L71.73 47.25L56.63 55.97L41.53 47.25ZM17.36 24.94L32.46 33.65L17.36 42.37L2.27 33.65ZM37.00 63.47L52.09 72.19L37.00 80.91L21.90 72.19Z';
const ROOF = 'M37.00 0.00L52.09 8.72L37.00 17.43L21.90 8.72Z';
/** The product name: one spelling in every locale (brand rule), so not a catalogue string. */
const NAME = 'IFClite';

/**
 * The IFClite mark: ink panes and the red roof, the view's one red. Inline
 * so both follow the theme (an `<img>` cannot take CSS colours). Decorative:
 * the name beside it, or the control it sits in, carries the meaning.
 */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 73.99 100" aria-hidden="true" focusable="false" className={cn('shrink-0', className)}>
      <path fill="currentColor" d={PANES} />
      <path fill="currentColor" className="text-brand-red" d={ROOF} data-mark-roof="" />
    </svg>
  );
}

/**
 * Baurecht fork (UI.3, David 12.12.2026): the header carries the fork's own name, the Scale icon plus «Baurechtsprüfung», black and
 * white, and the attribution the MPL-2.0 fork owes (basiert auf ifc-lite, with the links to the repository and the website).
 */
export function BrandWordmark({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 leading-none text-foreground', className)}>
      {/* UI.4 (David 15.12.): Logo BaurechtZHCheck; Liane 15.12.: ein Klick führt zur Startseite (neues Laden ohne Modell) */}
      <span className="flex select-none flex-col gap-0.5">
        <a href="/" className="self-start hover:opacity-70" title="Zur Startseite (ein geladenes Modell wird geschlossen)" data-testid="brand-startseite">
          <img src="/logo/baurechtzhcheck.svg" alt="BaurechtZHCheck – zur Startseite" className="h-7 w-auto" draggable={false} />
        </a>        <span className="text-[9px] text-muted-foreground">
          basiert auf{' '}
          <a href="https://github.com/LTplus-AG/ifc-lite" target="_blank" rel="noopener noreferrer" className="underline">ifc-lite</a>
          {' · '}
          <a href="https://ifclite.dev" target="_blank" rel="noopener noreferrer" className="underline">ifclite.dev</a>
        </span>
      </span>
    </span>
  );
}
