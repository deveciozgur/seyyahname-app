// The coach chat, streamed.
//   POST {messages, context?} → text/event-stream: `data: {"text": "..."}` per chunk, then {"done": true}
//   or {"error": "..."}. The upstream Gemini request stops when the browser disconnects.
import type { NextRequest } from 'next/server';
import type { ChatEvent, ChatRequest } from '../../../lib/api-contract.ts';
import { chatInstruction } from '../../../lib/server/coach-prompt.ts';
import { env } from '../../../lib/server/env.ts';
import { GeminiError, chatContents, streamChat } from '../../../lib/server/gemini.ts';
import { log } from '../../../lib/server/log.ts';
import { HttpError, NO_STORE, assertAiQuota, assertAuthenticated, assertSameApp, handle, readJson, storage } from '../../../lib/server/http.ts';

export const dynamic = 'force-dynamic';
export const maxDuration = 180;

export function POST(req: NextRequest) {
  return handle(async () => {
    const who = await assertAuthenticated(req);
    assertSameApp(req);
    if (!env.geminiKey) throw new HttpError('The AI coach is offline: add GEMINI_API_KEY on the server.', 503);
    const body = await readJson<ChatRequest>(req, 512 * 1024);
    const contents = chatContents(body.messages);
    if (!contents.length || contents[contents.length - 1].role !== 'user') throw new HttpError('The conversation must end with a learner message.', 400);
    assertAiQuota(who.learner);
    const learnerState = typeof body.context === 'string' ? body.context.slice(0, 8000) : '{}';
    const system = chatInstruction(await storage(who.learner).readProfile(), learnerState);

    const upstream = new AbortController();
    req.signal.addEventListener('abort', () => upstream.abort(), { once: true });
    const encoder = new TextEncoder();
    const event = (e: ChatEvent) => encoder.encode(`data: ${JSON.stringify(e)}\n\n`);

    // Proxies with an idle timeout may cut a slow first token: an SSE comment every 15 s keeps the line open
    // (the client's parser skips lines that are not `data:`).
    let heartbeat: ReturnType<typeof setInterval> | undefined;
    const started = Date.now();
    let ok = false;
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        heartbeat = setInterval(() => {
          try {
            controller.enqueue(encoder.encode(': ping\n\n'));
          } catch {
            clearInterval(heartbeat);
          }
        }, 15_000);
        try {
          for await (const text of streamChat(system, contents, upstream.signal)) controller.enqueue(event({ text }));
          if (!upstream.signal.aborted) controller.enqueue(event({ done: true }));
          ok = true;
        } catch (err) {
          if (!upstream.signal.aborted) {
            // Gemini messages are written for the learner; anything else may carry server details, so it goes to the log.
            if (err instanceof GeminiError) controller.enqueue(event({ error: `${err.message}.` }));
            else {
              console.error('[seyyahname] chat stream error:', err);
              controller.enqueue(event({ error: 'Server error. See the server log for details.' }));
            }
          }
        } finally {
          clearInterval(heartbeat);
          log('ai.call', { route: 'chat', ms: Date.now() - started, ok, aborted: upstream.signal.aborted });
          try {
            controller.close();
          } catch {
            /* already closed by a disconnect */
          }
        }
      },
      cancel() {
        clearInterval(heartbeat);
        upstream.abort();
      },
    });

    return new Response(stream, {
      headers: { ...NO_STORE, 'Content-Type': 'text/event-stream; charset=utf-8', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' },
    });
  });
}
