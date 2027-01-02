'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Books,
  ChatsTeardrop,
  Compass,
  MagnifyingGlass,
  Sparkle,
} from '@phosphor-icons/react';

type NavItem = {
  href: string;
  label: string;
  icon: 'discover' | 'catalog' | 'recs' | 'copilot' | 'shelf';
};

const NAV_ITEMS: readonly NavItem[] = [
  { href: '/', label: 'Discover', icon: 'discover' },
  { href: '/catalog', label: 'Catalog', icon: 'catalog' },
  { href: '/ask', label: 'Ask', icon: 'recs' },
  { href: '/guide', label: 'Guide', icon: 'copilot' },
  { href: '/collection', label: 'Collection', icon: 'shelf' },
];

function isRouteActive(pathname: string, href: string): boolean {
  if (href === '/') {
    return pathname === '/';
  }
  if (href === '/catalog') {
    return (
      pathname === '/catalog' ||
      pathname.startsWith('/catalog/') ||
      pathname.startsWith('/fragrances') ||
      pathname.startsWith('/houses')
    );
  }
  if (href === '/collection') {
    return (
      pathname === '/collection' ||
      pathname.startsWith('/collection/') ||
      pathname === '/onboarding' ||
      pathname.startsWith('/onboarding/') ||
      pathname.startsWith('/@') ||
      pathname.startsWith('/collectors')
    );
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

function NavIcon({ icon, active }: { icon: NavItem['icon']; active: boolean }) {
  const weight = active ? 'fill' : 'light';
  const size = 20;

  switch (icon) {
    case 'discover':
      return <Compass size={size} weight={weight} aria-hidden="true" />;
    case 'catalog':
      return <MagnifyingGlass size={size} weight={weight} aria-hidden="true" />;
    case 'recs':
      return <ChatsTeardrop size={size} weight={weight} aria-hidden="true" />;
    case 'copilot':
      return <Sparkle size={size} weight={weight} aria-hidden="true" />;
    case 'shelf':
      return <Books size={size} weight={weight} aria-hidden="true" />;
  }
}

export function DesktopNavLinks() {
  const pathname = usePathname();

  return (
    <nav className="desktop-nav" aria-label="Primary navigation">
      {NAV_ITEMS.map((item) => {
        const active = isRouteActive(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            className="dnav-link"
            aria-current={active ? 'page' : undefined}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function MobileNavLinks() {
  const pathname = usePathname();

  return (
    <nav className="mobile-nav" aria-label="Mobile navigation">
      {NAV_ITEMS.map((item) => {
        const active = isRouteActive(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            className="mnav-link"
            aria-current={active ? 'page' : undefined}
          >
            <span className="mnav-icon-wrap" aria-hidden="true">
              <NavIcon icon={item.icon} active={active} />
            </span>
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
