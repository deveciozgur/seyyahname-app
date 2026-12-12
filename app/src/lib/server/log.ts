// Structured server log: one JSON line per event, so the host's log viewer (or grep) can follow what happened.
// Never put secrets, PINs, tokens or learner text in the fields.

/** Writes `{"t": "...", "event": "...", ...fields}` to stdout (errors and warnings keep using console.error/warn). */
export function log(event: string, fields: Record<string, string | number | boolean | null | undefined> = {}) {
  console.log(JSON.stringify({ t: new Date().toISOString(), event, ...fields }));
}
