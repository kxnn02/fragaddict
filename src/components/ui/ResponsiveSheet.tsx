'use client';

import { useSyncExternalStore } from 'react';
import { Dialog } from '@base-ui/react/dialog';
import { Drawer, type DrawerRoot } from '@base-ui/react/drawer';
import { X } from '@phosphor-icons/react';

const MOBILE_MEDIA_QUERY = '(max-width: 767px)';

function subscribeToMobileQuery(callback: () => void): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }
  const mq = window.matchMedia(MOBILE_MEDIA_QUERY);
  mq.addEventListener('change', callback);
  return () => mq.removeEventListener('change', callback);
}

function getMobileSnapshot(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia(MOBILE_MEDIA_QUERY).matches;
}

function getServerSnapshot(): boolean {
  return false;
}

function useIsMobileSheet(): boolean {
  return useSyncExternalStore(
    subscribeToMobileQuery,
    getMobileSnapshot,
    getServerSnapshot,
  );
}

export type ResponsiveSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** Strictly domain subject metadata (e.g., House name per DESIGN.md Label) — never marketing kickers/eyebrows. */
  contextLabel?: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  snapPoints?: DrawerRoot.Props['snapPoints'];
  defaultSnapPoint?: DrawerRoot.Props['defaultSnapPoint'];
  maxWidth?: 'sm' | 'md';
};

/**
 * Owned responsive sheet primitive (ADR-0006):
 * - Below 768px: Base UI `Drawer` with `SwipeArea`, `snapPoints`, and
 *   `Drawer.VirtualKeyboardProvider` for keyboard-safe mobile forms.
 * - At 768px+: Base UI centered `Dialog`.
 */
export function ResponsiveSheet({
  open,
  onOpenChange,
  title,
  contextLabel,
  description,
  children,
  footer,
  snapPoints = [0.65, 1],
  defaultSnapPoint = 1,
  maxWidth = 'sm',
}: ResponsiveSheetProps) {
  const isMobile = useIsMobileSheet();
  const widthClass = maxWidth === 'md' ? 'is-md' : 'is-sm';

  if (isMobile) {
    return (
      <Drawer.Root
        open={open}
        onOpenChange={(nextOpen) => onOpenChange(nextOpen)}
        swipeDirection="down"
        snapPoints={snapPoints}
        defaultSnapPoint={defaultSnapPoint}
      >
        <Drawer.SwipeArea
          className="rsheet-swipe-area"
          aria-hidden="true"
        />
        <Drawer.VirtualKeyboardProvider>
          <Drawer.Portal>
            <Drawer.Backdrop className="rsheet-backdrop" />
            <Drawer.Viewport className="rsheet-drawer-viewport">
              <Drawer.Popup
                className={`rsheet-drawer-popup ${widthClass}`}
                data-responsive-sheet="drawer"
              >
                <div className="rsheet-drag-zone">
                  <div className="rsheet-handle" aria-hidden="true" />
                  <div className="rsheet-head">
                    <div className="rsheet-head-copy">
                      {contextLabel ? (
                        <p className="rsheet-context-label">{contextLabel}</p>
                      ) : null}
                      <Drawer.Title className="rsheet-title">{title}</Drawer.Title>
                      {description ? (
                        <Drawer.Description className="rsheet-description">
                          {description}
                        </Drawer.Description>
                      ) : null}
                    </div>
                    <Drawer.Close className="rsheet-close" aria-label="Close sheet">
                      <X size={18} weight="light" aria-hidden="true" />
                    </Drawer.Close>
                  </div>
                </div>

                <Drawer.Content className="rsheet-body">{children}</Drawer.Content>

                {footer ? <div className="rsheet-foot">{footer}</div> : null}
              </Drawer.Popup>
            </Drawer.Viewport>
          </Drawer.Portal>
        </Drawer.VirtualKeyboardProvider>
      </Drawer.Root>
    );
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(nextOpen) => onOpenChange(nextOpen)}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="rsheet-backdrop" />
        <Dialog.Viewport className="rsheet-dialog-viewport">
          <Dialog.Popup
            className={`rsheet-dialog-popup ${widthClass}`}
            data-responsive-sheet="dialog"
          >
            <div className="rsheet-head">
              <div className="rsheet-head-copy">
                {contextLabel ? (
                  <p className="rsheet-context-label">{contextLabel}</p>
                ) : null}
                <Dialog.Title className="rsheet-title">{title}</Dialog.Title>
                {description ? (
                  <Dialog.Description className="rsheet-description">
                    {description}
                  </Dialog.Description>
                ) : null}
              </div>
              <Dialog.Close className="rsheet-close" aria-label="Close dialog">
                <X size={18} weight="light" aria-hidden="true" />
              </Dialog.Close>
            </div>

            <div className="rsheet-body">{children}</div>

            {footer ? <div className="rsheet-foot">{footer}</div> : null}
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
