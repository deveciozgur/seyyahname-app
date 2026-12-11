// The coach files on the server's disk. The coaching logic runs in the browser on a copy of these
// files; this module serves them, guards which files may be written and makes every write atomic:
//  - writes go to "<name>.<random>.tmp", are fsynced and renamed into place (a reader never sees half a file),
//  - saves and full reads are serialised in this process (a promise queue) and across processes (an O_EXCL
//    lock file with an owner token), so a read never mixes files from two saves,
//  - a version number rejects a save based on stale files (409), so two devices never overwrite each other,
//  - the first save of a day copies the files and sessions/ to backups/YYYY-MM-DD/ (14 days are kept),
//  - exportFiles() hands every coach file to the backup download (GET /api/backup), for a copy off the server,
//  - restoreBackup() puts a daily backup's three coach files back (Archive → Restore); the files it replaces go
//    to backups/before-restore/ first, so a restore can itself be undone.
// A missing data folder or file is recreated from the starting templates on first use.
import { randomBytes } from 'node:crypto';
import { constants } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { DATE_RE, SESSION_FILE_RE, STATE_FILES, type SaveResponse, type StateFile, type StatePayload } from '../api-contract.ts';
import { TEMPLATES } from './templates.ts';
import { today } from '../core/util.ts';

export const MAX_FILE_BYTES = 1024 * 1024;
const BACKUP_DAYS = 14;
/** The files a restore replaced. Not a date, so the 14-day cleanup leaves it alone; each restore overwrites it. */
export const UNDO_BACKUP = 'before-restore';
const LOCK_STALE_MS = 15_000;
const LOCK_TIMEOUT_MS = 10_000;

