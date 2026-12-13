'use client';

import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Microphone, Stop, MagicWand, ArrowCounterClockwise, ArrowRight, WarningCircle, Play, Pause, Lightbulb } from '@phosphor-icons/react';
import { api } from '@/api';
import { useActivity, type ModuleProps } from '@/lib/useActivity';
import FeedbackCard from './FeedbackCard';
import Waveform from './Waveform';
import { Button, Panel, SaveReceipt, TaskPicker, TaskTitle, Hint } from './ui';
import type { Feedback, SpeakingTask } from '@/lib/core/types';

const Recognition = typeof window !== 'undefined' ? ((window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition) : null;
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
// A recording that stays this quiet for this long gets the "no sound" notice: a muted or wrong microphone
// gives a running timer, an empty transcript and no error from the browser.
const QUIET_AFTER_MS = 6000;
const QUIET_PEAK = 6; // of 128, about 5% of full scale: above a noise floor, well below speech

function useRecorder({ lang }: { lang: string }) {
  const [recording, setRecording] = useState(false);
  const [finalText, setFinalText] = useState('');
  const [interim, setInterim] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const [error, setError] = useState<string | null>(null);
  // No sound has reached the microphone since this recording started; micLabel is the device the browser gave us.
  const [quiet, setQuiet] = useState(false);
  const [micLabel, setMicLabel] = useState('');
  const heard = useRef(false);
  const rec = useRef<any>(null);
  const media = useRef<MediaRecorder | null>(null);
  const audioCtx = useRef<AudioContext | null>(null);
  const active = useRef(false);
  const startedAt = useRef(0);
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const mounted = useRef(true);
  // The latest recording URL, revoked when it is replaced and on unmount (blob URLs hold the audio in memory).
  const urlRef = useRef<string | null>(null);
  const setRecordingUrl = (url: string | null) => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = url;
    setAudioUrl(url);
  };

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      stop();
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function start() {
    if (active.current) return;
    setError(null);
    setInterim('');
    setRecordingUrl(null);
    setQuiet(false);
    heard.current = false;
    active.current = true;
    let level: AnalyserNode | null = null;
    const hear = () => {
      heard.current = true;
      setQuiet(false);
    };

    // Microphone: feeds the waveform and the self-review recording.
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      // Stop was pressed, or the page left, while the permission prompt was open: release the mic at once.
      if (!active.current || !mounted.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const ctx = new AudioContext();
      const node = ctx.createAnalyser();
      node.fftSize = 1024;
      ctx.createMediaStreamSource(stream).connect(node);
      audioCtx.current = ctx;
      setAnalyser(node);
      level = node;
      setMicLabel(stream.getAudioTracks()[0]?.label ?? '');

      const mr = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      mr.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (mounted.current) setRecordingUrl(URL.createObjectURL(new Blob(chunks, { type: mr.mimeType })));
      };
      mr.start();
      media.current = mr;
    } catch (e) {
      setError(e.name === 'NotAllowedError' ? 'Microphone access is blocked. Allow it from the address bar, or type what you said.' : `Microphone unavailable: ${e.message}`);
      if (!Recognition) {
        active.current = false;
        return;
      }
    }

    if (!active.current) return;
    if (Recognition) {
      const r = new Recognition();
      let fatal = false;
      r.lang = lang;
      r.continuous = true;
      r.interimResults = true;
      // The Web Speech API has no types in lib.dom.
      r.onresult = (e: any) => {
        let interimText = '';
        let add = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          if (e.results[i].isFinal) add += e.results[i][0].transcript.trim() + ' ';
          else interimText += e.results[i][0].transcript;
        }
        if (add) setFinalText((t) => (t + ' ' + add).replace(/\s+/g, ' ').trimStart());
        setInterim(interimText);
        if (!heard.current) hear();
      };
      // Without a microphone stream of our own, the recognizer's own "sound" event is the only signal.
      r.onsoundstart = () => {
        if (!heard.current) hear();
      };
      r.onerror = (e: { error: string }) => {
        if (e.error === 'no-speech' || e.error === 'aborted') return;
        // Anything else (permission, network, no microphone) would fail again on restart: stop listening.
        fatal = true;
        setError(e.error === 'not-allowed' ? 'Speech recognition permission was denied.' : e.error === 'network' ? 'Live transcription in Chrome needs an internet connection.' : `Speech recognition error: ${e.error}`);
      };
      // Chrome ends recognition after a silence; keep listening until Stop.
      r.onend = () => {
        if (!active.current || fatal) return;
        try {
          r.start();
        } catch {
          /* already started again */
        }
      };
      r.start();
      rec.current = r;
    }

    startedAt.current = Date.now() - elapsed * 1000;
    const began = Date.now();
    const samples = level ? new Uint8Array(level.fftSize) : null;
    timer.current = setInterval(() => {
      setElapsed((Date.now() - startedAt.current) / 1000);
      if (heard.current) return;
      if (level && samples) {
        level.getByteTimeDomainData(samples);
        if (samples.some((v) => Math.abs(v - 128) > QUIET_PEAK)) return hear();
      }
      if (Date.now() - began >= QUIET_AFTER_MS) setQuiet(true);
    }, 250);
    setRecording(true);
  }

  function stop() {
    active.current = false;
    clearInterval(timer.current);
    rec.current?.stop();
    rec.current = null;
    if (media.current?.state === 'recording') media.current.stop();
    media.current = null;
    audioCtx.current?.close();
    audioCtx.current = null;
    setAnalyser(null);
    setInterim('');
    setRecording(false);
  }

  function reset() {
    stop();
    setFinalText('');
    setElapsed(0);
    setRecordingUrl(null);
    setQuiet(false);
  }

  return { recording, finalText, setFinalText, interim, elapsed, audioUrl, analyser, error, quiet, micLabel, start, stop, reset };
}

