'use client';

import dynamic from 'next/dynamic';

export const LazyReportRecReplySheet = dynamic(
  () =>
    import('@/components/recs/ReportRecReplySheet').then(
      (mod) => mod.ReportRecReplySheet,
    ),
  { ssr: false },
);
