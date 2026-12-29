'use client';

import dynamic from 'next/dynamic';

export const LazyReviewSheet = dynamic(
  () => import('@/components/reviews/ReviewSheet').then((mod) => mod.ReviewSheet),
  { ssr: false },
);
