// The coach files as records (ARCH-1 d): one row per word, per pattern and per history event. The SQLite store
// keeps these rows and writes vocabulary.md, error_ledger.md and profile.json from them when they are read, so
// the files the rulebook describes stay the format everything else works with.
// splitFile() only answers with records when joinFile() gives back exactly the same text. A file that does not
// (edited by hand, an older layout, extra notes) is kept as text, so nothing is ever lost in the conversion.
import { parseBulletList } from './markdown.ts';
import { ACTIVE_SCHEMA, RESOLVED_SCHEMA, VOCAB_SCHEMA, activeTable, renderLedger, renderVocabulary, resolvedTable, tableObjects, vocabTable } from './store.ts';
import type { Ledger, VocabRow } from './types.ts';

/** A table row as it stands in the file: every cell is text. */
export type Cells = Record<string, string>;

export type FileRecords =
  | { kind: 'vocabulary'; words: Cells[] }
  | { kind: 'ledger'; active: Cells[]; resolved: Cells[]; watchlist: string[] }
  /** `rest` is profile.json without its history (the key keeps its place); `events` are the history entries. */
  | { kind: 'profile'; rest: string; events: string[] };

export const VOCAB_KEYS = VOCAB_SCHEMA.map((f) => f.key);
export const ACTIVE_KEYS = ACTIVE_SCHEMA.map((f) => f.key);
export const RESOLVED_KEYS = RESOLVED_SCHEMA.map((f) => f.key);

export function joinFile(rec: FileRecords): string {
  if (rec.kind === 'vocabulary') return renderVocabulary(rec.words as unknown as VocabRow[]);
  if (rec.kind === 'ledger') return renderLedger({ active: rec.active, resolved: rec.resolved, watchlist: rec.watchlist } as unknown as Ledger);
  const profile = JSON.parse(rec.rest);
  profile.history = rec.events.map((e) => JSON.parse(e));
  return JSON.stringify(profile, null, 2) + '\n';
}

function parse(name: string, text: string): FileRecords | null {
  if (name === 'vocabulary.md') return { kind: 'vocabulary', words: tableObjects<Cells>(vocabTable(text), VOCAB_SCHEMA) };
  if (name === 'error_ledger.md') {
    return { kind: 'ledger', active: tableObjects<Cells>(activeTable(text), ACTIVE_SCHEMA), resolved: tableObjects<Cells>(resolvedTable(text), RESOLVED_SCHEMA), watchlist: parseBulletList(text, 'Watchlist') };
  }
  if (name === 'profile.json') {
    const profile = JSON.parse(text);
    if (!profile || typeof profile !== 'object' || !Array.isArray(profile.history)) return null;
    return { kind: 'profile', rest: JSON.stringify({ ...profile, history: null }), events: profile.history.map((e: unknown) => JSON.stringify(e)) };
  }
  return null;
}

/** The records of a coach file, or null when the file cannot be rebuilt from them character for character. */
export function splitFile(name: string, text: string): FileRecords | null {
  try {
    const rec = parse(name, text);
    return rec && joinFile(rec) === text ? rec : null;
  } catch {
    return null;
  }
}
