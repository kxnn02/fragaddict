import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import '@/styles/beli-auth-admin.css';
import { LoginClient } from '@/components/auth/LoginClient';
import { BRAND } from '@/config/brand';
import {
  buildOnboardingRedirectHref,
  mapAuthErrorMessage,
  sanitizeCallbackUrl,
} from '@/domain/auth';
import { formatCollectorHandle } from '@/domain/shelf';
import { getAuthProviderFlags } from '@/lib/auth';
import { getViewerContext } from '@/lib/session';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Sign in',
  description: `Sign in or create your ${BRAND.name} collector profile to claim your @handle and curate your collection.`,
};

type LoginPageProps = {
  searchParams: Promise<{
    tab?: string | string[];
    next?: string | string[];
    error?: string | string[];
  }>;
};

function firstParam(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const [params, viewer] = await Promise.all([searchParams, getViewerContext()]);
  const rawNext = firstParam(params.next);
  const rawTab = firstParam(params.tab);
  const rawError = firstParam(params.error);

  if (viewer.session) {
    if (viewer.collector) {
      const ownShelf = `/${formatCollectorHandle(viewer.collector.handle)}`;
      const safeNext = sanitizeCallbackUrl(rawNext, ownShelf);
      const safePathname = safeNext.split('?')[0].split('#')[0];
      redirect(
        safePathname === '/collection' || safePathname === '/shelf'
          ? ownShelf
          : safeNext,
      );
    }
    redirect(buildOnboardingRedirectHref(rawNext));
  }

  const initialTab =
    rawTab?.toLowerCase() === 'register' || rawTab?.toLowerCase() === 'signup'
      ? 'register'
      : 'signin';
  const nextPath = sanitizeCallbackUrl(rawNext, '/collection');
  const initialError = mapAuthErrorMessage(rawError);
  const flags = getAuthProviderFlags();

  return (
    <LoginClient
      googleEnabled={flags.googleEnabled}
      facebookEnabled={flags.facebookEnabled}
      initialTab={initialTab}
      nextPath={nextPath}
      initialError={initialError}
    />
  );
}
