import { test } from 'node:test';
import assert from 'node:assert/strict';
import { joinFile, splitFile } from './records.ts';
import { renderLedger, renderVocabulary } from './store.ts';
import type { Ledger, VocabRow } from './types.ts';

const word = (original: string, extra: Partial<VocabRow> = {}): VocabRow => ({ date: '2026-12-01', original, upgraded: '', meaning: 'a | b', cefr: 'B1', ease: '2.50', reps: '0', stage: '1d', next: '2026-12-02', example: '', mastered: 'No', ...extra });

test('records: the files the app writes split into rows and join back character for character', () => {
  const vocabulary = renderVocabulary([word('itinerary'), word('get up', { upgraded: 'rise', example: 'I get up at 7.' })]);
  const v = splitFile('vocabulary.md', vocabulary);
  assert.ok(v?.kind === 'vocabulary');
  assert.deepEqual(v.words.map((w) => [w.original, w.meaning, w.stage]), [['itinerary', 'a | b', '1d'], ['get up', 'a | b', '1d']], 'an escaped pipe is part of the cell');
  assert.equal(joinFile(v), vocabulary);

  const ledger: Ledger = {
    active: [{ id: '1', category: 'Grammar', before: 'I has', after: 'I have', rule: 'have with I', count: 2, firstSeen: '2026-12-01', lastSeen: '2026-12-03', streak: 0, lastCorrect: '' }],
    resolved: [{ id: '2', category: 'Spelling', before: 'recieve', after: 'receive', resolvedOn: '2026-12-02' }],
    watchlist: ['word-final consonants'],
  };
  const text = renderLedger(ledger);
  const l = splitFile('error_ledger.md', text);
  assert.ok(l?.kind === 'ledger');
  assert.deepEqual([l.active.length, l.resolved.length, l.watchlist, l.active[0].count], [1, 1, ['word-final consonants'], '2']);
  assert.equal(joinFile(l), text);

  const profile = JSON.stringify({ sub_band: 'A1.1', history: [{ date: '2026-12-01', event: 'activity', skill: 'reading', score: 80 }, { date: '2026-12-02', event: 'review', word: 'itinerary' }], interests: ['chess'] }, null, 2) + '\n';
  const p = splitFile('profile.json', profile);
  assert.ok(p?.kind === 'profile');
  assert.equal(p.events.length, 2);
  assert.deepEqual(Object.keys(JSON.parse(p.rest)), ['sub_band', 'history', 'interests'], 'history keeps its place among the keys');
  assert.equal(joinFile(p), profile);
});

test('records: a file that would not come back exactly is not split', () => {
  const vocabulary = renderVocabulary([word('itinerary')]);
  assert.equal(splitFile('vocabulary.md', `${vocabulary}\nA note I added by hand.\n`), null);
  assert.equal(splitFile('vocabulary.md', vocabulary.replace('| Date |', '| Day |')), null, 'a renamed column');
  assert.equal(splitFile('error_ledger.md', '# Error Ledger\n\nmy own layout\n'), null);
  assert.equal(splitFile('profile.json', '{"sub_band":"A1.1","history":[]}'), null, 'not in the app\'s own layout');
  assert.equal(splitFile('profile.json', 'not json'), null);
  assert.equal(splitFile('profile.json', JSON.stringify({ sub_band: 'A1.1' }, null, 2) + '\n'), null, 'no history list');
  assert.equal(splitFile('sessions/2026-12-01.md', '# log\n'), null, 'session logs are text');
});
