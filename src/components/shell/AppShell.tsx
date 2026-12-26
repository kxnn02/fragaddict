import Link from 'next/link';
import { DesktopNavLinks, MobileNavLinks } from '@/components/shell/NavLinks';
import { BRAND } from '@/config/brand';

type AppShellProps = {
  children: React.ReactNode;
};

export function AppShell({ children }: AppShellProps) {
  return (
    <div className="app-frame">
      <header className="site-header">
        <div className="header-inner">
          <Link href="/" className="brand-link" aria-label={`${BRAND.name} Discover home`}>
            <span className="brand-wordmark">{BRAND.name}</span>
            <span className="brand-tag">{BRAND.regionLabel}</span>
          </Link>

          <DesktopNavLinks />

          <Link href="/shelf" className="header-shelf-link">
            My Shelf
          </Link>
        </div>
      </header>

      <main className="app-main" id="app-main" tabIndex={-1}>
        {children}
      </main>

      <MobileNavLinks />
    </div>
  );
}
