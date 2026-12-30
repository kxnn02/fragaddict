import { NextResponse } from 'next/server';
import { getRobotsHeaderValue } from '@/domain/env';

export function proxy() {
  const response = NextResponse.next();
  const robotsHeader = getRobotsHeaderValue();
  if (robotsHeader) {
    response.headers.set('X-Robots-Tag', robotsHeader);
  }
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
