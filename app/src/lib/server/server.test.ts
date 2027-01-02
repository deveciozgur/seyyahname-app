import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { ApiError } from '@google/genai';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createStorage } from './storage.ts';
import { createSessionToken, revokeAllTokens, verifySessionToken } from './session.ts';
import { AI_PER_MINUTE, GLOBAL_MAX_FAILS, MAX_FAILS, WINDOW_MS, aiBusyMessage, clientIp, createAiQuota, createLimiter, filePersist, proxyTrace } from './rate-limit.ts';
import { chatInstruction, curriculumContext } from './coach-prompt.ts';
import { chatContents, GEMINI_PATIENCE_MS, GeminiError, geminiMessage, generateFeedbackJson, streamChat } from './gemini.ts';
import { contentSecurityPolicy, createNonce } from './csp.ts';
import { readBodyText, readJsonObject } from './body.ts';
import { APP_VERSION, configProblem, isSafeBaseUrl } from './env.ts';
import http from 'node:http';

const tmp = () => fs.mkdtemp(path.join(os.tmpdir(), 'seyyahname-'));

test('AI quota: a per-minute burst limit and a rolling daily limit, with the wait time', () => {
  let t = 1_000_000;
  const quota = createAiQuota(() => 20, () => t);
  for (let i = 0; i < AI_PER_MINUTE; i++) assert.equal(quota.take(), 0);
  const wait = quota.take();
  assert.ok(wait > 0 && wait <= 60_000, 'the 16th call in a minute waits');
  assert.match(aiBusyMessage(wait), /seconds/);
  t += 61_000;
  for (let i = AI_PER_MINUTE; i < 20; i++) assert.equal(quota.take(), 0);
  const day = quota.take();
  assert.ok(day > 60_000, 'the daily limit waits until the oldest call is 24 hours old');
  assert.match(aiBusyMessage(day), /Today's AI limit/);
  t += 24 * 60 * 60 * 1000;
  assert.equal(quota.take(), 0, 'calls older than 24 hours no longer count');
});

test('GEMINI_BASE_URL: only https or http on loopback receive the API key', () => {
  assert.equal(isSafeBaseUrl('https://proxy.example.com/v1'), true);
  assert.equal(isSafeBaseUrl('http://127.0.0.1:8080'), true);
  assert.equal(isSafeBaseUrl('http://localhost:9'), true);
  assert.equal(isSafeBaseUrl('http://evil.example.com'), false);
  assert.equal(isSafeBaseUrl('ftp://localhost'), false);
  assert.equal(isSafeBaseUrl('not a url'), false);
});

test('storage bootstraps an empty data folder from the templates', async () => {
  const dir = path.join(await tmp(), 'data');
  const s = createStorage(dir);
  const state = await s.read();
  assert.equal(state.version, 0);
  assert.deepEqual(state.sessions, []);
  const profile = JSON.parse(state.files['profile.json']);
  assert.equal(profile.sub_band, 'A1.1');
  assert.ok(Array.isArray(profile.can_do_mastered));
  assert.match(state.files['vocabulary.md'], /\| Date \| Original \| Upgraded \| Meaning \(TR\) \| CEFR \| Ease Factor \| Repetitions \| Interval Stage \| Next Review \| Example \| Mastered\? \|/);
  assert.match(state.files['error_ledger.md'], /## Active Errors[\s\S]*## Resolved/);
});

test('storage refuses files that vanish while the server runs, and a restart recreates them', async (t) => {
  t.mock.method(console, 'error', () => {});
  t.mock.method(console, 'warn', () => {});
  const dir = path.join(await tmp(), 'data');
  const s = createStorage(dir);
  await s.read();
  await fs.rm(dir, { recursive: true });
  await assert.rejects(s.read(), (e: any) => e.status === 503, 'no blank templates for the next save to build on');
  assert.equal(JSON.parse((await createStorage(dir).read()).files['profile.json']).sub_band, 'A1.1');
});

test('the version never goes backwards when .version is deleted', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const dir = await tmp();
  const s = createStorage(dir);
  await s.read();
  await s.save(0, { 'profile.json': '{"a":1}' });
  await fs.rm(path.join(dir, '.version'));
  const v = (await s.read()).version;
  assert.ok(v > 1_000_000, 'restarts far above any version an open tab holds');
  await assert.rejects(s.save(1, { 'profile.json': '{}' }), (e: any) => e.status === 409);
});

test('a save interrupted between renames is finished at the next start', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const dir = await tmp();
  await createStorage(dir).read();
  // What a process that died after the journal and before the renames leaves behind.
  await fs.writeFile(path.join(dir, 'profile.json.abcd1234.tmp'), '{"new":1}');
  await fs.writeFile(path.join(dir, 'vocabulary.md.abcd1234.tmp'), 'new vocab');
  await fs.writeFile(path.join(dir, '.commit.json'), JSON.stringify({ renames: [['profile.json.abcd1234.tmp', 'profile.json'], ['vocabulary.md.abcd1234.tmp', 'vocabulary.md'], ['../evil.tmp', '../evil']], version: 7 }));
  const state = await createStorage(dir).read();
  assert.equal(state.version, 7);
  assert.equal(JSON.parse(state.files['profile.json']).new, 1);
  assert.equal(state.files['vocabulary.md'], 'new vocab');
  assert.ok(!(await fs.readdir(dir)).some((n) => n.endsWith('.tmp') || n === '.commit.json'));
});

