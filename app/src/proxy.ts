// Page gate: without a valid session every page redirects to /unlock (the anonymous PIN screen);
// with one, /unlock goes back to the app. API routes check the session themselves.
// Every page that renders gets a fresh CSP nonce (lib/server/csp.ts): Next reads it from the request's
// Content-Security-Policy header and the root layout from x-nonce.
import { NextResponse, type NextRequest } from 'next/server';
import { contentSecurityPolicy, createNonce } from './lib/server/csp.ts';
import { SESSION_COOKIE, verifySessionToken } from './lib/server/session.ts';

const APP_PATHS = new Set(['/', '/curriculum', '/vault', '/archive', '/coach']);

function render(req: NextRequest) {
  const nonce = createNonce();
  const policy = contentSecurityPolicy(nonce);
  const headers = new Headers(req.headers);
  headers.set('x-nonce', nonce);
  headers.set('Content-Security-Policy', policy);
  const res = NextResponse.next({ request: { headers } });
  res.headers.set('Content-Security-Policy', policy);
  return res;
}

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const authed = await verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value);
  if (pathname === '/unlock') {
    if (!authed) return render(req);
    const back = req.nextUrl.searchParams.get('next');
    // no-store like the signed-out redirect: a CDN that cached this one would bounce signed-out visitors.
    return NextResponse.redirect(new URL(back && APP_PATHS.has(back) ? back : '/', req.url), { headers: { 'Cache-Control': 'no-store' } });
  }
  if (authed) return render(req);
  const url = new URL('/unlock', req.url);
  if (APP_PATHS.has(pathname) && pathname !== '/') url.searchParams.set('next', pathname);
  return NextResponse.redirect(url, { headers: { 'Cache-Control': 'no-store' } });
}

export const config = {
  // Everything except the API, build assets and the public metadata files. The file names end in `$`, so a path
  // that only starts with one (/apple-iconX) is still gated and gets the CSP.
  matcher: ['/((?!api/|_next/static/|_next/image|icon\\.svg$|apple-icon$|robots\\.txt$|opengraph-image$|twitter-image$|favicon\\.ico$).*)'],
};
