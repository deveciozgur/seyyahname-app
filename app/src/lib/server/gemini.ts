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
 * its own); the same request then goes once to GEMINI_FALLBACK_MODEL. Nothing else moves on: a wrong key, a
 * missing model or a time-out would fail the same way on the other model. The refused call did no work, so the
 * second one is not counted against the AI quota again.
 */
const modelsToTry = () => [env.geminiModel, ...(env.geminiFallbackModel ? [env.geminiFallbackModel] : [])];
const refused = (err: unknown): number => (err instanceof ApiError && (err.status === 503 || err.status === 429) ? err.status : 0);

/**
 * Triple-Layer feedback as JSON. A schema the model rejects (400) is retried in plain JSON mode; `beforeRetry`
 * runs first (the route counts the retry against the AI quota). Aborting the signal (the client went away) stops
 * the upstream request, and so does GEMINI_TIMEOUT_MS.
 */
export async function generateFeedbackJson(systemInstruction: string, prompt: string, schema?: Record<string, unknown>, signal?: AbortSignal, beforeRetry?: () => void) {
  const contents: Content[] = [{ role: 'user', parts: [{ text: prompt }] }];
  const abortSignal = withTimeout(signal);
  const base = { systemInstruction, responseMimeType: 'application/json', temperature: 0.4, maxOutputTokens: 8192, abortSignal };
  const models = modelsToTry();
  for (const [i, model] of models.entries()) {
    const call = (withSchema: boolean) => ai().models.generateContent({ model, contents, config: withSchema && schema ? { ...base, responseJsonSchema: schema } : base });
    const fail = (err: unknown) => new GeminiError(timedOut(abortSignal) ? TIMEOUT_MESSAGE : geminiMessage(err, model), timedOut(abortSignal) ? 504 : 502);
    const last = i === models.length - 1;
    let res;
    try {
      res = await call(true);
    } catch (err) {
      if (refused(err) && !last && !abortSignal.aborted) {
        console.error(`Gemini model "${model}" answered ${refused(err)}; trying "${models[i + 1]}"`);
        continue;
      }
      if (!(schema && err instanceof ApiError && err.status === 400 && !/api key/i.test(err.message))) throw fail(err);
      beforeRetry?.();
      try {
        res = await call(false);
      } catch (retryErr) {
        throw fail(retryErr);
      }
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
    // A 503 or 429 moves to the next model only while nothing of this reply has been sent to the learner.
    const moveOn = (err: unknown, sent: boolean) => refused(err) > 0 && !sent && i < models.length - 1 && !abortSignal.aborted;
    let stream;
    try {
      stream = await ai().models.generateContentStream({ model, contents, config: { systemInstruction, temperature: 0.7, maxOutputTokens: 4096, abortSignal } });
    } catch (err) {
      if (moveOn(err, false)) {
        console.error(`Gemini model "${model}" answered ${refused(err)}; trying "${models[i + 1]}"`);
        continue;
      }
      throw fail(err);
    }
    let sent = false;
    try {
      for await (const chunk of stream) {
        const text = chunk.text;
        if (text) {
          sent = true;
          yield text;
        }
      }
      return;
    } catch (err) {
      if (signal.aborted) return;
      if (moveOn(err, sent)) {
        console.error(`Gemini model "${model}" answered ${refused(err)}; trying "${models[i + 1]}"`);
        continue;
      }
      throw fail(err);
    }
  }
}