test('session logs need a plausible date', async () => {
  const dir = await tmp();
  const s = createStorage(dir);
  await s.read();
  await assert.rejects(s.save(0, { 'sessions/9999-99-99.md': 'x' }), (e: any) => e.status === 400);
  await assert.rejects(s.save(0, { 'sessions/2026-02-30.md': 'x' }), (e: any) => e.status === 400);
  await assert.rejects(s.save(0, { 'sessions/2099-01-01.md': 'x' }), (e: any) => e.status === 400);
});

test('storage never replaces existing files during bootstrap', async () => {
  const dir = await tmp();
  await fs.writeFile(path.join(dir, 'profile.json'), '{"sub_band":"B2.1","custom":1}');
  const s = createStorage(dir);
  assert.equal(JSON.parse((await s.read()).files['profile.json']).custom, 1);
});

test('storage saves atomically with a version check, whitelist and backups', async () => {
  const dir = await tmp();
  const s = createStorage(dir);
  await s.read();
  const r = await s.save(0, { 'profile.json': '{"a":1}', 'sessions/2026-10-17.md': '# day' });
  assert.deepEqual(r, { version: 1, saved: ['profile.json', 'sessions/2026-10-17.md'] });
  assert.equal(await s.readSession('2026-10-17'), '# day');
  await assert.rejects(s.save(0, { 'profile.json': '{}' }), (e: any) => e.status === 409 && e.extra.version === 1);
  await assert.rejects(s.save(1, { '../.env': 'x' }), (e: any) => e.status === 400);
  await assert.rejects(s.save(1, { 'profile.json': '[1]' }), (e: any) => e.status === 400);
  await assert.rejects(s.readSession('../../etc'), (e: any) => e.status === 400);
  const left = await fs.readdir(dir);
  assert.ok(!left.some((n) => n.endsWith('.tmp') || n === '.lock'), 'no temp or lock files remain');
  assert.equal((await fs.readdir(path.join(dir, 'backups'))).length, 1);
});

test('a daily backup can be restored, and the restore undone', async () => {
  const dir = await tmp();
  const s = createStorage(dir);
  await s.read();
  await s.save(0, { 'profile.json': '{"xp":1}' }); // the first save of the day copies the starting files
  const day = (await fs.readdir(path.join(dir, 'backups')))[0];
  await s.save(1, { 'profile.json': '{"xp":2}', 'sessions/2026-10-17.md': '# day' });
  assert.deepEqual((await s.listBackups()).map((b) => b.id), [day]);

  const r = await s.restoreBackup(day);
  assert.equal(r.version, 3, 'the version goes up, so other devices reload');
  const restored = await s.read();
  assert.notEqual(JSON.parse(restored.files['profile.json']).xp, 2);
  assert.deepEqual(restored.sessions, ['2026-10-17.md'], 'session logs stay');
  const [, undo] = (await s.listBackups()).map((b) => b.id);
  assert.match(undo, /^before-restore-\d{8}T\d{6}$/);

  await s.restoreBackup(undo);
  assert.equal(JSON.parse((await s.read()).files['profile.json']).xp, 2, 'undo brings back the replaced files');
  const undos = (await s.listBackups()).filter((b) => b.id.startsWith('before-restore'));
  assert.equal(undos.length, 2, 'a second restore keeps the first undo copy');

  await assert.rejects(s.restoreBackup('../..'), (e: any) => e.status === 400);
  await assert.rejects(s.restoreBackup('2001-01-01'), (e: any) => e.status === 404);
});

