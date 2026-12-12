// Brute-force brake for the PIN: MAX_FAILS wrong PINs from one address lock it for the window;
// GLOBAL_MAX_FAILS from all addresses together lock everyone except trusted devices (browsers that signed in
// before; see DEVICE_COOKIE in session.ts), so strangers cannot lock the owner out. The counters live in memory
// and are mirrored to DATA_DIR/.limits.json, so a restart (or a deploy) does not hand out a fresh allowance.
import fs from 'node:fs';
import path from 'node:path';
import { env } from './env.ts';
import { log } from './log.ts';

export const MAX_FAILS = 5;
export const GLOBAL_MAX_FAILS = 30;
export const WINDOW_MS = 15 * 60 * 1000;

type Entry = { fails: number; until: number; last: number };
type PinState = { ips: Record<string, Entry>; global: number[] };

/** Where a limiter keeps its counters between restarts. `load` returns undefined when nothing usable is stored. */
export type Persist<T> = { load(): T | undefined; save(state: T): void };

const LIMITS_FILE = '.limits.json';
const stamps = (v: unknown): number[] => (Array.isArray(v) ? v.filter((x) => typeof x === 'number' && Number.isFinite(x)) : []);
let warned = false;

/**
 * One section of DATA_DIR/.limits.json. Reads on every use (so several workers would share the counters) and writes
 * through a temp file. A missing data folder or an unreadable file never blocks a request: the limiter then runs on
 * its in-memory copy, and the problem is logged once.
 */
