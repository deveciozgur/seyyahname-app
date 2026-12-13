// File-backed state for the coach: profile.json, vocabulary.md, error_ledger.md, sessions/.
// All writes go through a single queue to the file system set with useFileSystem(). In the app that is the
// browser's copy of the files, saved through /api/state; the server writes them atomically (tmp file + rename),
// so the Markdown/JSON files stay valid and remain the single source of truth.
//
// Rules implemented here (see CLAUDE.md at the repository root):
// - Sub-bands (A1.1 -> A1.2 -> A2.1 ...): one Transactional, one Interactional and one Evaluative task
//   at 80%+ in a skill, each a distinct task at that skill's level, moves the skill up one sub-band.
// - Curriculum Can-Dos are mastered after 3 pieces of evidence from different tasks at 80%+ (confirmed by the
//   AI feedback's can_do_ids when present); mastering all 4 of the active band levels up (curriculum.ts).
// - SM-2 spaced repetition (1, 3, 7, 14, 30 days, then ease-factor growth); a lapse returns to 1 day.
// - Error ledger: a pattern is resolved only after correct use in 3 sessions (days) in a row.
// - Sessions: a 5-line summary at the top of each day's file, refreshed after every activity.


import { findTable, parseBulletList, parseTables, renderRow, type MdTable } from './markdown.ts';
import { onActivity, onQuickPlay, onReview } from './motivation.ts';
import { normalizeProfile, overallBand, validateProfile } from './schema.ts';
import { addDays, intervalDays, preview, schedule, toQuality } from './srs.ts';
import { applyEvidence, curriculumState, maxBand } from './curriculum.ts';
import { isCapitalization } from './spelling.ts';
import { patternKey } from './pattern-key.ts';
import { cap, clock, today } from './util.ts';
import { BANDS, FUNCTIONS, FUNCTION_INFO, LEVELS, SKILLS, bandLevel, nextBand } from '../cefr-data.ts';
import type { ActivityInput, BandProgress, ErrorInput, FnName, HistoryEvent, Ledger, LedgerRow, Profile, ProfilePatch, ResolvedRow, SrsQueueItem, VocabInput, VocabRow } from './types.ts';

export { LEVELS, SKILLS, addDays };

// ---------- storage ----------
// The store works on the coach files by name ('profile.json', 'sessions/2026-10-17.md', ...).
// Where they live is up to the adapter: in the browser, an in-memory copy synced through /api/state;
// in tests, a temporary folder on disk.
export interface StateFS {
  /** File contents, or null when the file does not exist. */
  read(name: string): Promise<string | null>;
  write(name: string, content: string): Promise<void>;
  /** File names (not paths) inside a folder, e.g. list('sessions'). */
  list(dir: string): Promise<string[]>;
}

let FS: StateFS | (() => StateFS | undefined) | null = null;
/**
 * Where the files live. The browser and the tests pass one adapter. The server passes a function that returns the
 * adapter of the request being handled (one learner's files), because one process serves every learner.
 */
export function useFileSystem(fs: StateFS | (() => StateFS | undefined)) {
  FS = fs;
}
const storage = (): StateFS => {
  const fs = typeof FS === 'function' ? FS() : FS;
  if (!fs) throw new Error('No storage configured: call useFileSystem() first');
  return fs;
};

export const MASTERY_THRESHOLD = 80;
export const STREAK_TO_RESOLVE = 3;

const file = (name: string) => name;

// ---------- write queue ----------
let queue: Promise<unknown> = Promise.resolve();
function exclusive<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

async function writeAtomic(target: string, content: string) {
  // The table files are rewritten from what the readers found; refuse if the file holds rows they could not place.
  const tables = TABLE_FILES[target];
  if (tables) {
    const md = await readText(target);
    assertRowsRecognised(target, md, tables(md));
  }
  await storage().write(target, content);
}

function readText(target: string): Promise<string>;
function readText(target: string, fallback: string): Promise<string>;
function readText(target: string, fallback: string | null): Promise<string | null>;
async function readText(target: string, fallback: string | null = '') {
  const text = await storage().read(target);
  return text ?? fallback;
}

// ---------- dates ----------
export { today };
const norm = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^\p{L}\p{N}\s']/gu, '').replace(/\s+/g, ' ').trim();
/** Ledger categories match exactly, except that the old British "Capitalisation" equals "Capitalization". */
const sameCategory = (a: string, b: string | undefined) => a === b || (isCapitalization(a) && isCapitalization(b ?? ''));
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// ---------- tables by header name ----------
/** A table column: the row key, the header written to the file, and older headers still read. */
type Field = { key: string; header: string; aliases?: string[] };

const headerKey = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Maps table rows to objects using header names (with aliases), so column order and old headers don't matter. */
export function tableObjects<T>(table: MdTable | null, schema: Field[]): T[] {
  if (!table) return [];
  const idx = schema.map((f) => table.headers.findIndex((h) => [f.header, ...(f.aliases ?? [])].some((name) => headerKey(name) === headerKey(h))));
  return table.rows.map((cells) => Object.fromEntries(schema.map((f, i) => [f.key, idx[i] === -1 ? '' : (cells[idx[i]] ?? '')])) as T);
}

const hasColumn = (table: MdTable, field: Field) => table.headers.some((h) => [field.header, ...(field.aliases ?? [])].some((name) => headerKey(name) === headerKey(h)));

/**
 * The table under `heading` if it has the schema's `marker` columns, or else (a heading renamed by hand) the first
 * table that has them. Without the fallback a renamed heading would read as an empty table and the next save would
 * write the file back without its rows.
 */
function locateTable(md: string, heading: string, schema: Field[], markers: string[]): MdTable | null {
  const fields = schema.filter((f) => markers.includes(f.key));
  const fits = (t: MdTable) => fields.every((f) => hasColumn(t, f));
  const byHeading = findTable(md, heading);
  if (byHeading && fits(byHeading)) return byHeading;
  return parseTables(md).find(fits) ?? null;
}

/**
 * Refuses to rewrite a coach file whose table rows the app cannot place: better a clear error than a file saved
 * back without the learner's vocabulary or ledger. `found` are the tables the reader used; any other table with
 * rows blocks the write.
 */