export class StorageError extends Error {
  status: number;
  extra: Record<string, unknown>;
  constructor(message: string, status: number, extra: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

const exists = (p: string) => fs.access(p).then(() => true, () => false);

async function writeAtomic(file: string, content: string) {
  const tmp = `${file}.${randomBytes(4).toString('hex')}.tmp`;
  try {
    // fsync before the rename: after a power cut the file is either the old one or the complete new one.
    const handle = await fs.open(tmp, 'w');
    try {
      await handle.writeFile(content, 'utf8');
      await handle.sync();
    } finally {
      await handle.close();
    }
    await fs.rename(tmp, file);
  } catch (err) {
    await fs.rm(tmp, { force: true });
    throw err;
  }
}

export function createStorage(dir: string) {
  let queue: Promise<unknown> = Promise.resolve();
  let inFlight: Promise<void> | null = null;

  /**
   * Creates data/, sessions/ and any missing starting file. Checked on every request (a few stat calls),
   * so a folder deleted or emptied while the server runs heals itself; concurrent calls share one run.
   */
  function bootstrap(): Promise<void> {
    inFlight ??= (async () => {
      await fs.mkdir(path.join(dir, 'sessions'), { recursive: true });
      for (const name of STATE_FILES) {
        const file = path.join(dir, name);
        // 'wx' never replaces a file that appeared in the meantime.
        if (!(await exists(file))) await fs.writeFile(file, TEMPLATES[name](), { encoding: 'utf8', flag: 'wx' }).catch((e) => (e.code === 'EEXIST' ? undefined : Promise.reject(e)));
      }
    })()
      .catch((err) => {
        throw new StorageError(`Could not prepare the data folder (${dir}): ${err.message}. Give the server write access to it or set DATA_DIR.`, 500);
      })
      .finally(() => {
        inFlight = null;
      });
    return inFlight;
  }

  /**
   * Cross-process lock: an exclusive lock file; one left behind by a crashed process expires. The file holds a
   * random owner token, so a holder whose lock expired and was taken over does not delete the new owner's lock.
   */
  async function withFileLock<T>(fn: () => Promise<T>): Promise<T> {
    const lock = path.join(dir, '.lock');
    const owner = `${process.pid}:${randomBytes(8).toString('hex')}`;
    const start = Date.now();
    for (;;) {
      try {
        const handle = await fs.open(lock, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY);
        await handle.writeFile(owner);
        await handle.close();
        break;
      } catch (err) {
        if (err.code !== 'EEXIST') throw err;
        const age = await fs.stat(lock).then((s) => Date.now() - s.mtimeMs, () => 0);
        if (age > LOCK_STALE_MS) await fs.rm(lock, { force: true });
        else if (Date.now() - start > LOCK_TIMEOUT_MS) throw new StorageError('Another process is writing the data right now. Please try again shortly.', 503);
        else await new Promise((r) => setTimeout(r, 25));
      }
    }
    try {
      return await fn();
    } finally {
      const holder = await fs.readFile(lock, 'utf8').catch(() => null);
      if (holder === owner) await fs.rm(lock, { force: true });
    }
  }

  function exclusive<T>(fn: () => Promise<T>): Promise<T> {
    const run = queue.then(() => withFileLock(fn));
    queue = run.catch(() => {});
    return run;
  }

  async function version(): Promise<number> {
    const raw = await fs.readFile(path.join(dir, '.version'), 'utf8').catch(() => '0');
    const n = Number.parseInt(raw, 10);
    return Number.isFinite(n) ? n : 0;
  }

  async function sessionNames(): Promise<string[]> {
    const names = await fs.readdir(path.join(dir, 'sessions')).catch(() => [] as string[]);
    return names.filter((n) => /^\d{4}-\d{2}-\d{2}\.md$/.test(n)).sort();
  }

  async function dailyBackup() {
    const root = path.join(dir, 'backups');
    const target = path.join(root, today());
    if (await exists(target)) return;
    await fs.mkdir(target, { recursive: true });
    for (const name of STATE_FILES) await fs.copyFile(path.join(dir, name), path.join(target, name)).catch(() => {});
    await fs.cp(path.join(dir, 'sessions'), path.join(target, 'sessions'), { recursive: true }).catch(() => {});
    const days = (await fs.readdir(root)).filter((n) => DATE_RE.test(n)).sort();
    for (const old of days.slice(0, Math.max(0, days.length - BACKUP_DAYS))) await fs.rm(path.join(root, old), { recursive: true, force: true });
  }

  /** Checks names, sizes and profile.json before anything is written. */
  function validate(files: Record<string, unknown>): Record<string, string> {
    const entries = Object.entries(files ?? {});
    if (!entries.length) throw new StorageError('files must be an object of file name → content.', 400);
    for (const [name, content] of entries) {
      if (!(STATE_FILES as readonly string[]).includes(name) && !SESSION_FILE_RE.test(name)) throw new StorageError(`Writing "${name}" is not allowed.`, 400);
      if (typeof content !== 'string' || Buffer.byteLength(content) > MAX_FILE_BYTES) throw new StorageError(`"${name}" must be text under 1 MB.`, 400);
      if (name === 'profile.json') {
        let parsed: unknown;
        try {
          parsed = JSON.parse(content);
        } catch {
          parsed = null;
        }
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new StorageError('profile.json must be a JSON object.', 400);
      }
    }
    return files as Record<string, string>;
  }

  return {
    dir,
    bootstrap,

    /** Read in the write queue, so a save in progress cannot hand out half old, half new files. */
    async read(): Promise<StatePayload> {
      await bootstrap();
      return exclusive(async () => {
        const files = {} as Record<StateFile, string>;
        for (const name of STATE_FILES) files[name] = await fs.readFile(path.join(dir, name), 'utf8').catch(() => '');
        return { version: await version(), files, sessions: await sessionNames() };
      });
    },

    async readProfile(): Promise<Record<string, any>> {
      await bootstrap();
      try {
        return JSON.parse(await fs.readFile(path.join(dir, 'profile.json'), 'utf8'));
      } catch {
        return {};
      }
    },

    async readSession(date: string): Promise<string> {
      if (!DATE_RE.test(date)) throw new StorageError('Invalid date.', 400);
      await bootstrap();
      const content = await fs.readFile(path.join(dir, 'sessions', `${date}.md`), 'utf8').catch(() => null);
      if (content === null) throw new StorageError('Session log not found.', 404);
      return content;
    },

    /**
     * Every coach file (the three main files and sessions/*.md) for the backup download. Read inside the
     * write lock, so the set always belongs to one version.
     */
    async exportFiles(): Promise<{ version: number; files: { name: string; content: string }[] }> {
      await bootstrap();
      return exclusive(async () => {
        const files: { name: string; content: string }[] = [];
        for (const name of STATE_FILES) files.push({ name, content: await fs.readFile(path.join(dir, name), 'utf8').catch(() => '') });
        for (const name of await sessionNames()) files.push({ name: `sessions/${name}`, content: await fs.readFile(path.join(dir, 'sessions', name), 'utf8') });
        return { version: await version(), files };
      });
    },

    /** The backups that can be restored, newest first: the daily copies, then the files the last restore replaced. */
    async listBackups(): Promise<{ id: string; savedAt: string }[]> {
      await bootstrap();
      const root = path.join(dir, 'backups');
      const names = await fs.readdir(root).catch(() => [] as string[]);
      const ids = [...names.filter((n) => DATE_RE.test(n)).sort().reverse(), ...names.filter((n) => n === UNDO_BACKUP)];
      const out: { id: string; savedAt: string }[] = [];
      for (const id of ids) {
        const stat = await fs.stat(path.join(root, id, 'profile.json')).catch(() => null);
        if (stat) out.push({ id, savedAt: stat.mtime.toISOString() });
      }
      return out;
    },

    /**
     * Puts a backup's profile.json, vocabulary.md and error_ledger.md back. Session logs stay as they are: they
     * record what happened and are not part of the learner's state. The current files are kept in
     * backups/before-restore/ first, and the version goes up, so other open devices reload.
     */
    async restoreBackup(id: unknown): Promise<SaveResponse> {
      if (typeof id !== 'string' || !(DATE_RE.test(id) || id === UNDO_BACKUP)) throw new StorageError('Unknown backup.', 400);
      await bootstrap();
      const source = path.join(dir, 'backups', id);
      const files: Record<string, string> = {};
      for (const name of STATE_FILES) {
        const content = await fs.readFile(path.join(source, name), 'utf8').catch(() => null);
        if (content === null) throw new StorageError(`The backup ${id} has no ${name}, so it cannot be restored.`, 404);
        files[name] = content;
      }
      validate(files);
      return exclusive(async () => {
        const current = await version();
        const undo = path.join(dir, 'backups', UNDO_BACKUP);
        // The backup being restored may be the undo copy itself: its files are already read above.
        await fs.rm(undo, { recursive: true, force: true });
        await fs.mkdir(undo, { recursive: true });
        for (const name of STATE_FILES) await fs.copyFile(path.join(dir, name), path.join(undo, name)).catch(() => {});
        for (const [name, content] of Object.entries(files)) await writeAtomic(path.join(dir, name), content);
        await writeAtomic(path.join(dir, '.version'), String(current + 1));
        return { version: current + 1, saved: Object.keys(files) };
      });
    },

    async save(expected: unknown, input: Record<string, unknown>): Promise<SaveResponse> {
      const files = validate(input);
      await bootstrap();
      return exclusive(async () => {
        const current = await version();
        if (expected !== current) throw new StorageError('The files were changed on another device. Loading the latest version.', 409, { version: current });
        await dailyBackup();
        for (const [name, content] of Object.entries(files)) await writeAtomic(path.join(dir, name), content);
        await writeAtomic(path.join(dir, '.version'), String(current + 1));
        return { version: current + 1, saved: Object.keys(files) };
      });
    },
  };
}

export type Storage = ReturnType<typeof createStorage>;
