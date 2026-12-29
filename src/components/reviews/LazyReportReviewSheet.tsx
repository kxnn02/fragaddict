'use client';

import dynamic from 'next/dynamic';

export const LazyReportReviewSheet = dynamic(
  () =>
    import('@/components/reviews/ReportReviewSheet').then(
      (mod) => mod.ReportReviewSheet,
    ),
  { ssr: false },
);