function assertRowsRecognised(name: string, md: string, found: (MdTable | null)[]) {
  const known = new Set(found.flatMap((t) => (t ? [t.start] : [])));
  if (parseTables(md).some((t) => t.rows.length > 0 && !known.has(t.start))) {
    throw Object.assign(new Error(`${name} has table rows the app does not recognise (renamed headings or columns?), so it was not saved. Restore the original headings and try again.`), { status: 409 });
  }
}

function renderTable(schema: Field[], objs: object[]) {
  return [renderRow(schema.map((f) => f.header)), `|${schema.map(() => '---').join('|')}|`, ...objs.map((o) => renderRow(schema.map((f) => (o as Record<string, unknown>)[f.key] ?? '')))].join('\n');
}

// ---------- profile ----------
export async function readProfile(): Promise<Profile> {
  const raw = await storage().read('profile.json');
  if (raw === null) throw Object.assign(new Error('profile.json is missing'), { status: 404 });
  return normalizeProfile(JSON.parse(raw));
}

/**
 * profile.json keeps the most recent history events only. The server refuses files over 1 MB, so an
 * untrimmed history would end every save after months of daily use. Older days stay in sessions/*.md,
 * which log every activity, review and quick play; the app itself only reads today's and recent events.
 */
export const HISTORY_LIMIT = 1000;

const serialize = (profile: Profile) => {
  if (Array.isArray(profile.history) && profile.history.length > HISTORY_LIMIT) profile.history = profile.history.slice(-HISTORY_LIMIT);
  return JSON.stringify(profile, null, 2) + '\n';
};

export function writeProfile(input: unknown) {
  const errors = validateProfile(input);
  const profile = normalizeProfile(input);
  if (errors.length) return Promise.reject(Object.assign(new Error(errors.join('; ')), { status: 400 }));
  return exclusive(async () => {
    profile.srs_queue = srsQueue(await loadVocabulary());
    await writeAtomic(file('profile.json'), serialize(profile));
    return profile;
  });
}

/**
 * Merges a partial profile into profile.json (top-level keys; `gamification` one level deep),
 * so a client can send only what changed without wiping metrics, diagnostic or history.
 */
export function updateProfile(patch: ProfilePatch) {
  const errors = validateProfile(patch);
  if (errors.length) return Promise.reject(Object.assign(new Error(errors.join('; ')), { status: 400 }));
  return exclusive(async () => {
    const current = await readProfile();
    const profile = normalizeProfile({ ...current, ...patch, gamification: { ...current.gamification, ...patch.gamification } });
    profile.srs_queue = srsQueue(await loadVocabulary());
    await writeAtomic(file('profile.json'), serialize(profile));
    return profile;
  });
}

/** Keeps skills, overall level and sub-band consistent with the per-skill sub-bands. */
/** The overall sub-band is the higher of the skills' average and the curriculum band (completed Can-Dos). */
function syncLevels(profile: Profile) {
  for (const s of SKILLS) profile.skills[s] = bandLevel(profile.skill_bands[s]);
  profile.sub_band = maxBand(overallBand(profile.skill_bands), profile.curriculum?.band ?? '');
  profile.overall_cefr = bandLevel(profile.sub_band);
  curriculumState(profile);
}

const bandProgress = (profile: Profile, skill: string, band: string): BandProgress => profile.progress?.[skill]?.[band] ?? { transactional: null, interactional: null, evaluative: null, passed: [] };
const usedAtLevel = (profile: Profile, skill: string, level: string) =>
  new Set(BANDS.filter((b) => bandLevel(b) === level).flatMap((b) => FUNCTIONS.map((f) => bandProgress(profile, skill, b)[f]).filter(Boolean)));

// ---------- vocabulary (SM-2 spaced repetition) ----------
const VOCAB_HEADING = 'Vocabulary Log';
export const VOCAB_SCHEMA: Field[] = [
  { key: 'date', header: 'Date' },
  { key: 'original', header: 'Original', aliases: ['Word / Phrase', 'Word'] },
  { key: 'upgraded', header: 'Upgraded', aliases: ['C1/C2 Alternative', 'Alternative', 'Target Upgrade'] },
  { key: 'meaning', header: 'Meaning (TR)', aliases: ['Meaning'] },
  { key: 'cefr', header: 'CEFR' },
  { key: 'ease', header: 'Ease Factor', aliases: ['Ease'] },
  { key: 'reps', header: 'Repetitions', aliases: ['Reps'] },
  { key: 'stage', header: 'Interval Stage' },
  { key: 'next', header: 'Next Review' },
  { key: 'example', header: 'Example', aliases: ['Example Sentence'] },
  { key: 'mastered', header: 'Mastered?', aliases: ['Mastered'] },
];

export function renderVocabulary(rows: VocabRow[]) {
  return `# ${VOCAB_HEADING}

Words and phrases under SM-2 spaced repetition. Review intervals: 1, 3, 7, 14 and 30 days, then the interval grows by the ease factor.
- **Original**: the word as learned, or the learner's own word that was upgraded.
- **Upgraded**: a higher-level alternative (C1/C2 where possible).
- **Interval Stage / Next Review**: Good moves one step up the ladder, Easy skips a step, Hard repeats the interval, Again returns to 1 day.
- **Ease Factor / Repetitions**: SM-2 ease (starts at 2.50, never below 1.30) and successful reviews in a row.
- **Mastered?**: Yes after a successful review at the 30-day stage; mastered words still return on long intervals.

${renderTable(VOCAB_SCHEMA, rows)}
`;
}

function withSrsDefaults(r: VocabRow): VocabRow {
  const stage = `${intervalDays(r.stage)}d`;
  const mastered = /^y/i.test(r.mastered) ? 'Yes' : 'No';
  const base = DATE_RE.test(r.date) ? r.date : today();
  const next = DATE_RE.test(r.next) ? r.next : addDays(base, intervalDays(stage));
  const ease = Number(r.ease) >= 1.3 ? Number(r.ease).toFixed(2) : '2.50';
  const reps = String(Number(r.reps) || 0);
  return { ...r, stage, mastered, next, ease, reps };
}

