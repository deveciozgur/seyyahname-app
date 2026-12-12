// Coaching actions on the server (POST /api/coach): the route runs the core store on the signed-in learner's files.
// Runs in its own process, so the singletons start fresh.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { clock, dayIn, setTimeZone, today } from '../core/util.ts';

const PIN = 'coach-test-pin';
let dir: string;
let auth: typeof import('../../app/api/auth/route.ts');
let state: typeof import('../../app/api/state/route.ts');
let coach: typeof import('../../app/api/coach/route.ts');
let learners: typeof import('../../app/api/learners/route.ts');
let cookie = '';

const APP = { 'x-requested-with': 'seyyahname' };
const req = (url: string, init: { method?: string; body?: unknown; cookie?: string; headers?: Record<string, string> } = {}) =>
  new NextRequest(new URL(url, 'http://localhost'), {
    method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
    headers: { ...(init.headers ?? APP), ...(init.body === undefined ? {} : { 'content-type': 'application/json' }), ...(init.cookie ? { cookie: init.cookie } : {}) },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
const signIn = async (pin: string) => (await auth.POST(req('/api/auth', { body: { pin } }))).headers.getSetCookie().map((l) => l.split(';')[0]).join('; ');
const run = (op: string, args: unknown, as = cookie) => coach.POST(req('/api/coach', { body: { op, args }, cookie: as }));

before(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'seyyahname-coach-'));
  Object.assign(process.env, { APP_SECRET_PIN: PIN, APP_SESSION_SECRET: 'coach-test-secret', DATA_DIR: dir, GEMINI_API_KEY: '', APP_TZ: 'Europe/Istanbul' });
  delete process.env.TRUST_PROXY;
  [auth, state, coach, learners] = await Promise.all([import('../../app/api/auth/route.ts'), import('../../app/api/state/route.ts'), import('../../app/api/coach/route.ts'), import('../../app/api/learners/route.ts')]);
  cookie = await signIn(PIN);
});

test('the server adds words with its own date and SM-2 start values, and answers with the changed files', async () => {
  assert.equal((await coach.POST(req('/api/coach', { body: { op: 'addVocabulary', args: {} } }))).status, 401);
  assert.equal((await coach.POST(req('/api/coach', { body: { op: 'addVocabulary', args: {} }, cookie, headers: {} }))).status, 403, 'needs the app header');
  assert.equal((await run('drop everything', {})).status, 400);
  assert.equal((await run('addVocabulary', { entries: [{ word: '   ' }] })).status, 400);

  const res = await run('addVocabulary', { entries: [{ word: ' itinerary ', meaning: 'a travel\nplan', cefr: 'b1', example: 'Our itinerary includes Rome.', date: '2001-01-01', ease: '9.99', stage: '30d' }] });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.version, body.base + 1);
  assert.deepEqual(Object.keys(body.files).sort(), ['profile.json', 'vocabulary.md']);
  const day = dayIn('Europe/Istanbul');
  const [row] = body.result;
  assert.deepEqual([row.original, row.meaning, row.cefr, row.date, row.ease, row.stage, row.mastered], ['itinerary', 'a travel plan', 'B1', day, '2.50', '1d', 'No'], 'the date and the schedule are the server\'s, whatever was sent');
  assert.equal(await fs.readFile(path.join(dir, 'vocabulary.md'), 'utf8'), body.files['vocabulary.md']);
  assert.equal((await (await state.GET(req('/api/state', { cookie }))).json()).version, body.version);

  // The same request again adds nothing and writes nothing.
  const again = await (await run('addVocabulary', { entries: [{ word: 'Itinerary' }] })).json();
  assert.deepEqual([again.result, again.files, again.version], [[], {}, body.version]);
});

