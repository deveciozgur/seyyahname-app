// Backup download: every coach file (profile.json, vocabulary.md, error_ledger.md, sessions/*.md) as one
// zip, so a copy can be kept off the server. The daily backups in DATA_DIR/backups sit on the same disk.
//   GET → application/zip (attachment)
import type { NextRequest } from 'next/server';
import { NO_STORE, assertAuthenticated, handle, storage } from '../../../lib/server/http.ts';
import { createZip } from '../../../lib/server/zip.ts';
import { today } from '../../../lib/core/util.ts';

export const dynamic = 'force-dynamic';

export function GET(req: NextRequest) {
  return handle(async () => {
    await assertAuthenticated(req);
    const { files } = await storage().exportFiles();
    const day = today();
    const zip = createZip(files.map((f) => ({ name: `seyyahname-${day}/${f.name}`, content: f.content })));
    return new Response(new Uint8Array(zip), {
      headers: {
        ...NO_STORE,
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="seyyahname-backup-${day}.zip"`,
        'Content-Length': String(zip.length),
      },
    });
  });
}