export const vocabTable = (md: string) => locateTable(md, VOCAB_HEADING, VOCAB_SCHEMA, ['original']);

async function loadVocabulary(): Promise<VocabRow[]> {
  const md = await readText(file('vocabulary.md'));
  return tableObjects<VocabRow>(vocabTable(md), VOCAB_SCHEMA).map(withSrsDefaults);
}

const isDue = (r: Pick<VocabRow, 'next'>, day = today()) => r.next <= day;

/** Derived snapshot for profile.json: the next reviews in date order (vocabulary.md is authoritative). */
function srsQueue(rows: VocabRow[], limit = 20): SrsQueueItem[] {
  return [...rows]
    .sort((a, b) => a.next.localeCompare(b.next) || a.date.localeCompare(b.date))
    .slice(0, limit)
    .map((r) => ({ word: r.original, next_review: r.next, interval: r.stage, ease: Number(r.ease), due: isDue(r) }));
}

export async function readVocabulary() {
  return (await loadVocabulary()).map((r) => ({ ...r, due: isDue(r) }));
}

export async function dueVocabulary(limit = 6) {
  const rows = (await loadVocabulary()).filter((r) => isDue(r));
  rows.sort((a, b) => a.next.localeCompare(b.next) || a.date.localeCompare(b.date));
  return rows.slice(0, limit).map((r) => ({ ...r, due: true, preview: preview(r, today()) }));
}

/** Accepts both the app's task shape ({word, alternative}) and the file shape ({original, upgraded}). */
function toVocabRow(e: VocabInput): VocabRow {
  const date = e.date ?? today();
  return {
    date,
    original: String(e.original ?? e.word ?? '').trim(),
    upgraded: String(e.upgraded ?? e.alternative ?? '').trim(),
    stage: '1d',
    mastered: 'No',
    next: addDays(date, 1),
    ease: '2.50',
    reps: '0',
    cefr: e.cefr ?? '',
    meaning: e.meaning ?? '',
    example: e.example ?? '',
  };
}

async function appendVocabularyUnlocked(entries: VocabInput[]) {
  const rows = await loadVocabulary();
  const seen = new Set(rows.map((r) => r.original.toLowerCase()));
  const added: VocabRow[] = [];
  for (const e of entries) {
    const row = toVocabRow(e);
    if (!row.original || seen.has(row.original.toLowerCase())) continue;
    seen.add(row.original.toLowerCase());
    rows.push(row);
    added.push(row);
  }
  if (added.length) await writeAtomic(file('vocabulary.md'), renderVocabulary(rows));
  return { added, rows };
}

export const appendVocabulary = (entries: VocabInput[]) =>
  exclusive(async () => {
    const { added, rows } = await appendVocabularyUnlocked(entries);
    if (added.length) {
      const profile = await readProfile();
      profile.srs_queue = srsQueue(rows);
      await writeAtomic(file('profile.json'), serialize(profile));
    }
    return added;
  });

const GRADE_ALIASES: Record<string, string> = { got: 'good' };
const gradeName = (q: number) => (q < 3 ? 'again' : q === 3 ? 'hard' : q === 4 ? 'good' : 'easy');

/** Grades one review: an SM-2 quality 0-5, or again | hard | good | easy (= 1 | 3 | 4 | 5). */
export const reviewVocabulary = (original: string, gradeIn: string | number) =>
  exclusive(async () => {
    const quality = toQuality(GRADE_ALIASES[String(gradeIn)] ?? gradeIn);
    const grade = gradeName(quality);
    const rows = await loadVocabulary();
    const row = rows.find((r) => r.original.toLowerCase() === String(original ?? '').toLowerCase());
    if (!row) throw Object.assign(new Error(`"${original}" is not in vocabulary.md`), { status: 404 });
    // A word that is not due was already graded (another tab or device): grading it again would skip a step.
    if (!isDue(row)) return { entry: { ...row, due: false }, profile: await readProfile(), motivation: { wins: [], points: 0 }, files: [], skipped: true };
    const from = row.stage;
    Object.assign(row, schedule(row, quality, today()));
    await writeAtomic(file('vocabulary.md'), renderVocabulary(rows));

    const profile = await readProfile();
    const motivation = onReview(profile, { date: today(), yesterday: addDays(today(), -1), grade, word: row.original, stage: row.stage });
    profile.history.push({ date: today(), time: clock(), event: 'review', word: row.original, grade, quality, interval: `${from}→${row.stage}`, ease: Number(row.ease), points: motivation.points, wins: motivation.wins.map((w) => w.label) });
    profile.stats.reviews_completed = (profile.stats.reviews_completed ?? 0) + 1;
    profile.srs_queue = srsQueue(rows);
    await writeAtomic(file('profile.json'), serialize(profile));

    const line = `- ${clock()} SRS review: **${row.original}** graded ${grade} (q=${quality}, ${from} → ${row.stage}, ease ${row.ease})`;
    const sessionFile = await writeSessionUnlocked(line, profile);
    return { entry: { ...row, due: isDue(row) }, profile, motivation, files: ['vocabulary.md', 'profile.json', sessionFile] };
  });

// ---------- error ledger ----------
const ACTIVE_HEADING = 'Active Errors';
const RESOLVED_HEADING = 'Resolved';
export const ACTIVE_SCHEMA: Field[] = [
  { key: 'id', header: '#' },
  { key: 'category', header: 'Category' },
  { key: 'before', header: 'Error (before)', aliases: ['Error'] },
  { key: 'after', header: 'Correct (after)', aliases: ['Correct'] },
  { key: 'rule', header: 'Rule / Note', aliases: ['Rule'] },
  { key: 'count', header: 'Count' },
  { key: 'firstSeen', header: 'First Seen' },
  { key: 'lastSeen', header: 'Last Seen' },
  { key: 'streak', header: 'Correct Streak' },
  { key: 'lastCorrect', header: 'Last Correct' },
];
export const RESOLVED_SCHEMA: Field[] = [
  { key: 'id', header: '#' },
  { key: 'category', header: 'Category' },
  { key: 'before', header: 'Error', aliases: ['Error (before)'] },
  { key: 'after', header: 'Correct', aliases: ['Correct (after)'] },
  { key: 'resolvedOn', header: 'Resolved On' },
];

