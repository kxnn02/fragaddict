'use client';

import { Toast } from '@base-ui/react/toast';
import { X } from '@phosphor-icons/react';

function AppToastViewport() {
  const { toasts } = Toast.useToastManager();

  return (
    <Toast.Portal>
      <Toast.Viewport className="shelf-toast-viewport" aria-label="Notifications">
        {toasts.map((toast) => (
          <Toast.Root key={toast.id} toast={toast} className="shelf-toast-root">
            <Toast.Content className="shelf-toast-content">
              <div className="shelf-toast-text">
                {toast.title ? (
                  <Toast.Title className="shelf-toast-title">{toast.title}</Toast.Title>
                ) : null}
                {toast.description ? (
                  <Toast.Description className="shelf-toast-description">
                    {toast.description}
                  </Toast.Description>
                ) : null}
              </div>
              <Toast.Close className="shelf-toast-close" aria-label="Dismiss notification">
                <X size={14} weight="light" aria-hidden="true" />
              </Toast.Close>
            </Toast.Content>
          </Toast.Root>
        ))}
      </Toast.Viewport>
    </Toast.Portal>
  );
}

type AppToastProviderProps = {
  children: React.ReactNode;
};

export function AppToastProvider({ children }: AppToastProviderProps) {
  return (
    <Toast.Provider timeout={3200} limit={3}>
      {children}
      <AppToastViewport />
    </Toast.Provider>
  );
}
