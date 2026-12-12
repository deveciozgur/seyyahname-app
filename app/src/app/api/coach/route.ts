// Coaching actions that run on the server (lib/server/coach.ts).
//   POST {op, args} → CoachResponse: the action's result and the files it changed on the signed-in learner's disk
import type { NextRequest } from 'next/server';
import type { CoachRequest, CoachResponse } from '../../../lib/api-contract.ts';
import { runCoachOp } from '../../../lib/server/coach.ts';
import { assertAuthenticated, assertSameApp, handle, json, readJson, storage } from '../../../lib/server/http.ts';

export const dynamic = 'force-dynamic';

export function POST(req: NextRequest) {
  return handle(async () => {
    const who = await assertAuthenticated(req);
    assertSameApp(req);
    const body = await readJson<CoachRequest>(req, 64 * 1024);
    return json<CoachResponse>(await runCoachOp(storage(who.learner), body.op, body.args));
  });
}
