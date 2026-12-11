import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasPhrase } from './util.ts';

test('reading answers match whole words, with an optional plural', () => {
  assert.equal(hasPhrase('8', '8'), true);
  assert.equal(hasPhrase('at 8 o clock', '8'), true);
  assert.equal(hasPhrase('18', '8'), false, '"8" must not accept "18"');
  assert.equal(hasPhrase('13 euros', '3'), false, '"3" must not accept "13 euros"');
  assert.equal(hasPhrase('my colleagues', 'colleague'), true);
  assert.equal(hasPhrase('she lives next to the park', 'next to'), true);
  assert.equal(hasPhrase('nextto', 'next to'), false);
  assert.equal(hasPhrase('anything', ''), false);
});
