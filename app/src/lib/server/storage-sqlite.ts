// The coach files in one SQLite database (ARCH-1 stage 3), switched on with DATA_STORE=sqlite. The files keep
// their names and their text (profile.json, vocabulary.md, error_ledger.md, sessions/YYYY-MM-DD.md): each is a
// row instead of a file on disk, so the formats the coach rulebook fixes do not change and the store, the backup
// zip and the restore list work as before. What changes is how a save is made safe:
//  - a save is one transaction (BEGIN IMMEDIATE … COMMIT) instead of temporary files, a journal and a lock file,
//  - the version, the day's backup and the files a restore replaced live in the same database,
//  - every learner is in the same file, DATA_DIR/seyyahname.db (WAL mode: seyyahname.db-wal and -shm sit next to it),
//  - the three main files are kept as records (ARCH-1 d, core/records.ts): one row per word (words), per pattern
//    (patterns, watchlist) and per history event (events), with the rest of the profile in the files row. Their
//    text is written from those rows when it is read. A file that cannot be rebuilt from records character for
//    character (edited by hand) stays text in its files row; session logs are always text.
// The first time a learner is used, their files are copied in from the data folder (with the version, the session
// logs and the backups); a learner without files starts from the templates. The files on disk are left as they
// are and are not updated afterwards: without DATA_STORE the server works on them again, as they were then.
// node:sqlite is built into Node (22.13 or newer without a flag); nothing is installed for it.
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { ACTIVE_KEYS, RESOLVED_KEYS, VOCAB_KEYS, joinFile, splitFile, type Cells, type FileRecords } from '../core/records.ts';
import { DATE_RE, STATE_FILES, type SaveResponse, type StateFile, type StatePayload } from '../api-contract.ts';
import { serverDay } from './env.ts';
import { log } from './log.ts';
import { BACKUP_DAYS, MAX_FILE_BYTES, SIZE_WARNING, StorageError, UNDO_KEEP, UNDO_PREFIX, UNDO_RE, createStorage, stamp, validate, type Storage } from './storage.ts';
import { TEMPLATES } from './templates.ts';

export const DB_FILE = 'seyyahname.db';
const SESSION_NAME_RE = /^\d{4}-\d{2}-\d{2}\.md$/;

const q = (key: string) => `"${key}"`;
const PATTERN_KEYS = [...new Set([...ACTIVE_KEYS, ...RESOLVED_KEYS])];
const WORD_COLS = VOCAB_KEYS.map(q).join(', ');
const PATTERN_COLS = PATTERN_KEYS.map(q).join(', ');

const SCHEMA = `
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = FULL;
  PRAGMA busy_timeout = 10000;
  CREATE TABLE IF NOT EXISTS learners (
    id TEXT PRIMARY KEY,
    version INTEGER NOT NULL,
    source TEXT NOT NULL,
    created_at TEXT NOT NULL
  ) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS files (
    learner TEXT NOT NULL,
    name TEXT NOT NULL,
    content TEXT NOT NULL,
    records INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (learner, name)
  ) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS words (
    learner TEXT NOT NULL,
    pos INTEGER NOT NULL,
    ${VOCAB_KEYS.map((k) => `${q(k)} TEXT NOT NULL`).join(', ')},
    PRIMARY KEY (learner, pos)
  ) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS patterns (
    learner TEXT NOT NULL,
    state TEXT NOT NULL,
    pos INTEGER NOT NULL,
    ${PATTERN_KEYS.map((k) => `${q(k)} TEXT`).join(', ')},
    PRIMARY KEY (learner, state, pos)
  ) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS watchlist (
    learner TEXT NOT NULL,
    pos INTEGER NOT NULL,
    text TEXT NOT NULL,
    PRIMARY KEY (learner, pos)
  ) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS events (
    learner TEXT NOT NULL,
    pos INTEGER NOT NULL,
    date TEXT,
    event TEXT,
    skill TEXT,
    score REAL,
    data TEXT NOT NULL,
    PRIMARY KEY (learner, pos)
  ) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS backups (
    learner TEXT NOT NULL,
    id TEXT NOT NULL,
    name TEXT NOT NULL,
    content TEXT NOT NULL,
    saved_at TEXT NOT NULL,
    PRIMARY KEY (learner, id, name)
  ) WITHOUT ROWID;
`;

