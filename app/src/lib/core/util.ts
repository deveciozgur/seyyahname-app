// Small helpers shared by the browser and the server. Imported with relative .ts paths, so Node's test
// runner and the server routes can load this file too.

const pad = (n: number) => String(n).padStart(2, '0');

// In the browser "now" is the learner's own clock. The server may run on UTC, so where it runs the coaching logic
// (lib/server/coach.ts) it names the learner's time zone here; only "now" follows it, a given date keeps its own fields.
let zone: string | null = null;
export function setTimeZone(timeZone: string | null) {
  zone = timeZone;
}

/** The local calendar day as YYYY-MM-DD (the learner's day, not UTC): session files, backups, SRS dates. */
export function today(d?: Date): string {
  if (!d && zone) return dayIn(zone);
  const t = d ?? new Date();
  return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
}

/** Local time as HH:MM. */
export function clock(d?: Date): string {
  const t = d ?? new Date();
  if (!d && zone) {
    try {
      return new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(t);
    } catch {
      /* unknown zone: the process's local time */
    }
  }
  return `${pad(t.getHours())}:${pad(t.getMinutes())}`;
}

/**
 * The calendar day (YYYY-MM-DD) in a time zone, for the server: it may run on UTC while the learner lives in another
 * zone (APP_TZ, default Europe/Istanbul). An unknown zone falls back to the process's local day.
 */
export function dayIn(timeZone: string, d = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  } catch {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
}

/**
 * Whether a normalised answer contains the accepted word or phrase as whole words, allowing a plural s/es:
 * "8" does not match "18" and "3" does not match "13 euros", while "colleague" matches "my colleagues".
 */
export function hasPhrase(answer: string, phrase: string): boolean {
  if (!phrase) return false;
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|\\s)${escaped}(?:e?s)?(?:\\s|$)`).test(answer);
}

/** First letter upper-case, the rest unchanged ("speaking" → "Speaking"). */
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
