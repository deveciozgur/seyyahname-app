import { useState } from 'react';
import { api } from '@/api';
import type { ActivityInput } from '@/lib/core/types';

/**
 * Saves a finished activity once and exposes the save receipt. A failed save keeps its payload, so `retry()` can
 * send it again without redoing the task (or calling Gemini again).
 */
export function useActivity(onActivitySaved) {
  const [result, setResult] = useState<any>(null);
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

export function readStored(key, fallback) {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

export function writeStored(key, value) {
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
