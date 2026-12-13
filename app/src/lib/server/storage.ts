// The coach files on the server's disk. The coaching logic runs in the browser on a copy of these
// files; this module serves them, guards which files may be written and makes every write atomic:
//  - writes go to "<name>.<random>.tmp", are fsynced and renamed into place (a reader never sees half a file),
//  - saves and full reads are serialised in this process (a promise queue) and across processes (an O_EXCL
//    lock file with an owner token), so a read never mixes files from two saves,
//  - a version number rejects a save based on stale files (409), so two devices never overwrite each other,
//  - the first save of a day copies the files and sessions/ to backups/YYYY-MM-DD/ (14 days are kept),
//  - exportFiles() hands every coach file to the backup download (GET /api/backup), for a copy off the server,
//  - restoreBackup() puts a daily backup's three coach files back (Archive → Restore); the files it replaces go
//    to backups/before-restore-<time>/ first (the last 5 are kept), so a restore can itself be undone,
//  - a save of several files is crash-safe: every file is written to a temporary file first, then a journal
//    (.commit.json) lists the renames, and a process that dies half way is finished by the next bootstrap.
// A missing data folder is created from the starting templates when the server starts. Files that disappear
// while the server runs are not silently replaced by blank templates: the API answers 503 until someone looks.
import { randomBytes } from 'node:crypto';
import { constants } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { DATE_RE, SESSION_FILE_RE, STATE_FILES, type SaveResponse, type StateFile, type StatePayload } from '../api-contract.ts';
import { TEMPLATES } from './templates.ts';
import { today } from '../core/util.ts';
import { serverDay } from './env.ts';
import { log } from './log.ts';

export const MAX_FILE_BYTES = 1024 * 1024;
export const BACKUP_DAYS = 14;
/** The files a restore replaced: before-restore-<YYYYMMDDTHHMMSS>; the newest UNDO_KEEP are kept. */
export const UNDO_PREFIX = 'before-restore';
export const UNDO_RE = /^before-restore(-\d{8}T\d{6})?$/;
export const UNDO_KEEP = 5;
const LOCK_STALE_MS = 15_000;
// Longer than LOCK_STALE_MS, so a lock left by a killed process expires before a waiter gives up.
const LOCK_TIMEOUT_MS = 20_000;
const JOURNAL = '.commit.json';
/** A file this share of MAX_FILE_BYTES or more is logged, so the owner hears about it before saves fail. */
export const SIZE_WARNING = 0.7;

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

/** Writes and fsyncs a file (so after a power cut it is complete). */
async function writeSynced(file: string, content: string, flag = 'w') {
  const handle = await fs.open(file, flag);
  try {
    await handle.writeFile(content, 'utf8');
    await handle.sync();
  } finally {
    await handle.close();
  }
}

/** Makes renames in a folder durable (POSIX). Windows cannot open folders; there it is a no-op. */
async function syncDir(dir: string) {
  const handle = await fs.open(dir, 'r').catch(() => null);
  if (!handle) return;
  try {
    await handle.sync().catch(() => {});
  } finally {
    await handle.close();
  }
}

async function writeAtomic(file: string, content: string) {
  const tmp = `${file}.${randomBytes(4).toString('hex')}.tmp`;
  try {
    // fsync before the rename: after a power cut the file is either the old one or the complete new one.
    await writeSynced(tmp, content);
    await fs.rename(tmp, file);
  } catch (err) {
    await fs.rm(tmp, { force: true });
    throw err;
  }
}

/**
 * A session log date must be a real calendar day from 2020 up to two days ahead of the server (the learner's
 * time zone may be ahead), so a bug or a stolen cookie cannot create files like 9999-99-99.
 */
