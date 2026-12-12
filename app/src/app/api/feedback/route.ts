// Triple-Layer feedback from Gemini as JSON.
//   POST {prompt, schema?} → FeedbackResponse
import type { NextRequest } from 'next/server';
import type { FeedbackRequest, FeedbackResponse } from '../../../lib/api-contract.ts';
import { feedbackInstruction } from '../../../lib/server/coach-prompt.ts';
import { env } from '../../../lib/server/env.ts';
import { generateFeedbackJson } from '../../../lib/server/gemini.ts';
import { log } from '../../../lib/server/log.ts';
import { HttpError, assertAiQuota, assertAuthenticated, assertSameApp, handle, json, readJson, storage } from '../../../lib/server/http.ts';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

export function POST(req: NextRequest) {
  return handle(async () => {
    const who = await assertAuthenticated(req);
    assertSameApp(req);
    if (!env.geminiKey) throw new HttpError('GEMINI_API_KEY is not set.', 503);
    const body = await readJson<FeedbackRequest>(req, 256 * 1024);
    const prompt = typeof body.prompt === 'string' ? body.prompt.slice(0, 20000) : '';
    if (!prompt) throw new HttpError('prompt is required.', 400);
    assertAiQuota(who.learner);
    const schema = body.schema && typeof body.schema === 'object' && !Array.isArray(body.schema) ? body.schema : undefined;
    const started = Date.now();
    try {
      const result = await generateFeedbackJson(feedbackInstruction(await storage(who.learner).readProfile()), prompt, schema, req.signal, () => assertAiQuota(who.learner));
      log('ai.call', { route: 'feedback', ms: Date.now() - started, ok: true });
      return json<FeedbackResponse>(result);
    } catch (err) {
      log('ai.call', { route: 'feedback', ms: Date.now() - started, ok: false, status: err?.status });
      throw err;
    }
  });
}
