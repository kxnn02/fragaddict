import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { OnboardingClient } from '@/components/auth/OnboardingClient';
import { getDiscoverCatalog } from '@/db/queries/catalog';
import { formatCollectorHandle } from '@/domain/shelf';
import { getViewerContext } from '@/lib/session';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Claim your @handle',
  description:
    'Reserve your unique @handle and choose starter Fragrances from the published catalog.',
  robots: { index: false, follow: false },
};

export default async function OnboardingPage() {
  const viewer = await getViewerContext();

  if (!viewer.session) {
    redirect('/login?next=/onboarding');
  }

  if (viewer.collector) {
    redirect(`/${formatCollectorHandle(viewer.collector.handle)}`);
  }

  // Cross-ticket contract #1: `getDiscoverCatalog()` filters with `publishedFragrancesWhere()`.
  const { items } = await getDiscoverCatalog();

  return (
    <OnboardingClient
      initialDisplayName={viewer.session.user.name}
      catalog={items}
    />
  );
}
