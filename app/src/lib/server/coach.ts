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
import { bandLevel } from '../cefr-data.ts';
import { SUB_BANDS, practiceTask } from '../core/curriculum.ts';
import { feedbackToActivity, generateFeedback, type AskJson } from '../core/feedback.ts';
import { shieldOn } from '../core/motivation.ts';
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
  return runOnFiles(st, () => OPS[op as CoachOp](obj(args)));
}

/** Runs one action on the latest files and saves what it changed; a save that lost a race runs it again. */
async function runOnFiles<T>(st: Storage, action: () => Promise<T>): Promise<CoachResponse<T>> {
  setTimeZone(process.env.APP_TZ?.trim() || 'Europe/Istanbul');
  for (let attempt = 0; ; attempt++) {
    const snap = await st.read();
    const files = snapshotFS(snap, st);
    const result = await current.run(files.fs, action);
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

const countWords = (t: string) => (t.trim() ? t.trim().split(/\s+/).length : 0);

/** A writing or speaking task by id: from the task bank, or built from the curriculum (roadmap practice, `cur-…`). */
function findWrittenTask(skill: 'writing' | 'speaking', id: unknown): { level: string; task: BankTask } {
  if (typeof id !== 'string') throw new CoachError('Unknown task.');
  const tail = `-${skill}`;
  if (id.startsWith('cur-') && id.endsWith(tail)) {
    const ref = id.slice('cur-'.length, -tail.length);
    for (const band of SUB_BANDS) {
      const kind = band.speaking_scenarios.some((x) => x.id === ref) ? 'scenario' : band.grammar_targets.some((x) => x.id === ref) ? 'grammar' : null;
      const task = kind && practiceTask(band.id, kind, ref, skill);
      if (task) return { level: bandLevel(band.id), task: task as unknown as BankTask };
    }
    throw new CoachError('Unknown task.');
  }
  return findTask(skill, id);
}

/**
 * A finished writing or speaking task (POST /api/feedback): the server finds the task, writes the feedback
 * (Gemini through `ask`, or the offline rules without it) and saves the activity with that feedback's score.
 * The browser sends only the task id and the learner's words.
 */
export async function runWrittenTask(st: Storage, raw: unknown, ask: AskJson | null, signal?: AbortSignal) {
  const a = obj(raw);
  const skill = a.skill === 'writing' || a.skill === 'speaking' ? a.skill : null;
  if (!skill) throw new CoachError('Only writing and speaking tasks get feedback here.');
  const { level, task } = findWrittenTask(skill, a.taskId);
  const text = typeof a.text === 'string' ? a.text.trim().slice(0, 12000) : '';
  if (!text) throw new CoachError('Write or say your answer first.');
  const durationSec = skill === 'speaking' && typeof a.durationSec === 'number' && a.durationSec > 0 ? Math.min(3600, Math.round(a.durationSec)) : null;

  // The feedback is written once, on the files as they are now; only the save below is repeated after a lost race.
  setTimeZone(process.env.APP_TZ?.trim() || 'Europe/Istanbul');
  const before = snapshotFS(await st.read(), st);
  const { feedback, minWords } = await current.run(before.fs, async () => {
    if (skill === 'writing') {
      return { minWords: task.minWords as number | undefined, feedback: await generateFeedback({ mode: skill, text, level, task: { title: task.title, prompt: task.prompt, minWords: task.minWords, maxWords: task.maxWords, register: task.register, grammarFocus: task.grammarFocus } }, ask) };
    }
    // The frustration shield halves the speaking target (see SpeakingModule).
    // Word target: a slow 30 words a minute over the target time. Feedback scores a shorter answer lower (offline
    // and in the Gemini prompt), and the fatigue check compares against it.
    const targetSec = shieldOn(await store.readProfile()) ? Math.ceil(task.targetSec / 2) : task.targetSec;
    const min = Math.max(5, Math.round(targetSec / 2));
    return { minWords: min, feedback: await generateFeedback({ mode: skill, text, level, durationSec, task: { title: task.title, prompt: task.prompt, grammarFocus: task.grammarFocus, minWords: min, maxWords: min * 4 } }, ask) };
  });
  // The learner left before the feedback was ready: nothing they have not seen is saved.
  if (signal?.aborted) throw new CoachError('The request was canceled.');

  const activity: ActivityInput = {
    skill,
    level,
    score: feedback.score,
    taskId: task.id,
    fn: task.fn,
    targetCanDo: task.targetCanDo,
    taskTitle: task.title,
    response: text,
    // For the fatigue check: an answer under 40% of the word target switches on Low-Effort Mode (CLAUDE.md 1).
    minWords,
    summary:
      skill === 'writing'
        ? `${feedback.summary} (estimated ${feedback.estimatedLevel}, ${countWords(text)} words, ${feedback.source} feedback)`
        : `${feedback.summary} (estimated ${feedback.estimatedLevel}; ${feedback.speaking?.wordCount ?? 0} words in ${durationSec ?? '?'}s${feedback.speaking?.wpm ? `, ${feedback.speaking.wpm} wpm` : ''}; ${feedback.source} feedback)`,
    ...feedbackToActivity(feedback),
  };
  const saved = await runOnFiles(st, () => store.completeActivity(activity));
  return { ...saved, result: { ...saved.result, feedback } };
}
