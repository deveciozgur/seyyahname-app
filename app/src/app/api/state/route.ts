// The coach files.
//   GET                        → StatePayload (profile.json, vocabulary.md, error_ledger.md, session list)
//   GET ?session=YYYY-MM-DD    → SessionPayload
//   PUT                        → 410: the browser no longer writes the files (POST /api/coach, POST /api/feedback)
import type { NextRequest } from 'next/server';
import { OUTDATED_MESSAGE, type SessionPayload, type StatePayload } from '../../../lib/api-contract.ts';
import { HttpError, assertAuthenticated, assertSameApp, handle, json, storage } from '../../../lib/server/http.ts';

export const dynamic = 'force-dynamic';

export function GET(req: NextRequest) {
  return handle(async () => {
    const who = await assertAuthenticated(req);
    const date = req.nextUrl.searchParams.get('session');
    if (date !== null) return json<SessionPayload>({ date, content: await storage(who.learner).readSession(date) });
    return json<StatePayload>(await storage(who.learner).read());
  });
}

/** The browser no longer writes the files (the server runs every action itself); a tab from before that is told to reload. */
export function PUT(req: NextRequest) {
  return handle(async () => {
    await assertAuthenticated(req);
    assertSameApp(req);
    throw new HttpError(OUTDATED_MESSAGE, 410);
  });
}
