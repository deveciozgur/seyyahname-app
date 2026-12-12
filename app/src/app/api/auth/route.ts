// Lock screen session.
//   GET    → AuthStatus (ai, model and version only with a session)
//   POST   {pin} → sets the session cookie (JWT, HS256) and the trusted-device cookie (lib/server/session.ts)
//   DELETE → clears the session cookie; the device stays trusted (it grants no access on its own)
//   DELETE ?all=1 (signed in) → signs out every browser and device, then signs this browser back in
import { createHash, timingSafeEqual } from 'node:crypto';
import type { NextRequest } from 'next/server';
import type { AuthStatus, VerifyRequest, VerifyResponse } from '../../../lib/api-contract.ts';
import { APP_VERSION, env } from '../../../lib/server/env.ts';
import { HttpError, assertAuthenticated, assertConfigured, assertSameApp, handle, isAuthenticated, isSecure, json, readJson } from '../../../lib/server/http.ts';
import { log } from '../../../lib/server/log.ts';
import { clientIp, lockedMessage, pinLimiter, proxyTrace } from '../../../lib/server/rate-limit.ts';
import { DEVICE_COOKIE, DEVICE_COOKIE_PATH, SESSION_COOKIE, cookieOptions, createDeviceToken, createSessionToken, revokeAllTokens, verifyDeviceToken } from '../../../lib/server/session.ts';

export const dynamic = 'force-dynamic';

/** Constant-time comparison (hashing first makes the lengths equal). */
const samePin = (a: string, b: string) => timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());

export function GET(req: NextRequest) {
  return handle(async () => {
    assertConfigured();
    // Signed-out visitors learn only that they are signed out: the model and version are for the app.
    if (!(await isAuthenticated(req))) return json<AuthStatus>({ authenticated: false, ai: false, model: '', version: '' });
    return json<AuthStatus>({ authenticated: true, ai: Boolean(env.geminiKey), model: env.geminiModel, version: APP_VERSION });
  });
}

export function POST(req: NextRequest) {
  return handle(async () => {
    assertConfigured();
    assertSameApp(req);
    // A browser that signed in before skips the global brake and has its own per-address bucket, so wrong
    // PINs from strangers (who share 'local' without TRUST_PROXY) cannot lock it out.
    const trusted = await verifyDeviceToken(req.cookies.get(DEVICE_COOKIE)?.value);
    const ip = trusted ? `device:${clientIp(req.headers)}` : clientIp(req.headers);
    const wait = pinLimiter.wait(ip, trusted);
    if (wait) {
      log('auth.locked', { ip, waitSec: Math.ceil(wait / 1000) });
      return json({ error: lockedMessage(wait) }, 429, { 'Retry-After': String(Math.ceil(wait / 1000)) });
    }

    const { pin } = await readJson<VerifyRequest>(req, 4096);
    if (typeof pin !== 'string' || !pin || !samePin(pin, env.pin)) {
      const locked = pinLimiter.fail(ip, trusted);
      log('auth.fail', { ip, trusted, locked: Boolean(locked), ...proxyTrace(req.headers) });
      // The attempt that triggers the lockout carries Retry-After too, like every locked request after it.
      if (locked) return json({ error: lockedMessage(locked) }, 429, { 'Retry-After': String(Math.ceil(locked / 1000)) });
      throw new HttpError('Incorrect PIN.', 401);
    }
    pinLimiter.clear(ip);
    log('auth.ok', { ip, trusted, ...proxyTrace(req.headers) });
    const secure = isSecure(req);
    const session = await createSessionToken();
    const device = await createDeviceToken();
    const res = json<VerifyResponse>({ authenticated: true });
    res.cookies.set(SESSION_COOKIE, session.token, cookieOptions(secure, session.maxAge));
    res.cookies.set(DEVICE_COOKIE, device.token, cookieOptions(secure, device.maxAge, DEVICE_COOKIE_PATH));
    return res;
  });
}

export function DELETE(req: NextRequest) {
  return handle(async () => {
    assertSameApp(req);
    if (req.nextUrl.searchParams.get('all') === '1') {
      // Only a signed-in browser may sign the others out; otherwise anyone could lock the owner out.
      await assertAuthenticated(req);
      // Tokens carry whole seconds: wait for the cut-off second so this browser's new tokens are valid.
      const validFrom = await revokeAllTokens();
      log('auth.revoke_all', { ip: clientIp(req.headers) });
      await new Promise((r) => setTimeout(r, Math.max(0, validFrom - Date.now()) + 5));
      const secure = isSecure(req);
      const [session, device] = await Promise.all([createSessionToken(), createDeviceToken()]);
      const res = json<VerifyResponse>({ authenticated: true });
      res.cookies.set(SESSION_COOKIE, session.token, cookieOptions(secure, session.maxAge));
      res.cookies.set(DEVICE_COOKIE, device.token, cookieOptions(secure, device.maxAge, DEVICE_COOKIE_PATH));
      return res;
    }
    const res = json<VerifyResponse>({ authenticated: false });
    res.cookies.set(SESSION_COOKIE, '', cookieOptions(isSecure(req), 0));
    return res;
  });
}
