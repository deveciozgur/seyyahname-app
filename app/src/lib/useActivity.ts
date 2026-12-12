import { useState } from 'react';
import { api } from '@/api';
import type { ActivityInput, Profile } from '@/lib/core/types';

/** What a save tells the shell: the new profile, and a curriculum Level Up when there was one. */
export type Saved = { profile?: Profile; curriculum?: { levelUp?: { from: string; to: string } | null } };
export type OnSaved = (saved: Saved) => void;

/** Props every practice module takes; `shield` is the frustration shield (Low-Effort Mode). */
export type ModuleProps<T> = { level: string; tasks: T[]; onActivitySaved?: OnSaved; passedIds?: string[]; shield?: boolean; profile?: Profile };

/**
 * Saves a finished activity once and exposes the save receipt. A failed save keeps its payload, so `retry()` can
 * send it again without redoing the task (or calling Gemini again).
 */
/** What the server-side save of an activity returns: the receipt the modules show. */
export type ActivityResult = Awaited<ReturnType<typeof api.completeActivity>>;

export function useActivity(onActivitySaved?: (result: ActivityResult) => void) {
  const [result, setResult] = useState<ActivityResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [pending, setPending] = useState<ActivityInput | null>(null);

  async function save(payload: ActivityInput) {
    setPending(payload);
    setSaving(true);
    setError(null);
    try {
      const r = await api.completeActivity(payload);
      setResult(r);
      setPending(null);
      onActivitySaved?.(r);
      return r;
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  const reset = () => {
    setResult(null);
    setError(null);
    setPending(null);
  };

  const retry = pending && error ? () => save(pending) : undefined;

  return { save, reset, retry, result, error, saving };
}

export function readStored(key: string, fallback: string): string {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

export function writeStored(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage unavailable (private mode) */
  }
}

/**
 * Removes what the learner wrote from this browser (the coach chat and unsent writing drafts), for Lock.
 * Display preferences (theme, selected skill, panels) stay.
 */
export function clearLearnerText() {
  try {
    for (const key of Object.keys(localStorage)) if (key === 'coach.chat' || key.startsWith('coach.draft.')) localStorage.removeItem(key);
  } catch {
    /* storage unavailable (private mode) */
  }
}
