// "Save to vault" from the coach chat (ARCH-2). The coach cannot write files; when a reply teaches a word worth
// keeping or polishes a pattern in the learner's message, it ends the reply with one fenced block:
//
//   ```save
//   {"words":[{"word":"…","meaning":"…","cefr":"A2","example":"…"}],"patterns":[{"category":"…","before":"…","after":"…","rule":"…"}]}
//   ```
//
// The chat hides the block and offers its items under the reply; nothing is written until the learner presses Save.
// The block is model output, so every field is checked and trimmed here before it can reach the coach files.

import { LEVELS } from '../cefr-data.ts';
import type { ErrorInput, VocabInput } from './types.ts';

export type ChatWord = Required<Pick<VocabInput, 'word' | 'meaning' | 'cefr' | 'example'>>;
export type ChatPattern = Required<ErrorInput>;
export type ChatSave = { words: ChatWord[]; patterns: ChatPattern[] };

export const MAX_CHAT_WORDS = 6;
export const MAX_CHAT_PATTERNS = 3;

const FENCE = '```save';
const BLOCK = /(?:^|\n)```save[ \t]*\n([\s\S]*?)(?:\n```[ \t]*(?=\n|$)|$)/;

/** One line of plain text, at most `max` characters. */
const line = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);

/** Keeps what is usable from a parsed save block; null when nothing is. */
export function sanitizeChatSave(raw: unknown): ChatSave | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Record<string, unknown>;
  const seen = new Set<string>();
  const words: ChatWord[] = [];
  for (const w of list(data.words)) {
    const word = line(w.word, 60);
    if (!word || seen.has(word.toLowerCase())) continue;
    seen.add(word.toLowerCase());
    const cefr = line(w.cefr, 2).toUpperCase();
    words.push({ word, meaning: line(w.meaning, 160), cefr: LEVELS.includes(cefr) ? cefr : '', example: line(w.example, 200) });
    if (words.length === MAX_CHAT_WORDS) break;
  }
  const patterns: ChatPattern[] = [];
  for (const p of list(data.patterns)) {
    const before = line(p.before, 200);
    const after = line(p.after, 200);
    if (!before || !after || before === after) continue;
    patterns.push({ before, after, category: line(p.category, 40) || 'Grammar', rule: line(p.rule, 240) });
    if (patterns.length === MAX_CHAT_PATTERNS) break;
  }
  return words.length || patterns.length ? { words, patterns } : null;
}

/**
 * Splits a coach reply into the text to show and the items it offers to save.
 * `streaming`: the reply is still arriving, so an unfinished block (or the start of its fence) is hidden too and
 * nothing is offered yet.
 */
export function splitReply(content: string, streaming = false): { text: string; save: ChatSave | null } {
  const m = BLOCK.exec(content);
  if (!m) {
    if (!streaming) return { text: content, save: null };
    // The last line may be the first characters of the fence: keep it off the screen until it is clear what it is.
    const tail = content.slice(content.lastIndexOf('\n') + 1);
    const partial = tail.length > 0 && tail.length < FENCE.length && FENCE.startsWith(tail);
    return { text: partial ? content.slice(0, content.length - tail.length).trimEnd() : content, save: null };
  }
  const text = (content.slice(0, m.index) + content.slice(m.index + m[0].length)).trim();
  if (streaming) return { text, save: null };
  let save: ChatSave | null = null;
  try {
    save = sanitizeChatSave(JSON.parse(m[1]));
  } catch {
    /* not JSON: the reply is shown without an offer */
  }
  return { text, save };
}
