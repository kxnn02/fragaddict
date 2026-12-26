import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { LoginClient } from '@/components/auth/LoginClient';
import { sanitizeCallbackUrl } from '@/domain/auth';
import { formatCollectorHandle } from '@/domain/shelf';
import { getAuthProviderFlags } from '@/lib/auth';
import { getViewerContext } from '@/lib/session';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Sign in',
  description:
    'Sign in or create a FragAddict Collector account to claim your @handle and curate a personal Shelf.',
};

type LoginPageProps = {
  searchParams: Promise<{
    tab?: string | string[];
    next?: string | string[];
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

  if (viewer.session) {
    if (viewer.collector) {
      const ownShelf = `/${formatCollectorHandle(viewer.collector.handle)}`;
      const safeNext = sanitizeCallbackUrl(rawNext, ownShelf);
      redirect(safeNext === '/shelf' ? ownShelf : safeNext);
    }
    redirect('/onboarding');
  }

  const initialTab =
    rawTab?.toLowerCase() === 'register' || rawTab?.toLowerCase() === 'signup'
      ? 'register'
      : 'signin';
  const nextPath = sanitizeCallbackUrl(rawNext, '/shelf');
  const flags = getAuthProviderFlags();

  return (
    <LoginClient
      googleEnabled={flags.googleEnabled}
      facebookEnabled={flags.facebookEnabled}
      initialTab={initialTab}
      nextPath={nextPath}
    />
  );
}
