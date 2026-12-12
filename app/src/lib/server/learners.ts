// The learners of this server (ARCH-1). The owner is the learner whose PIN is APP_SECRET_PIN and whose files live
// in DATA_DIR itself, as they always have. The owner can add more learners in the app: each gets a PIN of their own
// (the PIN alone says who signs in, so PINs are unique) and a data folder of their own, DATA_DIR/learners/<id>/.
// The list is DATA_DIR/learners.json; PINs are stored as scrypt hashes, never as text.
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { MIN_PIN_LENGTH, env } from './env.ts';

export const OWNER_ID = 'owner';
export const MAX_LEARNERS = 20;
const FILE = 'learners.json';
const ID_RE = /^l[0-9a-f]{10}$/;

export type Learner = {
  id: string;
  name: string;
  /** scrypt$<salt hex>$<hash hex> */
  pin: string;
  createdAt: string;
  /** Unix seconds: session tokens issued before this no longer count (PIN reset, "sign out other devices"). */
  validAfter?: number;
};
/** What the owner's Learners list shows: never the PIN hash. */
export type LearnerInfo = Pick<Learner, 'id' | 'name' | 'createdAt'>;

export class LearnerError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

const file = () => path.join(env.dataDir, FILE);

function parse(raw: string): Learner[] {
  const list = (JSON.parse(raw) as { learners?: unknown }).learners;
  if (!Array.isArray(list)) return [];
  return list.filter((l): l is Learner => Boolean(l) && typeof l === 'object' && ID_RE.test(l.id) && typeof l.name === 'string' && typeof l.pin === 'string');
}

/**
 * Every learner the owner added (the owner is not in the list). A missing file means none; an unreadable one is
 * logged and also counts as none, so the added learners are signed out until it is fixed and the owner still gets in.
 */
export async function listLearners(): Promise<Learner[]> {
  try {
    return parse(await fs.readFile(file(), 'utf8'));
  } catch (e) {
    if (e?.code !== 'ENOENT') console.error(`[seyyahname] cannot read ${FILE}; the added learners are signed out until it is fixed:`, e?.message);
    return [];
  }
}

/** How many learners the owner added; read synchronously for the AI quota (a small file, like .limits.json). */
export function countLearnersSync(): number {
  try {
    return parse(fsSync.readFileSync(file(), 'utf8')).length;
  } catch {
    return 0;
  }
}

export const getLearner = async (id: string) => (await listLearners()).find((l) => l.id === id) ?? null;

/** The data folder of a learner: DATA_DIR for the owner, DATA_DIR/learners/<id> for the others. */
export function learnerDir(id: string): string {
  if (id === OWNER_ID) return env.dataDir;
  if (!ID_RE.test(id)) throw new LearnerError('Unknown learner.', 404);
  return path.join(env.dataDir, 'learners', id);
}

const derive = (pin: string, salt: Buffer) =>
  new Promise<Buffer>((resolve, reject) => scrypt(pin, salt, 32, (err, key) => (err ? reject(err) : resolve(key))));

async function hashPin(pin: string): Promise<string> {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString('hex')}$${(await derive(pin, salt)).toString('hex')}`;
}

async function pinMatches(pin: string, stored: string): Promise<boolean> {
  const [scheme, salt, hash] = stored.split('$');
  if (scheme !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'hex');
  const actual = await derive(pin, Buffer.from(salt, 'hex'));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/** The added learner this PIN belongs to, or null. Every stored hash is checked, so the time does not say which. */
export async function findLearnerByPin(pin: string): Promise<Learner | null> {
  let found: Learner | null = null;
  for (const l of await listLearners()) if (await pinMatches(pin, l.pin)) found ??= l;
  return found;
}

// Changes are serialised in this process and written through a temporary file.
let queue: Promise<unknown> = Promise.resolve();
function change<T>(fn: (learners: Learner[]) => Promise<T>): Promise<T> {
  const run = queue.then(async () => {
    const learners = await listLearners();
    const result = await fn(learners);
    await fs.mkdir(env.dataDir, { recursive: true });
    const tmp = `${file()}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(tmp, JSON.stringify({ learners }, null, 2));
    await fs.rename(tmp, file());
    return result;
  });
  queue = run.catch(() => {});
  return run;
}

