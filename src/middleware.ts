import { NextRequest, NextResponse } from 'next/server';

/**
 * Optional API bearer/header token enforcement when APP_ACCESS_TOKEN is configured.
 * Leaves /api/health open for container health probes.
 */
export function middleware(req: NextRequest) {
  const configuredToken = process.env.APP_ACCESS_TOKEN?.trim();
  if (!configuredToken) {
    return NextResponse.next();
  }

  const { pathname } = req.nextUrl;
  if (!pathname.startsWith('/api/') || pathname === '/api/health') {
    return NextResponse.next();
  }

  const authHeader = req.headers.get('authorization') || '';
  const tokenHeader = req.headers.get('x-app-token') || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  if (bearer === configuredToken || tokenHeader === configuredToken) {
    return NextResponse.next();
  }

  return NextResponse.json(
    { error: 'Unauthorized: invalid or missing API access token.' },
    { status: 401 }
  );
}

export const config = {
  matcher: ['/api/:path*'],
};
