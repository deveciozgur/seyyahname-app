import { test } from 'node:test';
import assert from 'node:assert/strict';

import { CUT_OFF_MESSAGE, readChatEvents } from './chat-events.ts';

/** A stream reader that hands out the given chunks (chunk borders may fall inside an event). */
const reader = (chunks: string[]) => {
  const queue = [...chunks];
  return { read: async () => (queue.length ? { done: false, value: queue.shift() } : { done: true }) };
};
const ev = (e: unknown) => `data: ${JSON.stringify(e)}\n\n`;

test('a complete reply streams its text and ends at the done event', async () => {
  const parts: string[] = [];
  const whole = ev({ text: 'Hello' }) + ev({ text: ', Ayşe!' }) + ev({ done: true });
  await readChatEvents(reader([whole.slice(0, 7), whole.slice(7, 30), whole.slice(30)]), (t) => parts.push(t));
  assert.equal(parts.join(''), 'Hello, Ayşe!');
});

test('a stream that ends without the done event counts as cut off', async () => {
  const parts: string[] = [];
  await assert.rejects(readChatEvents(reader([ev({ text: 'Half a rep' })]), (t) => parts.push(t)), { message: CUT_OFF_MESSAGE });
  assert.deepEqual(parts, ['Half a rep']);
});

test('an error event and an unreadable event are reported', async () => {
  await assert.rejects(readChatEvents(reader([ev({ text: 'Hi' }), ev({ error: 'Gemini error (503). Please try again.' })]), () => {}), /Gemini error \(503\)/);
  await assert.rejects(readChatEvents(reader(['data: {not json\n\n']), () => {}), /could not read/);
});
