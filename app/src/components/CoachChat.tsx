'use client';

import { createContext, memo, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import { PaperPlaneRight, Stop, Sparkle, ArrowCounterClockwise, ChatsCircle, BookmarkSimple, CheckCircle } from '@phosphor-icons/react';
import { api, streamChat } from '@/api';
import type { ChatMessage } from '@/lib/api-contract';
import { createMarkdown } from '@/lib/markdown';
import { readStored, writeStored } from '@/lib/useActivity';
import { splitReply, type ChatSave } from '@/lib/core/chat-save';
import type { Profile } from '@/lib/core/types';
import { Button, LevelBadge, Panel } from './ui';

/** A message as this browser keeps it. `saved`: what the learner saved from the reply ("2 words"), once they did. */
type StoredMessage = ChatMessage & { saved?: string };

// Replies can quote the learner: raw HTML is shown as text (see createMarkdown).
const marked = createMarkdown({ breaks: true });

/** A reply as plain text for screen readers (DOMParser builds an inert document: no scripts, no requests). */
function plainText(markdown: string) {
  return new DOMParser().parseFromString(marked.parse(markdown) as string, 'text/html').body.textContent?.trim() ?? '';
}

const STARTERS =['Start today’s lesson at my level.', 'Give me a short speaking drill about my daily routine.', 'Check this sentence: "I am working in a office since 2020."', 'Teach me 3 travel phrases with IPA.'];

/** The saved conversation (JSON in localStorage); anything unreadable starts a fresh chat. */
function loadHistory(): StoredMessage[] {
  try {
    const list = JSON.parse(readStored('coach.chat', '[]'));
    if (!Array.isArray(list)) return [];
    return list
      .filter((m) => (m?.role === 'user' || m?.role === 'assistant') && typeof m.content === 'string')
      .map((m) => ({ role: m.role, content: m.content, ...(typeof m.saved === 'string' ? { saved: m.saved } : {}) }));
  } catch {
    return [];
  }
}

type ChatActions = {
  setDraft: (text: string) => void;
  send: (text: string) => void;
  stop: () => void;
  clear: () => void;
  /** Records on the reply at `index` what was saved from it, so the offer does not come back. */
  markSaved: (index: number, note: string) => void;
};
type ChatState = ChatActions & {
  messages: StoredMessage[];
  draft: string;
  busy: boolean;
  error: string | null;
};

// Two contexts: the state changes with every streamed chunk, the actions never do. Components that only act
// on the chat (the app frame's "Role-play with the coach") read the actions and skip the re-renders.
const ChatContext = createContext<ChatState | null>(null);
const ChatActionsContext = createContext<ChatActions | null>(null);

/**
 * The conversation lives here, above the pages: the messages, the draft and a running stream survive
 * every navigation (Studio, Curriculum, Vault, Archive), whichever view shows the chat.
 */
export function ChatProvider({ children }: { children: React.ReactNode }) {
  const [messages, setMessages] = useState<StoredMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The feed is not a live region (every streamed chunk would be read out); this one status line
  // announces that a reply started, then the finished reply once.
  const [announcement, setAnnouncement] = useState('');
  const abort = useRef<AbortController | null>(null);

  // Loaded after hydration (the server has no localStorage); nothing is saved before that.
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    setMessages(loadHistory());
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (loaded && !busy) writeStored('coach.chat', JSON.stringify(messages.slice(-40)));
  }, [messages, busy, loaded]);
  useEffect(() => () => abort.current?.abort(), []);

  // send reads the latest messages through refs, so its identity (and the actions context) stays stable.
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const busyRef = useRef(busy);
  busyRef.current = busy;

  const send = useCallback(
    async (text: string) => {
      const content = text.trim();
      if (!content || busyRef.current) return;
      busyRef.current = true;
      const history: StoredMessage[] = [...messagesRef.current, { role: 'user', content }];
      setMessages([...history, { role: 'assistant', content: '' }]);
      setDraft('');
      setError(null);
      setBusy(true);
      setAnnouncement('The coach is replying…');
      abort.current = new AbortController();
      let reply = '';
      try {
        // The server keeps the last 24 turns (chatContents); sending more only costs bandwidth.
        await streamChat(history.slice(-24).map(({ role, content }) => ({ role, content })), {
          signal: abort.current.signal,
          onText: (t) => {
            reply += t;
            setMessages((ms) => [...ms.slice(0, -1), { role: 'assistant', content: ms.at(-1)!.content + t }]);
          },
        });
        setAnnouncement(reply ? `Coach: ${plainText(splitReply(reply).text)}` : '');
      } catch (e) {
        // Errors are announced by their own role="alert" line.
        setAnnouncement(e.name === 'AbortError' && reply ? `Reply stopped. Coach: ${plainText(splitReply(reply, true).text)}` : '');
        if (e.name !== 'AbortError') setError(e.message);
        setMessages((ms) => (ms.at(-1)?.content ? ms : ms.slice(0, -1)));
      } finally {
        busyRef.current = false;
        setBusy(false);
        abort.current = null;
      }
    },
    [],
  );

  const markSaved = useCallback((index: number, note: string) => setMessages((ms) => ms.map((m, i) => (i === index ? { ...m, saved: note } : m))), []);
  const actions = useMemo<ChatActions>(() => ({ setDraft, send, stop: () => abort.current?.abort(), clear: () => setMessages([]), markSaved }), [send, markSaved]);
  const value = useMemo<ChatState>(() => ({ ...actions, messages, draft, busy, error }), [actions, messages, draft, busy, error]);
  return (
    <ChatActionsContext.Provider value={actions}>
      <ChatContext.Provider value={value}>
        {children}
        <p className="sr-only" role="status" aria-atomic="true">
          {announcement}
        </p>
      </ChatContext.Provider>
    </ChatActionsContext.Provider>
  );
}

