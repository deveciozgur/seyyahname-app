import { LEVELS } from './cefr-data';
import { usSpelling } from './core/spelling';

export { usSpelling };

export { LEVELS, SKILLS, BANDS, FUNCTIONS, FUNCTION_INFO, CAN_DO, bandLevel, nextBand, canDoId, canDoStatement, BAND_GOALS } from './cefr-data';
export const MASTERY = 80;

export const LEVEL_INFO: Record<string, { name: string }> = {
  A1: { name: 'Beginner' },
  A2: { name: 'Elementary' },
  B1: { name: 'Intermediate' },
  B2: { name: 'Upper-Intermediate' },
  C1: { name: 'Advanced' },
  C2: { name: 'Mastery' },
};

export const levelIndex = (l: string) => LEVELS.indexOf(l);
export { cap } from './core/util';

// Normalizes answers for lenient matching: lower-case, no punctuation, single spaces.
export const normalize = (s: unknown) =>
  String(s ?? '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s'-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];

/** Lenient equality for typed answers: case/punctuation-insensitive, "12" == "twelve", British == US spelling. */
export function sameAnswer(given: unknown, expected: unknown) {
  const toWord = (s: unknown) => usSpelling(normalize(s)).replace(/\b\d+\b/g, (n) => NUMBER_WORDS[Number(n)] ?? n);
  return toWord(given) === toWord(expected);
}

/** CEFR band color: A = amber, B = emerald, C = indigo (see tokens in index.css). */
export const band = (level?: string | null): string => ({ A: 'amber', B: 'emerald', C: 'indigo' } as Record<string, string>)[String(level ?? 'A')[0]] ?? 'amber';
