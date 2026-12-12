// Lock-screen session: a JWT (HS256, jose) in an HttpOnly cookie. The signing key is derived from
// APP_SESSION_SECRET and APP_SECRET_PIN, so rotating either signs every device out. "Sign out everywhere"
// does the same without a settings change: tokens issued before DATA_DIR/.sessions-valid-after stop working.
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { SignJWT, jwtVerify } from 'jose';
import { env } from './env.ts';
import { OWNER_ID, getLearner } from './learners.ts';

/** Who a session belongs to. `name` is empty for the owner. */
export type Session = { learner: string; owner: boolean; name: string };

export const SESSION_COOKIE = 'seyyahname_session';
const ISSUER = 'seyyahname';
const REVOKE_FILE = '.sessions-valid-after';

function key(): Uint8Array {
  return new Uint8Array(createHash('sha256').update(`${env.sessionSecret}:seyyahname:${env.pin}`).digest());
}

/**
 * Unix seconds before which session and device tokens no longer count (0: none revoked). Fails closed: a file
 * that cannot be read or holds no number revokes every token (Infinity), so damage never revives old tokens.
 * Only a missing file means "nothing revoked".
 */
async function validAfter(): Promise<number> {
  let raw: string;
  try {
    raw = await fs.readFile(path.join(env.dataDir, REVOKE_FILE), 'utf8');
  } catch (e) {
    if (e?.code === 'ENOENT') return 0;
    console.error(`[session] cannot read ${REVOKE_FILE}; every session is signed out until it is fixed:`, e?.message);
    return Infinity;
  }
  const n = Number.parseInt(raw, 10);
  if (Number.isFinite(n)) return n;
  console.error(`[session] ${REVOKE_FILE} holds no number; every session is signed out until it is fixed`);
  return Infinity;
}

/**
 * Signs out every browser (sessions and trusted devices). Tokens carry whole seconds, so the cut-off is the
 * next second: every token issued up to now fails, and tokens issued from that second on (after the caller
 * waits for it) work.
 */
export async function revokeAllTokens(now = Date.now()): Promise<number> {
  const cutoff = Math.floor(now / 1000) + 1;
  await fs.mkdir(env.dataDir, { recursive: true });
  // Written to a temporary file and renamed, so a crash never leaves a half-written cut-off.
  const file = path.join(env.dataDir, REVOKE_FILE);
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, String(cutoff));
  await fs.rename(tmp, file);
  return cutoff * 1000;
}

/** The token's claims when it is genuine, of this scope and not signed out everywhere; null otherwise. */
async function verify(token: string | undefined | null, scope: 'coach' | 'device') {
  if (!token || !env.pin) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { issuer: ISSUER, algorithms: ['HS256'] });
    return payload.scope === scope && (payload.iat ?? 0) >= (await validAfter()) ? payload : null;
  } catch {
    return null;
  }
}

/** A session for one learner: `sub` is the learner id (lib/server/learners.ts). */
export async function createSessionToken(learner: string = OWNER_ID, now = Date.now()): Promise<{ token: string; maxAge: number }> {
  const maxAge = Math.round(env.sessionDays * 86400);
  const token = await new SignJWT({ scope: 'coach' })
    .setSubject(learner)
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuer(ISSUER)
    .setIssuedAt(Math.floor(now / 1000))
    .setExpirationTime(Math.floor(now / 1000) + maxAge)
    .sign(key());
  return { token, maxAge };
}

/**
 * Whose session this cookie is, or null. A token without a subject was issued before there were several learners
 * and is the owner's. An added learner must still be on the list, and the token must be newer than their last
 * PIN reset or "sign out other devices".
 */
export async function verifySessionToken(token: string | undefined | null): Promise<Session | null> {
  const payload = await verify(token, 'coach');
  if (!payload) return null;
  const id = payload.sub ?? OWNER_ID;
  if (id === OWNER_ID) return { learner: OWNER_ID, owner: true, name: '' };
  const learner = await getLearner(id);
  if (!learner || (payload.iat ?? 0) < (learner.validAfter ?? 0)) return null;
  return { learner: learner.id, owner: false, name: learner.name };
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

export const verifyDeviceToken = async (token: string | undefined | null) => (await verify(token, 'device')) !== null;

/** Cookie attributes: Secure in production and behind HTTPS (plain-HTTP development keeps working). */
export function cookieOptions(secure: boolean, maxAge: number, path = '/') {
  return { httpOnly: true, path, sameSite: 'lax' as const, secure, maxAge };
}