test('concurrent saves are serialised: exactly one wins per version', async () => {
  const dir = await tmp();
  const a = createStorage(dir);
  const b = createStorage(dir); // a second process on the same folder
  await a.read();
  const results = await Promise.allSettled([a.save(0, { 'profile.json': '{"by":"a"}' }), b.save(0, { 'profile.json': '{"by":"b"}' })]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal((await a.read()).version, 1);
});

test('session tokens verify, expire and reject tampering', async () => {
  process.env.APP_SECRET_PIN = 'pin-1234';
  process.env.APP_SESSION_SECRET = 'secret';
  const { token, maxAge } = await createSessionToken();
  assert.equal(maxAge, 7 * 86400);
  assert.equal((await verifySessionToken(token)) !== null, true);
  assert.equal(await verifySessionToken(`${token.slice(0, -2)}xx`), null);
  const old = await createSessionToken(undefined, Date.now() - 8 * 86400 * 1000);
  assert.equal((await verifySessionToken(old.token)) !== null, false);
  process.env.APP_SECRET_PIN = 'changed';
  assert.equal((await verifySessionToken(token)) !== null, false, 'a new PIN signs everyone out');
});

test('pin limiter locks an address after 5 failures and everyone after 30', () => {
  let t = 0;
  const l = createLimiter(() => t);
  for (let i = 1; i < MAX_FAILS; i++) assert.equal(l.fail('1.1.1.1'), 0);
  assert.equal(l.fail('1.1.1.1'), WINDOW_MS);
  assert.ok(l.wait('1.1.1.1') > 0);
  assert.equal(l.wait('2.2.2.2'), 0);
  t += WINDOW_MS + 1;
  assert.equal(l.wait('1.1.1.1'), 0);
  for (let i = 0; i < GLOBAL_MAX_FAILS; i++) l.fail(`10.0.0.${i}`);
  assert.ok(l.wait('3.3.3.3') > 0);
});

test('PIN and AI limits survive a restart through DATA_DIR/.limits.json', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'seyyahname-limits-'));
  const file = () => path.join(dir, '.limits.json');
  let t = 1_000_000;
  try {
    const before = createLimiter(() => t, filePersist('pin', file));
    for (let i = 0; i < MAX_FAILS; i++) before.fail('1.1.1.1');
    const quota = createAiQuota(() => 2, () => t, filePersist('ai', file));
    assert.equal(quota.take(), 0);
    assert.equal(quota.take(), 0);

    // A new process: fresh objects, the same file.
    const after = createLimiter(() => t, filePersist('pin', file));
    assert.ok(after.wait('1.1.1.1') > 0, 'the lockout is still in force');
    assert.equal(after.wait('2.2.2.2'), 0);
    assert.ok(createAiQuota(() => 2, () => t, filePersist('ai', file)).take() > 0, 'the daily allowance is not handed out again');
    assert.deepEqual(Object.keys(JSON.parse(await fs.readFile(file(), 'utf8'))).sort(), ['ai', 'pin'], 'both sections share the file');

    t += WINDOW_MS + 1;
    assert.equal(after.wait('1.1.1.1'), 0, 'and it still ends on time');

    // A damaged file or a missing folder never blocks a request.
    await fs.writeFile(file(), '{not json');
    assert.equal(createLimiter(() => t, filePersist('pin', file)).wait('1.1.1.1'), 0);
    const gone = createLimiter(() => t, filePersist('pin', () => path.join(dir, 'missing', '.limits.json')));
    for (let i = 0; i < MAX_FAILS; i++) gone.fail('3.3.3.3');
    assert.ok(gone.wait('3.3.3.3') > 0, 'without a data folder the limiter still works in memory');
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('clientIp trusts proxy headers only with TRUST_PROXY', (t) => {
  const saved = process.env.TRUST_PROXY;
  t.after(() => {
    if (saved === undefined) delete process.env.TRUST_PROXY;
    else process.env.TRUST_PROXY = saved;
  });
  const forged = new Headers({ 'x-forwarded-for': 'forged, 9.9.9.9', 'x-real-ip': '8.8.8.8' });
  assert.equal(clientIp(forged, true), '9.9.9.9', 'the last hop is the one the proxy added');
  assert.equal(clientIp(new Headers({ 'x-real-ip': '8.8.8.8' }), true), 'local', 'X-Real-IP alone is not trusted');
  assert.equal(clientIp(forged, false), 'local', 'without a proxy the headers are ignored');
  delete process.env.TRUST_PROXY;
  assert.equal(clientIp(forged), 'local');
  process.env.TRUST_PROXY = '1';
  assert.equal(clientIp(forged), '9.9.9.9');

  // The sign-in log says which header supplied the address.
  assert.deepEqual(proxyTrace(forged, true), { via: 'xff', hops: 2 });
  assert.deepEqual(proxyTrace(new Headers(), true), { via: 'none', hops: 0 });
  assert.deepEqual(proxyTrace(forged, false), { via: 'off', hops: 0 });
});

test('request bodies stop at the size limit, with or without Content-Length', async () => {
  const post = (body: BodyInit, headers: Record<string, string> = {}) => new Request('http://local/api', { method: 'POST', body, headers, duplex: 'half' } as RequestInit);
  assert.equal(await readBodyText(post('{"a":1}'), 100), '{"a":1}');
  assert.equal(await readBodyText(post('x'.repeat(101), { 'content-length': '101' }), 100), null, 'Content-Length over the limit');
  let pulled = 0;
  const endless = new ReadableStream<Uint8Array>({
    pull(controller) {
      pulled += 1;
      controller.enqueue(new Uint8Array(64));
    },
  });
  assert.equal(await readBodyText(post(endless), 1000), null, 'a chunked body without Content-Length');
  assert.ok(pulled < 100, `reading stopped early (${pulled} chunks)`);
  const ok = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('{"ü":'));
      controller.enqueue(new TextEncoder().encode('true}'));
      controller.close();
    },
  });
  assert.equal(await readBodyText(post(ok), 1000), '{"ü":true}');
});

