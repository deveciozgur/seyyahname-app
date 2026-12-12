// The HTTP contract between the browser and the app/api routes. Both sides import these types,
// so a change to a request or response shape is a type error on the other side.

import type { ListeningAnswers } from './core/grading.ts';

/** Every mutating request carries this header; a cross-site form or fetch cannot set it without CORS. */
export const CSRF_HEADER = 'x-requested-with';
export const CSRF_VALUE = 'seyyahname';

export const STATE_FILES = ['profile.json', 'vocabulary.md', 'error_ledger.md'] as const;
export type StateFile = (typeof STATE_FILES)[number];
export const SESSION_FILE_RE = /^sessions\/\d{4}-\d{2}-\d{2}\.md$/;
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export type ApiErrorBody = { error: string; locked?: boolean; version?: number };

// GET /api/auth · POST /api/auth {pin} · DELETE /api/auth
/**
 * ai, model, version and the learner are filled in only for a signed-in request (empty otherwise). `learner` is the
 * signed-in learner's id ('owner' for the APP_SECRET_PIN account) and `name` their name (empty for the owner).
 */
export type AuthStatus = { authenticated: boolean; ai: boolean; model: string; version: string; learner: string; owner: boolean; name: string };
export type VerifyRequest = { pin: string };
export type VerifyResponse = { authenticated: boolean };

// GET /api/state · GET /api/state?session=YYYY-MM-DD · PUT /api/state
export type StatePayload = { version: number; files: Record<StateFile, string>; sessions: string[] };
export type SessionPayload = { date: string; content: string };
export type SaveResponse = { version: number; saved: string[] };

// GET /api/learners · POST {name, pin} · PATCH {id, name?, pin?} · DELETE {id}   (owner only)
export type LearnerSummary = { id: string; name: string; createdAt: string };
export type LearnersResponse = { learners: LearnerSummary[]; max: number; minPinLength: number };
export type LearnerRequest = { id?: string; name?: string; pin?: string };

// POST /api/coach {op, args}: a coaching action the server runs on the signed-in learner's files (lib/server/coach.ts)
export const COACH_OPS = ['review', 'addVocabulary', 'saveFromChat', 'setMode', 'setInterest', 'task', 'quickPlay'] as const;
export type CoachOp = (typeof COACH_OPS)[number];
export type CoachRequest = { op: CoachOp; args: unknown };
/** A finished reading or listening task: the answers as given. The server grades them against its task bank. */
export type TaskAnswers = { skill: 'reading'; taskId: string; answers: Record<number, string | number | undefined> } | { skill: 'listening'; taskId: string; answers: ListeningAnswers };
/**
 * `files` are the files the action changed, `version` the version after it and `base` the version it ran on: a
 * browser whose copy is at `base` applies `files`; any other browser reloads.
 */
export type CoachResponse<T = unknown> = { result: T; base: number; version: number; files: Record<string, string>; sessions: string[] };

// POST /api/feedback
/** A finished writing or speaking task: what the learner wrote or said. The server writes the feedback and saves the activity. */
export type WrittenTask = { skill: 'writing' | 'speaking'; taskId: string; text: string; durationSec?: number | null };
/** What an old tab gets from a route that no longer takes its request. */
export const OUTDATED_MESSAGE = 'This page is out of date. Reload it to keep practicing.';

// POST /api/chat  →  text/event-stream of ChatEvent
export type ChatMessage = { role: 'user' | 'assistant'; content: string };
export type ChatRequest = { messages: ChatMessage[]; context?: string };
export type ChatEvent = { text: string } | { done: true } | { error: string };
