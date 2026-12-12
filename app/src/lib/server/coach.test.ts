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

test('reading and listening are graded on the server against its own task bank', async () => {
  const { BANKS } = await import('../../data/tasks.ts');
  const { correctText, scriptGaps } = await import('../core/grading.ts');
  const reading = BANKS.reading.A1[0];
  const right = Object.fromEntries(reading.questions.map((q: any) => [q.id, q.type === 'mc' ? q.answer : q.type === 'yesno' ? q.answer : correctText(q)]));

  // A score, a level or a title sent by the browser is not used: only the answers are.
  const res = await (await run('task', { skill: 'reading', taskId: reading.id, answers: right, score: 0, level: 'C2', taskTitle: 'made up' })).json();
  const last = res.result.profile.history.at(-1);
  assert.deepEqual([last.event, last.skill, last.level, last.score, last.task_id], ['activity', 'reading', 'A1', 100, reading.id]);
  assert.match(res.files[`sessions/${dayIn('Europe/Istanbul')}.md`], new RegExp(`${reading.questions.length}/${reading.questions.length} correct`));

  const none = await (await run('task', { skill: 'reading', taskId: reading.id, answers: {}, score: 100 })).json();
  assert.equal(none.result.profile.history.at(-1).score, 0, 'no answers, no score, whatever was claimed');
  assert.equal((await run('task', { skill: 'reading', taskId: 'no-such-task', answers: right })).status, 400);
  assert.equal((await run('task', { skill: 'writing', taskId: 'w', answers: {} })).status, 400);

  const listening = BANKS.listening.A1[0];
  const gaps = Object.fromEntries(scriptGaps(listening.script).map((g) => [g.gap, g.answer.toUpperCase()]));
  const mc = Object.fromEntries(listening.questions.map((q: any) => [q.id, q.answer]));
  const heard = await (await run('task', { skill: 'listening', taskId: listening.id, answers: { gaps, mc, heard: true, plays: 2, rate: 0.85 } })).json();
  const entry = heard.result.profile.history.at(-1);
  assert.deepEqual([entry.skill, entry.score, entry.function], ['listening', 100, listening.fn]);
  // Read instead of heard (no speech synthesis): saved as practice, clears no listening slot.
  const read = await (await run('task', { skill: 'listening', taskId: listening.id, answers: { gaps, mc, heard: false } })).json();
  assert.equal(read.result.profile.history.at(-1).function ?? null, null);
});

test('a quick-play round is counted on the server from the picks', async () => {
  const { QUICK_ITEMS } = await import('../../data/quick-play.ts');
  const five = QUICK_ITEMS.slice(0, 5);
  const picks = five.map((it, i) => ({ text: it.text, picked: it.options[i < 3 ? it.answer : (it.answer + 1) % it.options.length] }));
  const res = await (await run('quickPlay', { picks, correct: 5 })).json();
  const last = res.result.profile.history.at(-1);
  assert.deepEqual([last.event, last.correct, last.total, last.theme], ['quickplay', 3, 5, five[0].theme]);
  // Not a round: too few picks, the same item twice, an item that is not in the list.
  assert.equal((await run('quickPlay', { picks: picks.slice(0, 4) })).status, 400);
  assert.equal((await run('quickPlay', { picks: [picks[0], picks[0], picks[1], picks[2], picks[3]] })).status, 400);
  assert.equal((await run('quickPlay', { picks: [...picks.slice(0, 4), { text: 'made up ___', picked: 'x' }] })).status, 400);
  assert.equal((await run('quickPlay', { correct: 5, total: 5 })).status, 400);
});

