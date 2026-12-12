// End-to-end checks of the API route handlers and the page gate (proxy.ts), called the way Next calls them.
// Each test file runs in its own process, so the PIN limiter and the storage singleton start fresh here.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { NextRequest } from 'next/server';

const PIN = 'route-test-pin';
let dir: string;
let auth: typeof import('../../app/api/auth/route.ts');
let state: typeof import('../../app/api/state/route.ts');
let backup: typeof import('../../app/api/backup/route.ts');
let health: typeof import('../../app/api/health/route.ts');
let chat: typeof import('../../app/api/chat/route.ts');
let feedback: typeof import('../../app/api/feedback/route.ts');
let gate: typeof import('../../proxy.ts');

before(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'seyyahname-routes-'));
  Object.assign(process.env, { APP_SECRET_PIN: PIN, APP_SESSION_SECRET: 'route-test-secret', DATA_DIR: dir, GEMINI_API_KEY: '' });
  delete process.env.TRUST_PROXY;
  [auth, state, backup, health, chat, feedback, gate] = await Promise.all([
    import('../../app/api/auth/route.ts'),
    import('../../app/api/state/route.ts'),
    import('../../app/api/backup/route.ts'),
    import('../../app/api/health/route.ts'),
    import('../../app/api/chat/route.ts'),
    import('../../app/api/feedback/route.ts'),
    import('../../proxy.ts'),
  ]);
});

const APP = { 'x-requested-with': 'seyyahname' };
const req = (url: string, init: { method?: string; body?: unknown; headers?: Record<string, string>; cookie?: string } = {}) =>
  new NextRequest(new URL(url, 'http://localhost'), {
    method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
    headers: { ...(init.body === undefined ? {} : { 'content-type': 'application/json' }), ...(init.cookie ? { cookie: init.cookie } : {}), ...init.headers },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });

/** "name=value" pairs from Set-Cookie, ready for a Cookie header, plus the raw lines for flag checks. */
function cookies(res: Response) {
  const lines = res.headers.getSetCookie();
  return { lines, header: lines.map((l) => l.split(';')[0]).join('; ') };
}

async function signIn(cookie?: string) {
  const res = await auth.POST(req('/api/auth', { body: { pin: PIN }, headers: APP, cookie }));
  assert.equal(res.status, 200);
  return cookies(res);
}

test('health check: 200 {"ok":true} when configured, without revealing anything else', async () => {
  const res = await health.GET();
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true });
  assert.equal(res.headers.get('cache-control'), 'no-store');
});

test('sign-in: a wrong PIN is refused, a correct one sets the session and trusted-device cookies', async () => {
  const wrong = await auth.POST(req('/api/auth', { body: { pin: 'nope' }, headers: APP }));
  assert.equal(wrong.status, 401);
  assert.equal(wrong.headers.getSetCookie().length, 0);

  const noHeader = await auth.POST(req('/api/auth', { body: { pin: PIN } }));
  assert.equal(noHeader.status, 403, 'mutating requests need the app header');

  const { lines } = await signIn();
  const session = lines.find((l) => l.startsWith('seyyahname_session='))!;
  const device = lines.find((l) => l.startsWith('seyyahname_device='))!;
  assert.match(session, /HttpOnly/i);
  assert.match(session, /SameSite=lax/i);
  assert.match(session, /Path=\/(;|$)/);
  assert.match(device, /HttpOnly/i);
  assert.match(device, /Path=\/api\/auth/);
});

test('state: 401 without a session, read with one; the browser can no longer write the files', async () => {
  assert.equal((await state.GET(req('/api/state'))).status, 401);
  const { header } = await signIn();
  const read = await state.GET(req('/api/state', { cookie: header }));
  assert.equal(read.status, 200);
  const { version, files } = await read.json();
  const profile = JSON.parse(files['profile.json']);

  // A tab from before the server took over the saves still tries: it is told to reload, and nothing is written.
  const put = (extra: Record<string, string> = APP) => state.PUT(req('/api/state', { method: 'PUT', body: { version, files: { 'profile.json': JSON.stringify({ ...profile, gamification: { ...profile.gamification, xp_total: 99999 } }) } }, headers: extra, cookie: header }));
  assert.equal((await state.PUT(req('/api/state', { method: 'PUT', body: {} }))).status, 401);
  assert.equal((await put({})).status, 403);
  const refused = await put();
  assert.equal(refused.status, 410);
  assert.match((await refused.json()).error, /out of date/);
  const after = await (await state.GET(req('/api/state', { cookie: header }))).json();
  assert.equal(after.version, version);
  assert.equal(after.files['profile.json'], files['profile.json']);
});

test('backup download: a zip with the main files and the session logs, only with a session', async () => {
  assert.equal((await backup.GET(req('/api/backup'))).status, 401);
  const { header } = await signIn();
  // A finished task writes today's session log.
  const coach = await import('../../app/api/coach/route.ts');
  const { BANKS } = await import('../../data/tasks.ts');
  const done = await coach.POST(req('/api/coach', { body: { op: 'task', args: { skill: 'reading', taskId: BANKS.reading.A1[0].id, answers: {} } }, headers: APP, cookie: header }));
  const session = (await done.json()).sessions.at(-1);
  const res = await backup.GET(req('/api/backup', { cookie: header }));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'application/zip');
  assert.match(res.headers.get('content-disposition')!, /attachment; filename="seyyahname-backup-\d{4}-\d{2}-\d{2}\.zip"/);
  const zip = Buffer.from(await res.arrayBuffer());
  assert.equal(zip.readUInt32LE(0), 0x04034b50, 'zip local file header');
  const names = zip.toString('latin1');
  for (const n of ['profile.json', 'vocabulary.md', 'error_ledger.md', `sessions/${session}`]) assert.ok(names.includes(n), `missing ${n}`);
  const end = zip.length - 22;
  assert.equal(zip.readUInt32LE(end), 0x06054b50, 'end of central directory');
  assert.equal(zip.readUInt16LE(end + 10), 4, 'four entries');
});

