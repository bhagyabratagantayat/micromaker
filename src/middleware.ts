import { NextRequest, NextResponse } from 'next/server';

/**
 * Optional API bearer/header token enforcement when APP_ACCESS_TOKEN is configured,
 * plus X-Robots-Tag noindex protection on private editor workspaces and API endpoints.
 */
export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (pathname.startsWith('/editor/')) {
    const res = NextResponse.next();
    res.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
    return res;
  }

  const configuredToken = process.env.APP_ACCESS_TOKEN?.trim();
  if (configuredToken && pathname.startsWith('/api/') && pathname !== '/api/health') {
    const authHeader = req.headers.get('authorization') || '';
    const tokenHeader = req.headers.get('x-app-token') || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

    if (bearer !== configuredToken && tokenHeader !== configuredToken) {
      return NextResponse.json(
        { error: 'Unauthorized: invalid or missing API access token.' },
        {
          status: 401,
          headers: { 'X-Robots-Tag': 'noindex, nofollow, noarchive' },
        }
      );
    }
  }

  const res = NextResponse.next();
  if (pathname.startsWith('/api/')) {
    res.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
  }
  return res;
}

export const config = {
  matcher: ['/api/:path*', '/editor/:path*'],
};
