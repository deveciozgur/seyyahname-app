// Key form of an error-ledger pattern (ARCH-3). Feedback quotes whole fragments ("she work in a bank" → "she works
// in a bank"), so a later answer rarely repeats the corrected fragment word for word and the pattern never resolves.
// The key is the part that changed, with one word of context: "she work" → "she works". It is worked out from the
// row's own Error and Correct cells each time, so error_ledger.md keeps its columns (CLAUDE.md 6.B).

export type PatternKey = { before: string; after: string };

/** Words without the punctuation around them ("bank." → "bank"); apostrophes inside a word stay. */
const tokens = (s: string): string[] =>
  String(s ?? '')
    .trim()
    .split(/\s+/)
    .map((t) => t.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter(Boolean);

/**
 * The changed words of a before/after pair plus the word before them, and the word after them when words were only
 * added or only removed (so both sides stay recognisable: "went school" → "went to school").
 * Null when the pair has no shorter form: nothing differs word by word (a punctuation or, unless `caseSensitive`, a
 * capital-letter fix), or the change runs from the first word to the last.
 */
export function patternKey(before: string, after: string, caseSensitive = false): PatternKey | null {
  const b = tokens(before);
  const a = tokens(after);
  const same = (x: string, y: string) => (caseSensitive ? x === y : x.toLowerCase() === y.toLowerCase());
  const shorter = Math.min(a.length, b.length);
  let head = 0;
  while (head < shorter && same(a[head], b[head])) head++;
  let tail = 0;
  while (tail < shorter - head && same(a[a.length - 1 - tail], b[b.length - 1 - tail])) tail++;

  const midB = b.slice(head, b.length - tail);
  const midA = a.slice(head, a.length - tail);
  if (!midB.length && !midA.length) return null;
  // Nothing shared around the change: the fragments themselves are the shortest form.
  if (!head && !tail) return null;

  const oneSided = !midB.length || !midA.length;
  const build = (all: string[], mid: string[]) => [...(head ? [all[head - 1]] : []), ...mid, ...(oneSided && tail ? [all[all.length - tail]] : [])].join(' ');
  const key = { before: build(b, midB), after: build(a, midA) };
  if (!key.before || !key.after || same(key.before, key.after)) return null;
  return key;
}