/** One connection per database file in this process, kept across hot reloads in development. */
const g = globalThis as typeof globalThis & { __seyyahnameDbs?: Map<string, DatabaseSync> };

function open(file: string): DatabaseSync {
  const all = (g.__seyyahnameDbs ??= new Map());
  let db = all.get(file);
  if (db) return db;
  let sqlite: typeof import('node:sqlite') | undefined;
  try {
    // Not an import: the bundler does not know this module, and an older Node must still start in file mode.
    sqlite = process.getBuiltinModule?.('node:sqlite');
  } catch {
    sqlite = undefined;
  }
  if (!sqlite?.DatabaseSync) {
    throw new StorageError(`DATA_STORE=sqlite needs Node 22.13 or newer (this is ${process.version}). Remove DATA_STORE to use the files in the data folder.`, 500);
  }
  fsSync.mkdirSync(path.dirname(file), { recursive: true });
  db = new sqlite.DatabaseSync(file);
  db.exec(SCHEMA);
  // A database made before the record tables: its files rows are all text.
  if (!(db.prepare('PRAGMA table_info(files)').all() as { name: string }[]).some((c) => c.name === 'records')) db.exec('ALTER TABLE files ADD COLUMN records INTEGER NOT NULL DEFAULT 0');
  all.set(file, db);
  return db;
}

/** Closes the connections (tests; on Windows an open database cannot be deleted). */
export function closeDatabases() {
  for (const db of g.__seyyahnameDbs?.values() ?? []) db.close();
  g.__seyyahnameDbs?.clear();
}

type Row = { name: string; content: string };
type Imported = { version: number; files: Row[]; backups: { id: string; savedAt: string; files: Row[] }[] };

/** Everything the file storage holds for a learner, or null when the folder has no coach files. */
async function readFolder(dir: string): Promise<Imported | null> {
  if (!(await fs.access(path.join(dir, 'profile.json')).then(() => true, () => false))) return null;
  // Through the file storage: it finishes an interrupted save first and reads under its lock.
  const { version, files } = await createStorage(dir).exportFiles();
  const backups: Imported['backups'] = [];
  const root = path.join(dir, 'backups');
  for (const id of (await fs.readdir(root).catch(() => [] as string[])).sort()) {
    if (!DATE_RE.test(id) && !UNDO_RE.test(id)) continue;
    const stat = await fs.stat(path.join(root, id, 'profile.json')).catch(() => null);
    if (!stat) continue;
    const rows: Row[] = [];
    for (const name of STATE_FILES) {
      const content = await fs.readFile(path.join(root, id, name), 'utf8').catch(() => null);
      if (content !== null) rows.push({ name, content });
    }
    for (const name of (await fs.readdir(path.join(root, id, 'sessions')).catch(() => [] as string[])).filter((n) => SESSION_NAME_RE.test(n))) {
      rows.push({ name: `sessions/${name}`, content: await fs.readFile(path.join(root, id, 'sessions', name), 'utf8') });
    }
    backups.push({ id, savedAt: stat.mtime.toISOString(), files: rows });
  }
  return { version, files, backups };
}

/**
 * The storage of one learner in the database `file`. `dir` is that learner's data folder: it is only read, once,
 * to copy existing files in.
 */
