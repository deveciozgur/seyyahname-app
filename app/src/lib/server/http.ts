// Shared plumbing for the app/api route handlers: JSON responses, the CSRF header, body limits and the
// session check.
import path from 'node:path';
import { NextResponse, type NextRequest } from 'next/server';
import { CSRF_HEADER, CSRF_VALUE, type ApiErrorBody } from '../api-contract.ts';
import { readJsonObject } from './body.ts';
import { MIN_SECRET_LENGTH, configProblem, env } from './env.ts';
import { aiBusyMessage, aiQuota, aiShare } from './rate-limit.ts';
import { OWNER_ID, countLearnersSync, learnerDir } from './learners.ts';
import { SESSION_COOKIE, verifySessionToken, type Session } from './session.ts';
import { createStorage, type Storage } from './storage.ts';
import { DB_FILE, createSqliteStorage } from './storage-sqlite.ts';

export const NO_STORE = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' };

export const json = <T>(data: T, status = 200, headers: Record<string, string> = {}) => NextResponse.json(data, { status, headers: { ...NO_STORE, ...headers } });

export const fail = (error: string, status: number, extra: Omit<ApiErrorBody, 'error'> = {}, headers: Record<string, string> = {}) => json<ApiErrorBody>({ error, ...extra }, status, headers);

/** A problem the handler turns into a JSON error response. */
export class HttpError extends Error {
  status: number;
  extra: Omit<ApiErrorBody, 'error'>;
  headers: Record<string, string>;
  constructor(message: string, status: number, extra: Omit<ApiErrorBody, 'error'> = {}, headers: Record<string, string> = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
    this.headers = headers;
  }
}

/** Counts one Gemini call against the cost brake, or throws 429 with Retry-After. */
export function assertAiQuota(learner: string = OWNER_ID) {
  // With more than one learner, each may use at most half of the daily limit, so one cannot spend everyone's.
  const shared = countLearnersSync() > 0;
  if (shared) {
    const mine = aiShare.wait(learner, Math.ceil(env.aiDailyLimit / 2));
    if (mine > 0) throw new HttpError(aiBusyMessage(mine), 429, {}, { 'Retry-After': String(Math.ceil(mine / 1000)) });
  }
  const wait = aiQuota.take();
  if (wait > 0) throw new HttpError(aiBusyMessage(wait), 429, {}, { 'Retry-After': String(Math.ceil(wait / 1000)) });
  if (shared) aiShare.record(learner);
}

/** Mutating requests must carry the app's header (a cross-site request cannot set it without CORS). */
export function assertSameApp(req: NextRequest) {
  if (req.headers.get(CSRF_HEADER) !== CSRF_VALUE) throw new HttpError('Access denied.', 403);
}

let warnedConfig = false;

/** Missing settings degrade instead of crashing; this tells whoever reads the server log why, once per process. */
export function warnMissingConfig() {
  if (warnedConfig) return;
  warnedConfig = true;
  if (!env.pin) console.warn('[seyyahname] APP_SECRET_PIN is not set: the lock screen cannot be unlocked until it is.');
  if (!env.sessionSecret) console.warn('[seyyahname] APP_SESSION_SECRET is not set: sessions are signed with a key derived from the PIN alone. Set a long random value.');
  else if (env.sessionSecret.length < MIN_SECRET_LENGTH) console.warn(`[seyyahname] APP_SESSION_SECRET is shorter than ${MIN_SECRET_LENGTH} characters: a stolen session cookie could be used to guess it offline. Replace it with a long random value (this signs every device out once).`);
  if (process.env.GEMINI_BASE_URL?.trim() && !env.geminiBaseUrl) console.warn('[seyyahname] GEMINI_BASE_URL is ignored: only https URLs or http on localhost are allowed, because the API key is sent there.');
}

let loggedProblem = '';

/**
 * The routes answer 503 when the PIN is missing, or in production when the session secret is missing or the PIN
 * is the example value or shorter than 8 characters. The answer stays generic, because anyone can ask; the
 * server log names the fix (once per problem).
 */
export function assertConfigured() {
  warnMissingConfig();
  const problem = configProblem();
  if (!problem) return;
  if (problem !== loggedProblem) {
    loggedProblem = problem;
    console.error(`[seyyahname] not configured: ${problem}`);
  }
  throw new HttpError('The server is not set up yet. The server log says which setting to change.', 503);
}

export async function isAuthenticated(req: NextRequest) {
  return verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value);
}

/** The signed-in learner's session; every route reads and writes that learner's files only. */
export async function assertAuthenticated(req: NextRequest): Promise<Session> {
  assertConfigured();
  const session = await isAuthenticated(req);
  if (!session) throw new HttpError('Session expired.', 401, { locked: true });
  return session;
}

/** Managing learners is for the owner (the APP_SECRET_PIN account). */
export async function assertOwner(req: NextRequest): Promise<Session> {
  const session = await assertAuthenticated(req);
  if (!session.owner) throw new HttpError('Only the owner can manage learners.', 403);
  return session;
}

/**
 * JSON body with a size limit (the coach files are at most 1 MB each); reading stops at maxBytes. A body
 * the client stops sending mid-upload is a 400, not a server error.
 */
export async function readJson<T>(req: NextRequest, maxBytes = 4 * 1024 * 1024): Promise<T> {
  const body = await readJsonObject<T>(req, maxBytes);
  // `=== false`, not `!body.ok`: with "strict": false the negation doesn't narrow the union
  if (body.ok === false) throw new HttpError(body.error, body.status);
  return body.data;
}

/** Runs a handler and maps thrown HttpError / StorageError (anything with a status) to JSON errors. */
export async function handle(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (err) {
    const status = typeof err?.status === 'number' ? err.status : 500;
    if (status === 500) console.error('[seyyahname] api error:', err);
    const extra = (err?.extra ?? {}) as Omit<ApiErrorBody, 'error'>;
    return fail(status === 500 ? 'Server error. See the server log for details.' : err.message, status, extra, err instanceof HttpError ? err.headers : {});
  }
}

/**
 * One storage per data folder (one folder per learner), shared by the routes and kept across hot reloads in
 * development. With DATA_STORE=sqlite the learner's files are rows in DATA_DIR/seyyahname.db instead.
 */
const g = globalThis as typeof globalThis & { __seyyahnameStorages?: Map<string, Storage> };
export function storage(learner: string = OWNER_ID): Storage {
  const dir = learnerDir(learner);
  const all = (g.__seyyahnameStorages ??= new Map());
  const sqlite = env.dataStore === 'sqlite';
  const key = sqlite ? `sqlite:${dir}` : dir;
  let s = all.get(key);
  if (!s) all.set(key, (s = sqlite ? createSqliteStorage(path.join(env.dataDir, DB_FILE), learner, dir) : createStorage(dir)));
  return s;
}

/** Forgets a removed learner's storage, so a folder that is gone is not reported as "files disappeared". */
export function dropStorage(learner: string) {
  g.__seyyahnameStorages?.delete(learnerDir(learner));
  g.__seyyahnameStorages?.delete(`sqlite:${learnerDir(learner)}`);
}

/** HTTPS as seen by the visitor (directly, or reported by the hosting panel's proxy). */
export const isSecure = (req: NextRequest) => process.env.NODE_ENV === 'production' || req.nextUrl.protocol === 'https:' || req.headers.get('x-forwarded-proto') === 'https';
