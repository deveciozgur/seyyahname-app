// Gemini through the official Google Gen AI SDK (@google/genai).
import { ApiError, GoogleGenAI, type Content } from '@google/genai';
import type { ChatMessage } from '../api-contract.ts';
import { env } from './env.ts';

/**
 * SDK 3.x defaults the Gemini Developer API to v1, which has neither the "-latest" model aliases (the
 * default GEMINI_MODEL is gemini-flash-latest) nor every preview model. v1beta keeps them working.
 */
export const GEMINI_API_VERSION = 'v1beta';

/**
 * Longest a Gemini call may take. maxDuration in the routes only applies on Vercel; the standalone Node
 * server would otherwise wait for a stalled upstream as long as the browser stays connected.
 */
export const GEMINI_TIMEOUT_MS = 90_000;

/**
 * How long a model may keep the learner waiting before the call moves to the next one: for a chat, until the first
 * word; for feedback, which arrives in one piece, until the whole answer. Google can hold a call for more than 80
 * seconds and then refuse it. The last model in line has only GEMINI_TIMEOUT_MS, which covers all of them together.
 * Tests shorten these.
 */
export const GEMINI_PATIENCE_MS = { chat: 15_000, feedback: 45_000 };

/** The caller's signal (the browser went away) combined with the time limit. */
const withTimeout = (signal?: AbortSignal) => (signal ? AbortSignal.any([signal, AbortSignal.timeout(GEMINI_TIMEOUT_MS)]) : AbortSignal.timeout(GEMINI_TIMEOUT_MS));
const TIMEOUT_MESSAGE = 'Gemini took too long to answer. Please try again';
const timedOut = (signal: AbortSignal) => signal.aborted && (signal.reason as Error)?.name === 'TimeoutError';

let client: { key: string; base: string; ai: GoogleGenAI } | null = null;

function ai(): GoogleGenAI {
  const key = env.geminiKey;
  const base = env.geminiBaseUrl;
  if (!client || client.key !== key || client.base !== base) {
    client = { key, base, ai: new GoogleGenAI({ apiKey: key, apiVersion: GEMINI_API_VERSION, ...(base ? { httpOptions: { baseUrl: base } } : {}) }) };
  }
  return client.ai;
}

export class GeminiError extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.status = status;
  }
}

/** A learner-readable message for an SDK or network failure. */
export function geminiMessage(err: unknown, model: string = env.geminiModel): string {
  const status = err instanceof ApiError ? err.status : 0;
  const msg = err instanceof Error ? err.message : String(err);
  if ((status === 400 && /api key/i.test(msg)) || status === 401 || status === 403) return 'Gemini rejected the API key';
  if (status === 404) return `Gemini model "${model}" was not found. Check ${model === env.geminiModel ? 'GEMINI_MODEL' : 'GEMINI_FALLBACK_MODEL'}`;
  if (status === 429) return 'Gemini rate limit reached. Please try again in a minute';
  // The raw message can carry upstream details (request ids, URLs, prompt fragments): log the start of it, don't send it.
  console.error('Gemini request failed', status || 'no connection', msg.slice(0, 300));
  return `Gemini error (${status || 'no connection'}). Please try again`;
}

/**
 * The models to try, in order. Google answers 503 when a model is short of capacity ("experiencing high demand"),
 * sometimes for hours, and 429 when the key's quota for that model is used up (on the free tier each model has
 * its own); the same request then goes once to GEMINI_FALLBACK_MODEL. So does a call that is still silent after
 * GEMINI_PATIENCE_MS. Nothing else moves on: a wrong key or a missing model would fail the same way on the other
 * model. The learner got nothing from the first call, so the second one is not counted against the AI quota again.
 */
const modelsToTry = () => [env.geminiModel, ...(env.geminiFallbackModel ? [env.geminiFallbackModel] : [])];
const refused = (err: unknown): number => (err instanceof ApiError && (err.status === 503 || err.status === 429) ? err.status : 0);

/** One model's turn: its signal, which also ends when `patience` runs out, and why a failed call moves on (if it does). */
function turn(abortSignal: AbortSignal, patience: number, last: boolean) {
  const slow = new AbortController();
  const timer = last ? undefined : setTimeout(() => slow.abort(), patience);
  return {
    signal: last ? abortSignal : AbortSignal.any([abortSignal, slow.signal]),
    /** The model answered (or its turn is over): it may take its time from here. */
    done: () => clearTimeout(timer),
    /** '' = do not move on. */
    moveOn(err: unknown): string {
      if (last || abortSignal.aborted) return '';
      if (slow.signal.aborted) return `gave no answer in ${patience / 1000} s`;
      return refused(err) ? `answered ${refused(err)}` : '';
    },
  };
}
const logMove = (model: string, why: string, next: string) => console.error(`Gemini model "${model}" ${why}; trying "${next}"`);