test('chat: needs a session, and answers 503 with a clear message when no Gemini key is set', async () => {
  const body = { messages: [{ role: 'user', content: 'Hi' }] };
  assert.equal((await chat.POST(req('/api/chat', { body, headers: APP }))).status, 401);
  const { header } = await signIn();
  const res = await chat.POST(req('/api/chat', { body, headers: APP, cookie: header }));
  assert.equal(res.status, 503);
  assert.match((await res.json()).error, /GEMINI_API_KEY/);
});

test('page gate: signed-out visitors go to /unlock, signed-in pages get a CSP nonce, next= is allowlisted', async () => {
  const out = await gate.proxy(req('/vault'));
  assert.equal(out.status, 307);
  assert.equal(new URL(out.headers.get('location')!).pathname + new URL(out.headers.get('location')!).search, '/unlock?next=%2Fvault');

  const lock = await gate.proxy(req('/unlock'));
  assert.match(lock.headers.get('content-security-policy')!, /script-src [^;]*'nonce-[^']+' 'strict-dynamic'/);
  assert.match(lock.headers.get('content-security-policy')!, /media-src 'self' blob:/, 'recordings play back from blob: URLs');

  const { header } = await signIn();
  const page = await gate.proxy(req('/vault', { cookie: header }));
  assert.equal(page.headers.get('location'), null);
  assert.match(page.headers.get('content-security-policy')!, /'nonce-/);

  const back = await gate.proxy(req('/unlock?next=/vault', { cookie: header }));
  assert.equal(new URL(back.headers.get('location')!).pathname, '/vault');
  const evil = await gate.proxy(req('/unlock?next=https://evil.example/', { cookie: header }));
  assert.equal(new URL(evil.headers.get('location')!).href, 'http://localhost/');
});

test('sign out other devices: old sessions and device cookies stop working, this browser stays in', async () => {
  const other = await signIn();
  const mine = await signIn();
  assert.equal((await auth.DELETE(req('/api/auth?all=1', { method: 'DELETE', headers: APP }))).status, 401, 'needs a session');
  const res = await auth.DELETE(req('/api/auth?all=1', { method: 'DELETE', headers: APP, cookie: mine.header }));
  assert.equal(res.status, 200);
  const fresh = cookies(res);
  assert.equal((await state.GET(req('/api/state', { cookie: other.header }))).status, 401, 'the other browser is signed out');
  assert.equal((await state.GET(req('/api/state', { cookie: mine.header }))).status, 401, 'old cookies of this browser too');
  assert.equal((await state.GET(req('/api/state', { cookie: fresh.header }))).status, 200, 'the fresh cookies work');
});

test('feedback: past the per-minute Gemini limit the offline rules answer, and the task is still saved', async () => {
  process.env.GEMINI_API_KEY = 'test-key';
  process.env.GEMINI_BASE_URL = 'http://127.0.0.1:9'; // nothing listens: calls fail fast, but each one counts
  try {
    const { header } = await signIn();
    const { AI_PER_MINUTE } = await import('./rate-limit.ts');
    const { BANKS } = await import('../../data/tasks.ts');
    const send = async () => (await feedback.POST(req('/api/feedback', { body: { skill: 'writing', taskId: BANKS.writing.A1[0].id, text: 'My name is Ali. I am from Izmir.' }, headers: APP, cookie: header }))).json();
    for (let i = 0; i < AI_PER_MINUTE; i++) assert.doesNotMatch((await send()).result.feedback.warning, /short break/);
    const limited = await send();
    assert.match(limited.result.feedback.warning, /short break/);
    assert.equal(limited.result.feedback.source, 'heuristic');
    assert.equal(limited.result.profile.history.at(-1).skill, 'writing');
    // A tab from before the server wrote the prompt itself is told to reload.
    const old = await feedback.POST(req('/api/feedback', { body: { prompt: 'Hi' }, headers: APP, cookie: header }));
    assert.equal(old.status, 410);
  } finally {
    process.env.GEMINI_API_KEY = '';
    delete process.env.GEMINI_BASE_URL;
  }
});

// Last: it fills the PIN limiter for this process.
test('PIN lock: strangers can lock themselves out, but not a device that signed in before', async () => {
  const { header } = await signIn();
  const device = header.split('; ').find((c) => c.startsWith('seyyahname_device='));
  // Without TRUST_PROXY every stranger shares one address: 5 wrong PINs lock it.
  for (let i = 0; i < 5; i++) await auth.POST(req('/api/auth', { body: { pin: `guess-${i}` }, headers: APP }));
  const stranger = await auth.POST(req('/api/auth', { body: { pin: PIN }, headers: APP }));
  assert.equal(stranger.status, 429, 'even the right PIN waits out the lock without a trusted device');
  assert.ok(Number(stranger.headers.get('retry-after')) > 0);

  const owner = await auth.POST(req('/api/auth', { body: { pin: PIN }, headers: APP, cookie: device }));
  assert.equal(owner.status, 200, 'the trusted device signs in despite the lock');

  const forged = await auth.POST(req('/api/auth', { body: { pin: PIN }, headers: APP, cookie: 'seyyahname_device=forged.token.value' }));
  assert.equal(forged.status, 429, 'a forged device cookie does not help');
});