export function createSqliteStorage(file: string, learner: string, dir: string): Storage {
  let ready = false;
  let inFlight: Promise<void> | null = null;

  /** Runs fn as one write transaction. Everything inside is synchronous, so nothing in this process interleaves. */
  function tx<T>(fn: (db: DatabaseSync) => T): T {
    const db = open(file);
    db.exec('BEGIN IMMEDIATE');
    try {
      const out = fn(db);
      db.exec('COMMIT');
      return out;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  const fail = (err: any): never => {
    if (err instanceof StorageError) throw err;
    if (err?.errcode === 5 || /database is locked/i.test(err?.message ?? '')) throw new StorageError('Another process is writing the data right now. Please try again shortly.', 503);
    throw new StorageError(`Could not use the database (${file}): ${err?.message}. Give the server write access to the data folder or set DATA_DIR.`, 500);
  };

  function bootstrap(): Promise<void> {
    if (ready) return Promise.resolve();
    inFlight ??= (async () => {
      const known = () => open(file).prepare('SELECT 1 AS ok FROM learners WHERE id = ?').get(learner) !== undefined;
      if (!known()) {
        const found = await readFolder(dir);
        tx((db) => {
          if (known()) return; // another process copied them in meanwhile
          const names = new Set<string>();
          for (const f of found?.files ?? []) {
            put(db, f.name, f.content);
            names.add(f.name);
          }
          for (const name of STATE_FILES) if (!names.has(name)) put(db, name, TEMPLATES[name]());
          const keep = db.prepare('INSERT INTO backups (learner, id, name, content, saved_at) VALUES (?, ?, ?, ?, ?)');
          for (const b of found?.backups ?? []) for (const f of b.files) keep.run(learner, b.id, f.name, f.content, b.savedAt);
          db.prepare('INSERT INTO learners (id, version, source, created_at) VALUES (?, ?, ?, ?)').run(learner, found?.version ?? 0, found ? 'files' : 'templates', new Date().toISOString());
        });
        if (found) console.warn(`[seyyahname] copied ${found.files.length} files and ${found.backups.length} backups from ${dir} into ${file} (learner ${learner}); the files on disk are no longer updated`);
        else console.warn(`[seyyahname] new learner data created from the templates in ${file} (learner ${learner})`);
      }
      ready = true;
    })()
      .catch(fail)
      .finally(() => {
        inFlight = null;
      });
    return inFlight;
  }

  const version = (db: DatabaseSync) => (db.prepare('SELECT version FROM learners WHERE id = ?').get(learner) as { version: number }).version;
  const text = (v: unknown) => (v === null || v === undefined ? '' : String(v));

  /** The records of one of the three main files, read back from its tables. */
  function records(db: DatabaseSync, name: string, rest: string): FileRecords {
    if (name === 'vocabulary.md') {
      const rows = db.prepare(`SELECT ${WORD_COLS} FROM words WHERE learner = ? ORDER BY pos`).all(learner) as Cells[];
      return { kind: 'vocabulary', words: rows.map((r) => ({ ...r })) };
    }
    if (name === 'error_ledger.md') {
      const rows = (state: string, keys: string[]) =>
        (db.prepare(`SELECT ${PATTERN_COLS} FROM patterns WHERE learner = ? AND state = ? ORDER BY pos`).all(learner, state) as Cells[]).map((r) => Object.fromEntries(keys.map((k) => [k, text(r[k])])));
      const watchlist = (db.prepare('SELECT text FROM watchlist WHERE learner = ? ORDER BY pos').all(learner) as { text: string }[]).map((r) => r.text);
      return { kind: 'ledger', active: rows('active', ACTIVE_KEYS), resolved: rows('resolved', RESOLVED_KEYS), watchlist };
    }
    const events = (db.prepare('SELECT data FROM events WHERE learner = ? ORDER BY pos').all(learner) as { data: string }[]).map((r) => r.data);
    return { kind: 'profile', rest, events };
  }

  /** A file's text: as stored, or written from the records when the file is kept as records. */
  function content(db: DatabaseSync, name: string): string | null {
    const row = db.prepare('SELECT content, records FROM files WHERE learner = ? AND name = ?').get(learner, name) as { content: string; records: number } | undefined;
    if (!row) return null;
    return row.records ? joinFile(records(db, name, row.content)) : row.content;
  }

  /** Stores a file: as records when it can be rebuilt from them exactly, otherwise as text. */
  function put(db: DatabaseSync, name: string, value: string) {
    const rec = (STATE_FILES as readonly string[]).includes(name) ? splitFile(name, value) : null;
    if (name === 'vocabulary.md') db.prepare('DELETE FROM words WHERE learner = ?').run(learner);
    if (name === 'error_ledger.md') for (const table of ['patterns', 'watchlist']) db.prepare(`DELETE FROM ${table} WHERE learner = ?`).run(learner);
    if (name === 'profile.json') db.prepare('DELETE FROM events WHERE learner = ?').run(learner);
    let kept = value;
    if (rec?.kind === 'vocabulary') {
      const add = db.prepare(`INSERT INTO words (learner, pos, ${WORD_COLS}) VALUES (?, ?, ${VOCAB_KEYS.map(() => '?').join(', ')})`);
      rec.words.forEach((w, i) => add.run(learner, i, ...VOCAB_KEYS.map((k) => text(w[k]))));
      kept = '';
    } else if (rec?.kind === 'ledger') {
      const add = db.prepare(`INSERT INTO patterns (learner, state, pos, ${PATTERN_COLS}) VALUES (?, ?, ?, ${PATTERN_KEYS.map(() => '?').join(', ')})`);
      const rows = (state: string, list: Cells[], keys: string[]) => list.forEach((r, i) => add.run(learner, state, i, ...PATTERN_KEYS.map((k) => (keys.includes(k) ? text(r[k]) : null))));
      rows('active', rec.active, ACTIVE_KEYS);
      rows('resolved', rec.resolved, RESOLVED_KEYS);
      const watch = db.prepare('INSERT INTO watchlist (learner, pos, text) VALUES (?, ?, ?)');
      rec.watchlist.forEach((w, i) => watch.run(learner, i, w));
      kept = '';
    } else if (rec?.kind === 'profile') {
      const add = db.prepare('INSERT INTO events (learner, pos, date, event, skill, score, data) VALUES (?, ?, ?, ?, ?, ?, ?)');
      const str = (v: unknown) => (typeof v === 'string' ? v : null);
      rec.events.forEach((data, i) => {
        const e = JSON.parse(data) ?? {};
        add.run(learner, i, str(e.date), str(e.event), str(e.skill), typeof e.score === 'number' ? e.score : null, data);
      });
      kept = rec.rest;
    }
    db.prepare('INSERT INTO files (learner, name, content, records) VALUES (?, ?, ?, ?) ON CONFLICT (learner, name) DO UPDATE SET content = excluded.content, records = excluded.records').run(learner, name, kept, rec ? 1 : 0);
  }
  const sessionNames = (db: DatabaseSync) =>
    (db.prepare("SELECT name FROM files WHERE learner = ? AND name LIKE 'sessions/%' ORDER BY name").all(learner) as { name: string }[]).map((r) => r.name.slice('sessions/'.length));
  const backupIds = (db: DatabaseSync) => (db.prepare('SELECT DISTINCT id FROM backups WHERE learner = ? ORDER BY id').all(learner) as { id: string }[]).map((r) => r.id);
  const dropBackup = (db: DatabaseSync, id: string) => db.prepare('DELETE FROM backups WHERE learner = ? AND id = ?').run(learner, id);

  /** Copies the files (with the session logs) to the day's backup, once a day; the last BACKUP_DAYS days are kept. */
  function dailyBackup(db: DatabaseSync) {
    const day = serverDay();
    if (db.prepare('SELECT 1 AS ok FROM backups WHERE learner = ? AND id = ? LIMIT 1').get(learner, day)) return;
    // Backups hold the files as text, so one can be restored (or read) whatever the tables look like later.
    const keep = db.prepare('INSERT INTO backups (learner, id, name, content, saved_at) VALUES (?, ?, ?, ?, ?)');
    const savedAt = new Date().toISOString();
    for (const { name } of db.prepare('SELECT name FROM files WHERE learner = ?').all(learner) as { name: string }[]) keep.run(learner, day, name, content(db, name) ?? '', savedAt);
    const days = backupIds(db).filter((id) => DATE_RE.test(id));
    for (const old of days.slice(0, Math.max(0, days.length - BACKUP_DAYS))) dropBackup(db, old);
  }

  function write(db: DatabaseSync, files: Record<string, string>, next: number) {
    for (const [name, value] of Object.entries(files)) {
      put(db, name, value);
      if (Buffer.byteLength(value) >= MAX_FILE_BYTES * SIZE_WARNING) {
        console.warn(`[seyyahname] ${name} is ${Math.round(Buffer.byteLength(value) / 1024)} KB; saves fail above ${MAX_FILE_BYTES / 1024} KB`);
      }
    }
    db.prepare('UPDATE learners SET version = ? WHERE id = ?').run(next, learner);
  }

  /** Reads inside a transaction, so the files always belong to one version. */
  async function locked<T>(fn: (db: DatabaseSync) => T): Promise<T> {
    await bootstrap();
    try {
      return tx(fn);
    } catch (err) {
      return fail(err);
    }
  }

  return {
    dir,
    bootstrap,

    read: () =>
      locked<StatePayload>((db) => {
        const files = {} as Record<StateFile, string>;
        for (const name of STATE_FILES) files[name] = content(db, name) ?? '';
        return { version: version(db), files, sessions: sessionNames(db) };
      }),

    readProfile: () =>
      locked<Record<string, any>>((db) => {
        try {
          return JSON.parse(content(db, 'profile.json') ?? '');
        } catch {
          return {};
        }
      }),

    async readSession(date: string): Promise<string> {
      if (!DATE_RE.test(date)) throw new StorageError('Invalid date.', 400);
      const log = await locked((db) => content(db, `sessions/${date}.md`));
      if (log === null) throw new StorageError('Session log not found.', 404);
      return log;
    },

    exportFiles: () =>
      locked((db) => {
        const files: Row[] = [];
        for (const name of STATE_FILES) files.push({ name, content: content(db, name) ?? '' });
        for (const name of sessionNames(db)) files.push({ name: `sessions/${name}`, content: content(db, `sessions/${name}`) ?? '' });
        return { version: version(db), files };
      }),

    listBackups: () =>
      locked((db) => {
        const rows = db.prepare("SELECT id, saved_at FROM backups WHERE learner = ? AND name = 'profile.json'").all(learner) as { id: string; saved_at: string }[];
        const by = (re: RegExp) => rows.filter((r) => re.test(r.id)).sort((a, b) => (a.id < b.id ? 1 : -1));
        return [...by(DATE_RE), ...by(UNDO_RE)].map((r) => ({ id: r.id, savedAt: r.saved_at }));
      }),

    async restoreBackup(id: unknown): Promise<SaveResponse> {
      if (typeof id !== 'string' || !(DATE_RE.test(id) || UNDO_RE.test(id))) throw new StorageError('Unknown backup.', 400);
      const done = await locked((db) => {
        const files: Record<string, string> = {};
        for (const name of STATE_FILES) {
          const row = db.prepare('SELECT content FROM backups WHERE learner = ? AND id = ? AND name = ?').get(learner, id, name) as { content: string } | undefined;
          if (!row) throw new StorageError(`The backup ${id} has no ${name}, so it cannot be restored.`, 404);
          files[name] = row.content;
        }
        validate(files);
        const current = version(db);
        // Today's backup first (if the first action of the day is a restore), then the files being replaced.
        dailyBackup(db);
        // Always later than the newest undo copy, so the list stays in order when restores come within a second.
        const newest = backupIds(db).filter((b) => UNDO_RE.test(b)).at(-1) ?? '';
        let undo = `${UNDO_PREFIX}-${stamp()}`;
        for (let i = 1; undo <= newest; i++) undo = `${UNDO_PREFIX}-${stamp(new Date(Date.now() + i * 1000))}`;
        const savedAt = new Date().toISOString();
        const keep = db.prepare('INSERT INTO backups (learner, id, name, content, saved_at) VALUES (?, ?, ?, ?, ?)');
        for (const name of STATE_FILES) keep.run(learner, undo, name, content(db, name) ?? '', savedAt);
        const undos = backupIds(db).filter((b) => UNDO_RE.test(b));
        for (const old of undos.slice(0, Math.max(0, undos.length - UNDO_KEEP))) dropBackup(db, old);
        write(db, files, current + 1);
        return { undo, response: { version: current + 1, saved: Object.keys(files) } };
      });
      log('state.restore', { id, undo: done.undo });
      return done.response;
    },

    async save(expected: unknown, input: Record<string, unknown>): Promise<SaveResponse> {
      const files = validate(input);
      const out = await locked((db) => {
        const current = version(db);
        if (expected !== current) return { conflict: current };
        dailyBackup(db);
        write(db, files, current + 1);
        return { version: current + 1, saved: Object.keys(files) };
      });
      if ('conflict' in out) {
        log('state.conflict', { expected: typeof expected === 'number' ? expected : null, current: out.conflict });
        throw new StorageError('The files were changed on another device. Loading the latest version.', 409, { version: out.conflict });
      }
      return out;
    },
  };
}
