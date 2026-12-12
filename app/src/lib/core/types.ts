// Shapes shared by the core modules and the UI: profile.json (CLAUDE.md 6.C), the rows of vocabulary.md and
// error_ledger.md (6.A, 6.B), a finished activity, and Triple-Layer feedback. Type-only: nothing here runs.
//
// Skill, level, band and function names stay plain strings (the lists in cefr-data.ts are checked at run time), so
// hand-edited files and older layouts still load.

import type { CurriculumState } from './curriculum.ts';

/** The three communicative functions; the keys of a sub-band's slots. */
export type FnName = 'transactional' | 'interactional' | 'evaluative';

/** progress[skill][band]: the task that cleared each function slot, plus every task passed at that band. */
export interface BandProgress {
  transactional: string | null;
  interactional: string | null;
  evaluative: string | null;
  passed: string[];
}

export interface Milestone {
  id: string;
  title: string;
  date: string;
}

export interface Gamification {
  streak_days: number;
  xp_total: number;
  confidence_index: number;
  longest_streak: number;
  last_active_date: string | null;
  unlocked_milestones: Milestone[];
  struggle_streak: number;
  /** 'normal' or 'low' (Low-Effort Mode). */
  mode: string;
  mode_reason: string | null;
}

export interface CanDoMastered {
  id: string;
  skill: string;
  level: string;
  band: string;
  function: string;
  statement: string;
  task: string;
  date: string;
  source?: string;
}

export interface SrsQueueItem {
  word: string;
  next_review: string;
  interval: string;
  ease: number;
  due: boolean;
}

/** One line of profile.history: an activity, a review or a quick play. */
export interface HistoryEvent {
  date: string;
  time?: string;
  /** 'activity' | 'review' | 'quickplay' */
  event: string;
  skill?: string;
  level?: string;
  function?: string | null;
  score?: number;
  task?: string;
  task_id?: string;
  /** Words in the learner's answer (activities with a written or spoken response). */
  words?: number;
  band_change?: string;
  points?: number;
  wins?: string[];
  word?: string;
  grade?: string;
  quality?: number;
  interval?: string;
  ease?: number;
  theme?: string | null;
  correct?: number;
  total?: number;
}

export interface SkillStats {
  attempts: number;
  average_score: number;
  last_score: number | null;
}

export interface Stats {
  activities_completed?: number;
  reviews_completed?: number;
  last_activity?: string;
  per_skill?: Record<string, SkillStats>;
  [key: string]: unknown;
}

export interface Metrics {
  vocabulary_size_estimate?: number;
  weaknesses?: string[];
  strengths?: string[];
  next_milestone?: string;
  [key: string]: unknown;
}

export interface DiagnosticStage {
  status?: string;
  task_level?: string;
  score?: number;
  date?: string;
}

export interface Diagnostic {
  status?: string;
  stages: Record<string, DiagnosticStage | undefined>;
  completed_at?: string;
  result?: Record<string, string>;
  [key: string]: unknown;
}

/** profile.json after normalizeProfile(). Keys the app does not know are kept as they are. */
export interface Profile {
  overall_cefr: string;
  sub_band: string;
  target_cefr: string;
  skills: Record<string, string>;
  skill_bands: Record<string, string>;
  can_do_mastered: CanDoMastered[];
  curriculum?: CurriculumState;
  gamification: Gamification;
  srs_queue: SrsQueueItem[];
  interests: string[];
  progress: Record<string, Record<string, BandProgress>>;
  stats: Stats;
  metrics: Metrics;
  diagnostic?: Diagnostic;
  history: HistoryEvent[];
  [key: string]: unknown;
}

/** A partial profile sent by a client: top-level keys, with `gamification` merged one level deep. */
export type ProfilePatch = Partial<Omit<Profile, 'gamification'>> & { gamification?: Partial<Gamification> };

// ---------- vocabulary.md and error_ledger.md ----------

/** One row of vocabulary.md, every cell as text (CLAUDE.md 6.A). */
export interface VocabRow {
  date: string;
  original: string;
  upgraded: string;
  meaning: string;
  cefr: string;
  ease: string;
  reps: string;
  stage: string;
  next: string;
  example: string;
  mastered: string;
}

/** A new word: the task shape ({word, alternative}) or the file shape ({original, upgraded}). */
export interface VocabInput {
  date?: string;
  original?: string;
  word?: string;
  upgraded?: string;
  alternative?: string;
  cefr?: string;
  meaning?: string;
  example?: string;
}

/** One row of "Active Errors" (CLAUDE.md 6.B). */
export interface LedgerRow {
  id: string;
  category: string;
  before: string;
  after: string;
  rule: string;
  count: number;
  firstSeen: string;
  lastSeen: string;
  streak: number;
  lastCorrect: string;
}

export interface ResolvedRow {
  id: string;
  category: string;
  before: string;
  after: string;
  resolvedOn: string;
}

export interface Ledger {
  active: LedgerRow[];
  resolved: ResolvedRow[];
  watchlist: string[];
}

