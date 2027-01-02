/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Mobile's single-panel bottom sheet, plus the visual-viewport inset hook it
 * needs to clear the iOS Safari URL bar overlay. Split out of `ViewerLayout`
 * (#5515) purely to stay under that file's module-size budget — mobile-only,
 * no dependency on the desktop side-by-side layout preset that grew it.
 */
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { useTranslation } from '@/i18n';
import { capturePointer } from '@/lib/pointer-capture';
import { useViewerStore } from '@/store';
import { mobileCommandPlacement } from '@/lib/layout/form-factor';

/**
 * Tracks the gap between the layout viewport (innerHeight) and the visual
 * viewport: how tall the iOS Safari URL bar overlay (or virtual keyboard) is.
 * Pinch zoom is not an overlay: zoomed in, the gap is just the page below the
 * zoomed view, and the mobile shell (which pads by this) must not shrink.
 */
export function useVisualViewportBottomInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      const gap = vv.scale > 1.01 ? 0 : window.innerHeight - vv.height - vv.offsetTop;
      setInset(Math.max(0, Math.round(gap)));
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, []);
  return inset;
}

/** Baurecht fork (David 02.01.2027): share of the area the sheet takes, kept while panels change. Opens in the middle. */
let anteil = 0.5;
const HOECHSTENS = 0.92;
/** Released below this share, the sheet closes. */
const SCHLIESST = 0.15;

/**
 * Mobile bottom sheet. Baurecht fork (David 02.01.2027: «der cut sollte in der mitte sein und verschiebbar»): it splits the area with the
 * model instead of covering it. The handle moves the split freely and it stays where it is released; dragged to the bottom it closes.
 * The model's part reads the sheet's height from `--blatt` on `[data-mobile-viewport]` (`MobileShell`).
 *
 * It sits at the bottom of the mobile viewport area, which already stops above
 * the iOS Safari URL bar overlay (`ViewerLayout`). Its content keeps clear of
 * the system insets (#9718) on the edges it shares with the screen: the sides,
 * except the one the landscape command rail covers, and the bottom, unless the
 * command bar sits under it and owns the home indicator's inset.
 */
export function MobileBottomSheet({
  title,
  onClose,
  children,
  pane,
}: {
  title: ReactNode;
  onClose?: () => void;
  children: ReactNode;
  /** Restyle the same mounted frame and scroll container when docked. */
  pane?: 'side-pane' | 'segment';
}) {
  const { t } = useTranslation();
  const placement = useViewerStore((s) => mobileCommandPlacement(s.formFactor));
  const sheetRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ startY: number; startHeight: number; active: boolean }>({
    startY: 0,
    startHeight: 0,
    active: false,
  });

  // The area the sheet lives in: the mobile viewport, which already stops above the command bar and the iOS URL bar overlay (#9718).
  const flaeche = useCallback(
    () => sheetRef.current?.parentElement?.clientHeight ?? window.visualViewport?.height ?? window.innerHeight,
    [],
  );
  const setzeHoehe = useCallback((h: number) => {
    const sheet = sheetRef.current;
    if (!sheet) return;
    sheet.style.height = `${h}px`;
    sheet.closest<HTMLElement>('[data-mobile-viewport]')?.style.setProperty('--blatt', `${h}px`);
  }, []);

  const onPointerDown = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const sheet = sheetRef.current;
    if (!sheet) return;
    dragRef.current = { startY: e.clientY, startHeight: sheet.getBoundingClientRect().height, active: true };
    capturePointer(e.currentTarget, e.pointerId);
  }, []);

  const onPointerMove = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const h = dragRef.current.startHeight - (e.clientY - dragRef.current.startY);
    setzeHoehe(Math.round(Math.max(0, Math.min(flaeche() * HOECHSTENS, h))));
  }, [flaeche, setzeHoehe]);

  const onPointerUp = useCallback(() => {
    const sheet = sheetRef.current;
    if (!dragRef.current.active || !sheet) return;
    dragRef.current.active = false;
    const neu = sheet.getBoundingClientRect().height / Math.max(1, flaeche());
    if (neu >= SCHLIESST) anteil = neu;
    else if (onClose) onClose();
    else setzeHoehe(Math.round(flaeche() * anteil));
  }, [flaeche, onClose, setzeHoehe]);

  // Every resize of the area (keyboard, URL bar, a fold) keeps the split at its share of the new size.
  useEffect(() => {
    const sheet = sheetRef.current;
    if (!sheet) return;
    if (pane) {
      sheet.style.height = '';
      dragRef.current.active = false;
      return;
    }
    const ansicht = sheet.closest<HTMLElement>('[data-mobile-viewport]');
    const apply = () => { if (!dragRef.current.active) setzeHoehe(Math.round(flaeche() * anteil)); };
    apply();
    ansicht?.setAttribute('data-blatt', '');
    const area = sheet.parentElement;
    const observer = area && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(apply) : null;
    if (area) observer?.observe(area);
    return () => {
      observer?.disconnect();
      ansicht?.removeAttribute('data-blatt');
      ansicht?.style.removeProperty('--blatt');
    };
  }, [flaeche, setzeHoehe, pane]);

  return (
    <div
      ref={sheetRef}
      data-mobile-sheet={pane ? undefined : ''}
      data-mobile-pane={pane}
      role={pane ? 'region' : undefined}
      aria-label={pane && typeof title === 'string' ? title : undefined}
      className={pane ? 'flex min-h-0 flex-1 flex-col bg-background' : 'pointer-events-auto absolute inset-x-0 bottom-0 flex flex-col bg-background border-t rounded-t-2xl shadow-2xl z-40 animate-in slide-in-from-bottom duration-300'}
      style={pane ? undefined : {
        paddingLeft: 'env(safe-area-inset-left)',
        paddingRight: placement === 'side-rail' ? undefined : 'env(safe-area-inset-right)',
        paddingBottom: placement === 'side-rail' ? 'env(safe-area-inset-bottom)' : undefined,
      }}
    >
      {/* Drag affordance — generously sized for touch */}
      <div
        className={pane ? 'hidden' : 'grid place-items-center pt-3 pb-2 cursor-grab active:cursor-grabbing touch-none select-none'}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        role="button"
        aria-label={t('shellChrome.layout.dragToResizeAriaLabel')}
      >
        <div className="w-10 h-1.5 rounded-full bg-muted-foreground/40" />
      </div>
      <MobilePanelHeader title={title} onClose={onClose} className={pane ? 'pt-2 border-b' : undefined} />
      <div data-mobile-panel-scroll className="flex-1 min-h-0 overflow-auto overscroll-contain border-t">
        {children}
      </div>
    </div>
  );
}

/**
 * A mobile panel's title row and close button, shared by the bottom sheet and
 * the docked pane (`MobilePanelHost`). Without `onClose` (the Panels list shown
 * inline in a fold's control segment) there is nothing to close.
 */
export function MobilePanelHeader({ title, onClose, className }: { title: ReactNode; onClose?: () => void; className?: string }) {
  const { t } = useTranslation();
  return (
    <div className={`flex items-center justify-between px-4 pb-2 shrink-0 ${className ?? ''}`}>
      <span className="font-semibold text-sm">{title}</span>
      {onClose && (
        <button
          className="p-2 -mr-2 hover:bg-muted rounded-full active:bg-muted/80 touch-manipulation"
          onClick={onClose}
          aria-label={t('common.close')}
          data-panel-close=""
        >
          <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      )}
    </div>
  );
}
