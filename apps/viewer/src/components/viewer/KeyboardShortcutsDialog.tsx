/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { isSurfaceCommandAvailable } from './surface-command-features';
import { useRef } from 'react';
import { X, Info, Keyboard, GraduationCap } from 'lucide-react';
import { IconButton } from '@/components/ui/icon-button';
import { Dialog, DialogBody, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { useTranslation, type TranslationKey } from '@/i18n';
import type { InfoDialogTab } from './useKeyboardShortcutsDialog';
import { BaurechtAbout, BaurechtLernen, BaurechtMcpKnopf } from './BaurechtInfo';
import { ShortcutsTab } from './ShortcutsTab';

// Re-exported for `ViewportWelcomeCard.privacy.test.tsx` (#5119): the start
// screen renders the same banner and asserts it's the same component, not a
// second copy of the key.
export { PrivacyBanner } from './KeyboardShortcutsDialogTabs';

export type { InfoDialogTab } from './useKeyboardShortcutsDialog';
export { useKeyboardShortcutsDialog } from './useKeyboardShortcutsDialog';

const TABS: ReadonlyArray<{ value: InfoDialogTab; Icon: typeof Info; label: TranslationKey }> = [
  { value: 'about', Icon: Info, label: 'keyboardShortcuts.tabs.about' },
  { value: 'shortcuts', Icon: Keyboard, label: 'keyboardShortcuts.tabs.shortcuts' },
  { value: 'learn', Icon: GraduationCap, label: 'keyboardShortcuts.tabs.learn' },
];
/** Tabs share the strip's width on a desktop and keep their label width
 *  when it is too narrow (the strip then scrolls); 44 px tall on a phone. */
const TAB_TRIGGER_CLASS = 'flex-auto shrink-0 gap-1.5 max-sm:min-h-11';
/** The scroll body: as tall as the content up to 24rem on a desktop, and
 *  whatever the capped dialog leaves on a phone. */
const TAB_BODY_CLASS = 'mt-0 p-4 sm:max-h-96';

interface InfoDialogProps {
  open: boolean;
  onClose: () => void;
  /** Tab shown when the dialog opens (deep link, e.g. the Learn hub). */
  initialTab?: InfoDialogTab;
}

/**
 * The shell moved onto `ui/dialog.tsx` (Radix) for #5817: it previously had
 * no `role="dialog"`, no focus trap, and no focus return to the opener on
 * close — all of which `DialogContent` supplies. The tab bodies are
 * unchanged (`KeyboardShortcutsDialogTabs.tsx`), and so is the header/footer
 * markup; only the outer `fixed inset-0` div and the manual `window`
 * `keydown` Escape listener are gone, both superseded by Radix.
 */
export function KeyboardShortcutsDialog({ open, onClose, initialTab }: InfoDialogProps) {
  const { t } = useTranslation();
  const opener = useRef<HTMLElement | null>(null);
  const initialFocus = useRef<HTMLButtonElement>(null);
  const learn = isSurfaceCommandAvailable({ id: 'learn:hub' });
  const tabs = TABS.filter(({ value }) => value !== 'learn' || learn);
  // A deep link to a tab that is not offered opens on About.
  const firstTab = tabs.find(({ value }) => value === initialTab)?.value ?? 'about';

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      {/* `bg-card` (not `DialogContent`'s default `bg-background`) preserves
          the panel's pre-existing surface token exactly — the two diverge in
          the brand tokens (`--ifl-card` vs `--ifl-paper`), and the contrast suite
          (`panel-secondary-text.test.ts`'s `KEYBOARD_SHORTCUTS_DIALOG_SURFACE`)
          is pinned to it. */}
      {/* No `DialogDescription`: the tabbed content itself is the body, not
          a single describable summary, and this dialog isn't a confirm/alert
          prompt that needs one. `aria-describedby={undefined}` opts out
          explicitly (CodeRabbit, #5817 review) rather than leaving it
          unset, which some Radix versions read as "forgot to wire one up"
          and warn about in dev. */}
      <DialogContent scrollBody hideCloseButton aria-describedby={undefined} className="gap-0 p-0 bg-card"
        onOpenAutoFocus={(event) => {
          opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          if (initialFocus.current) {
            event.preventDefault();
            initialFocus.current.focus();
          }
        }}
        onCloseAutoFocus={(event) => {
          if (opener.current?.isConnected) {
            event.preventDefault();
            opener.current.focus();
          }
          opener.current = null;
        }}>
        {/* Header — the MCP CTA lives here, in line with the title, so
            it's a discoverable "what else can this do?" affordance
            without crowding the modeling toolbar. On a narrow screen its
            label truncates so the close button stays on the panel. */}
        <div className="flex shrink-0 items-center justify-between gap-2 p-4 border-b">
          <DialogTitle className="text-lg font-semibold shrink-0">{t('keyboardShortcuts.header.title')}</DialogTitle>
          <div className="flex items-center gap-1 min-w-0">
            <BaurechtMcpKnopf />
            <IconButton label={t('common.close')} variant="ghost" size="icon-sm" className="shrink-0" onClick={onClose}>
              <X className="h-4 w-4" />
            </IconButton>
          </div>
        </div>

        {/* Tabbed Content */}
        {/* The dialog unmounts when closed, so defaultValue re-applies on
            every open - enough for deep-linking without controlled tabs. */}
        <Tabs defaultValue={firstTab} className="flex min-h-0 flex-1 flex-col">
          <div className="shrink-0 px-4 pt-4">
            {/* Wider than a phone: the strip scrolls sideways, and the
                selected tab stays in view. */}
            <TabsList scrollable className="w-full justify-start max-sm:h-auto">
              {tabs.map(({ value, Icon, label }) => (
                <TabsTrigger ref={value === firstTab ? initialFocus : undefined} key={value} value={value} className={TAB_TRIGGER_CLASS}>
                  <Icon className="h-3.5 w-3.5" />
                  {t(label)}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>

          {/* One scroller for every tab, between a header and footer that
              stay put. Each wraps exactly one child — single-line, so a
              fifth tab (Preferences, #5509) didn't need a module-size
              budget raise. */}
          <DialogBody asChild><TabsContent value="about" className={TAB_BODY_CLASS}><BaurechtAbout /></TabsContent></DialogBody>
          <DialogBody asChild><TabsContent value="shortcuts" className={TAB_BODY_CLASS}><ShortcutsTab /></TabsContent></DialogBody>
          {learn && <DialogBody asChild><TabsContent value="learn" className={TAB_BODY_CLASS}><BaurechtLernen onClose={onClose} /></TabsContent></DialogBody>}
        </Tabs>

        {/* Footer */}
        <div className="shrink-0 border-t px-4 py-1.5 text-center sm:py-2">
          <span className="text-xs text-muted-foreground">
            {t('keyboardShortcuts.footer.pressPrefix')}{' '}
            <kbd className="px-1 py-0.5 bg-muted rounded border font-mono text-xs">
              ?
            </kbd>{' '}
            {t('keyboardShortcuts.footer.toggleSuffix')}
          </span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
