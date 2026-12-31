import type { Metadata } from 'next';
import {
  CopilotClient,
  type CopilotActiveTab,
} from '@/components/copilot/CopilotClient';
import {
  getCollectorCopilotQuota,
  getCollectorOwnedShelfForCopilot,
} from '@/db/queries/copilot';
import { getViewerShelfEntryBadges } from '@/db/queries/shelf';
import {
  buildQuotaSnapshot,
  parseCopilotDraftFromSearchParams,
} from '@/domain/copilot';
import {
  computeOwnedShelfBreakdown,
  toViewerShelfAuthState,
} from '@/domain/shelf';
import { getViewerContext } from '@/lib/session';
import '@/styles/beli-recs-copilot.css';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Copilot · Vibe & Dupe Finder, Shelf Audit & What to Wear Today',
  description:
    'Catalog-grounded AI Copilot for FragCom PH: Vibe & Dupe Finder, shelfHash-cached Shelf Audit, and Owned-Shelf What to Wear Today.',
};

type CopilotPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function parseInitialTab(
  raw: string | string[] | undefined,
): CopilotActiveTab {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (val === 'shelf-audit' || val === 'what-to-wear') {
    return val;
  }
  return 'vibe-dupe';
}

export default async function CopilotPage({ searchParams }: CopilotPageProps) {
  const rawParams = await searchParams;
  const initialTab = parseInitialTab(rawParams.tool);
  const initialDraft = parseCopilotDraftFromSearchParams(rawParams);

  const viewer = await getViewerContext();
  const viewerAuth = toViewerShelfAuthState(viewer);

  const [initialQuota, initialShelfEntries, ownedEntries] = viewer.collector
    ? await Promise.all([
        getCollectorCopilotQuota(viewer.collector.id),
        getViewerShelfEntryBadges(viewer.collector.id),
        getCollectorOwnedShelfForCopilot(viewer.collector.id),
      ])
    : [buildQuotaSnapshot(0), [], []];

  const initialOwnedBreakdown = computeOwnedShelfBreakdown(ownedEntries);

  return (
    <CopilotClient
      viewerAuth={viewerAuth}
      initialQuota={initialQuota}
      initialShelfEntries={initialShelfEntries}
      initialOwnedBreakdown={initialOwnedBreakdown}
      initialTab={initialTab}
      initialDraft={initialDraft}
    />
  );
}
