import Link from 'next/link';
import { CollectorNavActions } from '@/components/shell/CollectorNavActions';
import { DesktopNavLinks, MobileNavLinks } from '@/components/shell/NavLinks';
import { AppToastProvider } from '@/components/ui/ToastProvider';
import { BRAND } from '@/config/brand';
import { getViewerContext } from '@/lib/session';

type AppShellProps = {
  children: React.ReactNode;
};

export async function AppShell({ children }: AppShellProps) {
  const { session, collector } = await getViewerContext();

  return (
    <AppToastProvider>
      <div className="app-frame">
        <a href="#app-main" className="skip-link">
          Skip to main content
        </a>
        <header className="site-header">
          <div className="header-inner">
            <Link href="/" className="brand-link" aria-label={`${BRAND.name} Discover home`}>
              <span className="brand-mark" aria-hidden="true" />
              <span className="brand-wordmark">{BRAND.name}</span>
              <span className="brand-tag">{BRAND.regionLabel}</span>
            </Link>

            <DesktopNavLinks />

            <CollectorNavActions
              signedIn={Boolean(session)}
              handle={collector?.handle ?? null}
              isAdmin={collector?.role === 'admin'}
            />
          </div>
        </header>

        <main className="app-main" id="app-main" tabIndex={-1}>
          {children}
        </main>

        <MobileNavLinks />
      </div>
    </AppToastProvider>
  );
}
