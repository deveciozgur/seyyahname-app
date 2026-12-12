// The coach files as the browser sees them: loaded once from GET /api/state, changed in memory by the
// store, and written back (PUT /api/state) after every operation. A version number guards against two
// devices overwriting each other: on a conflict the store reloads and re-runs.

import { CSRF_HEADER, CSRF_VALUE, type ApiErrorBody, type CoachResponse, type SessionPayload, type StatePayload } from './api-contract';
import type { StateFS } from './core/store';

/** Fired when the session has expired; the app shell sends the visitor to /unlock. */
export const LOCKED_EVENT = 'seyyahname:locked';

export class ApiError extends Error {
  status: number;
  locked: boolean;
  constructor(message: string, status: number, locked = false) {
    super(message);
    this.status = status;
    this.locked = locked;
  }
}

/** Calls an app/api route. Bodies are JSON; the custom header blocks cross-site requests. */
export async function request<T>(path: string, init: { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const method = init.method ?? (init.body === undefined ? 'GET' : 'POST');
  const res = await fetch(path, {
    method,
    headers: { [CSRF_HEADER]: CSRF_VALUE, ...(init.body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    cache: 'no-store',
    credentials: 'same-origin',
    signal: init.signal,
  });
  const data = (await res.json().catch(() => null)) as (T & Partial<ApiErrorBody>) | null;
  if (!res.ok) {
    if (res.status === 401 && data?.locked) window.dispatchEvent(new Event(LOCKED_EVENT));
    throw new ApiError(data?.error ?? `Request failed (${res.status})`, res.status, Boolean(data?.locked));
  }
  if (data === null) throw new ApiError('The server did not answer with JSON.', res.status);
  return data as T;
}

export type RemoteFSSnapshot = { files: Map<string, string>; sessions: Set<string>; version: number; loaded: boolean };

export class RemoteFS implements StateFS {
  private files = new Map<string, string>();
  private sessions = new Set<string>();
  private version = 0;
  loaded = false;

  async load() {
    const s = await request<StatePayload>('/api/state');
    this.files = new Map(Object.entries(s.files));
    this.sessions = new Set(s.sessions);
    this.version = s.version;
    this.loaded = true;
  }

  /** A copy of the in-memory state, so an operation whose save fails can be rolled back (see api.ts mutate). */
  snapshot(): RemoteFSSnapshot {
    return { files: new Map(this.files), sessions: new Set(this.sessions), version: this.version, loaded: this.loaded };
  }

  restore(s: RemoteFSSnapshot) {
    this.files = new Map(s.files);
    this.sessions = new Set(s.sessions);
    this.version = s.version;
    this.loaded = s.loaded;
  }

  async read(name: string): Promise<string | null> {
    if (this.files.has(name)) return this.files.get(name) ?? null;
    const m = /^sessions\/(\d{4}-\d{2}-\d{2})\.md$/.exec(name);
    if (!m || !this.sessions.has(`${m[1]}.md`)) return null;
    const { content } = await request<SessionPayload>(`/api/state?session=${m[1]}`);
    this.files.set(name, content);
    return content;
  }

  /** This copy is read-only: every change is an action the server runs (POST /api/coach, POST /api/feedback). */
  async write(name: string): Promise<void> {
    throw new Error(`The browser does not write ${name}; the server does.`);
  }

  async list(dir: string) {
    return dir === 'sessions' ? [...this.sessions] : [];
  }

  /**
   * Takes the files a server-side action changed (POST /api/coach). False when this copy is not the version the
   * action ran on (another device saved in between): the caller reloads instead.
   */
  apply(r: Pick<CoachResponse, 'base' | 'version' | 'files' | 'sessions'>): boolean {
    if (!this.loaded || this.version !== r.base) return false;
    for (const [name, content] of Object.entries(r.files)) this.files.set(name, content);
    this.sessions = new Set(r.sessions);
    this.version = r.version;
    return true;
  }

  /** Nothing to send: the server writes the files itself. Kept for the operation queue (lib/core/mutator.ts). */
  async flush() {}
}