/**
 * Triple-Layer feedback as JSON. A schema the model rejects (400) is retried in plain JSON mode; `beforeRetry`
 * runs first (the route counts the retry against the AI quota). Aborting the signal (the client went away) stops
 * the upstream request, and so does GEMINI_TIMEOUT_MS.
 */
export async function generateFeedbackJson(systemInstruction: string, prompt: string, schema?: Record<string, unknown>, signal?: AbortSignal, beforeRetry?: () => void) {
  const contents: Content[] = [{ role: 'user', parts: [{ text: prompt }] }];
  const abortSignal = withTimeout(signal);
  const base = { systemInstruction, responseMimeType: 'application/json', temperature: 0.4, maxOutputTokens: 8192 };
  const models = modelsToTry();
  for (const [i, model] of models.entries()) {
    const current = turn(abortSignal, GEMINI_PATIENCE_MS.feedback, i === models.length - 1);
    const call = (withSchema: boolean) =>
      ai().models.generateContent({ model, contents, config: { ...base, abortSignal: current.signal, ...(withSchema && schema ? { responseJsonSchema: schema } : {}) } });
    const fail = (err: unknown) => new GeminiError(timedOut(abortSignal) ? TIMEOUT_MESSAGE : geminiMessage(err, model), timedOut(abortSignal) ? 504 : 502);
    let res;
    let retryAllowed = true;
    try {
      try {
        res = await call(true);
      } catch (err) {
        if (!(schema && err instanceof ApiError && err.status === 400 && !/api key/i.test(err.message))) throw err;
        retryAllowed = false;
        beforeRetry?.(); // may throw: the learner's AI quota is used up
        retryAllowed = true;
        res = await call(false);
      }
    } catch (err) {
      if (!retryAllowed) throw err;
      const why = current.moveOn(err);
      if (!why) throw fail(err);
      logMove(model, why, models[i + 1]);
      continue;
    } finally {
      current.done();
    }
    const text = res.text ?? '';
    if (!text) throw new GeminiError(`Gemini returned no answer (${res.candidates?.[0]?.finishReason ?? res.promptFeedback?.blockReason ?? 'empty'})`);
    return { text, model: res.modelVersion ?? model };
  }
  throw new GeminiError('Gemini is not configured'); // not reached: modelsToTry() is never empty
}

/** The app's chat history as Gemini contents: roles user/model, the last 24 turns, starting with the learner. */
export function chatContents(messages: ChatMessage[]): Content[] {
  const contents: Content[] = [];
  for (const m of (Array.isArray(messages) ? messages : []).slice(-24)) {
    const text = typeof m?.content === 'string' ? m.content.trim() : '';
    if (!text || (m.role !== 'user' && m.role !== 'assistant')) continue;
    contents.push({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: text.slice(0, 6000) }] });
  }
  while (contents.length && contents[0].role !== 'user') contents.shift();
  return contents;
}

/** Streams the coach's reply as text chunks; aborting the signal stops the upstream request, as does the time limit. */
export async function* streamChat(systemInstruction: string, contents: Content[], signal: AbortSignal): AsyncGenerator<string> {
  const abortSignal = withTimeout(signal);
  const models = modelsToTry();
  for (const [i, model] of models.entries()) {
    const fail = (err: unknown) => new GeminiError(timedOut(abortSignal) ? TIMEOUT_MESSAGE : geminiMessage(err, model), timedOut(abortSignal) ? 504 : 502);
    const current = turn(abortSignal, GEMINI_PATIENCE_MS.chat, i === models.length - 1);
    let sent = false;
    try {
      const stream = await ai().models.generateContentStream({ model, contents, config: { systemInstruction, temperature: 0.7, maxOutputTokens: 4096, abortSignal: current.signal } });
      for await (const chunk of stream) {
        const text = chunk.text;
        if (text) {
          sent = true;
          current.done();
          yield text;
        }
      }
      return;
    } catch (err) {
      if (signal.aborted) return;
      // The reply moves to the next model only while nothing of it has been sent to the learner.
      const why = sent ? '' : current.moveOn(err);
      if (!why) throw fail(err);
      logMove(model, why, models[i + 1]);
    } finally {
      current.done();
    }
  }
}
