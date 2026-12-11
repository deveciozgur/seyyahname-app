// Brute-force brake for the PIN: MAX_FAILS wrong PINs from one address lock it for the window;
// GLOBAL_MAX_FAILS from all addresses together lock everyone except trusted devices (browsers that signed in
// before; see DEVICE_COOKIE in session.ts), so strangers cannot lock the owner out. In memory: one Node
// process serves the app.
import { env } from './env.ts';

export const MAX_FAILS = 5;
export const GLOBAL_MAX_FAILS = 30;
export const WINDOW_MS = 15 * 60 * 1000;

type Entry = { fails: number; until: number; last: number };

export function createLimiter(now: () => number = Date.now) {
  const ips = new Map<string, Entry>();
  let global: number[] = [];

  function prune(t: number) {
    global = global.filter((x) => x > t - WINDOW_MS);
    for (const [ip, e] of ips) if (e.until <= t && e.last <= t - WINDOW_MS) ips.delete(ip);
  }

  return {
    /** Milliseconds until this address may try again, or 0. A trusted device skips the global brake. */
    wait(ip: string, trusted = false): number {
      const t = now();
      prune(t);
      const e = ips.get(ip);
      if (e && e.until > t) return e.until - t;
      return !trusted && global.length >= GLOBAL_MAX_FAILS ? global[0] + WINDOW_MS - t : 0;
    },
    /** Records a wrong PIN; returns the lockout in ms if this attempt triggered one, else 0. */
    fail(ip: string, trusted = false): number {
      const t = now();
      prune(t);
      const e = ips.get(ip) ?? { fails: 0, until: 0, last: 0 };
      e.fails += 1;
      e.last = t;
      global.push(t);
      if (e.fails >= MAX_FAILS) {
        ips.set(ip, { fails: 0, until: t + WINDOW_MS, last: t });
        return WINDOW_MS;
      }
      ips.set(ip, e);
      return !trusted && global.length >= GLOBAL_MAX_FAILS ? WINDOW_MS : 0;
    },
    clear(ip: string) {
      ips.delete(ip);
    },
  };
}

/** One limiter per server process, kept across hot reloads in development. */
const g = globalThis as typeof globalThis & { __seyyahnamePinLimiter?: ReturnType<typeof createLimiter> };
export const pinLimiter = (g.__seyyahnamePinLimiter ??= createLimiter());

/**
 * The client address. Only with TRUST_PROXY=1 (behind the hosting panel's reverse proxy) are the proxy
 * headers used: the last X-Forwarded-For entry is the one that proxy added (earlier entries come from the
 * client and can be forged). Without a proxy the client writes these headers itself, so a changed header
 * would reset its lockout; every request then shares one address instead (fail closed).
 */
export function clientIp(headers: Headers, trustProxy = env.trustProxy): string {
  if (!trustProxy) return 'local';
  const xff = headers.get('x-forwarded-for');
  if (xff) {
    const hops = xff.split(',').map((s) => s.trim()).filter(Boolean);
    if (hops.length) return hops[hops.length - 1];
  }
  return headers.get('x-real-ip')?.trim() || 'local';
}

/**
 * Cost brake for the Gemini routes (/api/chat, /api/feedback): at most AI_PER_MINUTE calls in any minute and
 * AI_DAILY_LIMIT (default 300) in any 24 hours, for the whole process. One learner uses the app, so this caps what
 * a stolen cookie or a client bug can spend without getting in the learner's way. Set a budget on the key too.
 */
export const AI_PER_MINUTE = 15;
const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

export function createAiQuota(perDay: () => number = () => env.aiDailyLimit, now: () => number = Date.now) {
  let calls: number[] = [];
  return {
    /** Records a call and returns 0, or returns the ms to wait (the call is not recorded). */
    take(): number {
      const t = now();
      calls = calls.filter((x) => x > t - DAY);
      const lastMinute = calls.filter((x) => x > t - MINUTE);
      if (lastMinute.length >= AI_PER_MINUTE) return lastMinute[0] + MINUTE - t;
      const limit = perDay();
      if (calls.length >= limit) return calls[calls.length - limit] + DAY - t;
      calls.push(t);
      return 0;
    },
  };
}

const q = globalThis as typeof globalThis & { __seyyahnameAiQuota?: ReturnType<typeof createAiQuota> };
export const aiQuota = (q.__seyyahnameAiQuota ??= createAiQuota());

export function aiBusyMessage(ms: number) {
  if (ms <= MINUTE) return `The AI coach needs a short break. Try again in ${Math.max(1, Math.ceil(ms / 1000))} seconds.`;
  const hours = Math.ceil(ms / (60 * MINUTE));
  return `Today's AI limit is reached. Offline feedback still works; the AI coach is back in ${hours} hour${hours > 1 ? 's' : ''}.`;
}

export const lockedMessage =(ms: number) => `Too many attempts. Try again in ${Math.max(1, Math.ceil(ms / 60000))} minute${Math.ceil(ms / 60000) > 1 ? 's' : ''}.`;
