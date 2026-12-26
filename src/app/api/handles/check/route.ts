import { NextResponse, type NextRequest } from 'next/server';
import { eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { collectors } from '@/db/schema';
import { validateCollectorHandle } from '@/domain/auth';
import { formatCollectorHandle } from '@/domain/shelf';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get('handle') ?? '';
  const validation = validateCollectorHandle(raw);

  if (!validation.ok) {
    return NextResponse.json(
      {
        available: false,
        normalized: validation.normalized,
        code: validation.code,
        message: validation.message,
      },
      {
        headers: {
          'Cache-Control': 'no-store',
        },
      },
    );
  }

  const db = getDb();
  const [existing] = await db
    .select({ id: collectors.id })
    .from(collectors)
    .where(eq(collectors.handle, validation.normalized))
    .limit(1);

  if (existing) {
    return NextResponse.json(
      {
        available: false,
        normalized: validation.normalized,
        code: 'taken',
        message: `${formatCollectorHandle(validation.normalized)} is already claimed. Try another handle.`,
      },
      {
        headers: {
          'Cache-Control': 'no-store',
        },
      },
    );
  }

  return NextResponse.json(
    {
      available: true,
      normalized: validation.normalized,
      code: 'available',
      message: `${formatCollectorHandle(validation.normalized)} is available.`,
    },
    {
      headers: {
        'Cache-Control': 'no-store',
      },
    },
  );
}
