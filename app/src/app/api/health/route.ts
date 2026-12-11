// Health check for uptime monitors and deploy scripts. Public, so it says nothing beyond "up or not":
// no version, no settings, no paths.
//   GET → 200 {"ok": true} when the server is configured and the data folder is readable,
//         503 {"ok": false} otherwise (the server log says why)
import { configProblem } from '../../../lib/server/env.ts';
import { NO_STORE, storage } from '../../../lib/server/http.ts';

export const dynamic = 'force-dynamic';

export async function GET() {
  let ok = !configProblem();
  if (ok) {
    try {
      await storage().bootstrap();
    } catch (err) {
      console.error('[seyyahname] health check: data folder not ready:', err);
      ok = false;
    }
  }
  return Response.json({ ok }, { status: ok ? 200 : 503, headers: NO_STORE });
}
