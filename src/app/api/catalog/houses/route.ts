import { NextResponse } from 'next/server';
import { listPublishedHouses } from '@/db/queries/submissions';

export const dynamic = 'force-dynamic';

export async function GET() {
  const houses = await listPublishedHouses();
  return NextResponse.json(
    { houses },
    {
      headers: {
        'Cache-Control': 'no-store',
      },
    },
  );
}