export function useChat(): ChatState {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error('useChat must be used inside <ChatProvider>');
  return ctx;
}

/** The chat's actions only: stable, so the caller does not re-render while a reply streams. */
export function useChatActions(): ChatActions {
  const ctx = useContext(ChatActionsContext);
  if (!ctx) throw new Error('useChatActions must be used inside <ChatProvider>');
  return ctx;
}

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/**
 * The words and polish patterns a reply offers to keep. Nothing is written until the learner presses Save;
 * then they go to vocabulary.md and error_ledger.md like the ones from a Studio task.
 */
function SaveOffer({ save, saved, onSave }: { save: ChatSave; saved?: string; onSave: (save: ChatSave) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const noteId = useId();
  async function run() {
    setBusy(true);
    setError(null);
    try {
      await onSave(save);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-label="Keep from this reply" className="mt-3 space-y-2.5 rounded-xl border border-line bg-sunk/50 px-3.5 py-3 text-[13px]">
      <ul className="space-y-1.5">
        {save.words.map((w) => (
          <li key={w.word} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="font-semibold text-ink">{w.word}</span>
            {w.cefr && <LevelBadge level={w.cefr} />}
            {w.meaning && <span className="text-ink-2">{w.meaning}</span>}
          </li>
        ))}
        {save.patterns.map((p) => (
          <li key={`${p.before}→${p.after}`} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="text-ink-3 line-through">{p.before}</span>
            <span aria-hidden>→</span>
            <span className="font-medium text-ink">{p.after}</span>
            <span className="text-[12px] text-ink-3">{p.category}</span>
          </li>
        ))}
      </ul>
      {saved ? (
        <p role="status" className="flex items-center gap-1.5 font-medium text-emerald">
          <CheckCircle size={16} weight="fill" aria-hidden /> {saved}
        </p>
      ) : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <Button size="sm" variant="secondary" onClick={run} disabled={busy} aria-describedby={busy ? noteId : undefined}>
            <BookmarkSimple size={14} aria-hidden /> {busy ? 'Saving…' : 'Save to vault'}
          </Button>
          <span className="text-[12px] text-ink-3">{[save.words.length ? count(save.words.length, 'word') : '', save.patterns.length ? count(save.patterns.length, 'polish pattern') : ''].filter(Boolean).join(' and ')}</span>
          {busy && (
            <span id={noteId} className="sr-only">
              Saving to your vault.
            </span>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="text-brick">
          Couldn't save: {error}
        </p>
      )}
    </section>
  );
}

type MessageProps = { index: number; role: ChatMessage['role']; content: string; docked: boolean; streaming: boolean; saved?: string; onSave: (index: number, save: ChatSave) => Promise<void> };

/** One message. Memoised, so a streamed chunk re-parses only the reply it belongs to, not the whole history. */
const Message = memo(function Message({ index, role, content, docked, streaming, saved, onSave }: MessageProps) {
  // A reply may end with a save block (see chat-save.ts): it is offered below the text, never shown as text.
  const reply = useMemo(() => (role === 'assistant' ? splitReply(content, streaming) : { text: '', save: null }), [role, content, streaming]);
  const html = useMemo(() => (reply.text ? (marked.parse(reply.text) as string) : ''), [reply.text]);
  if (role === 'user') {
    return <div className={`ml-auto max-w-[85%] rounded-[12px] rounded-br-[4px] border border-line-strong bg-sunk px-3.5 py-2.5 whitespace-pre-wrap [overflow-wrap:anywhere] text-ink ${docked ? 'text-[14px]' : ''}`}>{content}</div>;
  }
  return (
    <div className={`prose-session max-w-[65ch] ${docked ? 'text-[14px]' : 'text-[15px]'}`}>
      {content ? <div dangerouslySetInnerHTML={{ __html: html }} /> : <span className="inline-block h-4 w-2 animate-pulse bg-ink-3" aria-label="The coach is typing" />}
      {reply.save && <SaveOffer save={reply.save} saved={saved} onSave={(save) => onSave(index, save)} />}
    </div>
  );
});

/**
 * The chat view. docked: the persistent right-hand column on wide screens (full height, its own scroll);
 * otherwise the full Coach page on smaller screens. Both read the same conversation from ChatProvider.
 */
export default function CoachChat({ llm, docked = false, onSaved }: { llm: boolean; docked?: boolean; onSaved?: (saved: { profile: Profile }) => void }) {
  const { messages, draft, setDraft, busy, error, send, stop, clear, markSaved } = useChat();

  const saveFromReply = useCallback(
    async (index: number, save: ChatSave) => {
      const r = await api.saveFromChat(save);
      const parts = [r.added.length ? count(r.added.length, 'word') : '', r.logged.length ? count(r.logged.length, 'polish pattern') : ''].filter(Boolean);
      markSaved(index, parts.length ? `Saved: ${parts.join(' and ')}` : 'Already in your vault');
      onSaved?.({ profile: r.profile });
    },
    [markSaved, onSaved],
  );
  const end = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLFormElement>(null);

  // On the Coach page the composer sticks to the bottom of the screen. Browsers only scroll a focused
  // element if it is off screen, not if a sticky bar covers it, so lift it clear of the composer here.
  const keepFocusVisible = (e: React.FocusEvent) => {
    if (docked || !composer.current) return;
    const overlap = (e.target as HTMLElement).getBoundingClientRect().bottom - composer.current.getBoundingClientRect().top + 12;
    if (overlap > 12) window.scrollBy({ top: overlap });
  };

  useEffect(() => {
    // The docked column scrolls itself; scrollIntoView would also move the page behind it.
    if (docked && scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight;
    else if (messages.length) end.current?.scrollIntoView({ block: 'end' });
  }, [messages, docked]);

  // Disabled controls point here (aria-describedby) to say why they are disabled.
  const ids = docked ? { offline: 'chat-offline-docked', send: 'chat-send-note-docked', newChat: 'chat-new-note-docked' } : { offline: 'chat-offline', send: 'chat-send-note', newChat: 'chat-new-note' };
  const offline = !llm && (
    <p id={ids.offline} className={`rounded-xl border border-dashed border-line-strong px-4 py-3 text-ink-2 ${docked ? 'mx-4 mt-3 text-[12.5px]' : 'text-sm'}`}>
      The AI coach is offline. Add <code className="font-mono">GEMINI_API_KEY</code> to the server environment variables (or the <code className="font-mono">.env</code> file). Studio tasks keep working with offline feedback.
    </p>
  );

  const newChat = messages.length > 0 && (
    <>
      <Button variant="ghost" size="sm" onClick={clear} disabled={busy} aria-describedby={busy ? ids.newChat : undefined}>
        <ArrowCounterClockwise size={14} /> New chat
      </Button>
      {busy && (
        <span id={ids.newChat} className="sr-only">
          Available when the reply is finished.
        </span>
      )}
    </>
  );

  const feed = (
    <div ref={scroller} className={docked ? 'min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 py-4' : 'flex-1 space-y-6 px-6 py-6 [&_a]:scroll-mb-28 [&_button]:scroll-mb-28'} onFocus={keepFocusVisible}>
      {messages.length === 0 ? (
        <div className="space-y-4">
          <p className="inline-flex items-center gap-2 text-sm text-ink-3">
            <Sparkle size={16} /> Try one of these
          </p>
          <div className={docked ? 'flex flex-col gap-2' : 'flex flex-wrap gap-2'}>
            {STARTERS.map((s) => (
              <button key={s} onClick={() => send(s)} disabled={!llm} aria-describedby={!llm ? ids.offline : undefined} className={`rounded-full border border-line-strong px-4 py-2 text-left hover:border-ink disabled:cursor-not-allowed disabled:text-ink-3 disabled:hover:border-line-strong ${docked ? 'rounded-[12px] text-[13px]' : 'text-sm'}`}>
                {s}
              </button>
            ))}
          </div>
        </div>
      ) : (
        messages.map((m, i) => <Message key={i} index={i} role={m.role} content={m.content} docked={docked} streaming={busy && i === messages.length - 1} saved={m.saved} onSave={saveFromReply} />)
      )}
      <div ref={end} />
    </div>
  );

  const form = (
    <>
      {error && (
        <p role="alert" className={`border-t border-line text-sm text-brick ${docked ? 'px-4 py-2.5' : 'px-6 py-3'}`}>
          {error}
        </p>
      )}
      <form
        ref={composer}
        onSubmit={(e) => {
          e.preventDefault();
          send(draft);
        }}
        className={`flex items-end gap-2 border-t border-line p-3 ${docked ? 'pb-[max(0.75rem,env(safe-area-inset-bottom))]' : 'sticky bottom-0 z-10 rounded-b-[14px] bg-raised/95 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur'}`}
      >
        <label htmlFor={docked ? 'chat-input-docked' : 'chat-input'} className="sr-only">
          Message the coach
        </label>
        <textarea
          id={docked ? 'chat-input-docked' : 'chat-input'}
          rows={docked ? 3 : 2}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              send(draft);
            }
          }}
          placeholder={llm ? 'Write in English, press Enter to send' : 'The AI coach is offline'}
          disabled={!llm}
          aria-describedby={!llm ? ids.offline : undefined}
          className={`min-h-12 flex-1 resize-none rounded-xl bg-sunk outline-none focus:ring-2 focus:ring-line-strong ${docked ? 'px-3 py-2.5 text-[14px]' : 'px-4 py-3'}`}
        />
        {busy ? (
          <Button type="button" variant="secondary" onClick={stop} aria-label="Stop" className={docked ? 'w-10 px-0' : ''}>
            <Stop size={16} /> {!docked && <span className="hidden sm:inline">Stop</span>}
          </Button>
        ) : (
          <>
            <Button type="submit" disabled={!draft.trim() || !llm} aria-label="Send" aria-describedby={!llm ? ids.offline : !draft.trim() ? ids.send : undefined} className={docked ? 'w-10 px-0' : ''}>
              <PaperPlaneRight size={16} /> {!docked && <span className="hidden sm:inline">Send</span>}
            </Button>
            <span id={ids.send} className="sr-only">
              Write a message first.
            </span>
          </>
        )}
      </form>
    </>
  );

  if (docked) {
    return (
      <aside aria-label="Coach chat" className="flex h-full flex-col">
        <header className="flex h-[52px] shrink-0 items-center justify-between gap-2 border-b border-line px-4">
          <span className="inline-flex items-center gap-2 text-[13.5px] font-semibold">
            <ChatsCircle size={16} className="text-amber" /> Coach
            <i className={`size-1.5 rounded-full ${llm ? 'bg-emerald shadow-[0_0_8px_var(--emerald)]' : 'bg-ink-3'}`} aria-label={llm ? 'Connected' : 'Offline'} />
          </span>
          {newChat}
        </header>
        {offline}
        {feed}
        {form}
      </aside>
    );
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[30px] leading-tight font-semibold tracking-[-0.03em]">Coach</h1>
          <p className="mt-2 text-ink-2">Talk with Seyyahname in English. It knows your sub-bands, your streak, the words due for review and your Polish patterns.</p>
        </div>
        {newChat}
      </header>
      {offline}
      <Panel className="flex min-h-[460px] flex-col">
        {feed}
        {form}
      </Panel>
    </div>
  );
}