export const activeTable = (md: string) => locateTable(md, ACTIVE_HEADING, ACTIVE_SCHEMA, ['before', 'count']);
export const resolvedTable = (md: string) => locateTable(md, RESOLVED_HEADING, RESOLVED_SCHEMA, ['before', 'resolvedOn']);

/** The tables each Markdown coach file is read from, for the write guard in writeAtomic. */
const TABLE_FILES: Record<string, (md: string) => (MdTable | null)[]> = {
  'vocabulary.md': (md) => [vocabTable(md)],
  'error_ledger.md': (md) => [activeTable(md), resolvedTable(md)],
};

export function renderLedger({ active, resolved, watchlist }: Ledger) {
  return `# Error Ledger

Persistent grammar and spelling patterns.
- When a pattern comes back, its **Count** goes up and its **Correct Streak** resets to 0.
- Using the correct form in a later session (without the old pattern) adds 1 to the streak, at most once per day. The day the pattern happened does not count.
- A pattern moves to **Resolved** only after it is used correctly in ${STREAK_TO_RESOLVE} sessions in a row.

## ${ACTIVE_HEADING}

${renderTable(ACTIVE_SCHEMA, active)}

## ${RESOLVED_HEADING}

${renderTable(RESOLVED_SCHEMA, resolved)}

## Watchlist (from previous profile, not yet observed)
${watchlist.map((w) => `- ${w}`).join('\n')}
`;
}

export async function readErrors(): Promise<Ledger> {
  const md = await readText(file('error_ledger.md'));
  // Cells are text in the file; Count and Correct Streak are numbers in the app.
  type ActiveCells = Omit<LedgerRow, 'count' | 'streak'> & { count: string; streak: string };
  const active: LedgerRow[] = tableObjects<ActiveCells>(activeTable(md), ACTIVE_SCHEMA).map((r) => ({ ...r, count: Number(r.count) || 0, streak: Number(r.streak) || 0 }));
  const resolved = tableObjects<ResolvedRow>(resolvedTable(md), RESOLVED_SCHEMA);
  const watchlist = parseBulletList(md, 'Watchlist');
  return { active, resolved, watchlist };
}

const sortActive = (active: LedgerRow[]) => active.sort((a, b) => b.count - a.count || Number(a.id) - Number(b.id));