function Playback({ url }: { url: string }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  return (
    <div className="flex items-center gap-3">
      <audio ref={audio} src={url} onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)} onEnded={() => setPlaying(false)} onPause={() => setPlaying(false)} onPlay={() => setPlaying(true)} />
      <button
        onClick={() => (playing ? audio.current!.pause() : audio.current!.play())}
        className="grid size-9 place-items-center rounded-full border border-line-strong text-ink transition-colors hover:border-ink"
        aria-label={playing ? 'Pause your recording' : 'Play your recording'}
      >
        {playing ? <Pause size={14} weight="fill" /> : <Play size={14} weight="fill" />}
      </button>
      <span className="text-sm text-ink-2">Your recording</span>
      <span className="font-mono text-xs text-ink-3">{fmt(time)}</span>
    </div>
  );
}

export default function SpeakingModule({ level, tasks, onActivitySaved, passedIds = [], shield = false }: ModuleProps<SpeakingTask>) {
  const [index, setIndex] = useState(0);
  const task = tasks[index];
  const [lang, setLang] = useState('en-GB');
  const r = useRecorder({ lang });
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [submitted, setSubmitted] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const activity = useActivity(onActivitySaved);

  const transcript = r.finalText.trim();
  const analyzeBlocked = r.recording ? 'Stop the recording first.' : loading ? 'Analyzing your answer…' : !transcript ? 'Record or type your answer first.' : '';
  // The frustration shield halves the target time.
  const targetSec = shield ? Math.ceil(task.targetSec / 2) : task.targetSec;
  const progress = Math.min(1, r.elapsed / targetSec);

  async function analyze() {
    r.stop();
    setLoading(true);
    setError(null);
    setSubmitted(transcript);
    activity.reset();
    try {
      const durationSec = Math.round(r.elapsed) || null;
      // The server finds the task, writes the feedback and saves the activity with that feedback's score.
      const { feedback: fb, ...saved } = await api.submitTask({ skill: 'speaking', taskId: task.id, text: transcript, durationSec });
      setFeedback(fb);
      activity.done(saved);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  function go(i: number) {
    r.reset();
    setIndex(i);
    setFeedback(null);
    activity.reset();
  }

  return (
    <div className="grid [&>*]:min-w-0 gap-8 @4xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] @4xl:gap-10">
      <div className="space-y-6">
        <div className="space-y-4">
          <TaskTitle level={level} title={task.title} theme={task.theme} hook={task.hook} fn={task.fn} skill="speaking" canDoId={task.targetCanDo}>
            <TaskPicker tasks={tasks} index={index} onChange={go} passedIds={passedIds} />
          </TaskTitle>
          <p className="max-w-[60ch] text-[17px] leading-relaxed text-ink">{task.prompt}</p>
          {task.hint && <Hint>{task.hint}</Hint>}
          {(task.hints?.length ?? 0) > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <Lightbulb size={16} className="text-amber" aria-hidden />
              {(task.hints ?? []).map((h) => (
                <span key={h} className="rounded-full border border-line bg-sunk px-2.5 py-1 text-[13.5px] text-ink-2">
                  {h}
                </span>
              ))}
            </div>
          )}
        </div>

        <Panel className="overflow-hidden">
          {/* The waveform strip is the record control. */}
          <div className="relative">
            <button
              onClick={r.recording ? r.stop : r.start}
              className="group relative block h-36 w-full text-left focus-visible:outline-offset-[-4px]"
              aria-label={r.recording ? 'Stop recording' : r.elapsed ? 'Resume recording' : 'Start speaking'}
            >
              <div className="absolute inset-x-6 inset-y-6">
                <Waveform analyser={r.analyser} active={r.recording} />
              </div>
              {!r.recording && (
                <span className="absolute inset-0 grid place-items-center">
                  <span className="inline-flex items-center gap-2.5 rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-paper shadow-paper transition-transform duration-200 group-hover:scale-[1.03] group-active:scale-[0.98]">
                    <Microphone size={16} weight="fill" />
                    {r.elapsed ? 'Keep speaking' : 'Tap to start speaking'}
                  </span>
                </span>
              )}
            </button>
            {r.recording && (
              <button onClick={r.stop} className="absolute top-4 right-4 grid size-9 place-items-center rounded-full bg-brick text-paper transition-transform active:scale-95" aria-label="Stop recording">
                <Stop size={14} weight="fill" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-3 border-t border-line px-5 py-2.5">
            <span className="font-mono text-xs text-ink-2 tabular-nums">
              {fmt(r.elapsed)} <span className="text-ink-3">/ {fmt(targetSec)}</span>
            </span>
            <div className="h-px flex-1 bg-line">
              <motion.div className={`h-px origin-left ${progress >= 1 ? 'bg-emerald' : 'bg-ink'}`} animate={{ scaleX: progress }} transition={{ duration: 0.3 }} />
            </div>
            {r.recording && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-brick" role="status">
                <span className="size-1.5 animate-pulse rounded-full bg-brick" aria-hidden /> Listening
              </span>
            )}
            <select value={lang} onChange={(e) => setLang(e.target.value)} disabled={r.recording} aria-describedby={r.recording ? 'speaking-busy-note' : undefined} className="h-7 rounded-full border border-line bg-transparent px-2 text-xs text-ink-2" aria-label="Transcription accent">
              <option value="en-GB">British</option>
              <option value="en-US">American</option>
            </select>
          </div>

          <div className="border-t border-line px-5 pt-4 pb-5">
            <div className="mb-2 flex items-baseline justify-between">
              <label htmlFor="transcript" className="text-sm font-semibold">
                Live transcript
              </label>
              <span className="text-xs text-ink-3">{r.recording ? 'Updates as you speak' : 'Keep the slips in; they help the analysis.'}</span>
            </div>
            {r.recording ? (
              // Not a live region: interim words change many times a second. The finished transcript is in the
              // text field after Stop, and the "Listening" status above announces the recording.
              <p className="min-h-[136px] text-[17px] leading-8">
                {r.finalText}
                {r.interim && <span className="text-ink-3"> {r.interim}</span>}
                <span className="ml-0.5 inline-block h-5 w-px translate-y-1 animate-pulse bg-ink" aria-hidden />
              </p>
            ) : (
              <textarea
                id="transcript"
                value={r.finalText}
                onChange={(e) => r.setFinalText(e.target.value)}
                rows={4}
                placeholder={Recognition ? 'Your words will appear here as you speak.' : 'Live transcription is not available in this browser. Record yourself, then type what you said in English.'}
                className="block min-h-[136px] w-full resize-y rounded-md bg-transparent text-[17px] leading-8 placeholder:text-ink-3"
              />
            )}
          </div>

          {(r.audioUrl || r.error || r.quiet || !Recognition) && (
            <div className="space-y-2 border-t border-line px-5 py-3.5">
              {r.audioUrl && <Playback url={r.audioUrl} />}
              {!Recognition && (
                <p className="flex items-start gap-2 text-[13px] text-amber">
                  <WarningCircle size={16} className="mt-px shrink-0" /> Live transcription works in Chrome and Edge.
                </p>
              )}
              {r.quiet && !r.error && (
                // One outcome, announced once: the timer runs but nothing was heard.
                <p className="flex items-start gap-2 text-[13px] text-amber" role="status">
                  <WarningCircle size={16} className="mt-px shrink-0" />
                  <span>
                    No sound is coming from your microphone{r.micLabel ? ` (${r.micLabel})` : ''}. Check that it is not muted, choose another microphone in your browser&rsquo;s site settings, or stop and type what you said.
                  </span>
                </p>
              )}
              {r.error && (
                <p className="flex items-start gap-2 text-[13px] text-brick" role="alert">
                  <WarningCircle size={16} className="mt-px shrink-0" /> {r.error}
                </p>
              )}
            </div>
          )}
        </Panel>

        <div className="flex flex-wrap gap-2">
          <Button onClick={analyze} disabled={!transcript || loading || r.recording} aria-describedby={analyzeBlocked ? 'speaking-analyze-note' : undefined}>
            <MagicWand size={16} /> Analyze
          </Button>
          <Button variant="secondary" onClick={() => go(index)} disabled={r.recording} aria-describedby={r.recording ? 'speaking-busy-note' : undefined}>
            <ArrowCounterClockwise size={16} /> Start over
          </Button>
          {/* Why the buttons above are disabled, for screen readers. */}
          <span id="speaking-analyze-note" className="sr-only">
            {analyzeBlocked}
          </span>
          <span id="speaking-busy-note" className="sr-only">
            Stop the recording first.
          </span>
          {tasks.length > 1 && (
            <Button variant="ghost" onClick={() => go((index + 1) % tasks.length)}>
              Next task <ArrowRight size={16} />
            </Button>
          )}
        </div>

        {error && (
          <p className="text-sm text-brick" role="alert">
            {error}
          </p>
        )}
        <SaveReceipt result={activity.result} error={activity.error} onRetry={activity.retry} saving={activity.saving} />
      </div>

      <div className="@4xl:sticky @4xl:top-24 @4xl:self-start">
        <FeedbackCard feedback={feedback} loading={loading} text={submitted} level={level} />
      </div>
    </div>
  );
}
