/**
 * Runs the conversation: one thing at a time, and the newest wins. Starting to speak stops listening, starting to
 * listen stops speaking, and anything still on its way for an earlier turn is dropped.
 *
 * No React and no browser in here. The parts that touch either are handed in.
 */
import type { AppStatus, Lang, Line } from '../../../shared/types.ts';
import type { PlanAccess } from './calls.ts';
import type { Answer, Listening } from './microphone.ts';
import type { Playing, Recording } from './sound.ts';
import { readingTime } from './text.ts';
import { pause } from './wait.ts';

export type VoiceState = 'idle' | 'speaking' | 'listening' | 'thinking';
export type VoiceProblem = 'mic_blocked' | 'mic_missing' | 'needs_https' | 'no_speech' | 'not_supported';

export interface VoiceView {
  state: VoiceState;
  /** False when there is no microphone or no way to turn speech into text. */
  canListen: boolean;
  /** Why listening is impossible, or what went wrong last time. */
  problem: VoiceProblem | null;
}

export interface Parts {
  /** What this browser can do. */
  can: { secure: boolean; record: boolean; recognize: boolean };
  /** False only when there is surely no microphone. */
  hasMicrophone(): Promise<boolean>;
  /** Calls back when a microphone is plugged in or taken away. Returns a way to stop. */
  onMicrophones(changed: () => void): () => void;
  unlock(): void;
  prepare(): void;
  fetchLine(plan: PlanAccess, line: Line, signal: AbortSignal): Promise<Recording | null>;
  play(recording: Recording, how: Playing): Promise<boolean>;
  setMuted(muted: boolean): void;
  speakAloud(text: string, lang: Lang, how: Playing): Promise<boolean>;
  record(how: Listening): Promise<Answer | 'mic_blocked' | 'mic_missing' | null>;
  fetchWords(plan: PlanAccess, sound: Blob, signal: AbortSignal): Promise<{ heard: string } | 'browser' | null>;
  recognize(lang: Lang, how: Listening): Promise<{ heard: string } | 'mic_blocked' | 'mic_missing' | 'not_supported' | null>;
}

interface Turn {
  cancel: AbortController;
  done: AbortController;
  /** Lines being fetched for this turn. */
  coming: Map<string, Promise<Recording | null>>;
}

/** The breath between two lines. */
const BREATH_MS = 320;
/** Lines kept on this device, so "say it again" is instant. */
const KEPT_LINES = 40;

export type Talker = ReturnType<typeof createTalker>;

