// Lock-screen session: a JWT (HS256, jose) in an HttpOnly cookie. The signing key is derived from
// APP_SESSION_SECRET and APP_SECRET_PIN, so rotating either signs every device out.
import { createHash } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { env } from './env.ts';

export const SESSION_COOKIE = 'seyyahname_session';
const ISSUER = 'seyyahname';

function key(): Uint8Array {
  return new Uint8Array(createHash('sha256').update(`${env.sessionSecret}:seyyahname:${env.pin}`).digest());
}

export async function createSessionToken(now = Date.now()): Promise<{ token: string; maxAge: number }> {
  const maxAge = Math.round(env.sessionDays * 86400);
  const token = await new SignJWT({ scope: 'coach' })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuer(ISSUER)
    .setIssuedAt(Math.floor(now / 1000))
    .setExpirationTime(Math.floor(now / 1000) + maxAge)
    .sign(key());
  return { token, maxAge };
}

export async function verifySessionToken(token: string | undefined | null): Promise<boolean> {
  if (!token || !env.pin) return false;
  try {
    const { payload } = await jwtVerify(token, key(), { issuer: ISSUER, algorithms: ['HS256'] });
    return payload.scope === 'coach';
  } catch {
    return false;
  }
}

/**
 * Trusted device: a long-lived cookie, sent only to /api/auth, that a browser receives after a correct PIN.
 * It grants no access by itself; it only lets that browser past the global PIN brake (rate-limit.ts), so
 * wrong PINs from strangers cannot lock the owner out. Rotating the PIN or the secret revokes it too.
 */
export const DEVICE_COOKIE = 'seyyahname_device';
export const DEVICE_COOKIE_PATH = '/api/auth';
export const DEVICE_DAYS = 365;

export async function createDeviceToken(now = Date.now()): Promise<{ token: string; maxAge: number }> {
  const maxAge = DEVICE_DAYS * 86400;
  const token = await new SignJWT({ scope: 'device' })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuer(ISSUER)
    .setIssuedAt(Math.floor(now / 1000))
    .setExpirationTime(Math.floor(now / 1000) + maxAge)
    .sign(key());
  return { token, maxAge };
}

export async function verifyDeviceToken(token: string | undefined | null): Promise<boolean> {
  if (!token || !env.pin) return false;
  try {
    const { payload } = await jwtVerify(token, key(), { issuer: ISSUER, algorithms: ['HS256'] });
    return payload.scope === 'device';
  } catch {
    return false;
  }
}

/** Cookie attributes: Secure in production and behind HTTPS (plain-HTTP development keeps working). */
export function cookieOptions(secure: boolean, maxAge: number, path = '/') {
  return { httpOnly: true, path, sameSite: 'lax' as const, secure, maxAge };
}
