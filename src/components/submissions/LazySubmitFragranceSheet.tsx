'use client';

import dynamic from 'next/dynamic';

export const LazySubmitFragranceSheet = dynamic(
  () =>
    import('@/components/submissions/SubmitFragranceSheet').then(
      (mod) => mod.SubmitFragranceSheet,
    ),
  { ssr: false },
);