test('JSON bodies map to 400/413 client errors, including a client that aborts mid-upload', async () => {
  const post = (body: BodyInit, headers: Record<string, string> = {}) => new Request('http://local/api', { method: 'POST', body, headers, duplex: 'half' } as RequestInit);
  assert.deepEqual(await readJsonObject(post('{"a":1}'), 100), { ok: true, data: { a: 1 } });
  assert.deepEqual(await readJsonObject(post('[1]'), 100), { ok: false, status: 400, error: 'The request body must be a JSON object.' });
  assert.deepEqual(await readJsonObject(post('{"a":'), 100), { ok: false, status: 400, error: 'The request body must be a JSON object.' });
  assert.deepEqual(await readJsonObject(post('x'.repeat(101), { 'content-length': '101' }), 100), { ok: false, status: 413, error: 'Request too large.' });
  const aborted = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('{"a":'));
      controller.error(new Error('client aborted'));
    },
  });
  assert.deepEqual(await readJsonObject(post(aborted), 1000), { ok: false, status: 400, error: 'The request body could not be read.' });
});

test('production refuses a missing session secret and a weak PIN', (t) => {
  const saved = { pin: process.env.APP_SECRET_PIN, secret: process.env.APP_SESSION_SECRET };
  t.after(() => {
    for (const [k, v] of [['APP_SECRET_PIN', saved.pin], ['APP_SESSION_SECRET', saved.secret]] as const) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });
  delete process.env.APP_SECRET_PIN;
  process.env.APP_SESSION_SECRET = 'secret';
  assert.match(configProblem(false), /APP_SECRET_PIN is not set/);
  assert.match(configProblem(true), /APP_SECRET_PIN is not set/);
  process.env.APP_SECRET_PIN = 'change-me';
  assert.equal(configProblem(false), '', 'development accepts the example PIN');
  assert.match(configProblem(true), /too weak/);
  process.env.APP_SECRET_PIN = '1234567';
  assert.match(configProblem(true), /too weak/);
  process.env.APP_SECRET_PIN = '12345678';
  assert.equal(configProblem(true), '');
  delete process.env.APP_SESSION_SECRET;
  assert.match(configProblem(true), /APP_SESSION_SECRET is not set/);
  assert.equal(configProblem(false), '');
});

