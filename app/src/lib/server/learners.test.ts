// Several learners on one server (ARCH-1): the owner adds them, each PIN opens its own files, and the owner's
// files stay where they always were. Runs in its own process, so the singletons start fresh.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { NextRequest } from 'next/server';

const OWNER_PIN = 'owner-test-pin';
let dir: string;
let auth: typeof import('../../app/api/auth/route.ts');
let state: typeof import('../../app/api/state/route.ts');
let learners: typeof import('../../app/api/learners/route.ts');
let gate: typeof import('../../proxy.ts');
let http: typeof import('./http.ts');
let limits: typeof import('./rate-limit.ts');

before(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'seyyahname-learners-'));
  Object.assign(process.env, { APP_SECRET_PIN: OWNER_PIN, APP_SESSION_SECRET: 'learner-test-secret', DATA_DIR: dir, GEMINI_API_KEY: '', AI_DAILY_LIMIT: '4' });
  delete process.env.TRUST_PROXY;
  [auth, state, learners, gate, http, limits] = await Promise.all([
    import('../../app/api/auth/route.ts'),
    import('../../app/api/state/route.ts'),
    import('../../app/api/learners/route.ts'),
    import('../../proxy.ts'),
    import('./http.ts'),
    import('./rate-limit.ts'),
  ]);
});

const APP = { 'x-requested-with': 'seyyahname' };
const req = (url: string, init: { method?: string; body?: unknown; cookie?: string } = {}) =>
  new NextRequest(new URL(url, 'http://localhost'), {
    method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
    headers: { ...APP, ...(init.body === undefined ? {} : { 'content-type': 'application/json' }), ...(init.cookie ? { cookie: init.cookie } : {}) },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });

/** Signs in and returns the session cookie, or the status when the PIN is refused. */
async function signIn(pin: string): Promise<string> {
  const res = await auth.POST(req('/api/auth', { body: { pin } }));
  if (res.status !== 200) return `refused:${res.status}`;
  return res.headers.getSetCookie().map((l) => l.split(';')[0]).join('; ');
}
const status = async (cookie: string) => (await auth.GET(req('/api/auth', { cookie }))).json();
const files = async (cookie: string) => (await state.GET(req('/api/state', { cookie }))).json();

test('the owner adds a learner, and each PIN opens its own files', async () => {
  const owner = await signIn(OWNER_PIN);
  assert.deepEqual({ ...(await status(owner)), version: '', model: '' }, { authenticated: true, ai: false, model: '', version: '', learner: 'owner', owner: true, name: '' });
  assert.deepEqual((await (await learners.GET(req('/api/learners', { cookie: owner }))).json()).learners, []);

  // Names and PINs are checked: a short PIN, the owner's PIN and a PIN in use are refused.
  assert.equal((await learners.POST(req('/api/learners', { cookie: owner, body: { name: 'Ayşe', pin: 'short' } }))).status, 400);
  assert.equal((await learners.POST(req('/api/learners', { cookie: owner, body: { name: 'Ayşe', pin: OWNER_PIN } }))).status, 409);
  const added = await learners.POST(req('/api/learners', { cookie: owner, body: { name: '  Ayşe  ', pin: 'ayse-first-pin' } }));
  assert.equal(added.status, 201);
  const ayse = await added.json();
  assert.equal(ayse.name, 'Ayşe');
  assert.equal(ayse.pin, undefined, 'the PIN hash never leaves the server');
  assert.equal((await learners.POST(req('/api/learners', { cookie: owner, body: { name: 'Yılmaz', pin: 'ayse-first-pin' } }))).status, 409);
  assert.equal((await learners.POST(req('/api/learners', { cookie: owner, body: { name: 'ayşe', pin: 'another-good-pin' } }))).status, 409);
  const stored = await fs.readFile(path.join(dir, 'learners.json'), 'utf8');
  assert.ok(!stored.includes('ayse-first-pin'), 'the PIN is stored as a hash');

  const learner = await signIn('ayse-first-pin');
  const who = await status(learner);
  assert.deepEqual([who.learner, who.owner, who.name], [ayse.id, false, 'Ayşe']);
  assert.equal((await gate.proxy(req('/vault', { cookie: learner }))).status, 200, 'the page gate lets the learner in');

  // The learner's save lands in their folder; the owner's files do not change.
  const mine = await files(learner);
  const profile = JSON.parse(mine.files['profile.json']);
  profile.interests = ['chess'];
  const saved = await state.PUT(req('/api/state', { method: 'PUT', cookie: learner, body: { version: mine.version, files: { 'profile.json': JSON.stringify(profile) } } }));
  assert.equal(saved.status, 200);
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(dir, 'learners', ayse.id, 'profile.json'), 'utf8')).interests, ['chess']);
  assert.deepEqual(JSON.parse((await files(owner)).files['profile.json']).interests, []);
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(dir, 'profile.json'), 'utf8')).interests, [], "the owner's files stay in DATA_DIR itself");

  // Only the owner manages learners.
  for (const call of [learners.GET(req('/api/learners', { cookie: learner })), learners.POST(req('/api/learners', { cookie: learner, body: { name: 'X', pin: 'some-long-pin' } })), learners.DELETE(req('/api/learners', { method: 'DELETE', cookie: learner, body: { id: ayse.id } }))]) {
    assert.equal((await call).status, 403);
  }
});

