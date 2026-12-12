// Grading for the tasks with an answer key: reading, listening and quick play. The browser uses these functions to
// show the result at once; the server uses the same ones on the task bank to decide the score that is saved
// (lib/server/coach.ts), so a score never comes from the browser.
import { usSpelling } from './spelling.ts';
import { hasPhrase } from './util.ts';
import type { ActivityInput, ListeningTask, McQuestion, Question, ReadingTask } from './types.ts';

/** Normalizes answers for lenient matching: lower-case, no punctuation, single spaces. */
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

/** What the learner chose or typed: an option index for multiple choice, text otherwise. */
export type Answer = string | number | undefined;

export function isCorrect(q: Question, answer: Answer) {
  if (answer == null || answer === '') return false;
  if (q.type === 'mc') return Number(answer) === q.answer;
  if (q.type === 'yesno') return answer === q.answer;
  // British and US spellings both count (see usSpelling).
  const a = usSpelling(normalize(answer));
  return q.accept.every((group) => group.some((opt) => hasPhrase(a, usSpelling(normalize(opt)))));
}

export const correctText = (q: Question) => (q.type === 'mc' ? q.options[q.answer] : q.type === 'yesno' ? (q.answer === 'yes' ? 'Yes' : 'No') : q.accept.map((g) => g[0]).join(', '));

/** The finished reading task as the activity to save: the score, the summary and the missed questions. */
export function gradeReading(task: ReadingTask, level: string, answers: Record<number, Answer>): ActivityInput {
  const wrong = task.questions.filter((q) => !isCorrect(q, answers[q.id]));
  const correct = task.questions.length - wrong.length;
  return {
    skill: 'reading',
    level,
    score: Math.round((correct / task.questions.length) * 100),
    taskId: task.id,
    fn: task.fn,
    taskTitle: task.title,
    summary: `${correct}/${task.questions.length} correct.`,
    details: wrong.map((q) => `Missed Q${q.id} "${q.q}": answered "${q.type === 'mc' ? (q.options[Number(answers[q.id])] ?? '-') : (answers[q.id] ?? '-')}", expected "${correctText(q)}"`),
    vocabulary: task.vocab,
  };
}

export type Gap = { gap: number; answer: string; text?: undefined };
export type ScriptPart = Gap | { text: string; gap?: undefined; answer?: undefined };

/** A listening script as lines of text and gaps: "Ali: I live in [Ankara]." has one gap. */
export function parseScript(script: string) {
  let gap = 0;
  return script.split('\n').map((line) => {
    const [, speaker, rest] = /^([^:]+):\s*(.*)$/.exec(line) ?? [null, '', line];
    const parts = rest.split(/(\[[^\]]+\])/).filter(Boolean).map((p): ScriptPart => (p.startsWith('[') ? { gap: gap++, answer: p.slice(1, -1) } : { text: p }));
    return { speaker: speaker.trim(), parts, spoken: rest.replace(/\[([^\]]+)\]/g, '$1') };
  });
}

export const scriptGaps = (script: string): Gap[] => parseScript(script).flatMap((l) => l.parts.filter((p): p is Gap => p.gap !== undefined));

export type ListeningAnswers = {
  gaps: Record<number, string>;
  mc: Record<number, number>;
  /** False when the browser has no speech synthesis: the transcript was read, so the task clears no listening slot. */
  heard: boolean;
  plays: number;
  rate: number;
};

/** The finished listening task as the activity to save. */
export function gradeListening(task: ListeningTask, level: string, a: ListeningAnswers): ActivityInput {
  const gaps = scriptGaps(task.script);
  const gapOk = (g: Gap) => sameAnswer(a.gaps[g.gap], g.answer);
  const mcOk = (q: McQuestion) => a.mc[q.id] === q.answer;
  const gapsRight = gaps.filter(gapOk).length;
  const mcRight = task.questions.filter(mcOk).length;
  const total = gaps.length + task.questions.length;
  return {
    skill: 'listening',
    level,
    score: Math.round(((gapsRight + mcRight) / total) * 100),
    taskId: task.id,
    // Without speech synthesis the transcript is shown and the task is reading, not listening: it is saved as
    // practice and does not clear a listening sub-band slot.
    fn: a.heard ? task.fn : undefined,
    taskTitle: task.title,
    summary: `${a.heard ? '' : 'Read, not heard (no speech synthesis in this browser): '}${gapsRight + mcRight}/${total} correct (gaps ${gapsRight}/${gaps.length}, questions ${mcRight}/${task.questions.length}); played ${a.plays}× at ${a.rate}× speed.`,
    details: gaps.filter((g) => !gapOk(g)).map((g) => `Gap: heard "${a.gaps[g.gap] ?? '-'}", expected "${g.answer}"`),
    vocabulary: task.vocab,
  };
}

/** One quick-play item: `answer` is the index of the right option. */
export type QuickItem = { theme: string; text: string; options: string[]; answer: number };
/** What the learner picked for one item, by its text (the browser shuffles the options). */
export type QuickPick = { text: string; picked: string };
export const QUICK_ROUND = 5;

/** A quick-play round checked against the item bank; null when it is not a round of distinct known items. */
export function gradeQuickPlay(items: QuickItem[], picks: QuickPick[]): { correct: number; total: number; theme: string } | null {
  if (!Array.isArray(picks) || picks.length !== QUICK_ROUND) return null;
  const seen = new Set<string>();
  let correct = 0;
  let theme = '';
  for (const p of picks) {
    const item = items.find((it) => it.text === p?.text);
    if (!item || seen.has(item.text)) return null;
    seen.add(item.text);
    theme ||= item.theme;
    if (p.picked === item.options[item.answer]) correct += 1;
  }
  return { correct, total: QUICK_ROUND, theme };
}
