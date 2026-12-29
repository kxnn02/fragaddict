import { NextResponse } from 'next/server';
import { getAdminQueueSnapshot } from '@/db/queries/admin';
import { requireAdminCollector } from '@/lib/admin-api';
import { PRIVATE_SHELF_HEADERS } from '@/lib/shelf-api';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = await requireAdminCollector(request);
  if (!auth.ok) return auth.response;

  try {
    const snapshot = await getAdminQueueSnapshot();
    return NextResponse.json(snapshot, {
      status: 200,
      headers: PRIVATE_SHELF_HEADERS,
    });
  } catch (error) {
    console.error('[GET /api/admin/queue] Failed:', error);
    return NextResponse.json(
      { error: 'Unable to load the moderation queue right now.' },
      { status: 500, headers: PRIVATE_SHELF_HEADERS },
    );
  }
}