test('a new PIN and a removal end the learner\'s sessions; the files of a removed learner are kept', async () => {
  const owner = await signIn(OWNER_PIN);
  const { learners: list } = await (await learners.GET(req('/api/learners', { cookie: owner }))).json();
  const ayse = list[0];
  const before = await signIn('ayse-first-pin');
  assert.equal((await status(before)).authenticated, true);

  assert.equal((await learners.PATCH(req('/api/learners', { method: 'PATCH', cookie: owner, body: { id: ayse.id, pin: 'ayse-second-pin', name: 'Ayşe Y.' } }))).status, 200);
  assert.equal((await status(before)).authenticated, false, 'the old session stops with the PIN reset');
  assert.equal(await signIn('ayse-first-pin'), 'refused:401');
  await new Promise((r) => setTimeout(r, 1100)); // tokens carry whole seconds
  const after = await signIn('ayse-second-pin');
  assert.equal((await status(after)).name, 'Ayşe Y.');

  // "Sign out other devices" for a learner ends that learner's sessions only.
  const again = await auth.DELETE(req('/api/auth?all=1', { method: 'DELETE', cookie: after }));
  assert.equal(again.status, 200);
  assert.equal((await status(after)).authenticated, false);
  assert.equal((await status(owner)).authenticated, true, 'the owner stays signed in');
  const fresh = again.headers.getSetCookie().map((l) => l.split(';')[0]).join('; ');
  assert.equal((await status(fresh)).authenticated, true);

  const removed = await learners.DELETE(req('/api/learners', { method: 'DELETE', cookie: owner, body: { id: ayse.id } }));
  assert.deepEqual((await removed.json()).learners, []);
  assert.equal((await status(fresh)).authenticated, false);
  assert.equal(await signIn('ayse-second-pin'), 'refused:401');
  assert.equal((await gate.proxy(req('/vault', { cookie: fresh }))).status, 307, 'a removed learner is sent to the lock screen');
  const kept = (await fs.readdir(path.join(dir, 'learners'))).filter((n) => n.startsWith(`.removed-${ayse.id}-`));
  assert.equal(kept.length, 1);
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(dir, 'learners', kept[0], 'profile.json'), 'utf8')).interests, ['chess']);
  assert.equal((await status(owner)).authenticated, true);
});

test('AI quota: with added learners, one learner gets at most half of the daily limit', async () => {
  // Nobody added: the owner may use the whole limit (4 in this test).
  assert.doesNotThrow(() => http.assertAiQuota('owner'));
  const owner = await signIn(OWNER_PIN);
  const added = await (await learners.POST(req('/api/learners', { cookie: owner, body: { name: 'Yılmaz', pin: 'yilmaz-long-pin' } }))).json();
  assert.doesNotThrow(() => http.assertAiQuota(added.id));
  assert.doesNotThrow(() => http.assertAiQuota(added.id));
  assert.throws(() => http.assertAiQuota(added.id), (e: { status?: number }) => e.status === 429, 'the learner used their half');
  assert.doesNotThrow(() => http.assertAiQuota('owner'), 'the owner still has calls');
  assert.throws(() => http.assertAiQuota('owner'), (e: { status?: number }) => e.status === 429, 'the shared daily limit still holds');
  assert.ok(limits.aiShare.wait(added.id, 2) > 0);
  assert.deepEqual(Object.keys(JSON.parse(await fs.readFile(path.join(dir, '.limits.json'), 'utf8')).aiLearners).sort(), [added.id, 'owner'].sort());
});
