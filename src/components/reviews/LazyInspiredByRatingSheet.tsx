'use client';

import dynamic from 'next/dynamic';

export const LazyInspiredByRatingSheet = dynamic(
  () =>
    import('@/components/reviews/InspiredByRatingSheet').then(
      (mod) => mod.InspiredByRatingSheet,
    ),
  { ssr: false },
);
