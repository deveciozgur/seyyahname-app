import { test } from 'node:test';
import assert from 'node:assert/strict';
import { patternKey } from './pattern-key.ts';

test('the key form is the changed words with one word of context', () => {
  assert.deepEqual(patternKey('she work in a bank', 'she works in a bank'), { before: 'she work', after: 'she works' });
  assert.deepEqual(patternKey('Yesterday I go to the cinema.', 'Yesterday I went to the cinema.'), { before: 'I go', after: 'I went' });
  // Words only removed or only added: the word after the change keeps both sides recognisable.
  assert.deepEqual(patternKey('I am agree with you', 'I agree with you'), { before: 'I am agree', after: 'I agree' });
  assert.deepEqual(patternKey('I went school by bus', 'I went to school by bus'), { before: 'went school', after: 'went to school' });
  // A change at the start still has the shared words after it to go by.
  assert.deepEqual(patternKey('informations about the course', 'information about the course'), { before: 'informations', after: 'information' });
});

test('no key when there is no shorter form', () => {
  assert.equal(patternKey('I have 30 years', 'She is 30 years old'), null, 'nothing shared at either end');
  assert.equal(patternKey('informations', 'information'), null, 'single words are already the shortest form');
  assert.equal(patternKey('in a bank', 'in a bank.'), null, 'punctuation only');
  assert.equal(patternKey('then i went home', 'then I went home'), null, 'a capital letter is not a different word');
  assert.deepEqual(patternKey('then i went home', 'then I went home', true), { before: 'then i', after: 'then I' }, 'unless capitals are the point');
  assert.equal(patternKey('', 'x'), null);
});