test('the app version comes from package.json', async () => {
  const pkg = JSON.parse(await fs.readFile(new URL('../../../package.json', import.meta.url), 'utf8'));
  assert.equal(APP_VERSION, pkg.version);
});

test('curriculum context follows the active band and points Polish to the next one', () => {
  const ctx = curriculumContext({ sub_band: 'A1.1', curriculum: { band: 'A1.2', evidence: { 'A1.2-CD1': { count: 2 } } }, can_do_mastered: [] });
  assert.match(ctx, /active sub-band A1\.2/);
  assert.match(ctx, /A1\.2-CD1 \[speaking, 2\/3\]/);
  assert.match(ctx, /move the learner toward A2\.1/);
  assert.match(ctx, /no relative clauses/);
  assert.match(curriculumContext({ sub_band: 'C1.1' }), /nuanced, idiomatic/);
});

test('the chat asks for Turkish meanings in the save block, at every level', () => {
  for (const band of ['A1.1', 'C1.1']) {
    const text = chatInstruction({ sub_band: band }, '{}');
    const sample = JSON.parse(/```save\n(.*)\n```/.exec(text)?.[1] ?? 'null');
    assert.equal(sample?.words[0].meaning, 'kısa Türkçe anlam', 'the sample the model copies shows a Turkish meaning');
    assert.match(text, /"meaning" is always in Turkish, at every level/);
    assert.doesNotMatch(text, /short English meaning/);
  }
});

test('the chat spells out the labelled reply sections in order and asks for no progress numbers', () => {
  const text = chatInstruction({ sub_band: 'A1.1' }, '{"xp":0}');
  const format = text.slice(text.indexOf('## Reply format in this chat'), text.indexOf('## Saving from this chat'));
  const at = ['💪 **Strength Recognition:**', '🔁 **Natural Recast:**', '✨ **Polish:**', '💎 **Vocabulary Upgrade:**', '🗣️ **Phonetic Tip:**', '🎯 **Your turn:**'].map((label) => format.indexOf(label));
  assert.ok(at.every((n, i) => n > (i ? at[i - 1] : 0)), `labels in order: ${at.join(', ')}`);
  assert.match(format, /Leave out the Session Progress Footprint/);
  assert.ok(text.indexOf('```save') > text.indexOf('## Saving from this chat'), 'the save block comes after the format');
});

test('chat contents keep user/model turns and start with the learner', () => {
  const c = chatContents([
    { role: 'assistant', content: 'hi' },
    { role: 'user', content: ' hello ' },
    { role: 'assistant', content: '' },
    { role: 'assistant', content: 'welcome' },
  ]);
  assert.deepEqual(c, [
    { role: 'user', parts: [{ text: 'hello' }] },
    { role: 'model', parts: [{ text: 'welcome' }] },
  ]);
});

/** Points the Gemini client at a local stand-in server for one test and restores the env afterwards. */
async function standInGemini(t: TestContext, handler: http.RequestListener) {
  const server = http.createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const saved = { key: process.env.GEMINI_API_KEY, base: process.env.GEMINI_BASE_URL, model: process.env.GEMINI_MODEL };
  t.after(() => {
    for (const [k, v] of [['GEMINI_API_KEY', saved.key], ['GEMINI_BASE_URL', saved.base], ['GEMINI_MODEL', saved.model]] as const) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });
  const { port } = server.address() as { port: number };
  process.env.GEMINI_API_KEY = 'test-key';
  process.env.GEMINI_BASE_URL = `http://127.0.0.1:${port}`;
  delete process.env.GEMINI_MODEL;
}

test('Gemini requests use v1beta, where the default -latest model alias exists', async (t) => {
  const seen: string[] = [];
  await standInGemini(t, (req, res) => {
    seen.push(req.url ?? '');
    req.resume();
    req.on('end', () => {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ text: '{"ok":true}' }] }, finishReason: 'STOP' }], modelVersion: 'stand-in' }));
    });
  });
  const out = await generateFeedbackJson('system', 'prompt');
  assert.equal(out.text, '{"ok":true}');
  assert.match(seen[0], /^\/v1beta\/models\/gemini-flash-latest:generateContent/);
});

