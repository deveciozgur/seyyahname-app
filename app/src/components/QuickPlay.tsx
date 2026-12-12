'use client';

import { QUICK_ITEMS } from '@/data/quick-play';
import { QUICK_ROUND, type QuickPick } from '@/lib/core/grading';
import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Coffee, ArrowRight, ArrowCounterClockwise, GameController, Airplane, Cpu, Palette, House, type Icon } from '@phosphor-icons/react';
import type { Profile } from '@/lib/core/types';
import { api } from '@/api';
import { Button, Panel } from './ui';
import { WinsBurst } from './momentum';


// mode_reason is stored in profile.json, e.g. "2 tough rounds in a row"; shown as part of a sentence.
const reasonText = (r: string) => (/tough rounds/.test(r) ? `you had ${parseInt(r, 10) || 2} tough rounds in a row` : /shorter/.test(r) ? 'your answers were getting shorter' : r);

const ease = [0.16, 1, 0.3, 1] as const;
export const THEME_ICONS: Record<string, Icon> = { Gaming: GameController, Travel: Airplane, Tech: Cpu, Culture: Palette, 'Daily life': House };


function shuffle<T>(list: T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function makeRound(interests: string[]) {
  const preferred = shuffle(QUICK_ITEMS.filter((it) => interests.includes(it.theme)));
  const rest = shuffle(QUICK_ITEMS.filter((it) => !interests.includes(it.theme)));
  return [...preferred, ...rest].slice(0, QUICK_ROUND).map((it) => {
    const order = shuffle(it.options.map((_o, i) => i));
    return { ...it, options: order.map((i) => it.options[i]), answer: order.indexOf(it.answer) };
  });
}

/** Low-Effort Mode: five tap-only completions. Rewards effort; never touches levels. */
export default function QuickPlay({ profile, reason, onSaved, onExit }: { profile: Profile; reason?: string | null; onSaved: (r: { profile: Profile }) => void; onExit: () => void }) {
  const interests = profile.interests ?? [];
  const [seed, setSeed] = useState(0);
  const round = useMemo(() => makeRound(interests), [seed]); // eslint-disable-line react-hooks/exhaustive-deps
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [correct, setCorrect] = useState(0);
  const [result, setResult] = useState<Awaited<ReturnType<typeof api.quickPlay>> | null>(null);
  const [saveError, setSaveError] = useState('');
  const done = i >= round.length;
  // The pause after a pick must not fire after the panel is gone (mode switched off mid-round).
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  // What was tapped, per item: the server checks the picks against the item list and counts them itself.
  const picks = useRef<QuickPick[]>([]);

  async function save() {
    setSaveError('');
    try {
      const r = await api.quickPlay(picks.current);
      if (!mounted.current) return;
      setResult(r);
      onSaved?.(r);
    } catch (err) {
      if (mounted.current) setSaveError(`${err.message || 'The round could not be saved.'} Your answers are still here; try saving again.`);
    }
  }

  function pick(idx: number) {
    if (picked !== null) return;
    setPicked(idx);
    const ok = idx === round[i].answer;
    picks.current[i] = { text: round[i].text, picked: round[i].options[idx] };
    setCorrect((n) => n + (ok ? 1 : 0));
    timer.current = setTimeout(() => {
      timer.current = null;
      setPicked(null);
      setI((n) => n + 1);
      if (i + 1 >= round.length) save();
    }, ok ? 650 : 1300);
  }

  function again() {
    setSeed((s) => s + 1);
    picks.current = [];
    setI(0);
    setCorrect(0);
    setResult(null);
    setSaveError('');
  }

  return (
    <Panel as="section" aria-label="Low-effort mode quick round" className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-3 border-b border-line bg-indigo-soft px-6 py-4">
        <Coffee size={20} className="text-indigo" />
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold">Low-effort mode</h2>
          <p className="text-[13px] text-ink-2">{reason ? `Switched on because ${reasonText(reason)}. ` : ''}Light, tap-only rounds. Every round still counts toward your streak and XP.</p>
        </div>
        <Button variant="secondary" size="sm" onClick={onExit}>
          Back to full practice <ArrowRight size={14} />
        </Button>
      </div>

      <div className="px-6 py-7">
        {!done ? (
          <AnimatePresence mode="wait">
            <motion.div key={i} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.3, ease }} className="space-y-6">
              <div className="flex items-center gap-2 text-[13px] text-ink-3">
                {(() => {
                  const Icon = THEME_ICONS[round[i].theme];
                  return <Icon size={15} />;
                })()}
                {round[i].theme}
                <span className="ml-auto font-mono">
                  {i + 1} / {round.length}
                </span>
              </div>
              <p className="text-[26px] leading-snug font-medium tracking-[-0.02em]">
                {round[i].text.split('___').map((part, k, arr) => (
                  <span key={k}>
                    {part}
                    {k < arr.length - 1 && (
                      <span className={`mx-1 inline-block min-w-16 border-b-2 text-center ${picked === null ? 'border-line-strong' : 'border-emerald text-emerald'}`}>
                        {picked === null ? ' ' : round[i].options[round[i].answer]}
                      </span>
                    )}
                  </span>
                ))}
              </p>
              <div className="flex flex-wrap gap-2">
                {round[i].options.map((o, idx) => {
                  const state = picked === null ? '' : idx === round[i].answer ? 'border-emerald bg-emerald-soft text-emerald' : idx === picked ? 'border-amber bg-amber-soft text-amber' : 'opacity-50';
                  return (
                    <button
                      key={o}
                      onClick={() => pick(idx)}
                      disabled={picked !== null}
                      className={`h-12 rounded-full border border-line-strong bg-sunk/50 px-6 text-lg transition-colors hover:border-ink-3 ${state}`}
                    >
                      {o}
                    </button>
                  );
                })}
              </div>
              {picked !== null && picked !== round[i].answer && <p className="text-sm text-ink-2">So close! It&rsquo;s &ldquo;{round[i].options[round[i].answer]}&rdquo;. You&rsquo;ll see this one again.</p>}
            </motion.div>
          </AnimatePresence>
        ) : (
          <div className="space-y-5">
            <p className="text-2xl font-semibold tracking-[-0.02em]">
              {correct} / {round.length}. {correct >= 4 ? 'You’re on a roll.' : correct >= 2 ? 'Nice and easy. That still counts.' : 'You showed up, and that’s what builds the habit.'}
            </p>
            {result && <WinsBurst motivation={result.motivation} />}
            {saveError && (
              <p className="text-[13px] text-brick" role="alert">
                {saveError}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {saveError && (
                <Button variant="secondary" onClick={() => save()}>
                  Save this round
                </Button>
              )}
              <Button onClick={again}>
                <ArrowCounterClockwise size={16} /> One more round
              </Button>
              <Button variant="secondary" onClick={onExit}>
                Back to full practice
              </Button>
            </div>
          </div>
        )}
      </div>
    </Panel>
  );
}