async function logErrorsUnlocked(entries: ErrorInput[], date = today()) {
  const ledger = await readErrors();
  const { active, resolved } = ledger;
  let nextId = Math.max(0, ...[...active, ...resolved].map((r) => Number(r.id) || 0)) + 1;
  const logged: (LedgerRow & { repeated: boolean })[] = [];
  for (const e of entries) {
    if (!e.before || !e.after) continue;
    // The same slip in another sentence ("she work at a school" after "she work in a bank") is the same pattern:
    // rows also match on their key form, so it adds to the Count instead of opening a new row.
    const key = patternKey(e.before, e.after, isCapitalization(e.category));
    const sameKey = (r: LedgerRow) => {
      const k = key && sameCategory(r.category, e.category) ? patternKey(r.before, r.after, isCapitalization(r.category)) : null;
      return k !== null && key !== null && norm(k.before) === norm(key.before) && norm(k.after) === norm(key.after);
    };
    const existing = active.find((r) => norm(r.before) === norm(e.before) || (sameCategory(r.category, e.category) && norm(r.after) === norm(e.after)) || sameKey(r));
    if (existing) {
      // One count per pattern per day: resubmitting the same text must not inflate it.
      if (existing.lastSeen !== date) existing.count += 1;
      existing.lastSeen = date;
      existing.streak = 0;
      existing.lastCorrect = '';
      logged.push({ ...existing, repeated: true });
    } else {
      const row = { id: String(nextId++), category: e.category || 'Grammar', before: e.before, after: e.after, rule: e.rule ?? '', count: 1, firstSeen: date, lastSeen: date, streak: 0, lastCorrect: '' };
      active.push(row);
      logged.push({ ...row, repeated: false });
    }
  }
  if (logged.length) await writeAtomic(file('error_ledger.md'), renderLedger({ ...ledger, active: sortActive(active) }));
  return logged;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Whether `text` contains `phrase` as whole words. Capitalization patterns are matched case-sensitively. */
function containsPhrase(text: string, phrase: unknown, caseSensitive: boolean) {
  const p = String(phrase ?? '').trim().replace(/[.!?]+$/, '');
  if (!p) return false;
  return new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(p)}(?![\\p{L}\\p{N}])`, caseSensitive ? 'u' : 'iu').test(text);
}

/**
 * Credits correct use of logged patterns in a learner response: +1 streak per day when the correct form
 * appears and the old pattern does not. Patterns reaching the streak target move to Resolved.
 * The correct form is the row's corrected fragment or its key form (the changed words with one word of context),
 * so the learner does not have to repeat the old sentence to get the credit.
 */
async function creditCorrectUseUnlocked(response: string | undefined, skipIds: Set<string>, date = today()): Promise<{ credited: LedgerRow[]; resolvedNow: LedgerRow[] }> {
  if (!response?.trim()) return { credited: [], resolvedNow: [] };
  const ledger = await readErrors();
  const credited: LedgerRow[] = [];
  const resolvedNow: LedgerRow[] = [];
  for (const e of ledger.active) {
    // The session where the pattern happened never counts; later sessions count once each.
    if (skipIds.has(e.id) || e.lastCorrect === date || e.lastSeen === date) continue;
    const cs = isCapitalization(e.category);
    const key = patternKey(e.before, e.after, cs);
    const used = containsPhrase(response, e.after, cs) || (key !== null && containsPhrase(response, key.after, cs));
    const slipped = containsPhrase(response, e.before, cs) || (key !== null && containsPhrase(response, key.before, cs));
    if (used && !slipped) {
      e.streak += 1;
      e.lastCorrect = date;
      credited.push({ ...e });
      if (e.streak >= STREAK_TO_RESOLVE) resolvedNow.push(e);
    }
  }
  if (!credited.length) return { credited, resolvedNow };
  const active = ledger.active.filter((e) => !resolvedNow.includes(e));
  const resolved = [...ledger.resolved, ...resolvedNow.map((e) => ({ id: e.id, category: e.category, before: e.before, after: e.after, resolvedOn: date }))];
  await writeAtomic(file('error_ledger.md'), renderLedger({ ...ledger, active: sortActive(active), resolved }));
  return { credited, resolvedNow };
}

// ---------- sessions ----------
export async function listSessions() {
  const names = await storage().list('sessions');
  return names.filter((n) => n.endsWith('.md') && DATE_RE.test(n.replace(/\.md$/, ''))).map((n) => n.replace(/\.md$/, '')).sort().reverse();
}

export async function readSession(date: string) {
  if (!DATE_RE.test(date)) throw Object.assign(new Error('Invalid date'), { status: 400 });
  const md = await readText(`sessions/${date}.md`, null);
  if (md === null) throw Object.assign(new Error('Session not found'), { status: 404 });
  return md;
}

const missingFunctions = (profile: Profile, skill: string) => {
  const prog = bandProgress(profile, skill, profile.skill_bands[skill]);
  return FUNCTIONS.filter((f) => !prog[f]);
};

/** The next concrete goal: the most frequent pattern plus the skill closest to its next sub-band. */
export function nextMilestone(profile: Profile, active: Pick<LedgerRow, 'category' | 'before' | 'after'>[]) {
  const candidates = SKILLS.filter((s) => profile.skill_bands[s] !== BANDS[BANDS.length - 1]).map((s) => ({ s, missing: missingFunctions(profile, s) }));
  candidates.sort((a, b) => a.missing.length - b.missing.length);
  const parts: string[] = [];
  const top = active[0];
  if (top) parts.push(`polish "${top.category}" (${top.before} → ${top.after})`);
  const c = candidates[0];
  if (c) parts.push(`${cap(c.s)} needs ${c.missing.map((f) => `one ${FUNCTION_INFO[f].label}`).join(', ')} ${profile.skills[c.s]} task at 80%+ to reach ${nextBand(profile.skill_bands[c.s])}`);
  return parts.length ? cap(parts.join('; ')) + '.' : 'Keep practicing.';
}

/** Exactly five lines, regenerated from the day's data. */
function renderSummary(profile: Profile, active: LedgerRow[], addedToday: number) {
  const date = today();
  const events = profile.history.filter((h) => h.date === date);
  const acts = events.filter((h) => h.event === 'activity');
  const reviews = events.filter((h) => h.event === 'review');
  const skillsDone = [...new Set(acts.map((a) => a.skill ?? ''))];
  const points = events.reduce((n, h) => n + (h.points ?? 0), 0);
  const g = profile.gamification;

  const scores = SKILLS.filter((s) => acts.some((a) => a.skill === s)).map((s) => {
    const list = acts.filter((a) => a.skill === s);
    return `${cap(s)} ${Math.round(list.reduce((n, a) => n + (a.score ?? 0), 0) / list.length)}`;
  });
  const ups = acts.filter((a) => a.band_change).map((a) => `${cap(a.skill ?? '')} ${a.band_change}`);
  const canDos = profile.can_do_mastered.filter((c) => c.date === date).length;
  const bands = SKILLS.map((s) => `${cap(s)} ${profile.skill_bands[s]} (${FUNCTIONS.length - missingFunctions(profile, s).length}/3)`);
  const errorsToday = active.filter((e) => e.lastSeen === date);
  const topToday = [...errorsToday].sort((a, b) => b.count - a.count)[0];
  const recalled = reviews.filter((r) => r.grade && r.grade !== 'again').length;

  return [
    `- **Practice:** ${acts.length} ${acts.length === 1 ? 'activity' : 'activities'}${skillsDone.length ? ` (${skillsDone.map(cap).join(', ')})` : ''}; ${reviews.length} SRS review${reviews.length === 1 ? '' : 's'} (${recalled} recalled); ${addedToday} new word${addedToday === 1 ? '' : 's'}; +${points} XP; day ${g.streak_days} streak.`,
    `- **Scores:** ${scores.length ? scores.join(', ') : 'no scored tasks yet'}; confidence index ${g.confidence_index}.`,
    `- **CEFR:** overall ${profile.sub_band}; ${bands.join(', ')}${ups.length ? `. Sub-band up: ${ups.join(', ')}` : ''}${canDos ? `. Can-Do achieved: ${canDos}` : ''}.`,
    `- **Polish:** ${topToday ? `${errorsToday.length} pattern${errorsToday.length === 1 ? '' : 's'} logged or repeated today; most frequent: ${topToday.category} (×${topToday.count})` : 'no persistent patterns today'}.`,
    `- **Next:** ${nextMilestone(profile, active)}`,
  ].join('\n');
}

/** Puts the summary section first (after the title) and appends `entryMd` to the Activity Log. */
async function writeSessionUnlocked(entryMd: string, profile: Profile) {
  const target = `sessions/${today()}.md`;
  let md = await readText(target, `# Session ${today()}\n`);
  const [{ active }, vocab] = await Promise.all([readErrors(), loadVocabulary()]);
  const summary = `## Session Summary\n\n${renderSummary(profile, active, vocab.filter((v) => v.date === today()).length)}\n`;

  const lines = md.split('\n');
  const start = lines.findIndex((l) => /^## Session Summary\s*$/.test(l));
  if (start !== -1) {
    let end = lines.findIndex((l, i) => i > start && /^## /.test(l));
    if (end === -1) end = lines.length;
    lines.splice(start, end - start, ...summary.split('\n'));
    md = lines.join('\n');
  } else {
    const firstH2 = lines.findIndex((l) => /^## /.test(l));
    if (firstH2 === -1) md = md.trimEnd() + '\n\n' + summary;
    else md = [...lines.slice(0, firstH2), ...summary.split('\n'), ...lines.slice(firstH2)].join('\n');
  }

  if (!/^## Activity Log\s*$/m.test(md)) md = md.trimEnd() + '\n\n## Activity Log\n';
  md = md.trimEnd() + '\n\n' + entryMd.trim() + '\n';
  await writeAtomic(target, md.replace(/\n{3,}/g, '\n\n'));
  return target;
}

// ---------- activity completion ----------
function sessionEntry(
  a: ActivityInput & { wins?: string[] },
  outcome: string,
  loggedErrors: (LedgerRow & { repeated: boolean })[],
  addedWords: VocabRow[],
  credit: { credited: LedgerRow[]; resolvedNow: LedgerRow[] },
  canDo: string | null,
  cur: ReturnType<typeof applyEvidence> | null = null,
) {
  const lines = [`### ${clock()} ${cap(a.skill)} (${a.level}${a.fn ? `, ${FUNCTION_INFO[a.fn].label}` : ''}), ${a.score}%`, `- **Task:** ${a.taskTitle}`];
  if (a.summary) lines.push(`- **Summary:** ${a.summary}`);
  if (a.response) lines.push(`- **Response:** ${String(a.response).replace(/\s+/g, ' ').slice(0, 600)}`);
  if (a.details?.length) lines.push(...a.details.map((d) => `- ${d}`));
  if (loggedErrors.length) lines.push(`- **Patterns logged:** ${loggedErrors.map((e) => `"${e.before}" → "${e.after}"${e.repeated ? ` (×${e.count})` : ''}`).join('; ')}`);
  if (a.wins?.length) lines.push(`- **Wins:** ${a.wins.join('; ')}`);
  if (credit.credited.length) lines.push(`- **Correct use:** ${credit.credited.map((e) => `"${e.after}" (streak ${e.streak}/${STREAK_TO_RESOLVE})`).join('; ')}`);
  if (credit.resolvedNow.length) lines.push(`- **Resolved:** ${credit.resolvedNow.map((e) => `"${e.before}" → "${e.after}"`).join('; ')}`);
  if (addedWords.length) lines.push(`- **New words:** ${addedWords.map((w) => w.original).join(', ')}`);
  if (cur?.credited.length) lines.push(`- **Curriculum (${cur.band}):** ${cur.credited.map((c) => `${c.id} ${c.count}/3`).join(', ')}`);
  if (canDo) lines.push(`- **Can-Do achieved:** ${canDo}`);
  lines.push(`- **CEFR:** ${outcome}`);
  return lines.join('\n');
}

type Change = { skill: string; from: string; to: string };

function assertActivity(a: ActivityInput) {
  if (!SKILLS.includes(a.skill)) throw Object.assign(new Error('Unknown skill'), { status: 400 });
  if (!LEVELS.includes(a.level)) throw Object.assign(new Error('Unknown level'), { status: 400 });
  if (a.fn && !(FUNCTIONS as string[]).includes(a.fn)) throw Object.assign(new Error('Unknown function'), { status: 400 });
}

/**
 * Sub-band progress (CLAUDE.md 3.D): one distinct passed task per function at the skill's current level; with all
 * three functions the skill moves up one sub-band. Returns what changed and the outcome line for the session log.
 */
/** Skills whose answers the learner sees after checking: a retry the same day cannot fill a sub-band slot. */
const REVEALS_ANSWERS = new Set(['reading', 'listening']);

function applySubBandProgress(profile: Profile, a: ActivityInput, taskId: string, repeat = false) {
  const { score } = a;
  // assertActivity() has checked the name.
  const fn = (a.fn || null) as FnName | null;
  const band = profile.skill_bands[a.skill];
  const current = bandLevel(band);
  const passed = score >= MASTERY_THRESHOLD;

  profile.progress[a.skill] ??= {};
  const prog = (profile.progress[a.skill][band] ??= { transactional: null, interactional: null, evaluative: null, passed: [] });
  if (passed && !prog.passed.includes(taskId) && a.level === current) prog.passed.push(taskId);
  let slotFilled = false;
  const revealed = repeat && REVEALS_ANSWERS.has(a.skill);
  if (passed && fn && a.level === current && !revealed && !prog[fn] && !usedAtLevel(profile, a.skill, current).has(taskId)) {
    prog[fn] = taskId;
    slotFilled = true;
  }

  let bandChange: Change | null = null;
  let levelChange: Change | null = null;
  let outcome: string;
  const filled = FUNCTIONS.filter((f) => prog[f]);
  if (filled.length === FUNCTIONS.length && band !== BANDS[BANDS.length - 1]) {
    const to = nextBand(band);
    bandChange = { skill: a.skill, from: band, to };
    if (bandLevel(to) !== current) levelChange = { skill: a.skill, from: current, to: bandLevel(to) };
    profile.skill_bands[a.skill] = to;
    outcome = `${cap(a.skill)} ${band} → ${to} (Transactional, Interactional and Evaluative tasks at ${MASTERY_THRESHOLD}%+)`;
  } else if (!passed) {
    outcome = `building toward ${MASTERY_THRESHOLD}%: one more round with the polish points above, then this task counts`;
  } else if (a.level !== current) {
    outcome = LEVELS.indexOf(a.level) > LEVELS.indexOf(current) ? `${MASTERY_THRESHOLD}%+ above your level, noted; sub-band steps use ${current} tasks` : `review task below your level (${current})`;
  } else if (revealed && fn && !prog[fn]) {
    outcome = `a retry after the answers were shown; this task can clear the ${FUNCTION_INFO[fn].label} slot on another day`;
  } else if (slotFilled && fn) {
    outcome = `${FUNCTION_INFO[fn].label} task cleared at ${band} (${filled.length}/3)`;
  } else {
    const missing = FUNCTIONS.filter((f) => !prog[f]).map((f) => FUNCTION_INFO[f].label);
    outcome = `well done; for ${nextBand(band)} you still need ${missing.join(' and ')} ${current} task${missing.length === 1 ? '' : 's'} (a different task each)`;
  }
  return { band, current, slotFilled, bandChange, levelChange, outcome };
}

/** Activity count and the per-skill running average. */
function recordStats(profile: Profile, skill: string, score: number) {
  const stats = profile.stats;
  stats.per_skill ??= {};
  stats.activities_completed = (stats.activities_completed ?? 0) + 1;
  stats.last_activity = new Date().toISOString();
  const ps = (stats.per_skill[skill] ??= { attempts: 0, average_score: 0, last_score: null });
  ps.average_score = Math.round((ps.average_score * ps.attempts + score) / (ps.attempts + 1));
  ps.attempts += 1;
  ps.last_score = score;
}

/** Vocabulary estimate, top weaknesses (by active ledger count), strengths (90%+ averages) and the next milestone. */
function recordMetrics(profile: Profile, addedWords: number, active: LedgerRow[]) {
  profile.metrics.vocabulary_size_estimate = (profile.metrics.vocabulary_size_estimate ?? 0) + addedWords;
  const byCat: Record<string, number> = {};
  for (const e of active) byCat[e.category] = (byCat[e.category] ?? 0) + e.count;
  profile.metrics.weaknesses = Object.entries(byCat).sort((x, y) => y[1] - x[1]).slice(0, 5).map(([c]) => c);
  profile.metrics.strengths = SKILLS.filter((s) => (profile.stats.per_skill?.[s]?.average_score ?? 0) >= 90).map((s) => `${s} (${profile.skill_bands[s]})`);
  profile.metrics.next_milestone = nextMilestone(profile, active);
}

/** Placement: the first finished task per skill records the baseline; with all four the diagnostic completes. */
function recordDiagnostic(profile: Profile, a: ActivityInput) {
  const diag = profile.diagnostic;
  if (!diag || diag.status === 'completed') return;
  diag.status = 'in_progress';
  diag.stages ??= {};
  const prev = diag.stages?.[a.skill];
  if (typeof prev !== 'object' || prev === null || prev.status !== 'completed') diag.stages[a.skill] = { status: 'completed', task_level: a.level, score: a.score, date: today() };
  if (SKILLS.every((s) => diag.stages[s]?.status === 'completed')) {
    diag.status = 'completed';
    diag.completed_at = today();
    diag.result = { ...profile.skill_bands, overall: profile.sub_band };
  }
}

/**
 * Applies a finished activity to every state file:
 * profile.json (bands, can-dos, progress, gamification, stats, diagnostic, history, srs_queue),
 * vocabulary.md, error_ledger.md, sessions/<today>.md.
 */
export const completeActivity = (input: ActivityInput) =>
  exclusive(async () => {
    assertActivity(input);
    const score = Math.max(0, Math.min(100, Math.round(Number(input.score) || 0)));
    const taskId = String(input.taskId ?? input.taskTitle ?? 'task');
    const a: ActivityInput = { ...input, score };
    // One date for the whole activity, so one that crosses midnight is not split across two days.
    const day = today();

    const loggedErrors = a.errors?.length ? await logErrorsUnlocked(a.errors, day) : [];
    const credit = await creditCorrectUseUnlocked(a.response, new Set(loggedErrors.map((e) => e.id)), day);
    const { added: addedWords, rows: vocabRows } = a.vocabulary?.length ? await appendVocabularyUnlocked(a.vocabulary) : { added: [], rows: await loadVocabulary() };

    const profile = await readProfile();
    // The same task already done today: a resubmit, or a retry after the answers were shown.
    const repeat = profile.history.some((h) => h.event === 'activity' && h.date === day && h.task_id === taskId);
    const step = applySubBandProgress(profile, a, taskId, repeat);
    const { band, current, slotFilled, bandChange, levelChange } = step;
    let { outcome } = step;
    syncLevels(profile);

    // Curriculum Can-Dos: speaking/writing evidence confirmed by the Triple-Layer feedback (3 = mastered).
    const cur = applyEvidence(profile, { skill: a.skill, fn: a.fn, level: a.level, score, taskId, date: day, canDoIds: Array.isArray(a.canDoIds) ? a.canDoIds : undefined, targetCanDo: a.targetCanDo });
    const canDo = cur.mastered[0]?.text ?? null;
    if (cur.levelUp) outcome += `; curriculum ${cur.levelUp.from} → ${cur.levelUp.to} (all Can-Dos mastered)`;
    syncLevels(profile);

    recordStats(profile, a.skill, score);
    recordMetrics(profile, addedWords.length, (await readErrors()).active);
    recordDiagnostic(profile, a);

    const entry: HistoryEvent = {
      date: day,
      time: clock(),
      event: 'activity',
      skill: a.skill,
      level: a.level,
      function: a.fn ?? null,
      score,
      task: a.taskTitle,
      task_id: taskId,
      ...(a.response ? { words: String(a.response).trim().split(/\s+/).length } : {}),
      ...(bandChange ? { band_change: `${bandChange.from}→${bandChange.to}` } : {}),
    };
    profile.history.push(entry);

    const motivation = onActivity(profile, {
      date: day,
      yesterday: addDays(day, -1),
      skill: a.skill,
      level: a.level,
      current,
      band,
      score,
      title: a.taskTitle,
      slotFilled,
      fnLabel: a.fn ? FUNCTION_INFO[a.fn].label : '',
      canDo,
      curriculumLevelUp: cur.levelUp,
      bandChange,
      levelChange,
      addedWords: addedWords.length,
      credited: credit.credited,
      resolved: credit.resolvedNow,
      response: a.response,
      minWords: a.minWords,
      vocabSize: vocabRows.length,
      repeat,
    });
    entry.points = motivation.points;
    entry.wins = motivation.wins.map((w) => w.label);
    profile.srs_queue = srsQueue(vocabRows);

    await writeAtomic(file('profile.json'), serialize(profile));
    const sessionFile = await writeSessionUnlocked(sessionEntry({ ...a, wins: entry.wins }, outcome, loggedErrors, addedWords, credit, canDo, cur), profile);

    const nowBand = profile.skill_bands[a.skill];
    const nowProg = bandProgress(profile, a.skill, nowBand);
    return {
      profile,
      motivation,
      bandChange,
      levelChange,
      outcome,
      canDo,
      curriculum: cur,
      functions: { band: nowBand, done: FUNCTIONS.filter((f) => nowProg[f]) },
      loggedErrors,
      credited: credit.credited,
      resolvedErrors: credit.resolvedNow,
      addedWords,
      files: ['profile.json', sessionFile, ...(addedWords.length ? ['vocabulary.md'] : []), ...(loggedErrors.length || credit.credited.length ? ['error_ledger.md'] : [])],
    };
  });
/** Low-Effort Mode quick play: light, tap-only questions. Rewards effort, never affects levels. */
export const completeQuickPlay = ({ correct, total, theme }: { correct: number; total: number; theme?: string | null }) =>
  exclusive(async () => {
    const c = Math.max(0, Math.round(Number(correct) || 0));
    const t = Math.max(1, Math.round(Number(total) || 1));
    const profile = await readProfile();
    const day = today();
    const roundsToday = profile.history.filter((h) => h.event === 'quickplay' && h.date === day).length;
    const motivation = onQuickPlay(profile, { date: day, yesterday: addDays(day, -1), correct: c, total: t, roundsToday });
    profile.history.push({ date: today(), time: clock(), event: 'quickplay', theme: theme ?? null, correct: c, total: t, points: motivation.points, wins: motivation.wins.map((w) => w.label) });
    await writeAtomic(file('profile.json'), serialize(profile));
    const sessionFile = await writeSessionUnlocked(`- ${clock()} Quick play${theme ? ` (${theme})` : ''}: ${c}/${t}, +${motivation.points} XP`, profile);
    return { profile, motivation, files: ['profile.json', sessionFile] };
  });

/**
 * Saves what the learner chose to keep from a coach chat reply: new words to vocabulary.md, polish patterns to
 * error_ledger.md, and one line in today's session log. No XP or streak: the chat is not a scored task.
 */
export const saveFromChat = ({ words = [], patterns = [] }: { words?: VocabInput[]; patterns?: ErrorInput[] }) =>
  exclusive(async () => {
    const { added, rows } = await appendVocabularyUnlocked(words);
    const logged = await logErrorsUnlocked(patterns);
    const profile = await readProfile();
    if (!added.length && !logged.length) return { added, logged, profile, files: [] as string[] };
    profile.srs_queue = srsQueue(rows);
    recordMetrics(profile, added.length, (await readErrors()).active);
    await writeAtomic(file('profile.json'), serialize(profile));
    const parts = [
      added.length ? `${added.length} word${added.length === 1 ? '' : 's'} (${added.map((r) => r.original).join(', ')})` : '',
      logged.length ? `${logged.length} polish pattern${logged.length === 1 ? '' : 's'} (${logged.map((e) => `${e.before} → ${e.after}`).join('; ')})` : '',
    ].filter(Boolean);
    const sessionFile = await writeSessionUnlocked(`- ${clock()} Coach chat: saved ${parts.join(' and ')}`, profile);
    return { added, logged, profile, files: [...(added.length ? ['vocabulary.md'] : []), ...(logged.length ? ['error_ledger.md'] : []), 'profile.json', sessionFile] };
  });

export const setMode = (mode: string) =>
  exclusive(async () => {
    if (!['normal', 'low'].includes(mode)) throw Object.assign(new Error('mode must be "normal" or "low"'), { status: 400 });
    const profile = await readProfile();
    profile.gamification.mode = mode;
    profile.gamification.mode_reason = mode === 'low' ? 'chosen by you' : null;
    if (mode === 'normal') profile.gamification.struggle_streak = 0;
    await writeAtomic(file('profile.json'), serialize(profile));
    return { profile };
  });

/** "Daily Loot": everything won on a given day. */
export async function dailyLoot(date = today()) {
  if (!DATE_RE.test(date)) throw Object.assign(new Error('Invalid date'), { status: 400 });
  const [profile, vocab, ledger] = await Promise.all([readProfile(), loadVocabulary(), readErrors()]);
  const events = profile.history.filter((h) => h.date === date);
  const g = profile.gamification;
  return {
    date,
    points: events.reduce((n, h) => n + (h.points ?? 0), 0),
    activities: events.filter((h) => h.event === 'activity').length,
    reviews: events.filter((h) => h.event === 'review').length,
    wins: events.flatMap((h) => h.wins ?? []),
    words: vocab.filter((v) => v.date === date).map((v) => ({ original: v.original, upgraded: v.upgraded, meaning: v.meaning })),
    resolved: ledger.resolved.filter((e) => e.resolvedOn === date),
    milestones: g.unlocked_milestones.filter((x) => x.date === date),
    canDos: profile.can_do_mastered.filter((c) => c.date === date),
    bandUps: events.filter((h) => h.band_change).map((h) => ({ skill: h.skill ?? '', change: h.band_change ?? '' })),
    streak: g.streak_days,
    confidence: g.confidence_index,
    subBand: profile.sub_band,
  };
}

/** Rewrites vocabulary.md, error_ledger.md and profile.json in the current schema, keeping all data. */
export const migrateFiles = (): Promise<string[]> =>
  exclusive(async () => {
    const changed: string[] = [];
    const vocabMd = await readText(file('vocabulary.md'), null);
    const rows = await loadVocabulary();
    if (vocabMd !== null) {
      const next = renderVocabulary(rows);
      if (next !== vocabMd) {
        await writeAtomic(file('vocabulary.md'), next);
        changed.push('vocabulary.md');
      }
    }
    const ledgerMd = await readText(file('error_ledger.md'), null);
    if (ledgerMd !== null) {
      const next = renderLedger(await readErrors());
      if (next !== ledgerMd) {
        await writeAtomic(file('error_ledger.md'), next);
        changed.push('error_ledger.md');
      }
    }
    const profileText = await readText(file('profile.json'), null);
    if (profileText !== null) {
      const profile = await readProfile();
      profile.srs_queue = srsQueue(rows);
      const next = serialize(profile);
      if (next !== profileText) {
        await writeAtomic(file('profile.json'), next);
        changed.push('profile.json');
      }
    }
    return changed;
  });

