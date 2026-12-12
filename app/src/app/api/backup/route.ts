// Backup download: every coach file (profile.json, vocabulary.md, error_ledger.md, sessions/*.md) as one
// zip, so a copy can be kept off the server. The daily backups in DATA_DIR/backups sit on the same disk.
//   GET → application/zip (attachment)
import type { NextRequest } from 'next/server';
import { NO_STORE, assertAuthenticated, handle, storage } from '../../../lib/server/http.ts';
import { createZip } from '../../../lib/server/zip.ts';
import { log } from '../../../lib/server/log.ts';
import { serverDay } from '../../../lib/server/env.ts';

export const dynamic = 'force-dynamic';

export function GET(req: NextRequest) {
  return handle(async () => {
    const who = await assertAuthenticated(req);
    const { files } = await storage(who.learner).exportFiles();
    const day = serverDay();
    const zip = createZip(files.map((f) => ({ name: `seyyahname-${day}/${f.name}`, content: f.content })));
    log('backup.download', { files: files.length, bytes: zip.length });
    // A view on the zip's memory, not a copy.
    return new Response(new Uint8Array(zip.buffer as ArrayBuffer, zip.byteOffset, zip.length), {
      headers: {
        ...NO_STORE,
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="seyyahname-backup-${day}.zip"`,
        'Content-Length': String(zip.length),
      },
    });
  });
}
