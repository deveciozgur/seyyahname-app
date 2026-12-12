// profile.json schema (CLAUDE.md, section 6.C). normalizeProfile() upgrades any earlier layout
// (user.*, motivation.*) to the current one and is idempotent.


import { BANDS, LEVELS, SKILLS, bandLevel, firstBand } from '../cefr-data.ts';
import type { BandProgress, Profile } from './types.ts';

export function overallBand(skillBands: Record<string, string>): string {
  const idx = SKILLS.map((s) => BANDS.indexOf(skillBands[s]));
  return BANDS[Math.floor(idx.reduce((a, b) => a + b, 0) / idx.length)];
}

/** `raw` is parsed JSON of any age or a hand edit, so it is read as untyped data and comes out as a Profile. */
export function normalizeProfile(raw: any): Profile {
  const p: any = { ...raw };
  const u = p.user ?? {};
  const old = p.motivation ?? {};

  const skills: Record<string, string> = {};
  const skill_bands: Record<string, string> = {};
  for (const s of SKILLS) {
    const lvl = LEVELS.includes(p.skills?.[s]) ? p.skills[s] : LEVELS.includes(u.skills?.[s]) ? u.skills[s] : 'A1';
    const band = p.skill_bands?.[s];
    // skill_bands is the source; `skills` only lifts a band whose level is lower (a hand edit of skills), so an
    // inconsistent edit never moves a learner down.
    skill_bands[s] = !BANDS.includes(band) || BANDS.indexOf(firstBand(lvl)) > BANDS.indexOf(band) ? firstBand(lvl) : band;
    skills[s] = bandLevel(skill_bands[s]);
  }
  // The curriculum band (all Can-Dos of the previous band mastered) can lift the overall sub-band.
  const curBand = BANDS.includes(p.curriculum?.band) ? p.curriculum.band : null;
  const skillsBand = overallBand(skill_bands);
  const sub_band = curBand && BANDS.indexOf(curBand) > BANDS.indexOf(skillsBand) ? curBand : skillsBand;

  // Lists and objects from a hand edit may have the wrong shape; the app pushes to and searches these.
  const list = (v: unknown, fallback: any[] = []): any[] => (Array.isArray(v) ? v : fallback);
  const obj = (v: unknown, fallback: Record<string, any> = {}): Record<string, any> => (v && typeof v === 'object' && !Array.isArray(v) ? v : fallback);
  p.history = list(p.history);
  const hadPractice = p.history.some((h: any) => h.event === 'activity' || h.event === 'review');
  const g = { ...(p.gamification ?? {}) };
  g.streak_days ??= old.daily_streak ?? 0;
  g.xp_total ??= old.total_points ?? 0;
  g.confidence_index ??= hadPractice && typeof old.confidence_score === 'number' ? old.confidence_score : 80;
  g.longest_streak ??= old.longest_streak ?? 0;
  g.last_active_date ??= old.last_active_date ?? null;
  g.unlocked_milestones = list(g.unlocked_milestones ?? old.unlocked_milestones);
  g.struggle_streak ??= old.struggle_streak ?? 0;
  g.mode ??= old.mode ?? 'normal';
  g.mode_reason ??= old.mode_reason ?? null;

  // progress[skill][band] = { transactional, interactional, evaluative, passed[] }.
  // Earlier layouts keyed progress by level; their task ids are kept as passed history.
  const progress: Record<string, Record<string, BandProgress>> = {};
  for (const [skill, byKey] of Object.entries(obj(p.progress))) {
    progress[skill] = {};
    for (const [key, raw] of Object.entries(obj(byKey))) {
      const val = obj(raw);
      if (BANDS.includes(key)) progress[skill][key] = { transactional: null, interactional: null, evaluative: null, ...val, passed: list(val.passed) };
      else if (LEVELS.includes(key)) progress[skill][firstBand(key)] = { transactional: null, interactional: null, evaluative: null, passed: [...list(val.passed)] };
    }
  }

  const out: Profile = {
    overall_cefr: bandLevel(sub_band),
    sub_band,
    target_cefr: LEVELS.includes(p.target_cefr) ? p.target_cefr : LEVELS.includes(u.target_level) ? u.target_level : 'C2',
    skills,
    skill_bands,
    can_do_mastered: Array.isArray(p.can_do_mastered) ? p.can_do_mastered : [],
    gamification: g,
    srs_queue: Array.isArray(p.srs_queue) ? p.srs_queue : [],
    interests: list(p.interests ?? u.interests),
    progress,
    stats: obj(p.stats, { activities_completed: 0, per_skill: {} }),
    metrics: obj(p.metrics),
    // An object with a `stages` object (the rulebook's example is an empty {}); anything else is dropped.
    diagnostic: p.diagnostic && typeof p.diagnostic === 'object' && !Array.isArray(p.diagnostic) ? { ...p.diagnostic, stages: obj(p.diagnostic.stages) } : undefined,
    history: p.history,
  };
  for (const [k, v] of Object.entries(p)) if (!(k in out) && k !== 'user' && k !== 'motivation') out[k] = v;
  if (out.diagnostic === undefined) delete out.diagnostic;
  return out;
}

/** Validates the fields that are present (input from the API may be partial). */
export function validateProfile(p: any): string[] {
  const errors: string[] = [];
  for (const s of SKILLS) {
    if (p?.skills && !LEVELS.includes(p.skills[s])) errors.push(`skills.${s} must be one of ${LEVELS.join(', ')}`);
    if (p?.skill_bands && !BANDS.includes(p.skill_bands[s])) errors.push(`skill_bands.${s} must be one of ${BANDS.join(', ')}`);
  }
  if (p?.overall_cefr !== undefined && !LEVELS.includes(p.overall_cefr)) errors.push('overall_cefr must be a CEFR level');
  if (p?.sub_band !== undefined && !BANDS.includes(p.sub_band)) errors.push(`sub_band must be one of ${BANDS.join(', ')}`);
  if (p?.target_cefr !== undefined && !LEVELS.includes(p.target_cefr)) errors.push('target_cefr must be a CEFR level');
  if (p?.interests !== undefined && !Array.isArray(p.interests)) errors.push('interests must be a list');
  return errors;
}
