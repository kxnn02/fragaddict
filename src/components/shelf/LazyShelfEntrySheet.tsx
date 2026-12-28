'use client';

import dynamic from 'next/dynamic';
import { buildOnboardingRedirectHref } from '@/domain/auth';
import {
  buildLoginRedirectHref,
  type ViewerShelfAuthState,
} from '@/domain/shelf';

export const LazyShelfEntrySheet = dynamic(
  () =>
    import('@/components/shelf/ShelfEntrySheet').then((mod) => mod.ShelfEntrySheet),
  { ssr: false },
);

export function resolveViewerAuthRedirect(
  viewerAuth: ViewerShelfAuthState,
  returnPath: string,
): string | null {
  if (viewerAuth.kind === 'signed-out') {
    return buildLoginRedirectHref(returnPath);
  }
  if (viewerAuth.kind === 'needs-onboarding') {
    return buildOnboardingRedirectHref(returnPath);
  }
  return null;
}
