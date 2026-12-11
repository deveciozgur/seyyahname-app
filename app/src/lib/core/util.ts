// Small helpers shared by the browser and the server. Imported with relative .ts paths, so Node's test
// runner and the server routes can load this file too.

const pad = (n: number) => String(n).padStart(2, '0');

/** The local calendar day as YYYY-MM-DD (the learner's day, not UTC): session files, backups, SRS dates. */
export function today(d = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Local time as HH:MM. */
export const clock = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** First letter upper-case, the rest unchanged ("speaking" → "Speaking"). */
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
