'use client';

import dynamic from 'next/dynamic';

export const LazyPostRecRequestSheet = dynamic(
  () =>
    import('@/components/recs/PostRecRequestSheet').then(
      (mod) => mod.PostRecRequestSheet,
    ),
  { ssr: false },
);
