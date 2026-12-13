import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { serverDay } from './env.ts';
import { runCoachOp } from './coach.ts';
import { createStorage } from './storage.ts';
import { DB_FILE, closeDatabases, createSqliteStorage } from './storage-sqlite.ts';

const tmp = () => fs.mkdtemp(path.join(os.tmpdir(), 'seyyahname-sqlite-'));
const open = (dir: string, learner = 'owner', folder = dir) => createSqliteStorage(path.join(dir, DB_FILE), learner, folder);

after(() => closeDatabases());

test('sqlite: a learner without files starts from the templates, and nothing is written to the folder', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const dir = await tmp();
  const s = open(dir);
  const state = await s.read();
  assert.equal(state.version, 0);
  assert.deepEqual(state.sessions, []);
  assert.equal(JSON.parse(state.files['profile.json']).sub_band, 'A1.1');
  assert.match(state.files['vocabulary.md'], /\| Date \| Original \| Upgraded \|/);
  assert.match(state.files['error_ledger.md'], /## Active Errors[\s\S]*## Resolved/);
  assert.deepEqual((await fs.readdir(dir)).filter((n) => !n.startsWith(DB_FILE)), [], 'only the database is in the data folder');
});

test('sqlite: existing files are copied in once, with the version, the session logs and the backups, and left as they are', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const dir = await tmp();
  const files = createStorage(dir);
  const first = await files.read();
  const day = serverDay();
  const profile = JSON.stringify({ ...JSON.parse(first.files['profile.json']), interests: ['chess'] });
  await files.save(first.version, { 'profile.json': profile, [`sessions/${day}.md`]: '# log\n' });
  await files.save(first.version + 1, { 'vocabulary.md': `${first.files['vocabulary.md']}<!-- v2 -->\n` });

  const s = open(dir);
  const state = await s.read();
  assert.equal(state.version, 2, 'the version carries over, so an open tab stays in step');
  assert.deepEqual(state.files, (await files.read()).files);
  assert.deepEqual(state.sessions, [`${day}.md`]);
  assert.equal(await s.readSession(day), '# log\n');
  assert.deepEqual((await s.listBackups()).map((b) => b.id), [day], 'the daily backup came along');
  assert.deepEqual((await s.exportFiles()).files.map((f) => f.name), ['profile.json', 'vocabulary.md', 'error_ledger.md', `sessions/${day}.md`]);

  // From here on the database is the truth: the files on disk stay as they were.
  await s.save(2, { 'error_ledger.md': 'changed' });
  assert.notEqual(await fs.readFile(path.join(dir, 'error_ledger.md'), 'utf8'), 'changed');
  // A second handle (another process, or a restart) does not copy the files in again.
  assert.equal((await open(dir).read()).files['error_ledger.md'], 'changed');
});

test('sqlite: a save needs the current version, checks the files and is all or nothing', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const dir = await tmp();
  const s = open(dir);
  const { version } = await s.read();
  assert.deepEqual(await s.save(version, { 'vocabulary.md': 'a', 'sessions/2026-01-05.md': 'log' }), { version: version + 1, saved: ['vocabulary.md', 'sessions/2026-01-05.md'] });
  await assert.rejects(s.save(version, { 'vocabulary.md': 'stale' }), (e: any) => e.status === 409 && e.extra.version === version + 1);
  await assert.rejects(s.save(version + 1, { '../evil.md': 'x' }), (e: any) => e.status === 400);
  await assert.rejects(s.save(version + 1, { 'vocabulary.md': 'b', 'profile.json': 'not json' }), (e: any) => e.status === 400);
  await assert.rejects(s.save(version + 1, { 'sessions/9999-99-99.md': 'x' }), (e: any) => e.status === 400);
  const state = await s.read();
  assert.deepEqual([state.version, state.files['vocabulary.md'], state.sessions], [version + 1, 'a', ['2026-01-05.md']]);
  await assert.rejects(s.readSession('2026-01-06'), (e: any) => e.status === 404);
  await assert.rejects(s.readSession('nope'), (e: any) => e.status === 400);
});

test('sqlite: the day\'s backup is taken before the first save, a restore can be undone, and learners are apart', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const dir = await tmp();
  const s = open(dir);
  const other = open(dir, 'l0123456789', path.join(dir, 'learners', 'l0123456789'));
  const before = await s.read();
  await s.save(before.version, { 'vocabulary.md': 'after' });
  await s.save(before.version + 1, { 'vocabulary.md': 'later' });
  const day = serverDay();
  assert.deepEqual((await s.listBackups()).map((b) => b.id), [day]);
  assert.deepEqual(await other.listBackups(), [], 'another learner has backups of their own');

  const r = await s.restoreBackup(day);
  assert.equal(r.version, before.version + 3);
  assert.equal((await s.read()).files['vocabulary.md'], before.files['vocabulary.md'], 'the files from the start of the day are back');
  const [, undo] = (await s.listBackups()).map((b) => b.id);
  assert.match(undo, /^before-restore-\d{8}T\d{6}$/);
  await s.restoreBackup(undo);
  assert.equal((await s.read()).files['vocabulary.md'], 'later', 'restoring the undo copy undoes the restore');
  for (let i = 0; i < 6; i++) await s.restoreBackup(day);
  const undos = (await s.listBackups()).filter((b) => b.id.startsWith('before-restore')).map((b) => b.id);
  assert.equal(undos.length, 5, 'the last five undo copies are kept');
  assert.ok(undos[0] > undo, 'and the newest is listed first');
  await assert.rejects(s.restoreBackup('../..'), (e: any) => e.status === 400);
  await assert.rejects(s.restoreBackup('2001-01-01'), (e: any) => e.status === 404);
  assert.equal((await other.read()).version, 0, 'the other learner was not touched');
});