test('writing and speaking: the server finds the task, writes the feedback and saves its score', async () => {
  const feedback = await import('../../app/api/feedback/route.ts');
  const { BANKS } = await import('../../data/tasks.ts');
  const send = (body: unknown, as = cookie) => feedback.POST(req('/api/feedback', { body, cookie: as }));
  const task = BANKS.writing.A1[0];
  const text = 'Hello. My name is Ali and I am from Izmir. I am a teacher. I like football and music because they are fun.';

  assert.equal((await feedback.POST(req('/api/feedback', { body: { skill: 'writing', taskId: task.id, text } }))).status, 401);
  assert.equal((await feedback.POST(req('/api/feedback', { body: { skill: 'writing', taskId: task.id, text }, cookie, headers: {} }))).status, 403);
  assert.equal((await send({ skill: 'writing', taskId: 'no-such-task', text })).status, 400);
  assert.equal((await send({ skill: 'writing', taskId: task.id, text: '   ' })).status, 400);
  assert.equal((await send({ skill: 'reading', taskId: BANKS.reading.A1[0].id, text })).status, 400);

  // No Gemini key here: the offline rules write the feedback. A score, level or summary from the browser is not used.
  const res = await (await send({ skill: 'writing', taskId: task.id, text, score: 100, level: 'C2', summary: 'made up', errors: [], canDoIds: ['A1.1-CD3'] })).json();
  const fb = res.result.feedback;
  const last = res.result.profile.history.at(-1);
  assert.equal(fb.source, 'heuristic');
  assert.deepEqual([last.skill, last.level, last.score, last.task_id], ['writing', 'A1', fb.score, task.id]);
  assert.ok(res.version > res.base && res.files['profile.json'], 'the changed files come back for this tab');
  assert.match(res.files[`sessions/${dayIn('Europe/Istanbul')}.md`], /heuristic feedback/);

  // Roadmap practice is built from the curriculum on the server too, at its band's level.
  const { SUB_BANDS, practiceTask } = await import('../core/curriculum.ts');
  const b1 = SUB_BANDS.find((b) => b.id === 'B1.1')!;
  const scenario = practiceTask(b1.id, 'scenario', b1.speaking_scenarios[0].id, 'speaking')!;
  const spoken = await (await send({ skill: 'speaking', taskId: scenario.id, text: 'I think it is a good idea because we can save time and money.', durationSec: 20 })).json();
  const entry = spoken.result.profile.history.at(-1);
  assert.deepEqual([entry.skill, entry.level, entry.task_id], ['speaking', 'B1', scenario.id]);
  assert.ok(spoken.result.feedback.speaking, 'speaking feedback carries the pace');
  assert.equal((await send({ skill: 'speaking', taskId: 'cur-nothing-speaking', text })).status, 400);
});

test('with a model, its score and confirmed Can-Dos are saved; ids it was not offered are dropped', async () => {
  const { runWrittenTask } = await import('./coach.ts');
  const { storage } = await import('./http.ts');
  const { BANKS } = await import('../../data/tasks.ts');
  const task = BANKS.writing.A1[1];
  const prompts: string[] = [];
  const ask = async ({ prompt }: { prompt: string }) => {
    prompts.push(prompt);
    return { model: 'fake', text: JSON.stringify({ strengths: ['"I am" is right.'], recast: 'x', score: 91, estimatedLevel: 'A2', summary: 'Nice.', grammar: [{ before: 'I has', after: 'I have', rule: 'have with I', category: 'Grammar' }], vocabulary: [], tone: {}, pronunciation: [], can_do_ids: ['A1.1-CD3', 'C2.2-CD1'] }) };
  };
  const text = Array(12).fill('I has a small house in Izmir and I like it.').join(' ');
  const res = await runWrittenTask(storage(), { skill: 'writing', taskId: task.id, text }, ask);
  assert.equal(prompts.length, 1);
  assert.ok(prompts[0].includes(task.prompt) && prompts[0].includes('I has a small house'), 'the prompt is built from the server copy of the task');
  assert.deepEqual([res.result.feedback.source, res.result.feedback.score], ['gemini', 91]);
  assert.equal(res.result.profile.history.at(-1)?.score, 91);
  assert.ok(!(res.result.feedback.can_do_ids ?? []).includes('C2.2-CD1'));
  assert.match(res.files['error_ledger.md'], /I has/);

  // The learner left before the answer came: nothing is saved.
  const gone = AbortSignal.abort();
  const before = (await storage().read()).version;
  await assert.rejects(runWrittenTask(storage(), { skill: 'writing', taskId: task.id, text }, ask, gone));
  assert.equal((await storage().read()).version, before);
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