test('geminiMessage logs the raw Gemini error but does not return it', (t) => {
  const logged = t.mock.method(console, 'error', () => {});
  const secret = 'upstream detail req-id=abc123 https://internal.example/path';
  const out = geminiMessage(new ApiError({ message: secret, status: 500 }));
  assert.equal(out, 'Gemini error (500). Please try again');
  assert.ok(!out.includes('abc123'));
  assert.ok(!geminiMessage(new Error(secret)).includes('abc123'), 'network errors are generic too');
  assert.match(geminiMessage(new ApiError({ message: 'quota', status: 429 })), /rate limit/);
  assert.ok(logged.mock.calls.some((c) => c.arguments.some((a) => String(a).includes('abc123'))), 'the detail is logged');
});

test('a feedback request stops upstream when the client aborts', async (t) => {
  t.mock.method(console, 'error', () => {});
  let arrived!: () => void;
  const reached = new Promise<void>((resolve) => (arrived = resolve));
  let closed!: () => void;
  const upstreamClosed = new Promise<void>((resolve) => (closed = resolve));
  await standInGemini(t, (req, res) => {
    req.resume();
    res.on('close', () => closed()); // never answers: only an abort ends this request
    arrived();
  });
  const ac = new AbortController();
  const pending = generateFeedbackJson('system', 'prompt', undefined, ac.signal);
  await reached;
  ac.abort();
  await assert.rejects(pending, (e: unknown) => e instanceof GeminiError);
  await upstreamClosed;
});

/** A stand-in Gemini that answers 503 for the default model and a normal reply for any other. Returns the paths seen. */
async function busyPrimary(t: TestContext, busyStatus = 503) {
  const seen: string[] = [];
  const saved = process.env.GEMINI_FALLBACK_MODEL;
  t.after(() => {
    if (saved === undefined) delete process.env.GEMINI_FALLBACK_MODEL;
    else process.env.GEMINI_FALLBACK_MODEL = saved;
  });
  delete process.env.GEMINI_FALLBACK_MODEL;
  t.mock.method(console, 'error', () => {});
  await standInGemini(t, (req, res) => {
    const url = req.url ?? '';
    seen.push(url.split('?')[0]);
    req.resume();
    req.on('end', () => {
      const model = /\/models\/([^:]+):/.exec(url)?.[1] ?? '';
      if (model === 'gemini-flash-latest') {
        res.statusCode = busyStatus;
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ error: { code: busyStatus, message: 'This model is currently experiencing high demand.', status: 'UNAVAILABLE' } }));
        return;
      }
      const reply = { candidates: [{ content: { role: 'model', parts: [{ text: `{"from":"${model}"}` }] }, finishReason: 'STOP' }], modelVersion: model };
      if (url.includes(':streamGenerateContent')) {
        res.setHeader('content-type', 'text/event-stream');
        res.end(`data: ${JSON.stringify(reply)}\n\n`);
      } else {
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify(reply));
      }
    });
  });
  return seen;
}

test('a 503 from the Gemini model moves the feedback request to the fallback model once', async (t) => {
  const seen = await busyPrimary(t);
  let counted = 0;
  const out = await generateFeedbackJson('system', 'prompt', undefined, undefined, () => counted++);
  assert.equal(out.text, '{"from":"gemini-3.5-flash-lite"}');
  assert.equal(out.model, 'gemini-3.5-flash-lite');
  assert.deepEqual(seen, ['/v1beta/models/gemini-flash-latest:generateContent', '/v1beta/models/gemini-3.5-flash-lite:generateContent']);
  assert.equal(counted, 0, 'the call that got the 503 is not counted twice');

  process.env.GEMINI_FALLBACK_MODEL = 'another-model';
  assert.equal((await generateFeedbackJson('system', 'prompt')).model, 'another-model');
});

test('the fallback can be turned off', async (t) => {
  const seen = await busyPrimary(t);
  for (const off of ['off', 'OFF', 'gemini-flash-latest']) {
    process.env.GEMINI_FALLBACK_MODEL = off;
    seen.length = 0;
    await assert.rejects(generateFeedbackJson('system', 'prompt'), (e: unknown) => e instanceof GeminiError && e.message === 'Gemini error (503). Please try again');
    assert.equal(seen.length, 1, off);
  }
});

