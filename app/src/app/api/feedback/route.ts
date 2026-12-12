// Triple-Layer feedback on a finished writing or speaking task, saved as the activity (lib/server/coach.ts).
//   POST {skill, taskId, text, durationSec?} → CoachResponse: the feedback, the save receipt and the changed files
// The server builds the prompt from its own copy of the task; without GEMINI_API_KEY, over the daily limit or when
// Gemini fails, the offline rules write the feedback instead.
import type { NextRequest } from 'next/server';
import { OUTDATED_MESSAGE, type CoachResponse, type WrittenTask } from '../../../lib/api-contract.ts';
import type { AskJson } from '../../../lib/core/feedback.ts';
import { runWrittenTask } from '../../../lib/server/coach.ts';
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
    const body = await readJson<WrittenTask & { prompt?: unknown }>(req, 64 * 1024);
    // A tab opened before this version still sends a prompt of its own.
    if (body.prompt !== undefined && body.taskId === undefined) throw new HttpError(OUTDATED_MESSAGE, 410);
    const st = storage(who.learner);
    const ask: AskJson | null = env.geminiKey
      ? async ({ prompt, schema }) => {
          assertAiQuota(who.learner);
          const started = Date.now();
          try {
            const result = await generateFeedbackJson(feedbackInstruction(await st.readProfile()), prompt, schema, req.signal, () => assertAiQuota(who.learner));
            log('ai.call', { route: 'feedback', ms: Date.now() - started, ok: true });
            return result;
          } catch (err) {
            log('ai.call', { route: 'feedback', ms: Date.now() - started, ok: false, status: err?.status });
            throw err;
          }
        }
      : null;
    return json<CoachResponse>(await runWrittenTask(st, body, ask, req.signal));
  });
}
