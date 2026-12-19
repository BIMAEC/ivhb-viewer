/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** David 17.12.: das Logo mit dem Namen in der Kopfzeile; darunter die Herkunft, die der MPL-Fork schuldet. */
export function BaurechtName({ className }: { className?: string }) {
  return (
    <span className={`inline-flex select-none flex-col gap-0.5 leading-none text-foreground ${className ?? ''}`}>
      {/* David 19.12.: «oben links nur das logo bitte»; der Text «IVHB - CHECK: Vorprüfung mit IFC» steht nur im Tab-Titel */}
      <a href="/" className="self-start hover:opacity-70" title="Zur Startseite (ein geladenes Modell wird geschlossen)" data-testid="brand-startseite">
        <img src="/ivhb-check-logo.svg" alt="IVHB - CHECK" className="h-5 w-auto dark:bg-white" draggable={false} />
      </a>
      <span className="text-[9px] text-muted-foreground">
        basiert auf{' '}
        <a href="https://github.com/LTplus-AG/ifc-lite" target="_blank" rel="noopener noreferrer" className="underline">ifc-lite</a>
        {' · '}
        <a href="https://ifclite.dev" target="_blank" rel="noopener noreferrer" className="underline">ifclite.dev</a>
      </span>
    </span>
  );
}