const info = ({ id, name, createdAt }: Learner): LearnerInfo => ({ id, name, createdAt });

function cleanName(name: unknown, learners: Learner[], except?: string): string {
  const n = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim() : '';
  if (!n || n.length > 40) throw new LearnerError('Give the learner a name of 1 to 40 characters.');
  if (learners.some((l) => l.id !== except && l.name.toLowerCase() === n.toLowerCase())) throw new LearnerError(`There is already a learner called "${n}".`, 409);
  return n;
}

/** A PIN must be long enough and must not be in use: the PIN alone decides who signs in. */
async function cleanPin(pin: unknown, learners: Learner[], except?: string): Promise<string> {
  if (typeof pin !== 'string' || pin.length < MIN_PIN_LENGTH || pin.length > 128) throw new LearnerError(`A PIN needs at least ${MIN_PIN_LENGTH} characters.`);
  let taken = pin === env.pin;
  for (const l of learners) if (l.id !== except && (await pinMatches(pin, l.pin))) taken = true;
  if (taken) throw new LearnerError('That PIN is already in use. Choose a different one.', 409);
  return pin;
}

export const addLearner = (name: unknown, pin: unknown) =>
  change(async (learners) => {
    if (learners.length >= MAX_LEARNERS) throw new LearnerError(`This server holds at most ${MAX_LEARNERS} added learners.`, 409);
    const learner: Learner = { id: `l${randomBytes(5).toString('hex')}`, name: cleanName(name, learners), pin: await hashPin(await cleanPin(pin, learners)), createdAt: new Date().toISOString() };
    learners.push(learner);
    return info(learner);
  });

/** Renames a learner and/or sets a new PIN. A new PIN signs that learner out everywhere. */
export const updateLearner = (id: unknown, patch: { name?: unknown; pin?: unknown }) =>
  change(async (learners) => {
    const learner = learners.find((l) => l.id === id);
    if (!learner) throw new LearnerError('Unknown learner.', 404);
    if (patch.name !== undefined) learner.name = cleanName(patch.name, learners, learner.id);
    if (patch.pin !== undefined) {
      learner.pin = await hashPin(await cleanPin(patch.pin, learners, learner.id));
      learner.validAfter = Math.floor(Date.now() / 1000) + 1;
    }
    return info(learner);
  });

/** Signs a learner out of every browser; returns the time (ms) from which new sessions count. */
export const revokeLearner = (id: string, now = Date.now()) =>
  change(async (learners) => {
    const learner = learners.find((l) => l.id === id);
    if (!learner) throw new LearnerError('Unknown learner.', 404);
    learner.validAfter = Math.floor(now / 1000) + 1;
    return learner.validAfter * 1000;
  });

/**
 * Takes a learner off the list, which ends their sessions. Their files are not deleted: the folder is renamed to
 * DATA_DIR/learners/.removed-<id>-<time>, so the owner can still copy or put it back by hand.
 */
export const removeLearner = (id: unknown) =>
  change(async (learners) => {
    const i = learners.findIndex((l) => l.id === id);
    if (i === -1) throw new LearnerError('Unknown learner.', 404);
    const [learner] = learners.splice(i, 1);
    const dir = learnerDir(learner.id);
    const kept = path.join(env.dataDir, 'learners', `.removed-${learner.id}-${Date.now()}`);
    const moved = await fs.rename(dir, kept).then(() => true, (e) => (e?.code === 'ENOENT' ? false : Promise.reject(e)));
    return { ...info(learner), kept: moved ? path.basename(kept) : null };
  });