test('a used-up quota (429) uses the fallback too; a missing model or a rejected key does not', async (t) => {
  const seen = await busyPrimary(t, 429);
  assert.equal((await generateFeedbackJson('system', 'prompt')).model, 'gemini-3.5-flash-lite');
  assert.equal(seen.length, 2);
  process.env.GEMINI_FALLBACK_MODEL = 'off';
  await assert.rejects(generateFeedbackJson('system', 'prompt'), (e: unknown) => e instanceof GeminiError && /rate limit/.test(e.message));

  for (const [status, message] of [[404, /"gemini-flash-latest" was not found\. Check GEMINI_MODEL/], [403, /rejected the API key/]] as const) {
    const calls = await busyPrimary(t, status);
    await assert.rejects(generateFeedbackJson('system', 'prompt'), (e: unknown) => e instanceof GeminiError && message.test(e.message));
    assert.equal(calls.length, 1, String(status));
  }
});

test('a 503 before the first word moves the chat stream to the fallback model', async (t) => {
  const seen = await busyPrimary(t);
  const chunks: string[] = [];
  for await (const text of streamChat('system', [{ role: 'user', parts: [{ text: 'hello' }] }], new AbortController().signal)) chunks.push(text);
  assert.deepEqual(chunks, ['{"from":"gemini-3.5-flash-lite"}']);
  assert.deepEqual(seen, ['/v1beta/models/gemini-flash-latest:streamGenerateContent', '/v1beta/models/gemini-3.5-flash-lite:streamGenerateContent']);

  process.env.GEMINI_FALLBACK_MODEL = 'off';
  await assert.rejects(async () => {
    for await (const _ of streamChat('system', [{ role: 'user', parts: [{ text: 'hello' }] }], new AbortController().signal)) void _;
  }, (e: unknown) => e instanceof GeminiError && /Gemini error \(503\)/.test(e.message));
});

/**
 * A stand-in Gemini whose default model keeps the learner waiting: `silent` never answers, `headers` opens the
 * stream and sends nothing, `late` sends a first word at once and the rest after the patience has run out.
 */
async function slowPrimary(t: TestContext, how: 'silent' | 'headers' | 'late') {
  const saved = { ...GEMINI_PATIENCE_MS };
  const fallback = process.env.GEMINI_FALLBACK_MODEL;
  delete process.env.GEMINI_FALLBACK_MODEL;
  Object.assign(GEMINI_PATIENCE_MS, { chat: 150, feedback: 150 });
  t.after(() => {
    Object.assign(GEMINI_PATIENCE_MS, saved);
    if (fallback !== undefined) process.env.GEMINI_FALLBACK_MODEL = fallback;
  });
  const logged: string[] = [];
  t.mock.method(console, 'error', (m: unknown) => void logged.push(String(m)));
  let closed = 0;
  await standInGemini(t, (req, res) => {
    const url = req.url ?? '';
    const model = /\/models\/([^:]+):/.exec(url)?.[1] ?? '';
    const reply = (text: string) => JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ text }] }, finishReason: 'STOP' }], modelVersion: model });
    const stream = url.includes(':streamGenerateContent');
    req.resume();
    req.on('end', () => {
      if (model === 'gemini-flash-latest') {
        res.on('close', () => closed++);
        if (how === 'silent') return;
        res.setHeader('content-type', 'text/event-stream');
        res.flushHeaders();
        if (how === 'headers') return;
        res.write(`data: ${reply('first ')}\n\n`);
        setTimeout(() => res.end(`data: ${reply('second')}\n\n`), 400);
        return;
      }
      res.setHeader('content-type', stream ? 'text/event-stream' : 'application/json');
      res.end(stream ? `data: ${reply(model)}\n\n` : reply(model));
    });
  });
  const chat = async () => {
    const chunks: string[] = [];
    for await (const text of streamChat('system', [{ role: 'user', parts: [{ text: 'hello' }] }], new AbortController().signal)) chunks.push(text);
    return chunks;
  };
  return { chat, logged, closed: () => closed };
}