test('a review is graded by the server: a word that is not due is skipped, a due one moves and is logged', async () => {
  const early = await (await run('review', { original: 'itinerary', grade: 'easy' })).json();
  assert.equal(early.result.skipped, true, 'added today, due tomorrow: grading it now would skip a step');
  assert.deepEqual(early.files, {});
  assert.equal((await run('review', { original: 'no such word', grade: 'good' })).status, 404);
  assert.equal((await run('review', { original: 'itinerary' })).status, 400);

  // Make the word due (as if it had been added yesterday), then grade it.
  const file = path.join(dir, 'vocabulary.md');
  const day = dayIn('Europe/Istanbul');
  await fs.writeFile(file, (await fs.readFile(file, 'utf8')).replace(/\| 1d \| \d{4}-\d{2}-\d{2} \|/, `| 1d | ${day} |`));
  const res = await (await run('review', { original: 'itinerary', grade: 'good' })).json();
  assert.equal(res.result.entry.stage, '3d');
  assert.equal(res.result.motivation.points > 0, true);
  assert.ok(res.sessions.includes(`${day}.md`));
  assert.match(res.files[`sessions/${day}.md`], /SRS review: \*\*itinerary\*\* graded good/);
  const profile = JSON.parse(await fs.readFile(path.join(dir, 'profile.json'), 'utf8'));
  assert.equal(profile.gamification.xp_total, res.result.profile.gamification.xp_total);
  assert.equal(profile.history.at(-1).event, 'review');
});

test('mode, interests and chat saves run on the server; a repeated interest request changes nothing', async () => {
  assert.equal((await (await run('setMode', { mode: 'low' })).json()).result.profile.gamification.mode, 'low');
  assert.equal((await run('setMode', { mode: 'turbo' })).status, 400);
  const on = await (await run('setInterest', { theme: 'travel', on: true })).json();
  assert.deepEqual(on.result.interests, ['travel']);
  const repeat = await (await run('setInterest', { theme: 'travel', on: true })).json();
  assert.deepEqual([repeat.result.interests, repeat.files], [['travel'], {}]);
  assert.deepEqual((await (await run('setInterest', { theme: 'travel', on: false })).json()).result.interests, []);
  assert.equal((await run('setInterest', { theme: 'travel' })).status, 400);

  const saved = await (await run('saveFromChat', { words: [{ word: 'sightseeing', meaning: 'visiting places' }], patterns: [{ before: 'arrived to Rome', after: 'arrived in Rome', category: 'Prepositions', rule: 'arrive in a city' }] })).json();
  assert.deepEqual([saved.result.added.length, saved.result.logged.length], [1, 1]);
  assert.match(await fs.readFile(path.join(dir, 'error_ledger.md'), 'utf8'), /arrived in Rome/);
});

test('an action lands in the signed-in learner\'s files only, also when two learners act at once', async () => {
  const added = await (await learners.POST(req('/api/learners', { cookie, body: { name: 'Ayşe', pin: 'ayse-coach-pin' } }))).json();
  const ayse = await signIn('ayse-coach-pin');
  const [mine, theirs] = await Promise.all([run('addVocabulary', { entries: [{ word: 'owner-word' }] }), run('addVocabulary', { entries: [{ word: 'ayse-word' }] }, ayse)]);
  assert.deepEqual([mine.status, theirs.status], [200, 200]);
  const ownerVocab = await fs.readFile(path.join(dir, 'vocabulary.md'), 'utf8');
  const ayseVocab = await fs.readFile(path.join(dir, 'learners', added.id, 'vocabulary.md'), 'utf8');
  assert.ok(ownerVocab.includes('owner-word') && !ownerVocab.includes('ayse-word'));
  assert.ok(ayseVocab.includes('ayse-word') && !ayseVocab.includes('owner-word') && !ayseVocab.includes('itinerary'));
});

test('on the server "now" follows the learner\'s time zone; a given date keeps its own fields', () => {
  const given = new Date(2026, 0, 5, 23, 30);
  try {
    setTimeZone('Pacific/Kiritimati'); // UTC+14
    assert.equal(today(), dayIn('Pacific/Kiritimati'));
    assert.match(clock(), /^\d{2}:\d{2}$/);
    assert.equal(today(given), '2026-01-05');
    assert.equal(clock(given), '23:30');
  } finally {
    setTimeZone(null);
  }
  assert.equal(today(given), '2026-01-05');
});
