'use client';

import dynamic from 'next/dynamic';
import type { AdminQueueClientProps } from '@/components/admin/AdminQueueClient';

const AdminQueueClient = dynamic(
  () =>
    import('@/components/admin/AdminQueueClient').then(
      (mod) => mod.AdminQueueClient,
    ),
  {
    loading: () => (
      <section className="admin-shell" aria-busy="true">
        <div className="admin-loading-panel">Loading moderation queue…</div>
      </section>
    ),
  },
);

export function LazyAdminQueueClient(props: AdminQueueClientProps) {
  return <AdminQueueClient {...props} />;
}