/** A pattern to log: a before/after pair from feedback. */
export interface ErrorInput {
  before: string;
  after: string;
  category?: string;
  rule?: string;
}

// ---------- activities ----------

/** What a module sends when a task is finished (store.completeActivity). */
export interface ActivityInput {
  skill: string;
  level: string;
  score: number;
  taskId?: string;
  taskTitle: string;
  fn?: string | null;
  /** The Can-Do a curriculum practice task targets. */
  targetCanDo?: string | null;
  /** Can-Do ids the AI feedback confirmed; leave undefined when no AI judged the answer. */
  canDoIds?: string[] | null;
  /** The learner's text or transcript: for the ledger credit, the session log and the fatigue check. */
  response?: string;
  /** The task's word target. The fatigue check needs it (an answer under 40% of it; CLAUDE.md 1). */
  minWords?: number;
  summary?: string;
  /** Extra session-log lines (reading and listening answers). */
  details?: string[];
  errors?: ErrorInput[];
  vocabulary?: VocabInput[];
}

// ---------- feedback ----------

export interface GrammarItem {
  before: string;
  after: string;
  rule: string;
  category: string;
  ipa: string;
  /** ACTFL: 'global' blocks or changes the meaning, 'local' keeps it clear. */
  severity: string;
  /** The words around the pattern in the learner's text (offline feedback only). */
  context?: string;
}

export interface VocabUpgrade {
  original: string;
  upgrade: string;
  level: string;
  example: string;
  stretch: string;
  ipa: string;
}

export interface Tone {
  register: string;
  summary: string;
  notes: string[];
}

export interface PronunciationItem {
  word: string;
  ipa: string;
  tip: string;
}

export interface SpeakingMetrics {
  wordCount: number;
  durationSec: number | null;
  /** Words a minute; null under 10 seconds (noise, or a typed transcript). */
  wpm: number | null;
  /** Filler word → how often it was said. */
  fillers: Record<string, number>;
  fillerTotal: number;
  /** Share of sentences with a different first word, 0-100. */
  sentenceVariety: number;
  ipa: PronunciationItem[];
}

/** Triple-Layer feedback as the feedback card shows it, from Gemini or the offline engine. */
export interface Feedback {
  source: string;
  model?: string;
  score: number;
  estimatedLevel: string;
  summary: string;
  strengths: string[];
  /** The first strength, shown before any correction. */
  strength: string;
  recast: string;
  grammar: GrammarItem[];
  vocabulary: VocabUpgrade[];
  tone: Tone;
  pronunciation: PronunciationItem[];
  /** Curriculum Can-Dos the AI confirmed; undefined when none were offered or no AI answered. */
  can_do_ids?: string[];
  speaking?: SpeakingMetrics;
  /** Why offline feedback is shown instead of the AI's. */
  warning?: string;
  /** Set when the answer is under the task's word target (the score is then capped). */
  lengthNote?: string;
}

/** The part of a task the feedback needs. */
export interface FeedbackTask {
  title?: string;
  prompt?: string;
  minWords?: number;
  maxWords?: number;
  register?: string;
  grammarFocus?: string;
}

export interface FeedbackInput {
  /** 'writing' or 'speaking' */
  mode: string;
  text: string;
  level: string;
  task?: FeedbackTask;
  durationSec?: number | null;
}

// ---------- task bank ----------

export interface TaskWord {
  word: string;
  cefr?: string;
  meaning?: string;
  example?: string;
  alternative?: string;
}

/** Fields every task has; `fn`, `theme` and `hook` are filled in by tasksFor(). */
export interface TaskBase {
  id: string;
  title: string;
  fn?: string;
  theme?: string;
  hook?: string;
  hint?: string;
  vocab?: TaskWord[];
  targetCanDo?: string | null;
  grammarFocus?: string;
}

/** Multiple choice: `answer` is the index of the right option. */
export type McQuestion = { id: number; q: string; type: 'mc'; options: string[]; answer: number };
export type YesNoQuestion = { id: number; q: string; type: 'yesno'; answer: 'yes' | 'no' };
/** Typed answer: it must contain one phrase from every group in `accept`. */
export type ShortQuestion = { id: number; q: string; type: 'short'; accept: string[][] };
export type Question = McQuestion | YesNoQuestion | ShortQuestion;

export interface ReadingTask extends TaskBase {
  text: string;
  questions: Question[];
}

export interface WritingTask extends TaskBase {
  prompt: string;
  minWords: number;
  maxWords: number;
  register?: string;
  hints?: string[];
}

export interface SpeakingTask extends TaskBase {
  prompt: string;
  targetSec: number;
  hints?: string[];
}

export interface ListeningTask extends TaskBase {
  /** One "Speaker: line" a row; words in [brackets] are the gaps to fill in. */
  script: string;
  /** Speech rate the task starts at (1 = normal). */
  rate?: number;
  questions: McQuestion[];
}

export type Task = ReadingTask | WritingTask | SpeakingTask | ListeningTask;
