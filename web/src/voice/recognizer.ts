/** The browser's own speech recognition, for when the server cannot turn sound into words. */
import type { Lang } from '../../../shared/types.ts';
import type { Listening } from './microphone.ts';
import { LONGEST_MS } from './quiet.ts';
import { joinHeard } from './text.ts';

/** Not in TypeScript's own types, because browsers never agreed on it. */
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onspeechstart: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionMaker = new () => Recognition;

function maker(): RecognitionMaker | null {
  const w = window as unknown as { SpeechRecognition?: RecognitionMaker; webkitSpeechRecognition?: RecognitionMaker };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export const canRecognize = () => maker() !== null;

/** Words show up a little after they are said, so this is slightly longer than the quiet we wait for ourselves. */
const QUIET_MS = 1_900;
/** Some browsers never confirm a stop. */
const LAST_WORDS_MS = 1_500;
/** Some have the feature but no service behind it, and end every session as soon as it starts. */
const INSTANT_MS = 400;

export function createRecognizer() {
  let hearing = false;
  let lastWordAt = 0;

  /** The words ("" when there were none), why it cannot listen, or null when it was stopped. */
  function recognize(lang: Lang, { signal, done, onOpen }: Listening): Promise<{ heard: string } | 'mic_blocked' | 'mic_missing' | 'not_supported' | null> {
    const Maker = maker();
    if (!Maker) return Promise.resolve('not_supported');
    return new Promise((resolve) => {
      /** Words from sessions the browser ended early, for example at a pause to think. */
      let before = '';
      let current = '';
      let session: Recognition | null = null;
      let instantEndings = 0;
      let stopping = false;
      let over = false;
      let quiet: ReturnType<typeof setTimeout> | undefined;
      let last: ReturnType<typeof setTimeout> | undefined;
      const openedAt = performance.now();
      const words = () => joinHeard([before, current]);

      const finish = (result: { heard: string } | 'mic_blocked' | 'mic_missing' | 'not_supported' | null) => {
        if (over) return;
        over = true;
        hearing = false;
        clearTimeout(quiet);
        clearTimeout(last);
        clearTimeout(limit);
        signal.removeEventListener('abort', cancel);
        done.removeEventListener('abort', wrapUp);
        session?.abort();
        resolve(result);
      };
      const cancel = () => finish(null);
      /** Asks for the last words, then takes what there is. */
      const wrapUp = () => {
        if (stopping || over) return;
        stopping = true;
        session?.stop();
        last = setTimeout(() => finish({ heard: words() }), LAST_WORDS_MS);
      };
      const limit = setTimeout(wrapUp, LONGEST_MS);

      const begin = () => {
        const mine = new Maker();
        session = mine;
        const begunAt = performance.now();
        let refusal: 'mic_blocked' | 'mic_missing' | 'not_supported' | null = null;
        mine.lang = lang === 'en' ? 'en-US' : 'fr-CA';
        mine.continuous = true;
        mine.interimResults = true;
        mine.onstart = () => {
          if (over || hearing) return;
          hearing = true;
          onOpen();
        };
        mine.onspeechstart = () => (lastWordAt = performance.now());
        mine.onresult = ({ results }) => {
          current = joinHeard(Array.from(results, (r) => r[0]?.transcript ?? ''));
          lastWordAt = performance.now();
          clearTimeout(quiet);
          if (words()) quiet = setTimeout(wrapUp, QUIET_MS);
        };
        mine.onerror = ({ error }) => {
          if (error === 'not-allowed') refusal = 'mic_blocked';
          else if (error === 'audio-capture') refusal = 'mic_missing';
          // "no-speech" and "aborted" are ordinary endings. The rest mean this browser has nothing to listen with.
          else if (error !== 'no-speech' && error !== 'aborted') refusal = 'not_supported';
        };
        mine.onend = () => {
          if (over || session !== mine) return;
          before = words();
          current = '';
          instantEndings = performance.now() - begunAt < INSTANT_MS ? instantEndings + 1 : 0;
          if (instantEndings === 3) refusal ??= 'not_supported';
          if (refusal && !before) finish(refusal);
          else if (stopping || refusal || performance.now() - openedAt > LONGEST_MS - 1_000) finish({ heard: before });
          // It ended by itself while the person was still thinking.
          else begin();
        };
        try {
          mine.start();
        } catch {
          finish(before ? { heard: before } : 'not_supported');
        }
      };

      signal.addEventListener('abort', cancel);
      done.addEventListener('abort', wrapUp);
      if (signal.aborted) cancel();
      else begin();
    });
  }

  return {
    recognize,
    /** Loudness is not shared by the browser either, so the drawing moves when words arrive. */
    level: () => (hearing ? 0.12 + 0.75 * Math.exp((lastWordAt - performance.now()) / 260) : 0),
  };
}