test('a model that keeps the learner waiting hands the chat to the fallback, and its call is stopped', async (t) => {
  for (const how of ['silent', 'headers'] as const) {
    const s = await slowPrimary(t, how);
    assert.deepEqual(await s.chat(), ['gemini-3.5-flash-lite'], how);
    assert.deepEqual(s.logged, ['Gemini model "gemini-flash-latest" gave no answer in 0.15 s; trying "gemini-3.5-flash-lite"']);
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(s.closed(), 1, `${how}: the slow call is closed`);
  }
});

test('a chat reply that has started is not cut off, however long it takes', async (t) => {
  const s = await slowPrimary(t, 'late');
  assert.deepEqual(await s.chat(), ['first ', 'second']);
  assert.deepEqual(s.logged, []);
});

test('slow feedback moves to the fallback too', async (t) => {
  const s = await slowPrimary(t, 'silent');
  assert.equal((await generateFeedbackJson('system', 'prompt')).model, 'gemini-3.5-flash-lite');
  assert.equal(s.logged.length, 1);
});

test('a retry the AI quota refuses keeps its own error', async (t) => {
  await busyPrimary(t, 400);
  const quota = new Error('daily limit');
  await assert.rejects(generateFeedbackJson('system', 'prompt', { type: 'object' }, undefined, () => { throw quota; }), (e: unknown) => e === quota);
});

test('the last model in line has no patience limit', async (t) => {
  const s = await slowPrimary(t, 'silent');
  process.env.GEMINI_FALLBACK_MODEL = 'off';
  t.after(() => delete process.env.GEMINI_FALLBACK_MODEL);
  const stop = new AbortController();
  setTimeout(() => stop.abort(), 400);
  const started = Date.now();
  for await (const _ of streamChat('system', [{ role: 'user', parts: [{ text: 'hello' }] }], stop.signal)) void _;
  assert.ok(Date.now() - started >= 350, 'it waited until the caller stopped it');
  assert.deepEqual(s.logged, []);
});

test('the CSP runs scripts only with the nonce and loads nothing from other origins', () => {
  const a = createNonce();
  assert.notEqual(a, createNonce());
  const prod = contentSecurityPolicy(a, false);
  assert.ok(prod.includes(`script-src 'self' 'nonce-${a}' 'strict-dynamic';`), prod);
  assert.doesNotMatch(prod, /unsafe-eval|script-src[^;]*unsafe-inline|https?:|\*/);
  for (const d of ["default-src 'self'", "connect-src 'self'", "img-src 'self' data: blob:", "object-src 'none'", "frame-ancestors 'none'", "base-uri 'self'"]) assert.ok(prod.includes(d), d);
  assert.match(contentSecurityPolicy(a, true), /'unsafe-eval'/);
});

test('sign-out-everywhere fails closed when its cut-off file is damaged', async (t) => {
  const dir = await tmp();
  const saved = { pin: process.env.APP_SECRET_PIN, secret: process.env.APP_SESSION_SECRET, data: process.env.DATA_DIR };
  t.after(async () => {
    for (const [k, v] of [['APP_SECRET_PIN', saved.pin], ['APP_SESSION_SECRET', saved.secret], ['DATA_DIR', saved.data]] as const) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    await fs.rm(dir, { recursive: true, force: true });
  });
  Object.assign(process.env, { APP_SECRET_PIN: 'pin-1234', APP_SESSION_SECRET: 'secret', DATA_DIR: dir });
  t.mock.method(console, 'error', () => {});
  const { token } = await createSessionToken(undefined, Date.now() - 5000);
  assert.equal((await verifySessionToken(token)) !== null, true, 'no cut-off file: nothing is revoked');
  await revokeAllTokens();
  assert.equal((await verifySessionToken(token)) !== null, false);
  assert.deepEqual((await fs.readdir(dir)).filter((f) => f.endsWith('.tmp')), [], 'no temporary file is left');
  const fresh = await createSessionToken(undefined, Date.now() + 2000);
  assert.equal((await verifySessionToken(fresh.token)) !== null, true);
  await fs.writeFile(path.join(dir, '.sessions-valid-after'), '');
  assert.equal((await verifySessionToken(fresh.token)) !== null, false, 'a damaged file signs everyone out instead of reviving old tokens');
});