test('sqlite: the coach actions run on it as they do on files', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const dir = await tmp();
  const s = open(dir);
  const r = await runCoachOp(s, 'addVocabulary', { entries: [{ word: 'itinerary', meaning: 'a travel plan', cefr: 'B1' }] });
  assert.equal(r.version, r.base + 1);
  const state = await s.read();
  assert.equal(state.version, r.version);
  assert.match(state.files['vocabulary.md'], /\| itinerary \|/);
  const again = await runCoachOp(s, 'addVocabulary', { entries: [{ word: 'Itinerary' }] });
  assert.deepEqual([again.files, again.version], [{}, r.version]);
});

const db = (dir: string) => new DatabaseSync(path.join(dir, DB_FILE));
const count = (d: DatabaseSync, table: string) => (d.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;

test('sqlite: words, patterns and history events are rows; the files are written from them', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const dir = await tmp();
  const s = open(dir);
  await runCoachOp(s, 'addVocabulary', { entries: [{ word: 'itinerary', meaning: 'a travel plan', cefr: 'B1' }, { word: 'lighthouse' }] });
  await runCoachOp(s, 'saveFromChat', { words: [], patterns: [{ before: 'I has a cat', after: 'I have a cat', category: 'Grammar', rule: 'have with I' }] });
  const before = await s.read();

  const d = db(dir);
  t.after(() => d.close());
  assert.deepEqual((d.prepare('SELECT original, cefr, stage FROM words ORDER BY pos').all() as object[]).map((r) => ({ ...r })), [{ original: 'itinerary', cefr: 'B1', stage: '1d' }, { original: 'lighthouse', cefr: '', stage: '1d' }]);
  assert.deepEqual((d.prepare('SELECT state, "before", "after", "count" FROM patterns').all() as object[]).map((r) => ({ ...r })), [{ state: 'active', before: 'I has a cat', after: 'I have a cat', count: '1' }]);
  const kept = d.prepare("SELECT name, records, length(content) AS size FROM files WHERE name NOT LIKE 'sessions/%' ORDER BY name").all() as { name: string; records: number; size: number }[];
  assert.deepEqual(kept.map((f) => [f.name, f.records]), [['error_ledger.md', 1], ['profile.json', 1], ['vocabulary.md', 1]]);
  assert.equal(kept.find((f) => f.name === 'vocabulary.md')?.size, 0, 'the text is not kept twice');
  assert.equal(count(d, 'events'), JSON.parse(before.files['profile.json']).history.length);

  // A row changed in the database shows in the file the app reads.
  d.prepare("UPDATE words SET meaning = 'deniz feneri' WHERE original = 'lighthouse'").run();
  assert.match((await s.read()).files['vocabulary.md'], /\| lighthouse \|  \| deniz feneri \|/);
  assert.match((await s.exportFiles()).files[1].content, /deniz feneri/);
});

test('sqlite: a file edited by hand stays text and loses nothing; the next save by the app turns it into rows', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const dir = await tmp();
  const s = open(dir);
  const { version, files } = await s.read();
  const odd = `${files['vocabulary.md']}\nA note I added by hand.\n`;
  await s.save(version, { 'vocabulary.md': odd });
  assert.equal((await s.read()).files['vocabulary.md'], odd);
  const d = db(dir);
  t.after(() => d.close());
  assert.deepEqual({ ...(d.prepare("SELECT records FROM files WHERE name = 'vocabulary.md'").get() as object) }, { records: 0 });
  assert.equal(count(d, 'words'), 0);
  await runCoachOp(s, 'addVocabulary', { entries: [{ word: 'itinerary' }] });
  assert.equal(count(d, 'words'), 1);
  assert.deepEqual((await s.listBackups()).length, 1, 'and the day\'s backup holds the files as text');
  assert.match((d.prepare("SELECT content FROM backups WHERE name = 'vocabulary.md'").get() as { content: string }).content, /# Vocabulary Log/);
});

test('sqlite: a database from before the record tables keeps working', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const dir = await tmp();
  const old = db(dir);
  old.exec(`CREATE TABLE learners (id TEXT PRIMARY KEY, version INTEGER NOT NULL, source TEXT NOT NULL, created_at TEXT NOT NULL) WITHOUT ROWID;
    CREATE TABLE files (learner TEXT NOT NULL, name TEXT NOT NULL, content TEXT NOT NULL, PRIMARY KEY (learner, name)) WITHOUT ROWID;
    INSERT INTO learners VALUES ('owner', 7, 'files', '2026-12-13');
    INSERT INTO files VALUES ('owner', 'profile.json', '{"sub_band":"A1.1"}'), ('owner', 'vocabulary.md', 'old words'), ('owner', 'error_ledger.md', 'old ledger');`);
  old.close();
  const s = open(dir);
  const state = await s.read();
  assert.deepEqual([state.version, state.files['vocabulary.md'], state.files['error_ledger.md']], [7, 'old words', 'old ledger']);
  await s.save(7, { 'sessions/2026-01-05.md': 'log' });
  assert.equal((await s.read()).version, 8);
});