function plausibleDay(day: string): boolean {
  const d = new Date(`${day}T12:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== day) return false;
  return day >= '2020-01-01' && d.getTime() <= Date.now() + 2 * 86_400_000;
}

/** Compact local time for undo folder names: 20261212T101500. */
export const stamp = (d = new Date()) => `${today(d).replaceAll('-', '')}T${[d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, '0')).join('')}`;

/** Checks names, sizes and profile.json before anything is written. */
export function validate(files: Record<string, unknown>): Record<string, string> {
  const entries = Object.entries(files ?? {});
  if (!entries.length) throw new StorageError('files must be an object of file name → content.', 400);
  for (const [name, content] of entries) {
    if (!(STATE_FILES as readonly string[]).includes(name) && !SESSION_FILE_RE.test(name)) throw new StorageError(`Writing "${name}" is not allowed.`, 400);
    if (typeof content !== 'string' || Buffer.byteLength(content) > MAX_FILE_BYTES) throw new StorageError(`"${name}" must be text under 1 MB.`, 400);
    if (SESSION_FILE_RE.test(name) && !plausibleDay(name.slice('sessions/'.length, -'.md'.length))) throw new StorageError(`"${name}" is not a plausible session date.`, 400);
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

export function createStorage(dir: string) {
  let queue: Promise<unknown> = Promise.resolve();
  let inFlight: Promise<void> | null = null;
  /** Set once this process has seen a complete data folder; from then on missing files are an error. */
  let ready = false;

  /** Finishes a save that a crash interrupted: the journal lists temporary files and where they go. */
  async function rollForward() {
    const raw = await fs.readFile(path.join(dir, JOURNAL), 'utf8').catch(() => null);
    if (raw === null) return;
    let journal: { renames?: [string, string][]; version?: number } = {};
    try {
      journal = JSON.parse(raw);
    } catch {
      // A journal that never finished writing: the save had not started renaming, so the old files stand.
    }
    for (const [tmp, name] of journal.renames ?? []) {
      // Names come from validate(); a journal can only point inside the data folder.
      if (!(STATE_FILES as readonly string[]).includes(name) && !SESSION_FILE_RE.test(name)) continue;
      if (!/^[\w./-]+\.tmp$/.test(tmp) || tmp.includes('..')) continue;
      await fs.rename(path.join(dir, tmp), path.join(dir, name)).catch(() => {});
    }
    if (typeof journal.version === 'number') await writeAtomic(path.join(dir, '.version'), String(journal.version));
    await syncDir(dir);
    await fs.rm(path.join(dir, JOURNAL), { force: true });
    console.warn(`[seyyahname] finished a save that was interrupted (${journal.renames?.length ?? 0} files)`);
  }

  /**
   * Prepares the data folder: on the first call it creates data/, sessions/ and any missing starting file and
   * finishes an interrupted save. Later calls only check that the files are still there (a few stat calls).
   * If they vanished while the server runs (DATA_DIR dropped, a volume unmounted, a folder deleted), it does not
   * paper over that with blank templates, which the next save would then build on: it answers 503 and logs it.
   * Restarting the server recreates the templates. Concurrent calls share one run.
   */
  function bootstrap(): Promise<void> {
    inFlight ??= (async () => {
      if (ready) {
        const missing: string[] = [];
        for (const name of STATE_FILES) if (!(await exists(path.join(dir, name)))) missing.push(name);
        if (!missing.length) return;
        console.error(`[seyyahname] data files disappeared while the server runs: ${missing.join(', ')} in ${dir}. Not recreating them; restore a backup or restart the server.`);
        throw new StorageError(`The coach files are missing on the server (${missing.join(', ')}). Ask the owner to check the data folder.`, 503);
      }
      await fs.mkdir(path.join(dir, 'sessions'), { recursive: true });
      await rollForward();
      const created: string[] = [];
      for (const name of STATE_FILES) {
        const file = path.join(dir, name);
        // 'wx' never replaces a file that appeared in the meantime.
        if (!(await exists(file))) {
          await fs.writeFile(file, TEMPLATES[name](), { encoding: 'utf8', flag: 'wx' }).then(() => created.push(name), (e) => (e.code === 'EEXIST' ? undefined : Promise.reject(e)));
        }
      }
      if (created.length === STATE_FILES.length) {
        // A new data folder: its version starts at 0. (A later missing .version means it was deleted, see version().)
        await fs.writeFile(path.join(dir, '.version'), '0', { flag: 'wx' }).catch(() => {});
        console.warn(`[seyyahname] new data folder created from the templates: ${dir}`);
      } else if (created.length) {
        console.warn(`[seyyahname] recreated missing data files from the templates: ${created.join(', ')} in ${dir}`);
      }
      ready = true;
    })()
      .catch((err) => {
        if (err instanceof StorageError) throw err;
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
        if (age > LOCK_STALE_MS) await takeOverStale(lock);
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

  /**
   * Removes a lock left by a crashed process. It is renamed away first and checked, so two waiters that both
   * saw it as stale cannot delete a fresh lock that one of them has just taken.
   */
  async function takeOverStale(lock: string) {
    const holder = await fs.readFile(lock, 'utf8').catch(() => null);
    const aside = `${lock}.${randomBytes(4).toString('hex')}.stale`;
    if (await fs.rename(lock, aside).then(() => false, () => true)) return; // someone else moved it
    const moved = await fs.readFile(aside, 'utf8').catch(() => null);
    if (moved !== holder) {
      // We moved a fresh lock: put it back if the path is still free (it is that owner's lock).
      await fs.link(aside, lock).catch(() => {});
    }
    await fs.rm(aside, { force: true });
  }

  function exclusive<T>(fn: () => Promise<T>): Promise<T> {
    const run = queue.then(() => withFileLock(fn));
    queue = run.catch(() => {});
    return run;
  }

  /**
   * The current version. A .version that is missing or unreadable in an existing folder (deleted by hand, a
   * broken disk) restarts from the current time in milliseconds, far above any version an open tab holds, so
   * the counter never goes backwards and a stale tab cannot pass the 409 check by chance.
   */
  async function version(): Promise<number> {
    const raw = await fs.readFile(path.join(dir, '.version'), 'utf8').catch(() => null);
    const n = raw === null ? Number.NaN : Number.parseInt(raw, 10);
    if (Number.isFinite(n) && n >= 0) return n;
    const fresh = Date.now();
    await writeAtomic(path.join(dir, '.version'), String(fresh));
    console.warn(`[seyyahname] .version was ${raw === null ? 'missing' : 'unreadable'}; it starts again at ${fresh}`);
    return fresh;
  }

  /**
   * Writes several files as one step that survives a crash: temporary files first (fsynced), then a journal of
   * the renames, then the renames and the new version. bootstrap() finishes a journal a dead process left.
   */
  async function commit(files: Record<string, string>, next: number) {
    const renames: [string, string][] = [];
    try {
      for (const [name, content] of Object.entries(files)) {
        const tmp = `${name}.${randomBytes(4).toString('hex')}.tmp`;
        await writeSynced(path.join(dir, tmp), content);
        renames.push([tmp, name]);
        if (Buffer.byteLength(content) >= MAX_FILE_BYTES * SIZE_WARNING) {
          console.warn(`[seyyahname] ${name} is ${Math.round(Buffer.byteLength(content) / 1024)} KB; saves fail above ${MAX_FILE_BYTES / 1024} KB`);
        }
      }
      await writeAtomic(path.join(dir, JOURNAL), JSON.stringify({ renames, version: next }));
    } catch (err) {
      for (const [tmp] of renames) await fs.rm(path.join(dir, tmp), { force: true });
      throw err;
    }
    for (const [tmp, name] of renames) await fs.rename(path.join(dir, tmp), path.join(dir, name));
    await writeAtomic(path.join(dir, '.version'), String(next));
    await syncDir(dir);
    await fs.rm(path.join(dir, JOURNAL), { force: true });
  }

  async function sessionNames(): Promise<string[]> {
    const names = await fs.readdir(path.join(dir, 'sessions')).catch(() => [] as string[]);
    return names.filter((n) => /^\d{4}-\d{2}-\d{2}\.md$/.test(n)).sort();
  }

  /**
   * Copies the files into backups/<today>/. The copy is made in a temporary folder and renamed when complete,
   * so a crash or a full disk never leaves a partial folder that counts as today's backup. A failed backup is
   * logged and does not block the save.
   */
  async function dailyBackup() {
    const root = path.join(dir, 'backups');
    const target = path.join(root, serverDay());
    if (await exists(target)) return;
    const work = path.join(root, `.tmp-${serverDay()}-${randomBytes(3).toString('hex')}`);
    try {
      await fs.mkdir(work, { recursive: true });
      for (const name of STATE_FILES) await fs.copyFile(path.join(dir, name), path.join(work, name));
      await fs.cp(path.join(dir, 'sessions'), path.join(work, 'sessions'), { recursive: true });
      await fs.rename(work, target);
    } catch (err) {
      await fs.rm(work, { recursive: true, force: true });
      console.error(`[seyyahname] daily backup failed: ${err.message}`);
      return;
    }
    const names = await fs.readdir(root);
    const days = names.filter((n) => DATE_RE.test(n)).sort();
    for (const old of days.slice(0, Math.max(0, days.length - BACKUP_DAYS))) await fs.rm(path.join(root, old), { recursive: true, force: true });
    // Temporary folders left by a crash.
    for (const left of names.filter((n) => n.startsWith('.tmp-'))) await fs.rm(path.join(root, left), { recursive: true, force: true });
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

    /** The backups that can be restored, newest first: the daily copies, then the files restores replaced. */
    async listBackups(): Promise<{ id: string; savedAt: string }[]> {
      await bootstrap();
      const root = path.join(dir, 'backups');
      const names = await fs.readdir(root).catch(() => [] as string[]);
      const ids = [...names.filter((n) => DATE_RE.test(n)).sort().reverse(), ...names.filter((n) => UNDO_RE.test(n)).sort().reverse()];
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
      if (typeof id !== 'string' || !(DATE_RE.test(id) || UNDO_RE.test(id))) throw new StorageError('Unknown backup.', 400);
      await bootstrap();
      return exclusive(async () => {
        // Read inside the lock, so another restore cannot be half way through writing these files.
        const source = path.join(dir, 'backups', id);
        const files: Record<string, string> = {};
        for (const name of STATE_FILES) {
          const content = await fs.readFile(path.join(source, name), 'utf8').catch(() => null);
          if (content === null) throw new StorageError(`The backup ${id} has no ${name}, so it cannot be restored.`, 404);
          files[name] = content;
        }
        validate(files);
        const current = await version();
        // Today's backup first (if the first action of the day is a restore), then the files being replaced.
        await dailyBackup();
        const root = path.join(dir, 'backups');
        let name = `${UNDO_PREFIX}-${stamp()}`;
        while (await exists(path.join(root, name))) name = `${UNDO_PREFIX}-${stamp(new Date(Date.now() + 1000))}`;
        const work = path.join(root, `.tmp-${name}`);
        await fs.mkdir(work, { recursive: true });
        for (const file of STATE_FILES) await fs.copyFile(path.join(dir, file), path.join(work, file));
        await fs.rename(work, path.join(root, name));
        const undos = (await fs.readdir(root)).filter((n) => UNDO_RE.test(n)).sort();
        for (const old of undos.slice(0, Math.max(0, undos.length - UNDO_KEEP))) await fs.rm(path.join(root, old), { recursive: true, force: true });
        await commit(files, current + 1);
        log('state.restore', { id, undo: name });
        return { version: current + 1, saved: Object.keys(files) };
      });
    },

    async save(expected: unknown, input: Record<string, unknown>): Promise<SaveResponse> {
      const files = validate(input);
      await bootstrap();
      return exclusive(async () => {
        const current = await version();
        if (expected !== current) log('state.conflict', { expected: typeof expected === 'number' ? expected : null, current });
        if (expected !== current) throw new StorageError('The files were changed on another device. Loading the latest version.', 409, { version: current });
        await dailyBackup();
        await commit(files, current + 1);
        return { version: current + 1, saved: Object.keys(files) };
      });
    },
  };
}

export type Storage = ReturnType<typeof createStorage>;
