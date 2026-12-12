// The app's data layer. The coach logic (SM-2, sub-bands, error ledger, sessions) runs here in the
// browser on the files /api/state serves, and every change is written straight back to the server's disk
// (atomically, with a version check). AI calls go through /api/feedback and /api/chat to Gemini.

import * as store from '@/lib/core/store';
import { generateFeedback } from '@/lib/core/feedback';
import { createMutator } from '@/lib/core/mutator';
import { readChatEvents } from '@/lib/core/chat-events';
import { CSRF_HEADER, CSRF_VALUE, type AuthStatus, type CoachOp, type CoachResponse, type ChatMessage, type ChatRequest, type FeedbackRequest, type FeedbackResponse, type LearnerSummary, type LearnersResponse, type TaskAnswers, type VerifyResponse } from '@/lib/api-contract';
import type { QuickPick } from '@/lib/core/grading';
import { ApiError, LOCKED_EVENT, RemoteFS, request } from '@/lib/remote-fs';
import { verifyPin } from '@/lib/auth-client';
import type { ActivityInput, FeedbackInput, VocabInput } from '@/lib/core/types';
import type { ChatSave } from '@/lib/core/chat-save';

export { LOCKED_EVENT };

const files = new RemoteFS();
store.useFileSystem(files);

let aiReady = false;
let loading: Promise<void> | null = null;
const ready = () => (files.loaded ? Promise.resolve() : (loading ??= files.load().finally(() => (loading = null))));

// One operation at a time, saved after it runs; a 409 reloads and replays it, any other failure rolls the
// in-memory files back so a retry applies it once (lib/core/mutator.ts).
const mutate = createMutator(files, ready, (err) => err instanceof ApiError && err.status === 409);

/**
 * An action the server runs on its own copy of the files (POST /api/coach): it answers with the result and the
 * files it changed, which replace this tab's copies. It waits in the same queue as the saves.
 */
const remote = <T>(op: CoachOp, args: unknown) =>
  mutate(async () => {
    const r = await request<CoachResponse<T>>('/api/coach', { body: { op, args } });
    if (!files.apply(r)) await files.load();
    return r.result;
  });
type Stored<F extends (...args: never[]) => unknown> = Awaited<ReturnType<F>>;

const read = async <T>(op: () => Promise<T>): Promise<T> => {
  await ready();
  return op();
};

/**
 * Picks up changes made on another device when the tab comes back into view. The reload waits in the
 * same queue as the saves, so it can never land after a save and bring back the files from before it.
 */
export function refreshOnFocus(onChange: () => void) {
  const handler = () => {
    if (document.visibilityState !== 'visible' || !files.loaded) return;
    mutate(async () => {
      if (files.hasUnsaved) return false;
      await files.load();
      return true;
    }).then((reloaded) => reloaded && onChange(), () => {});
  };
  document.addEventListener('visibilitychange', handler);
  return () => document.removeEventListener('visibilitychange', handler);
}

const askJson = (req: FeedbackRequest) => request<FeedbackResponse>('/api/feedback', { body: req });

