import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import '@/styles/beli-auth-admin.css';
import { OnboardingClient } from '@/components/auth/OnboardingClient';
import { getDiscoverCatalog } from '@/db/queries/catalog';
import {
  buildOnboardingRedirectHref,
  resolveOnboardingRedirectTarget,
  sanitizeCallbackUrl,
} from '@/domain/auth';
import { getViewerContext } from '@/lib/session';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Claim your @handle',
  description:
    'Reserve your unique @handle and choose starter Fragrances from the published catalog.',
  robots: { index: false, follow: false },
};

type OnboardingPageProps = {
  searchParams: Promise<{
    next?: string | string[];
  }>;
};

export default async function OnboardingPage({ searchParams }: OnboardingPageProps) {
  const [params, viewer] = await Promise.all([searchParams, getViewerContext()]);
  const rawNext = Array.isArray(params.next) ? params.next[0] : params.next;
  const onboardingPath = buildOnboardingRedirectHref(rawNext);
  const nextPath = sanitizeCallbackUrl(rawNext, '/collection');

  if (!viewer.session) {
    redirect(`/login?next=${encodeURIComponent(onboardingPath)}`);
  }

  if (viewer.collector) {
    redirect(resolveOnboardingRedirectTarget(viewer.collector.handle, rawNext));
  }

  // Cross-ticket contract #1: `getDiscoverCatalog()` filters with `publishedFragrancesWhere()`.
  const { items } = await getDiscoverCatalog();

  return (
    <OnboardingClient
      initialDisplayName={viewer.session.user.name}
      catalog={items}
      nextPath={nextPath}
    />
  );
}