export function filePersist<T>(section: 'pin' | 'ai' | 'aiLearners', file: () => string = () => path.join(env.dataDir, LIMITS_FILE)): Persist<T> {
  const readAll = (): Record<string, unknown> => {
    try {
      const data = JSON.parse(fs.readFileSync(file(), 'utf8'));
      return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
    } catch {
      return {};
    }
  };
  return {
    load: () => readAll()[section] as T | undefined,
    save(state) {
      try {
        const target = file();
        const tmp = `${target}.${process.pid}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify({ ...readAll(), [section]: state }));
        fs.renameSync(tmp, target);
      } catch (err) {
        if (!warned) log('limits.persist_failed', { reason: err instanceof Error ? err.message : String(err) });
        warned = true;
      }
    },
  };
}

export function createLimiter(now: () => number = Date.now, persist?: Persist<PinState>) {
  let ips = new Map<string, Entry>();
  let global: number[] = [];

  /** Takes the stored counters when there are any; a damaged entry is dropped, never trusted. */
  function sync() {
    const stored = persist?.load();
    if (!stored || typeof stored !== 'object') return;
    const next = new Map<string, Entry>();
    for (const [ip, e] of Object.entries(stored.ips ?? {})) {
      if (e && [e.fails, e.until, e.last].every((n) => typeof n === 'number' && Number.isFinite(n))) next.set(ip, { fails: e.fails, until: e.until, last: e.last });
    }
    ips = next;
    global = stamps(stored.global);
  }
  const store = () => persist?.save({ ips: Object.fromEntries(ips), global });

  function prune(t: number) {
    sync();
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
        store();
        return WINDOW_MS;
      }
      ips.set(ip, e);
      store();
      return !trusted && global.length >= GLOBAL_MAX_FAILS ? WINDOW_MS : 0;
    },
    clear(ip: string) {
      sync();
      if (ips.delete(ip)) store();
    },
  };
}

/** One limiter per server process, kept across hot reloads in development. */
const g = globalThis as typeof globalThis & { __seyyahnamePinLimiter?: ReturnType<typeof createLimiter> };
export const pinLimiter = (g.__seyyahnamePinLimiter ??= createLimiter(Date.now, filePersist('pin')));

/**
 * The client address. Only with TRUST_PROXY=1 (behind the hosting panel's reverse proxy) are the proxy
 * headers used: the last X-Forwarded-For entry is the one that proxy added (earlier entries come from the
 * client and can be forged). Without a proxy the client writes these headers itself, so a changed header
 * would reset its lockout; every request then shares one address instead (fail closed). X-Real-IP is not read:
 * Next's own server always sets X-Forwarded-For (from the socket when no proxy did), so it was never reached.
 */
export function clientIp(headers: Headers, trustProxy = env.trustProxy): string {
  if (!trustProxy) return 'local';
  const xff = headers.get('x-forwarded-for');
  if (xff) {
    const hops = xff.split(',').map((s) => s.trim()).filter(Boolean);
    if (hops.length) return hops[hops.length - 1];
  }
  return 'local';
}

/**
 * Where the address came from, for the sign-in log lines: they show how many hops the hosting proxy puts in
 * X-Forwarded-For (one hop that is always the same address would mean a shared last hop, SEC-3).
 */
export function proxyTrace(headers: Headers, trustProxy = env.trustProxy): { via: 'off' | 'xff' | 'none'; hops: number } {
  if (!trustProxy) return { via: 'off', hops: 0 };
  const hops = (headers.get('x-forwarded-for') ?? '').split(',').filter((s) => s.trim()).length;
  return { via: hops ? 'xff' : 'none', hops };
}

/**
 * Cost brake for the Gemini routes (/api/chat, /api/feedback): at most AI_PER_MINUTE calls in any minute and
 * AI_DAILY_LIMIT (default 300) in any 24 hours, for the whole process. One learner uses the app, so this caps what
 * a stolen cookie or a client bug can spend without getting in the learner's way. Set a budget on the key too.
 */
export const AI_PER_MINUTE = 15;
const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

export function createAiQuota(perDay: () => number = () => env.aiDailyLimit, now: () => number = Date.now, persist?: Persist<number[]>) {
  let calls: number[] = [];
  return {
    /** Records a call and returns 0, or returns the ms to wait (the call is not recorded). */
    take(): number {
      const t = now();
      const stored = persist?.load();
      if (stored) calls = stamps(stored);
      calls = calls.filter((x) => x > t - DAY);
      const lastMinute = calls.filter((x) => x > t - MINUTE);
      if (lastMinute.length >= AI_PER_MINUTE) return lastMinute[0] + MINUTE - t;
      const limit = perDay();
      if (calls.length >= limit) return calls[calls.length - limit] + DAY - t;
      calls.push(t);
      persist?.save(calls);
      return 0;
    },
  };
}

/**
 * Each learner's own Gemini calls in the last 24 hours, used only when the owner added learners: one learner may
 * use a share of the daily limit (half, see assertAiQuota), so the others always have calls left.
 */
export function createAiShare(now: () => number = Date.now, persist?: Persist<Record<string, number[]>>) {
  let calls: Record<string, number[]> = {};
  const fresh = () => {
    const stored = persist?.load();
    if (stored && typeof stored === 'object' && !Array.isArray(stored)) calls = Object.fromEntries(Object.entries(stored).map(([id, v]) => [id, stamps(v)]));
    const t = now();
    for (const id of Object.keys(calls)) {
      calls[id] = calls[id].filter((x) => x > t - DAY);
      if (!calls[id].length) delete calls[id];
    }
    return t;
  };
  return {
    /** 0 when this learner may make another call, else the ms until one of their calls is a day old. */
    wait(learner: string, limit: number): number {
      const t = fresh();
      const mine = calls[learner] ?? [];
      return mine.length >= limit ? mine[mine.length - limit] + DAY - t : 0;
    },
    record(learner: string) {
      const t = fresh();
      (calls[learner] ??= []).push(t);
      persist?.save(calls);
    },
  };
}

const q = globalThis as typeof globalThis & { __seyyahnameAiQuota?: ReturnType<typeof createAiQuota>; __seyyahnameAiShare?: ReturnType<typeof createAiShare> };
export const aiQuota = (q.__seyyahnameAiQuota ??= createAiQuota(undefined, undefined, filePersist('ai')));
export const aiShare = (q.__seyyahnameAiShare ??= createAiShare(undefined, filePersist('aiLearners')));

export function aiBusyMessage(ms: number) {
  if (ms <= MINUTE) return `The AI coach needs a short break. Try again in ${Math.max(1, Math.ceil(ms / 1000))} seconds.`;
  const hours = Math.ceil(ms / (60 * MINUTE));
  return `Today's AI limit is reached. Offline feedback still works; the AI coach is back in ${hours} hour${hours > 1 ? 's' : ''}.`;
}

export const lockedMessage =(ms: number) => `Too many attempts. Try again in ${Math.max(1, Math.ceil(ms / 60000))} minute${Math.ceil(ms / 60000) > 1 ? 's' : ''}.`;