export const api = {
  async authStatus() {
    const s = await request<AuthStatus>('/api/auth');
    aiReady = s.ai;
    return s;
  },
  verify: verifyPin,
  async logout() {
    await request<VerifyResponse>('/api/auth', { method: 'DELETE' });
    files.loaded = false;
  },

  /** Signs out every other browser and device; this one stays signed in with fresh cookies. */
  async signOutEverywhere() {
    await request<VerifyResponse>('/api/auth?all=1', { method: 'DELETE' });
  },

  // The owner's list of learners (Archive → Learners); the server refuses these for anyone else.
  learners: () => request<LearnersResponse>('/api/learners'),
  addLearner: (learner: { name: string; pin: string }) => request<LearnerSummary>('/api/learners', { body: learner }),
  updateLearner: (patch: { id: string; name?: string; pin?: string }) => request<LearnerSummary>('/api/learners', { method: 'PATCH', body: patch }),
  removeLearner: (id: string) => request<LearnersResponse>('/api/learners', { method: 'DELETE', body: { id } }),

  /** Daily backups on the server that can be restored, newest first. */
  backups: () => request<{ backups: { id: string; savedAt: string }[] }>('/api/restore').then((r) => r.backups),
  /**
   * Restores a backup on the server, then reloads the files. Runs in the save queue, so no save of this tab
   * lands on top of the restored files with an old version.
   */
  restoreBackup: (id: string) =>
    mutate(async () => {
      await request<{ version: number }>('/api/restore', { body: { id } });
      await files.load();
    }),

  profile: () => read(() => store.readProfile()),
  /** Adds or removes one interest on the latest saved profile (a merge, so nothing else is overwritten). */
  toggleInterest: async (theme: string) => {
    const on = !((await read(() => store.readProfile())).interests ?? []).includes(theme);
    return remote<Stored<typeof store.updateProfile>>('setInterest', { theme, on });
  },
  vocabulary: () => read(() => store.readVocabulary()),
  addVocabulary: (entries: VocabInput | VocabInput[]) => remote<Stored<typeof store.appendVocabulary>>('addVocabulary', { entries: Array.isArray(entries) ? entries : [entries] }),
  /** At most 6 due words for the warm-up (CLAUDE.md section 1); the Vault review may go through 50. */
  dueVocabulary: (scope: 'warmup' | 'vault' = 'warmup') => read(() => store.dueVocabulary(scope === 'vault' ? 50 : 6)),
  /** grade: SM-2 quality 0-5, or again | hard | good | easy */
  reviewVocabulary: (original: string, grade: string | number) => remote<Stored<typeof store.reviewVocabulary>>('review', { original, grade }),
  errors: () => read(() => store.readErrors()),
  sessions: () => read(() => store.listSessions()),
  session: (date: string) => read(() => store.readSession(date)),
  feedback: (payload: FeedbackInput) => read(() => generateFeedback(payload, aiReady ? askJson : null)),
  completeActivity: (payload: ActivityInput) => mutate(() => store.completeActivity(payload)),
  /** A reading or listening task: the server grades the answers against its task bank and saves the activity. */
  completeTask: (task: TaskAnswers) => remote<Stored<typeof store.completeActivity>>('task', task),
  /** A quick-play round as tapped: the server checks the picks against the item list and counts them. */
  quickPlay: (picks: QuickPick[]) => remote<Stored<typeof store.completeQuickPlay>>('quickPlay', { picks }),
  /** Words and polish patterns the learner chose to keep from a coach chat reply. */
  saveFromChat: (save: ChatSave) => remote<Stored<typeof store.saveFromChat>>('saveFromChat', save),
  setMode: (mode: string) => remote<Stored<typeof store.setMode>>('setMode', { mode }),
  loot: () => read(() => store.dailyLoot()),
};

/**
 * Streams a coach reply from POST /api/chat (Server-Sent Events relayed from Gemini).
 * Calls onText for every chunk and resolves when the reply is complete. Pass an AbortSignal to stop it.
 */
export async function streamChat(messages: ChatMessage[], { onText, signal }: { onText?: (t: string) => void; signal?: AbortSignal } = {}) {
  await ready();
  const body: ChatRequest = { messages, context: await chatContext() };
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', [CSRF_HEADER]: CSRF_VALUE },
    body: JSON.stringify(body),
    signal,
    credentials: 'same-origin',
  });
  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && data.locked) window.dispatchEvent(new Event(LOCKED_EVENT));
    throw new ApiError(data.error ?? `Request failed (${res.status})`, res.status, Boolean(data.locked));
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  try {
    await readChatEvents(reader, (text) => onText?.(text));
  } catch (err) {
    reader.cancel().catch(() => {});
    throw err;
  }
}

/** The learner's current state for the coach's system instruction (the chat route adds it after the coaching rules). */
async function chatContext() {
  const [profile, errors, due] = await Promise.all([store.readProfile(), store.readErrors(), store.dueVocabulary(6)]);
  const g = profile.gamification;
  return JSON.stringify({
    overall: profile.sub_band,
    skill_bands: profile.skill_bands,
    can_do_mastered: profile.can_do_mastered.map((c) => c.id),
    streak_days: g.streak_days,
    xp_total: g.xp_total,
    confidence_index: g.confidence_index,
    mode: g.mode,
    struggle_streak: g.struggle_streak,
    interests: profile.interests,
    due_words: due.map((d) => d.original),
    active_polish_patterns: errors.active.slice(0, 5).map((e) => `${e.before} -> ${e.after}`),
  });
}
