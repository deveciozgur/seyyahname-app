// Server configuration from the environment (.env, .env.local or the hosting panel). Read on use, so
// tests and a changed panel setting need no rebuild.
import path from 'node:path';
import pkg from '../../../package.json' with { type: 'json' };
import { dayIn } from '../core/util.ts';

const str = (key: string, fallback = '') => {
  const v = process.env[key];
  return v === undefined || v.trim() === '' ? fallback : v.trim();
};

/** From app/package.json, so the version lives in one place (bundled at build time). */
export const APP_VERSION: string = pkg.version;

export const env = {
  get pin() {
    return str('APP_SECRET_PIN');
  },
  get sessionSecret() {
    return str('APP_SESSION_SECRET');
  },
  get sessionDays() {
    const n = Number(str('SESSION_DAYS', '7'));
    return Number.isFinite(n) && n > 0 ? Math.min(n, 90) : 7;
  },
  /**
   * TRUST_PROXY=1: the app runs behind a reverse proxy that appends the visitor address to
   * X-Forwarded-For. Without a proxy the client could write that header itself, so it is ignored.
   */
  get trustProxy() {
    return ['1', 'true', 'yes'].includes(str('TRUST_PROXY').toLowerCase());
  },
  /** UNLOCK_DIGIT_BOXES=1: digit boxes for a numeric PIN on the lock screen (shows its length). */
  get unlockDigitBoxes() {
    return ['1', 'true', 'yes'].includes(str('UNLOCK_DIGIT_BOXES').toLowerCase());
  },
  get geminiKey() {
    return str('GEMINI_API_KEY');
  },
  /** "gemini-flash-latest" always points to Google's current Flash model. */
  get geminiModel() {
    return str('GEMINI_MODEL', 'gemini-flash-latest');
  },
  /**
   * The model a call moves to once when GEMINI_MODEL answers 503 ("experiencing high demand") or 429 (its quota
   * is used up), or is too slow (GEMINI_PATIENCE_MS in gemini.ts). A stable Flash-Lite model
   * by default; "off" (or the same name as GEMINI_MODEL) turns the fallback off.
   */
  get geminiFallbackModel() {
    const model = str('GEMINI_FALLBACK_MODEL', 'gemini-3.5-flash-lite');
    return model.toLowerCase() === 'off' || model === this.geminiModel ? '' : model;
  },
  /**
   * Only for tests against a local stand-in; empty means Google's endpoint. The API key is sent to this host,
   * so only https URLs or a plain-http loopback address are accepted; anything else falls back to Google.
   */
  get geminiBaseUrl() {
    const url = str('GEMINI_BASE_URL');
    return isSafeBaseUrl(url) ? url : '';
  },
  /** Gemini calls (chat messages plus feedback requests) allowed in any 24 hours; see aiQuota in rate-limit.ts. */
  get aiDailyLimit() {
    const n = Number(str('AI_DAILY_LIMIT', '300'));
    return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 300;
  },
  /**
   * profile.json, vocabulary.md, error_ledger.md and sessions/. Default: data/ in the project folder,
   * also when running the standalone server (.next/standalone is replaced on every build).
   */
  get dataDir() {
    // turbopackIgnore: a runtime location, not a file for the build to trace and copy.
    const cwd = process.cwd();
    const inBuild = path.basename(cwd) === 'standalone' && path.basename(path.dirname(cwd)) === '.next';
    const project = inBuild ? path.resolve(/* turbopackIgnore: true */ cwd, '..', '..') : cwd;
    return path.resolve(/* turbopackIgnore: true */ project, str('DATA_DIR', 'data'));
  },
  /**
   * DATA_STORE=sqlite keeps the coach files as rows in DATA_DIR/seyyahname.db (storage-sqlite.ts). Anything else,
   * or nothing, keeps them as files in DATA_DIR.
   */
  get dataStore(): 'files' | 'sqlite' {
    return str('DATA_STORE').toLowerCase() === 'sqlite' ? 'sqlite' : 'files';
  },
};

export function isSafeBaseUrl(url: string): boolean {
  if (!url) return false;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || (u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname));
  } catch {
    return false;
  }
}

export const MIN_PIN_LENGTH = 8;
/** A shorter APP_SESSION_SECRET is accepted but logged as weak (see warnMissingConfig). */
export const MIN_SECRET_LENGTH = 32;

/**
 * Why the server must not accept sign-ins yet, or '' when it may. In production a missing session secret
 * or the example / a short PIN counts as unconfigured, so a half-finished setup is never exposed.
 */
export function configProblem(production = process.env.NODE_ENV === 'production'): string {
  const pin = env.pin;
  if (!pin) return 'APP_SECRET_PIN is not set. Add it to the server environment variables (or the .env file).';
  if (!production) return '';
  if (!env.sessionSecret) return 'APP_SESSION_SECRET is not set. Add a long random value to the server environment variables.';
  if (pin === 'change-me' || pin.length < MIN_PIN_LENGTH) return `APP_SECRET_PIN is too weak: replace the example value with at least ${MIN_PIN_LENGTH} characters.`;
  return '';
}

/**
 * The learner's calendar day on the server (backup folders, the backup zip's name). The server often runs on UTC;
 * APP_TZ (an IANA zone, default Europe/Istanbul) keeps its days in step with the session logs the browser writes.
 */
export const serverDay = (d = new Date()) => dayIn(process.env.APP_TZ?.trim() || 'Europe/Istanbul', d);
