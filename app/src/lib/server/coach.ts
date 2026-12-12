// Coaching actions the server runs itself (ARCH-1, stage 2a): the browser says what happened (a card was graded,
// a word was added) and the server runs the same core logic as the browser (lib/core/store.ts) on the signed-in
// learner's files and writes them. The browser never sends these files, so it cannot decide what the action is worth.
import { AsyncLocalStorage } from 'node:async_hooks';
import { COACH_OPS, SESSION_FILE_RE, STATE_FILES, type CoachOp, type CoachResponse, type StatePayload } from '../api-contract.ts';
import { LEVELS } from '../cefr-data.ts';
import { sanitizeChatSave } from '../core/chat-save.ts';
import * as store from '../core/store.ts';
import type { StateFS } from '../core/store.ts';
import type { ActivityInput, ListeningTask, ReadingTask, VocabInput } from '../core/types.ts';
import { gradeListening, gradeQuickPlay, gradeReading, type Answer, type QuickPick } from '../core/grading.ts';
import { BANKS, type BankTask } from '../../data/tasks.ts';
import { QUICK_ITEMS } from '../../data/quick-play.ts';
import { setTimeZone } from '../core/util.ts';
import type { Storage } from './storage.ts';

/** One process serves every learner: the store reads the files of the request it is running in. */
const current = new AsyncLocalStorage<StateFS>();
store.useFileSystem(() => current.getStore());

class CoachError extends Error {
  status = 400;
}

/** A learner's files as one version of them: reads come from the snapshot, writes are collected for one save. */
function snapshotFS(snap: StatePayload, st: Storage) {
  const written = new Map<string, string>();
  const sessions = new Set(snap.sessions);
  const fs: StateFS = {
    async read(name) {
      if (written.has(name)) return written.get(name) ?? null;
      if ((STATE_FILES as readonly string[]).includes(name)) return snap.files[name as keyof typeof snap.files] ?? null;
      const m = SESSION_FILE_RE.test(name) ? name.slice('sessions/'.length, -'.md'.length) : null;
      if (!m || !sessions.has(`${m}.md`)) return null;
      return st.readSession(m).catch(() => null);
    },
    async write(name, content) {
      written.set(name, content);
      if (name.startsWith('sessions/')) sessions.add(name.slice('sessions/'.length));
    },
    async list(dir) {
      return dir === 'sessions' ? [...sessions] : [];
    },
  };
  return { fs, changed: () => Object.fromEntries(written), sessions: () => [...sessions].sort() };
}

const line = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** New words from the Vault form, the warm-up or the roadmap: one line per field, and the server sets the date. */
function vocabEntries(v: unknown): VocabInput[] {
  const list = Array.isArray(v) ? v.slice(0, 30) : [];
  const out: VocabInput[] = [];
  for (const raw of list) {
    const e = obj(raw);
    const original = line(e.original ?? e.word, 60);
    if (!original) continue;
    const cefr = line(e.cefr, 2).toUpperCase();
    out.push({ original, upgraded: line(e.upgraded ?? e.alternative, 60), meaning: line(e.meaning, 160), cefr: LEVELS.includes(cefr) ? cefr : '', example: line(e.example, 200) });
  }
  if (!out.length) throw new CoachError('Give at least one word.');
  return out;
}

// Each action checks what the browser sent, then calls the store. The store decides dates, intervals and XP.
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : undefined);
const int = (v: unknown, min: number, max: number, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback);

/** The task with this id in the server's bank, and the level it belongs to (the browser's word is not taken for either). */
function findTask(skill: string, id: unknown): { level: string; task: BankTask } {
  for (const [level, list] of Object.entries(BANKS[skill] ?? {})) {
    const task = list.find((t) => t.id === id);
    if (task) return { level, task };
  }
  throw new CoachError('Unknown task.');
}

