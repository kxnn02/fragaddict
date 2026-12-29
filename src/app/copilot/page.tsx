import type { Metadata } from 'next';
import { CopilotClient } from '@/components/copilot/CopilotClient';
import { getCollectorCopilotQuota } from '@/db/queries/copilot';
import { getViewerShelfEntryBadges } from '@/db/queries/shelf';
import { buildQuotaSnapshot } from '@/domain/copilot';
import { toViewerShelfAuthState } from '@/domain/shelf';
import { getViewerContext } from '@/lib/session';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Copilot · Vibe & Dupe Finder',
  description:
    'Catalog-grounded AI Vibe & Dupe Finder backed by published Fragrances, 768-dim pgvector Hybrid RRF retrieval, and Philippine community Reviews.',
};

export default async function CopilotPage() {
  const viewer = await getViewerContext();
  const viewerAuth = toViewerShelfAuthState(viewer);

  const [initialQuota, initialShelfEntries] = viewer.collector
    ? await Promise.all([
        getCollectorCopilotQuota(viewer.collector.id),
        getViewerShelfEntryBadges(viewer.collector.id),
      ])
    : [buildQuotaSnapshot(0), []];

  return (
    <CopilotClient
      viewerAuth={viewerAuth}
      initialQuota={initialQuota}
      initialShelfEntries={initialShelfEntries}
    />
  );
}
