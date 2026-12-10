// Request bodies with a hard size limit, read as a stream so an oversized or chunked body (no
// Content-Length) stops at maxBytes instead of being buffered in full. No Next.js imports: tests use it.

/** The body as UTF-8 text, or null once it grows past maxBytes (the rest is not read). */
export async function readBodyText(req: Request, maxBytes: number): Promise<string | null> {
  const length = Number(req.headers.get('content-length') ?? 0);
  if (length > maxBytes) return null;
  if (!req.body) return '';
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks, total).toString('utf8');
}

export type JsonBody<T> = { ok: true; data: T } | { ok: false; status: 400 | 413; error: string };

/**
 * A JSON object body, or the client error to answer with: 413 past maxBytes, 400 when the body is not a
 * JSON object or cannot be read (the client aborted or the connection dropped mid-upload).
 */
export async function readJsonObject<T>(req: Request, maxBytes: number): Promise<JsonBody<T>> {
  let text: string | null;
  try {
    text = await readBodyText(req, maxBytes);
  } catch {
    return { ok: false, status: 400, error: 'The request body could not be read.' };
  }
  if (text === null) return { ok: false, status: 413, error: 'Request too large.' };
  try {
    const data = JSON.parse(text);
    if (data && typeof data === 'object' && !Array.isArray(data)) return { ok: true, data: data as T };
  } catch {
    /* fall through */
  }
  return { ok: false, status: 400, error: 'The request body must be a JSON object.' };
}
