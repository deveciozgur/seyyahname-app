// DB-02: a hand-renamed table heading must not wipe the vocabulary or the error ledger on the next save.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { diskFS } from './test-fs.ts';

let tmp: string;
let store: typeof import('./store.ts');
const read = (name: string) => fs.readFile(path.join(tmp, name), 'utf8');
const write = (name: string, text: string) => fs.writeFile(path.join(tmp, name), text);

before(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'coach-guard-'));
  const { TEMPLATES } = await import('../server/templates.ts');
  for (const [name, make] of Object.entries(TEMPLATES)) await write(name, make());
  await fs.mkdir(path.join(tmp, 'sessions'));
  store = await import('./store.ts');
  store.useFileSystem(diskFS(tmp));
});
after(() => fs.rm(tmp, { recursive: true, force: true }));

const VOCAB = (heading: string) => `# ${heading}

| Date | Original | Upgraded | Meaning (TR) | CEFR | Ease Factor | Repetitions | Interval Stage | Next Review | Example | Mastered? |
|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-01 | get up | rise | kalkmak | A1 | 2.50 | 0 | 1d | 2026-12-02 | I get up at 7. | No |
`;

test('a renamed vocabulary heading is found by its columns, and the next save keeps the rows', async () => {
  await write('vocabulary.md', VOCAB('My Words'));
  const rows = await store.readVocabulary();
  assert.deepEqual(rows.map((r) => r.original), ['get up']);
  await store.appendVocabulary([{ word: 'surname' }]);
  const saved = await read('vocabulary.md');
  assert.match(saved, /\| get up \|/);
  assert.match(saved, /\| surname \|/);
  assert.match(saved, /^# Vocabulary Log/, 'the standard heading is written back');
});

test('rows in a table the app cannot place block the write instead of being dropped', async () => {
  const foreign = '# Vocabulary Log\n\n| Term | Notes |\n|---|---|\n| keep me | hand-made table |\n';
  await write('vocabulary.md', foreign);
  await assert.rejects(store.appendVocabulary([{ word: 'first name' }]), /not recognise/);
  assert.equal(await read('vocabulary.md'), foreign, 'the file is left untouched');
});

test('a renamed "Active Errors" heading keeps the ledger rows', async () => {
  await write('vocabulary.md', VOCAB('Vocabulary Log'));
  const ledger = (await read('error_ledger.md')).replace('## Active Errors', '## Patterns I am fixing');
  const withRow = ledger.replace(
    /(\| # \| Category \| Error \(before\)[^\n]*\n\|[-| ]+\|\n)/,
    '$1| 1 | Articles | a office | an office | an before a vowel sound | 2 | 2026-12-01 | 2026-12-02 | 0 |  |\n',
  );
  assert.notEqual(withRow, ledger, 'fixture row inserted');
  await write('error_ledger.md', withRow);
  const { active } = await store.readErrors();
  assert.deepEqual(active.map((e) => e.before), ['a office']);
  await store.migrateFiles();
  const { active: after } = await store.readErrors();
  assert.deepEqual(after.map((e) => e.before), ['a office']);
});
