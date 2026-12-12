'use client';

import { useEffect, useState } from 'react';
import { ClockCounterClockwise, DownloadSimple, FileText, SignOut } from '@phosphor-icons/react';
import { api } from '@/api';
import { createMarkdown } from '@/lib/markdown';
import { Panel, Skeleton } from './ui';

// Session logs contain the learner's own answers: raw HTML is shown as text (see createMarkdown).
const marked = createMarkdown();

const fmtDate = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

const RESTORED_KEY = 'coach.restored';
const fmtTime = (iso: string) => new Date(iso).toLocaleString('en-US', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
/** Daily copies are "Start of <day>"; the copies restores replaced are "Before the restore at <time>". */
const backupLabel = (id: string, savedAt?: string) => (id.startsWith('before-restore') ? `Before the restore${savedAt ? ` at ${fmtTime(savedAt)}` : ''}` : `Start of ${fmtDate(id)}`);

/**
 * Archive → Restore a backup. Puts a daily server backup of the profile, vocabulary and polish ledger back (session
 * logs stay). Two steps: pick a day, then confirm. The page reloads afterwards, so every view shows the restored files.
 */
function RestoreBackup() {
  const [backups, setBackups] = useState<{ id: string; savedAt: string }[] | null>(null);
  const [choice, setChoice] = useState('');
  const [state, setState] = useState<'idle' | 'confirm' | 'busy'>('idle');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // A restore reloads the page; say what happened once.
    const done = sessionStorage.getItem(RESTORED_KEY);
    if (done) {
      sessionStorage.removeItem(RESTORED_KEY);
      setMessage(`Restored: ${backupLabel(done)}. To go back, restore the newest "Before the restore" copy.`);
    }
    api
      .backups()
      .then((list) => {
        setBackups(list);
        setChoice(list[0]?.id ?? '');
      })
      .catch((e) => setError(e.message));
  }, []);

  async function restore() {
    if (state !== 'confirm') {
      setState('confirm');
      return;
    }
    setState('busy');
    setError(null);
    try {
      await api.restoreBackup(choice);
      sessionStorage.setItem(RESTORED_KEY, choice);
      window.location.reload();
    } catch (e) {
      setState('idle');
      setError(e.message);
    }
  }

  if (backups !== null && backups.length === 0) return null;
  const blocked = !choice || state === 'busy';
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <label htmlFor="restore-choice" className="sr-only">
        Backup to restore
      </label>
      <select
        id="restore-choice"
        value={choice}
        onChange={(e) => {
          setChoice(e.target.value);
          setState('idle');
        }}
        disabled={backups === null || state === 'busy'}
        className="h-9 rounded-full border border-line bg-transparent px-3 text-sm text-ink-2"
      >
        {backups === null ? <option value="">Loading backups…</option> : backups.map((b) => <option key={b.id} value={b.id}>{backupLabel(b.id, b.savedAt)}</option>)}
      </select>
      <button
        type="button"
        onClick={restore}
        disabled={blocked}
        aria-describedby="restore-note"
        className={`inline-flex h-9 items-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors disabled:cursor-wait ${state === 'confirm' ? 'border-brick text-brick' : 'border-line text-ink-2 hover:border-ink-3 hover:text-ink'}`}
      >
        <ClockCounterClockwise size={16} /> {state === 'busy' ? 'Restoring…' : state === 'confirm' ? 'Yes, restore it' : 'Restore a backup'}
      </button>
      <span id="restore-note" className="text-[13px] text-ink-3" role="status">
        {state === 'confirm'
          ? 'This replaces your profile, vocabulary and polish ledger with that copy. Session logs stay. Click again to confirm.'
          : state === 'busy'
            ? 'Restoring the backup…'
            : (message ?? 'The server keeps a copy from the start of each of the last 14 days.')}
      </span>
      {error && (
        <p className="w-full text-sm text-brick" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export default function SessionsView({ refreshKey }: { refreshKey: number }) {
  const [dates, setDates] = useState<string[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [content, setContent] = useState<Awaited<ReturnType<typeof api.session>> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [signOut, setSignOut] = useState<'idle' | 'busy' | 'done'>('idle');

  async function signOutOthers() {
    setSignOut('busy');
    setError(null);
    try {
      await api.signOutEverywhere();
      setSignOut('done');
    } catch (e) {
      setSignOut('idle');
      setError(e.message);
    }
  }

  useEffect(() => {
    api
      .sessions()
      .then((d) => {
        setDates(d);
        setSelected((s) => s ?? d[0] ?? null);
      })
      .catch((e) => setError(e.message));
  }, [refreshKey]);

  useEffect(() => {
    if (!selected) return;
    api
      .session(selected)
      .then(setContent)
      .catch((e) => setError(e.message));
  }, [selected, refreshKey]);

  return (
    <div className="space-y-7">
      <header className="max-w-2xl space-y-2">
        <h1 className="text-[30px] leading-tight font-semibold tracking-[-0.03em]">Archive</h1>
        <p className="text-[15px] leading-relaxed text-ink-2">One page per day. Every activity you finish is written to that day's session file.</p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pt-1">
          <a
            href="/api/backup"
            download
            aria-describedby="backup-note"
            className="inline-flex h-9 items-center gap-2 rounded-full border border-line px-4 text-sm font-medium text-ink-2 transition-colors hover:border-ink-3 hover:text-ink"
          >
            <DownloadSimple size={16} /> Download backup
          </a>
          <span id="backup-note" className="text-[13px] text-ink-3">
            Your profile, vocabulary, polish ledger and every session file in one .zip. Keep a copy somewhere safe.
          </span>
        </div>
        <RestoreBackup />
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <button
            type="button"
            onClick={signOutOthers}
            disabled={signOut === 'busy'}
            aria-describedby="signout-note"
            className="inline-flex h-9 items-center gap-2 rounded-full border border-line px-4 text-sm font-medium text-ink-2 transition-colors hover:border-ink-3 hover:text-ink disabled:cursor-wait"
          >
            <SignOut size={16} /> {signOut === 'busy' ? 'Signing out…' : 'Sign out other devices'}
          </button>
          <span id="signout-note" className="text-[13px] text-ink-3" role="status">
            {signOut === 'done'
              ? 'Done. Every other browser needs the PIN again; this one stays signed in.'
              : signOut === 'busy'
                ? 'Signing out every other browser…'
                : 'Lost a phone or signed in on a shared computer? This ends every session except this one.'}
          </span>
        </div>
      </header>
      {error && (
        <p className="text-sm text-brick" role="alert">
          {error}
        </p>
      )}
      <div className="grid gap-8 @2xl:grid-cols-[200px_minmax(0,1fr)] @2xl:gap-10">
        <nav aria-label="Session days">
          {dates === null ? (
            <div className="space-y-2">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
          ) : dates.length === 0 ? (
            <p className="text-sm text-ink-3">No sessions yet.</p>
          ) : (
            <ul className="flex gap-1 overflow-x-auto @2xl:flex-col">
              {dates.map((d) => (
                <li key={d}>
                  <button
                    onClick={() => setSelected(d)}
                    aria-current={selected === d ? 'page' : undefined}
                    className={`w-full rounded-full px-4 py-2 text-left text-sm whitespace-nowrap transition-colors ${selected === d ? 'bg-ink text-paper' : 'text-ink-2 hover:bg-hover hover:text-ink'}`}
                  >
                    {fmtDate(d)}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </nav>
        <Panel as="article" className="min-w-0 px-6 py-7 sm:px-10 sm:py-9">
          {selected && content !== null ? (
            <>
              <div className="mb-5 flex items-center gap-1.5 font-mono text-[12px] text-ink-3">
                <FileText size={13} /> sessions/{selected}.md
              </div>
              <div className="prose-session max-w-[68ch]" dangerouslySetInnerHTML={{ __html: marked.parse(content) }} />
            </>
          ) : selected ? (
            <div className="space-y-3">
              <Skeleton className="h-8 w-64" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-5/6" />
            </div>
          ) : (
            <p className="text-ink-3">Pick a day.</p>
          )}
        </Panel>
      </div>
    </div>
  );
}