export function createTalker(parts: Parts) {
  let plan: (PlanAccess & { lang: Lang }) | null = null;
  let service: AppStatus['voice'] | null = null;
  /** The server said it cannot turn sound into words, so the browser does it from then on. */
  let serverIsDeaf = false;
  let browserHears = parts.can.recognize;
  let microphone = true;
  let muted = false;
  let turn: Turn | null = null;
  /** Stops only the browser's voice, when the person mutes partway through a line. */
  let aloud: AbortController | null = null;
  const kept = new Map<string, Recording>();

  let state: VoiceState = 'idle';
  let lastProblem: VoiceProblem | null = null;
  let view: VoiceView = present();
  const listeners = new Set<() => void>();

  /** Our own recording copes better with a loud room, but it is no use without a server that understands it. */
  function byRecording(): boolean {
    return parts.can.record && service !== 'browser' && !serverIsDeaf;
  }

  function present(): VoiceView {
    let missing: VoiceProblem | null = null;
    if (!parts.can.secure) missing = 'needs_https';
    else if (!byRecording() && !browserHears) missing = 'not_supported';
    else if (!microphone) missing = 'mic_missing';
    return { state, canListen: missing === null, problem: missing ?? lastProblem };
  }

  function show(change: { state?: VoiceState; problem?: VoiceProblem | null }) {
    if (change.state !== undefined) state = change.state;
    if (change.problem !== undefined) lastProblem = change.problem;
    const next = present();
    if (next.state === view.state && next.canListen === view.canListen && next.problem === view.problem) return;
    view = next;
    for (const listener of listeners) listener();
  }

  /** Ends whatever is going on and starts something new. */
  function begin(): Turn {
    turn?.cancel.abort();
    turn = { cancel: new AbortController(), done: new AbortController(), coming: new Map() };
    return turn;
  }

  /** Back to rest, unless something newer has already taken over. */
  function rest(mine: Turn, problem?: VoiceProblem) {
    if (turn !== mine) return;
    turn = null;
    show({ state: 'idle', problem });
  }

  function stop() {
    turn?.cancel.abort();
    turn = null;
    show({ state: 'idle' });
  }

  function recordingOf(line: Line, mine: Turn): Promise<Recording | null> {
    if (!plan || service === 'browser' || muted) return Promise.resolve(null);
    // After a change of language the same id can hold different words.
    const key = `${plan.lang}\n${line.id}\n${line.text}`;
    const have = kept.get(key);
    if (have) return Promise.resolve(have);
    let coming = mine.coming.get(key);
    if (!coming) {
      coming = parts.fetchLine(plan, line, mine.cancel.signal).then((recording) => {
        if (recording) {
          kept.set(key, recording);
          if (kept.size > KEPT_LINES) kept.delete(kept.keys().next().value!);
        }
        return recording;
      });
      mine.coming.set(key, coming);
    }
    return coming;
  }

  /** The recording, then the browser's voice, then silence with the words left up long enough to read. */
  async function sayOne(line: Line, lang: Lang, mine: Turn, starts: () => void) {
    const { signal } = mine.cancel;
    let startedAt: number | null = null;
    const onStart = () => {
      if (startedAt !== null || signal.aborted) return;
      startedAt = performance.now();
      starts();
    };

    const recording = await recordingOf(line, mine);
    if (signal.aborted) return;
    if (recording && !muted && (await parts.play(recording, { signal, onStart }))) return;
    if (signal.aborted) return;

    if (!muted) {
      const voice = new AbortController();
      const silence = () => voice.abort();
      signal.addEventListener('abort', silence);
      aloud = voice;
      const said = await parts.speakAloud(line.text, lang, { signal: voice.signal, onStart });
      signal.removeEventListener('abort', silence);
      if (aloud === voice) aloud = null;
      if (said || signal.aborted) return;
    }
    onStart();
    await pause(readingTime(line.text) - (performance.now() - (startedAt ?? performance.now())), signal);
  }

  async function say(lines: Line[], onLine?: (line: Line, index: number) => void): Promise<'done' | 'stopped'> {
    const mine = begin();
    if (!plan) {
      rest(mine);
      return 'stopped';
    }
    const { lang } = plan;
    const { signal } = mine.cancel;
    show({ state: lines.length > 0 ? 'thinking' : 'idle' });

    for (const [index, line] of lines.entries()) {
      const next = lines[index + 1];
      await sayOne(line, lang, mine, () => {
        show({ state: 'speaking' });
        onLine?.(line, index);
        if (next) void recordingOf(next, mine);
      });
      if (next && !signal.aborted) await pause(BREATH_MS, signal);
      if (signal.aborted) return 'stopped';
    }
    rest(mine);
    return 'done';
  }

  async function listen(): Promise<string | null> {
    const mine = begin();
    show({ state: 'idle', problem: null });
    if (!plan || !view.canListen) {
      rest(mine);
      return null;
    }
    const access = plan;
    const { signal } = mine.cancel;
    const how: Listening = { signal, done: mine.done.signal, onOpen: () => show({ state: 'listening' }) };

    let words: { heard: string } | 'browser' | null;
    if (byRecording()) {
      const answer = await parts.record(how);
      if (signal.aborted) return null;
      if (answer === null || typeof answer === 'string') return fail(mine, answer ?? undefined);
      if (!answer.spoke) return fail(mine, 'no_speech');
      show({ state: 'thinking' });
      words = await parts.fetchWords(access, answer.sound, signal);
      if (signal.aborted) return null;
      if (words === 'browser') {
        serverIsDeaf = true;
        return fail(mine, browserHears ? 'no_speech' : 'not_supported');
      }
    } else {
      // Nothing may be awaited before this: Safari only starts listening inside the tap itself.
      const result = await parts.recognize(access.lang, how);
      if (signal.aborted) return null;
      if (typeof result === 'string') {
        if (result === 'not_supported') browserHears = false;
        return fail(mine, result);
      }
      words = result;
    }
    const heard = words?.heard.trim();
    if (!heard) return fail(mine, 'no_speech');
    rest(mine);
    return heard;
  }

  function fail(mine: Turn, problem?: VoiceProblem): null {
    // It may be gone, or only busy with a phone call and worth another try.
    if (problem === 'mic_missing') void lookForMicrophone();
    rest(mine, problem);
    return null;
  }

  async function lookForMicrophone() {
    microphone = await parts.hasMicrophone();
    show({});
  }

  return {
    say,
    listen,
    stop,
    finishListening: () => turn?.done.abort(),
    unlock: () => parts.unlock(),

    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    view: () => view,

    setMuted(next: boolean) {
      muted = next;
      parts.setMuted(next);
      if (next) aloud?.abort();
    },
    /** Who turns text into speech and back. Null while that is still being asked. */
    setService(next: AppStatus['voice'] | null) {
      service = next;
      show({});
    },
    /** Starts serving a plan. The returned function stops everything and forgets it. */
    attach(next: PlanAccess & { lang: Lang }) {
      plan = next;
      parts.prepare();
      const ignore = parts.onMicrophones(() => void lookForMicrophone());
      void lookForMicrophone();
      return () => {
        stop();
        ignore();
        kept.clear();
        plan = null;
      };
    },
  };
}
