'use client';

// The owner's list of learners (Archive page). Each learner signs in with a PIN of their own and gets their own
// profile, vault, ledger and sessions; the owner adds them, gives them a new PIN or removes them here.
import { useEffect, useId, useState } from 'react';
import { Key, Trash, UserPlus, UsersThree } from '@phosphor-icons/react';
import { api } from '@/api';
import type { LearnersResponse } from '@/lib/api-contract';
import { Button, Panel } from './ui';

const field = 'h-10 min-w-0 rounded-lg border border-line-strong bg-sunk px-3 text-sm outline-none focus:ring-2 focus:ring-line-strong';

export default function Learners() {
  const [data, setData] = useState<LearnersResponse | null>(null);
  const [name, setName] = useState('');
  const [pin, setPin] = useState('');
  /** The learner whose row is open, and for what. */
  const [open, setOpen] = useState<{ id: string; action: 'pin' | 'remove' } | null>(null);
  const [newPin, setNewPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState('');
  const ids = { name: useId(), pin: useId(), pinNote: useId(), addNote: useId(), newPin: useId() };

  useEffect(() => {
    api.learners().then(setData, (e) => setError(e.message));
  }, []);

  /** Runs one change, then shows the list as the server has it. */
  async function run(change: () => Promise<unknown>, message: string) {
    setBusy(true);
    setError(null);
    setDone('');
    try {
      await change();
      setData(await api.learners());
      setDone(message);
      setOpen(null);
      setNewPin('');
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  const min = data?.minPinLength ?? 8;
  const full = data !== null && data.learners.length >= data.max;
  const addBlocked = busy ? 'Saving…' : full ? `This server holds at most ${data?.max} added learners.` : !name.trim() ? 'Write a name first.' : pin.length < min ? `The PIN needs at least ${min} characters.` : '';

  return (
    <Panel as="section" aria-labelledby="learners-title" className="space-y-5 p-5">
      <header className="space-y-1.5">
        <h2 id="learners-title" className="inline-flex items-center gap-2 text-[17px] font-semibold tracking-[-0.01em]">
          <UsersThree size={18} className="text-amber" aria-hidden /> Learners
        </h2>
        <p className="max-w-[65ch] text-sm text-ink-2">
          Everyone you add signs in on the lock screen with a PIN of their own and gets their own profile, vault, ledger and sessions. You are the owner: only you see this list. “Sign out other devices” on your account also signs every learner
          out.
        </p>
      </header>

      {data === null && !error && <p className="text-sm text-ink-3">Loading the list…</p>}
      {data !== null && data.learners.length === 0 && <p className="text-sm text-ink-3">No learners added yet. You are the only one who can sign in.</p>}
      {data !== null && data.learners.length > 0 && (
        <ul className="divide-y divide-line rounded-xl border border-line">
          {data.learners.map((l) => (
            <li key={l.id} className="space-y-3 px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <div className="min-w-0">
                  <p className="font-medium [overflow-wrap:anywhere]">{l.name}</p>
                  <p className="text-[12.5px] text-ink-3">Added {l.createdAt.slice(0, 10)}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="ghost" size="sm" aria-expanded={open?.id === l.id && open.action === 'pin'} onClick={() => setOpen(open?.id === l.id && open.action === 'pin' ? null : { id: l.id, action: 'pin' })}>
                    <Key size={14} aria-hidden /> New PIN
                  </Button>
                  <Button variant="ghost" size="sm" aria-expanded={open?.id === l.id && open.action === 'remove'} onClick={() => setOpen(open?.id === l.id && open.action === 'remove' ? null : { id: l.id, action: 'remove' })}>
                    <Trash size={14} aria-hidden /> Remove
                  </Button>
                </div>
              </div>
              {open?.id === l.id && open.action === 'pin' && (
                <form
                  className="flex flex-wrap items-end gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (newPin.length >= min && !busy) run(() => api.updateLearner({ id: l.id, pin: newPin }), `${l.name} has a new PIN and is signed out everywhere.`);
                  }}
                >
                  <label htmlFor={ids.newPin} className="grid gap-1 text-[13px] text-ink-2">
                    New PIN for {l.name} (at least {min} characters)
                    <input id={ids.newPin} value={newPin} onChange={(e) => setNewPin(e.target.value)} autoComplete="off" spellCheck={false} className={`${field} w-56 font-mono`} />
                  </label>
                  <Button type="submit" size="sm" disabled={busy || newPin.length < min} aria-describedby={busy || newPin.length < min ? ids.pinNote : undefined}>
                    Set PIN
                  </Button>
                  <span id={ids.pinNote} className="sr-only">
                    {busy ? 'Saving…' : `The PIN needs at least ${min} characters.`}
                  </span>
                </form>
              )}
              {open?.id === l.id && open.action === 'remove' && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
                  <p className="text-ink-2">Remove {l.name}? They can no longer sign in. Their files stay on the server in a “removed” folder.</p>
                  <Button size="sm" variant="danger" disabled={busy} onClick={() => run(() => api.removeLearner(l.id), `${l.name} was removed.`)}>
                    Remove {l.name}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setOpen(null)}>
                    Cancel
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (addBlocked) return;
          const added = name.trim();
          if (await run(() => api.addLearner({ name: added, pin }), `${added} was added. Give them their PIN; their files are created at their first sign-in.`)) {
            setName('');
            setPin('');
          }
        }}
      >
        <label htmlFor={ids.name} className="grid gap-1 text-[13px] text-ink-2">
          Name
          <input id={ids.name} value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="off" className={`${field} w-48`} />
        </label>
        <label htmlFor={ids.pin} className="grid gap-1 text-[13px] text-ink-2">
          PIN (at least {min} characters)
          <input id={ids.pin} value={pin} onChange={(e) => setPin(e.target.value)} maxLength={128} autoComplete="off" spellCheck={false} className={`${field} w-56 font-mono`} />
        </label>
        <Button type="submit" disabled={Boolean(addBlocked)} aria-describedby={addBlocked ? ids.addNote : undefined}>
          <UserPlus size={16} aria-hidden /> Add learner
        </Button>
        <span id={ids.addNote} className="sr-only">
          {addBlocked}
        </span>
      </form>

      <p role="status" className="text-sm text-emerald empty:hidden">
        {done}
      </p>
      {error && (
        <p role="alert" className="text-sm text-brick">
          {error}
        </p>
      )}
    </Panel>
  );
}