/** A finished reading or listening task: graded here against the task bank, then saved like any activity. */
function gradedTask(a: Record<string, unknown>): ActivityInput {
  const given = obj(a.answers);
  if (a.skill === 'reading') {
    const { level, task } = findTask('reading', a.taskId);
    const answers: Record<number, Answer> = {};
    for (const q of (task as unknown as ReadingTask).questions) {
      const v = given[q.id];
      answers[q.id] = typeof v === 'number' ? v : text(v, 200);
    }
    return gradeReading(task as unknown as ReadingTask, level, answers);
  }
  if (a.skill === 'listening') {
    const { level, task } = findTask('listening', a.taskId);
    const gaps: Record<number, string> = {};
    for (const [k, v] of Object.entries(obj(given.gaps)).slice(0, 100)) if (typeof v === 'string') gaps[Number(k)] = v.slice(0, 100);
    const mc: Record<number, number> = {};
    for (const [k, v] of Object.entries(obj(given.mc)).slice(0, 100)) if (typeof v === 'number') mc[Number(k)] = v;
    const rate = typeof given.rate === 'number' && given.rate >= 0.5 && given.rate <= 2 ? Math.round(given.rate * 100) / 100 : 1;
    return gradeListening(task as unknown as ListeningTask, level, { gaps, mc, heard: given.heard !== false, plays: int(given.plays, 0, 999, 0), rate });
  }
  throw new CoachError('Only reading and listening tasks are graded here.');
}

const OPS: Record<CoachOp, (args: Record<string, unknown>) => Promise<unknown>> = {
  task: (a) => store.completeActivity(gradedTask(a)),
  quickPlay: (a) => {
    const round = gradeQuickPlay(QUICK_ITEMS, Array.isArray(a.picks) ? (a.picks as QuickPick[]) : []);
    if (!round) throw new CoachError('That is not a quick-play round.');
    return store.completeQuickPlay(round);
  },
  review: (a) => {
    if (typeof a.original !== 'string' || !(typeof a.grade === 'string' || typeof a.grade === 'number')) throw new CoachError('review needs a word and a grade.');
    return store.reviewVocabulary(a.original.slice(0, 60), a.grade);
  },
  addVocabulary: (a) => store.appendVocabulary(vocabEntries(a.entries)),
  saveFromChat: (a) => store.saveFromChat(sanitizeChatSave(a) ?? { words: [], patterns: [] }),
  setMode: (a) => store.setMode(String(a.mode)),
  /** Sets one interest on or off (the wanted state, so a repeated request changes nothing). */
  setInterest: async (a) => {
    const theme = line(a.theme, 40);
    if (!theme || typeof a.on !== 'boolean') throw new CoachError('setInterest needs a theme and on: true or false.');
    const interests: string[] = (await store.readProfile()).interests ?? [];
    if (interests.includes(theme) === a.on) return store.readProfile();
    return store.updateProfile({ interests: a.on ? [...interests, theme].slice(0, 30) : interests.filter((t) => t !== theme) });
  },
};

/**
 * Runs one action on a learner's files and saves what it changed as one new version. If another save lands in
 * between, the action runs again on the newer files (it has written nothing yet).
 */
export async function runCoachOp(st: Storage, op: unknown, args: unknown): Promise<CoachResponse> {
  if (typeof op !== 'string' || !(COACH_OPS as readonly string[]).includes(op)) throw new CoachError('Unknown action.');
  setTimeZone(process.env.APP_TZ?.trim() || 'Europe/Istanbul');
  for (let attempt = 0; ; attempt++) {
    const snap = await st.read();
    const files = snapshotFS(snap, st);
    const result = await current.run(files.fs, () => OPS[op as CoachOp](obj(args)));
    const changed = files.changed();
    if (!Object.keys(changed).length) return { result, base: snap.version, version: snap.version, files: {}, sessions: snap.sessions };
    try {
      const saved = await st.save(snap.version, changed);
      return { result, base: snap.version, version: saved.version, files: changed, sessions: files.sessions() };
    } catch (err) {
      if (err?.status !== 409 || attempt >= 3) throw err;
    }
  }
}
