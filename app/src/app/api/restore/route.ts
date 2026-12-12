// Restore a daily backup from DATA_DIR/backups (Archive → Restore a backup).
//   GET          → { backups: [{ id: "YYYY-MM-DD" | "before-restore-YYYYMMDDTHHMMSS", savedAt }] }, newest first
//   POST { id }  → SaveResponse; the coach files are replaced and the version goes up, so other devices reload
import type { NextRequest } from 'next/server';
import type { SaveResponse } from '../../../lib/api-contract.ts';
import { assertAuthenticated, assertSameApp, handle, json, readJson, storage } from '../../../lib/server/http.ts';

export const dynamic = 'force-dynamic';

export function GET(req: NextRequest) {
  return handle(async () => {
    const who = await assertAuthenticated(req);
    return json({ backups: await storage(who.learner).listBackups() });
  });
}

export function POST(req: NextRequest) {
  return handle(async () => {
    const who = await assertAuthenticated(req);
    assertSameApp(req);
    const body = await readJson<{ id?: unknown }>(req, 1024);
    return json<SaveResponse>(await storage(who.learner).restoreBackup(body.id));
  });
}
