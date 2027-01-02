import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ShieldWarning } from '@phosphor-icons/react/dist/ssr';
import '@/styles/beli-auth-admin.css';
import { LazyAdminQueueClient } from '@/components/admin/LazyAdminQueueClient';
import { BRAND } from '@/config/brand';
import { getAdminQueueSnapshot, listAdminCollectors } from '@/db/queries/admin';
import { searchCatalogAutocomplete } from '@/db/queries/catalog';
import { listPublishedHouses } from '@/db/queries/submissions';
import { isAdminCollector } from '@/domain/admin';
import { buildOnboardingRedirectHref } from '@/domain/auth';
import { getViewerContext } from '@/lib/session';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: `Moderation Queue — ${BRAND.name}`,
  robots: { index: false, follow: false },
};

export default async function AdminModerationPage() {
  const { session, collector } = await getViewerContext();

  if (!session) {
    redirect(`/login?next=${encodeURIComponent('/admin')}`);
  }

  if (!collector) {
    redirect(buildOnboardingRedirectHref('/admin'));
  }

  if (!isAdminCollector(collector)) {
    return (
      <section className="admin-restricted" aria-labelledby="admin-restricted-heading">
        <div className="admin-restricted-card">
          <span className="admin-restricted-icon" aria-hidden="true">
            <ShieldWarning size={24} weight="light" />
          </span>
          <p className="admin-restricted-code">403 · Restricted</p>
          <h1 id="admin-restricted-heading" className="admin-restricted-title">
            Admin moderator access required
          </h1>
          <p className="admin-restricted-copy">
            The catalog moderation queue is limited to {BRAND.name} moderators. Your
            Collector account (@{collector.handle}) does not have admin permissions.
          </p>
          <div className="admin-restricted-actions">
            <Link href="/" className="admin-btn-primary">
              Back to Discover
            </Link>
            <Link href="/collection" className="admin-btn-secondary">
              View Your Collection
            </Link>
          </div>
        </div>
      </section>
    );
  }

  const [initialQueue, initialAdmins, publishedHouses, defaultCanonicalOptions] =
    await Promise.all([
      getAdminQueueSnapshot(),
      listAdminCollectors(),
      listPublishedHouses(),
      searchCatalogAutocomplete('', 8),
    ]);

  return (
    <LazyAdminQueueClient
      adminCollectorId={collector.id}
      adminHandle={collector.handle}
      initialQueue={initialQueue}
      initialAdmins={initialAdmins}
      publishedHouses={publishedHouses}
      defaultCanonicalOptions={defaultCanonicalOptions}
    />
  );
}
