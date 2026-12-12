import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_CHAT_PATTERNS, MAX_CHAT_WORDS, sanitizeChatSave, splitReply } from './chat-save.ts';

const block = (json: string) => '```save\n' + json + '\n```';

test('a reply is split into its text and the items it offers', () => {
  const reply = `Nice! **Itinerary** means a travel plan.\n\n${block('{"words":[{"word":"itinerary","meaning":"a plan of a journey","cefr":"b1","example":"Our itinerary includes Rome."}],"patterns":[{"category":"Prepositions","before":"arrived to Rome","after":"arrived in Rome","rule":"arrive in a city"}]}')}`;
  const { text, save } = splitReply(reply);
  assert.equal(text, 'Nice! **Itinerary** means a travel plan.');
  assert.deepEqual(save, {
    words: [{ word: 'itinerary', meaning: 'a plan of a journey', cefr: 'B1', example: 'Our itinerary includes Rome.' }],
    patterns: [{ category: 'Prepositions', before: 'arrived to Rome', after: 'arrived in Rome', rule: 'arrive in a city' }],
  });
  assert.deepEqual(splitReply('Just a chat reply.'), { text: 'Just a chat reply.', save: null });
  // Other code blocks are part of the reply.
  const code = 'Look:\n```\nI am → I\'m\n```';
  assert.deepEqual(splitReply(code), { text: code, save: null });
});

test('while a reply streams, the block and the start of its fence stay off the screen', () => {
  assert.deepEqual(splitReply('Good work.\n``', true), { text: 'Good work.', save: null });
  assert.deepEqual(splitReply('Good work.\n```sav', true), { text: 'Good work.', save: null });
  assert.deepEqual(splitReply('Good work.\n```save\n{"words":[{"wo', true), { text: 'Good work.', save: null });
  assert.deepEqual(splitReply(`Good work.\n${block('{"words":[{"word":"tidy"}]}')}`, true), { text: 'Good work.', save: null }, 'no offer before the reply is complete');
  // A reply that was stopped mid-block shows its text and offers nothing.
  assert.deepEqual(splitReply('Good work.\n```save\n{"words":[{"wo'), { text: 'Good work.', save: null });
  // An ordinary code fence is not held back once it is clear what it is.
  assert.equal(splitReply('Look:\n```js', true).text, 'Look:\n```js');
});

test('the block is model output: bad entries are dropped and long ones cut', () => {
  assert.equal(splitReply(block('not json')).save, null);
  assert.equal(sanitizeChatSave(null), null);
  assert.equal(sanitizeChatSave({ words: 'x', patterns: [{ before: 'same', after: 'same' }, { before: '', after: 'x' }] }), null);

  const save = sanitizeChatSave({
    words: [{ word: '  tidy   up\n' }, { word: 'Tidy up' }, { word: 7 }, 'loose', { word: 'x'.repeat(100), cefr: 'Z9', meaning: 'm'.repeat(500) }, ...Array.from({ length: 10 }, (_, i) => ({ word: `w${i}` }))],
    patterns: Array.from({ length: 5 }, (_, i) => ({ before: `b | ${i}`, after: `a ${i}` })),
  });
  assert.equal(save?.words.length, MAX_CHAT_WORDS);
  assert.deepEqual(save?.words[0], { word: 'tidy up', meaning: '', cefr: '', example: '' }, 'one line, and the duplicate is gone');
  assert.equal(save?.words[1].word.length, 60);
  assert.equal(save?.words[1].cefr, '');
  assert.equal(save?.words[1].meaning.length, 160);
  assert.equal(save?.patterns.length, MAX_CHAT_PATTERNS);
  assert.equal(save?.patterns[0].category, 'Grammar');
});
