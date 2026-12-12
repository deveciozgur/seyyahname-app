import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { diskFS } from './test-fs.ts';
import type { AskJson } from './feedback.ts';
type FeedbackRequest = Parameters<AskJson>[0];

let tmp: string;
let fb: typeof import('./feedback.ts');

before(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'coach-feedback-'));
  const { TEMPLATES } = await import('../server/templates.ts');
  for (const [name, make] of Object.entries(TEMPLATES)) await fs.writeFile(path.join(tmp, name), make());
  await fs.mkdir(path.join(tmp, 'sessions'));
  const store = await import('./store.ts');
  store.useFileSystem(diskFS(tmp));
  fb = await import('./feedback.ts');
});
after(() => fs.rm(tmp, { recursive: true, force: true }));

const input = { mode: 'writing', text: 'i have 25 years. She work in a office.', level: 'A1', task: { title: 'About me', prompt: 'Introduce yourself.' } };

/** A stand-in for /api/feedback that records the request and answers with the given text. */
function fakeAsk(answer: string | Error) {
  const calls: FeedbackRequest[] = [];
  const ask = async (req: FeedbackRequest) => {
    calls.push(req);
    if (answer instanceof Error) throw answer;
    return { text: answer, model: 'test-model' };
  };
  return { ask, calls };
}

test('without the AI the offline engine answers, strength first', async () => {
  const r = await fb.generateFeedback(input, null);
  assert.equal(r.source ?? 'heuristic', 'heuristic');
  assert.ok(r.strength, 'a strength is always given');
  assert.ok(r.grammar.some((g) => g.after === 'I am 25 years old'));
});

test('AI feedback is normalised: missing fields filled, scores clamped, only offered Can-Do ids kept', async () => {
  const { ask, calls } = fakeAsk(
    JSON.stringify({
      strengths: ['You introduced yourself clearly.', ''],
      score: 140,
      estimatedLevel: 'Z9',
      grammar: [{ before: 'i have 25 years', after: 'I am 25 years old' }, { before: '', after: 'x' }],
      vocabulary: [{ original: 'work', upgrade: 'have a job' }],
      tone: { register: 'shouty' },
      can_do_ids: ['A1.1-CD1', 'NOT-OFFERED'],
    }),
  );
  const r = await fb.generateFeedback(input, ask);
  assert.equal(r.source, 'gemini');
  assert.equal(r.model, 'test-model');
  assert.equal(r.strength, 'You introduced yourself clearly.');
  assert.deepEqual(r.strengths, ['You introduced yourself clearly.']);
  assert.equal(r.score, 100);
  assert.equal(r.estimatedLevel, 'A1');
  assert.equal(r.grammar.length, 1);
  assert.equal(r.grammar[0].severity, 'local');
  assert.equal(r.tone.register, 'neutral');
  assert.ok(!r.can_do_ids?.includes('NOT-OFFERED'), 'ids the app did not offer never count');

  const sent = calls[0];
  assert.match(sent.prompt, /<learner_text>\ni have 25 years/);
  assert.match(sent.prompt, /Strength-First/);
  assert.equal((sent.schema as any).type, 'OBJECT', 'the schema is converted for Gemini');
  assert.ok(!JSON.stringify(sent.schema).includes('additionalProperties'));
});

test('an unreadable or failed AI answer falls back to offline feedback with a warning', async () => {
  const garbled = await fb.generateFeedback(input, fakeAsk('{not json').ask);
  assert.match(garbled.warning ?? '', /could not be read/);
  assert.ok(garbled.grammar.length > 0);

  const down = await fb.generateFeedback(input, fakeAsk(new Error('Gemini error (503)')).ask);
  assert.match(down.warning ?? '', /Gemini error \(503\)\. Showing offline feedback instead\./);
});

test('an answer under the word target cannot pass, offline or with the AI', async () => {
  const short = { ...input, text: 'My name is Ali and I live in Izmir with my family.', task: { ...input.task, minWords: 30, maxWords: 60 } };
  const offline = await fb.generateFeedback(short, null);
  assert.ok(offline.score <= 79, 'offline: 12 of 30 words stays under the pass mark');
  assert.match(offline.summary, /You wrote 12 of 30\+ words/);

  const generous = fakeAsk(JSON.stringify({ strengths: ['Clear'], score: 95, summary: 'Lovely.' }));
  const ai = await fb.generateFeedback(short, generous.ask);
  assert.equal(ai.score, 79, 'a generous AI score is capped');
  assert.match(ai.summary, /^Lovely\. You wrote 12 of 30\+ words/);
  assert.match(generous.calls[0].prompt, /under 30 words has not fully achieved the task/);

  const long = { ...short, text: Array(30).fill('word').join(' ') };
  const full = await fb.generateFeedback(long, fakeAsk(JSON.stringify({ strengths: ['Clear'], score: 95 })).ask);
  assert.equal(full.score, 95, 'at the target the score is left alone');
  assert.equal(full.lengthNote, undefined);

  const spoken = await fb.generateFeedback({ ...short, mode: 'speaking', durationSec: 5 }, null);
  assert.match(spoken.summary, /You said 12 of 30\+ words/);
});

test('speaking feedback adds fluency metrics and the IPA list', async () => {
  const { ask } = fakeAsk(JSON.stringify({ strengths: ['Nice'], score: 80, pronunciation: [{ word: 'work', ipa: '/wɜːk/', tip: 'Not "vork".' }] }));
  const r = await fb.generateFeedback({ ...input, mode: 'speaking', durationSec: 10 }, ask);
  assert.ok(r.speaking, 'speaking metrics are attached');
  assert.equal(r.speaking.ipa[0].word, 'work');
});
