// End-to-end check of the built app (`npm run test:e2e`, after `npm run build`): starts the standalone server
// on its own port with a throwaway data folder and a generated PIN, then walks one learner's path over HTTP:
// lock screen, wrong PIN, sign-in, a graded reading task, a new word, the backup zip, a restore and sign-out.
// It runs once with the file store and once with DATA_STORE=sqlite. No browser and no Gemini key: the AI
// routes are covered by the unit tests with a stand-in.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const serverJs = path.join(appDir, '.next', 'standalone', 'server.js');
const PORT = Number(process.env.E2E_PORT ?? 3199);
const base = `http://127.0.0.1:${PORT}`;
const APP_HEADER = { 'content-type': 'application/json', 'x-requested-with': 'seyyahname' };

if (!fs.existsSync(serverJs)) {
  console.error('e2e: .next/standalone/server.js is missing. Run `npm run build` first.');
  process.exit(1);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const status = async (url, init) => (await fetch(base + url, { redirect: 'manual', ...init })).status;

async function waitUntilUp(child) {
  for (let i = 0; i < 120; i++) {
    if (child.exitCode !== null) throw new Error(`the server stopped with exit code ${child.exitCode}`);
    try {
      if ((await fetch(base + '/api/health')).ok) return;
    } catch {
      /* not listening yet */
    }
    await sleep(250);
  }
  throw new Error('the server did not answer /api/health within 30 seconds');
}

async function run(store) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), `seyyahname-e2e-${store}-`));
  const pin = `e2e-${crypto.randomBytes(6).toString('hex')}`;
  const env = {
    ...process.env,
    NODE_ENV: 'production',
    PORT: String(PORT),
    HOSTNAME: '127.0.0.1',
    APP_SECRET_PIN: pin,
    APP_SESSION_SECRET: crypto.randomBytes(32).toString('hex'),
    DATA_DIR: dataDir,
    DATA_STORE: store === 'sqlite' ? 'sqlite' : '',
    SITE_URL: base,
    GEMINI_API_KEY: '',
    TRUST_PROXY: '',
  };
  let output = '';
  const child = spawn(process.execPath, [serverJs], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.on('data', (chunk) => (output += chunk));
  child.stderr.on('data', (chunk) => (output += chunk));
  const step = (name) => console.log(`  ok  [${store}] ${name}`);

  try {
    await waitUntilUp(child);

    // Signed out: the lock screen is public, everything else is closed.
    assert.deepEqual(await (await fetch(base + '/api/health')).json(), { ok: true });
    const unlock = await fetch(base + '/unlock');
    assert.equal(unlock.status, 200);
    assert.match(unlock.headers.get('content-security-policy') ?? '', /script-src [^;]*'nonce-/, 'the lock screen sends a nonce CSP');
    const home = await fetch(base + '/', { redirect: 'manual' });
    assert.equal(home.status, 307);
    assert.match(home.headers.get('location') ?? '', /\/unlock$/);
    assert.equal(await status('/api/state'), 401);
    assert.equal(await status('/api/backup'), 401);
    const signedOut = await (await fetch(base + '/api/auth')).json();
    assert.equal(signedOut.authenticated, false);
    assert.ok(!signedOut.version, 'signed-out visitors do not get the version');
    step('signed out: health, lock screen CSP, redirect, closed routes');

    // The PIN gate.
    assert.equal(await status('/api/auth', { method: 'POST', headers: APP_HEADER, body: JSON.stringify({ pin: `${pin}-wrong` }) }), 401);
    assert.notEqual(await status('/api/auth', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pin }) }), 200, 'a sign-in without the app header is refused');
    const auth = await fetch(base + '/api/auth', { method: 'POST', headers: APP_HEADER, body: JSON.stringify({ pin }) });
    assert.equal(auth.status, 200);
    const cookie = auth.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    assert.ok(cookie, 'sign-in sets a session cookie');
    const headers = { ...APP_HEADER, cookie };
    const getJson = async (url) => {
      const res = await fetch(base + url, { headers });
      assert.equal(res.status, 200, `GET ${url}`);
      return res.json();
    };
    const post = async (url, body) => {
      const res = await fetch(base + url, { method: 'POST', headers, body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      assert.equal(res.status, 200, `POST ${url}: ${JSON.stringify(data).slice(0, 300)}`);
      return data;
    };
    step('wrong PIN refused, sign-in sets the cookie');

    // Signed in: pages render and the state is the blank template.
    // Every signed-in page answers with its title, its own script nonce and a response no CDN may keep. The server
    // sends only the page frame (the views load the learner's files in the browser), so what a page shows is not
    // checked here: that needs a browser.
    for (const [page, title] of [['/', 'Studio'], ['/vault', 'Vault'], ['/curriculum', 'Curriculum &amp; Roadmap'], ['/archive', 'Archive'], ['/coach', 'Coach']]) {
      const res = await fetch(base + page, { headers: { cookie }, redirect: 'manual' });
      assert.equal(res.status, 200, page);
      const html = await res.text();
      assert.match(html, new RegExp(`<title>${title} \\| Seyyahname</title>`), `${page}: title`);
      const nonce = /'nonce-([^']+)'/.exec(res.headers.get('content-security-policy') ?? '')?.[1];
      assert.ok(nonce && html.includes(`nonce="${nonce}"`), `${page}: scripts carry the response's nonce`);
      assert.match(res.headers.get('cache-control') ?? '', /no-store|private/, `${page}: not cacheable by a CDN`);
    }
    const who = await getJson('/api/auth');
    assert.equal(who.authenticated, true);
    assert.match(who.version, /^\d+\.\d+\.\d+$/);
    const fresh = await getJson('/api/state');
    const freshProfile = JSON.parse(fresh.files['profile.json']);
    assert.equal(freshProfile.gamification.xp_total, 0);
    assert.equal(await status('/api/state', { method: 'PUT', headers, body: JSON.stringify({ base: fresh.version, files: {} }) }), 410);
    step('pages answer with title, nonce and no-store; the state is the template; PUT /api/state is retired');

    // A reading task, graded and saved by the server. The client sends answers only.
    const task = await post('/api/coach', { op: 'task', args: { skill: 'reading', taskId: 'r-a1-museum', answers: { 1: 'Friday', 2: 1, 3: 1, 4: '8', 5: 'no' }, score: 0, level: 'C2' } });
    assert.ok(task.version > fresh.version, 'a save raises the version');
    const afterTask = await getJson('/api/state');
    const profile = JSON.parse(afterTask.files['profile.json']);
    assert.ok(profile.gamification.xp_total > 0, 'the task earned XP');
    assert.equal(profile.skill_bands.reading, 'A1.1', 'one task does not move the sub-band');
    assert.equal(profile.progress.reading['A1.1'].transactional, 'r-a1-museum', 'the transactional slot is filled at 100%');
    assert.match(afterTask.files['vocabulary.md'], /\|\s*entry\s*\|/, "the task's key words are in the vault");
    assert.equal(afterTask.sessions.length, 1, 'the day has a session log');
    step('reading task graded on the server: XP, function slot, key words, session log');

    // A word added by hand, then the off-server backup.
    await post('/api/coach', { op: 'addVocabulary', args: { entries: [{ word: 'lighthouse', meaning: 'a tower with a light for ships', cefr: 'A2', example: 'The lighthouse is on the hill.' }] } });
    const afterWord = await getJson('/api/state');
    assert.match(afterWord.files['vocabulary.md'], /lighthouse/);
    const zip = await fetch(base + '/api/backup', { headers });
    assert.equal(zip.status, 200);
    assert.equal(zip.headers.get('content-type'), 'application/zip');
    const bytes = Buffer.from(await zip.arrayBuffer());
    assert.equal(bytes.subarray(0, 2).toString('latin1'), 'PK', 'the backup is a zip');
    assert.ok(bytes.includes(Buffer.from('lighthouse')), 'the zip holds the current vocabulary');
    step('new word saved; the backup zip holds it');

    // Restore the start-of-day backup: back to the template, and the restore can be undone.
    const { backups } = await getJson('/api/restore');
    assert.ok(backups.length >= 1, 'the first save of the day made a backup');
    const day = backups.find((b) => /^\d{4}-\d{2}-\d{2}$/.test(b.id));
    assert.ok(day, 'a daily backup is listed');
    await post('/api/restore', { id: day.id });
    const restored = await getJson('/api/state');
    assert.equal(JSON.parse(restored.files['profile.json']).gamification.xp_total, 0, 'the restore brought the blank profile back');
    assert.doesNotMatch(restored.files['vocabulary.md'], /lighthouse/);
    assert.ok(restored.version > afterWord.version, 'a restore raises the version');
    const undo = (await getJson('/api/restore')).backups.find((b) => b.id.startsWith('before-restore-'));
    assert.ok(undo, 'the restore kept an undo copy');
    step('restore of the daily backup, with an undo copy');

    // Sign out: the same cookie no longer opens anything once the browser drops it.
    const out = await fetch(base + '/api/auth', { method: 'DELETE', headers });
    assert.equal(out.status, 200);
    assert.match(out.headers.getSetCookie().join(';'), /Max-Age=0|Expires=Thu, 01 Jan 1970/i, 'sign-out clears the session cookie');
    assert.equal(await status('/api/state'), 401);
    step('sign-out clears the cookie');

    if (store === 'sqlite') assert.ok(fs.existsSync(path.join(dataDir, 'seyyahname.db')), 'the SQLite store wrote its database');
    else assert.ok(fs.existsSync(path.join(dataDir, 'profile.json')), 'the file store wrote profile.json');
  } catch (err) {
    console.error(`\ne2e [${store}] failed. Server output:\n${output.slice(-3000)}`);
    throw err;
  } finally {
    child.kill();
    await new Promise((resolve) => (child.exitCode !== null ? resolve() : child.once('exit', resolve)));
    fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

for (const store of ['files', 'sqlite']) await run(store);
console.log('e2e: all checks passed');
