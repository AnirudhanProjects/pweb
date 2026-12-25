/**
 * The browser's own voice, for when there is no recording. Every trap here is a known one: the list of voices
 * arrives late, Chrome stops mid-sentence after 15 seconds or forgets to say it has finished, and a voice that
 * needs the internet may never start.
 */
import type { Lang } from '../../../shared/types.ts';
import { spoken } from '../../../server/voice/spoken.ts';
import { pickVoice, voiceLang } from './pick.ts';
import type { Playing } from './sound.ts';
import { breaths, readingTime } from './text.ts';
import { pause } from './wait.ts';

const RATE = 0.9;
const NO_START_MS = 4_000;

/** Chrome drops an utterance that nothing refers to, and then its "end" never comes. */
let held: SpeechSynthesisUtterance | null = null;

function voicesReady(): Promise<SpeechSynthesisVoice[]> {
  const known = speechSynthesis.getVoices();
  if (known.length > 0) return Promise.resolve(known);
  return new Promise((resolve) => {
    const ready = () => {
      clearTimeout(timer);
      speechSynthesis.removeEventListener?.('voiceschanged', ready);
      resolve(speechSynthesis.getVoices());
    };
    // Some phones never report any voices and still speak.
    const timer = setTimeout(ready, 1_500);
    speechSynthesis.addEventListener?.('voiceschanged', ready);
  });
}

export function createAloud() {
  let speaking = false;
  let lastWordAt = 0;
  let marksWords = false;
  /** Once a voice that needs the internet has failed, only voices on this device are used. */
  let localOnly = false;
  let unlocked = false;

  /** True when the piece was said to its end. */
  function say(piece: string, voice: SpeechSynthesisVoice | null, lang: Lang, { signal, onStart }: Playing): Promise<boolean> {
    return new Promise((resolve) => {
      const utterance = new SpeechSynthesisUtterance(piece);
      if (voice) utterance.voice = voice;
      utterance.lang = voice ? voiceLang(voice) : lang === 'en' ? 'en-US' : 'es-US';
      utterance.rate = RATE;
      held = utterance;

      const askedAt = performance.now();
      const expectedMs = readingTime(piece);
      let startedAt: number | null = null;
      let idleChecks = 0;
      let over = false;

      const finish = (said: boolean) => {
        if (over) return;
        over = true;
        clearInterval(watch);
        signal.removeEventListener('abort', cancel);
        if (held === utterance) held = null;
        speaking = false;
        resolve(said);
      };
      const cancel = () => {
        finish(false);
        speechSynthesis.cancel();
      };
      const started = () => {
        if (over || startedAt !== null) return;
        startedAt = performance.now();
        unlocked = true;
        speaking = true;
        marksWords = false;
        onStart();
      };
      const watch = setInterval(() => {
        const waited = performance.now() - (startedAt ?? askedAt);
        if (startedAt === null) {
          if (waited > NO_START_MS) cancel();
          return;
        }
        idleChecks = speechSynthesis.speaking || speechSynthesis.pending ? 0 : idleChecks + 1;
        // The end was never announced: either nothing is being said any more, or it should long be over.
        if (idleChecks >= 2) finish(true);
        else if (waited > expectedMs * 2.5 + 5_000) {
          finish(true);
          speechSynthesis.cancel();
        }
      }, 300);

      signal.addEventListener('abort', cancel);
      utterance.onstart = started;
      utterance.onboundary = () => {
        started();
        marksWords = true;
        lastWordAt = performance.now();
      };
      // An end without a start means the browser swallowed it.
      utterance.onend = () => finish(startedAt !== null);
      utterance.onerror = () => finish(false);
      speechSynthesis.resume();
      speechSynthesis.speak(utterance);
    });
  }

  return {
    /** Browsers only begin loading their voices when asked. */
    warm() {
      if ('speechSynthesis' in window) speechSynthesis.getVoices();
    },

    unlock() {
      if (!('speechSynthesis' in window) || unlocked || speechSynthesis.speaking || speechSynthesis.pending) return;
      const nothing = new SpeechSynthesisUtterance(' ');
      nothing.volume = 0;
      nothing.onstart = () => (unlocked = true);
      speechSynthesis.speak(nothing);
    },

    /** True when the whole line was said. False when this browser cannot say it. */
    async speak(text: string, lang: Lang, { signal, onStart }: Playing): Promise<boolean> {
      if (!('speechSynthesis' in window)) return false;
      const voices = await voicesReady();
      let voice = pickVoice(voices, lang, localOnly);
      // An English voice reading Spanish helps nobody. The words stay on the screen instead.
      if (!voice && voices.length > 0) return false;
      if (speechSynthesis.speaking || speechSynthesis.pending) {
        speechSynthesis.cancel();
        // Chrome can lose words spoken in the same moment as a cancel.
        await pause(80, signal);
      }

      for (const piece of breaths(spoken(text, lang))) {
        if (signal.aborted) return false;
        let said = await say(piece, voice, lang, { signal, onStart });
        if (!said && !signal.aborted && voice && !voice.localService) {
          localOnly = true;
          voice = pickVoice(voices, lang, true);
          said = voice !== null && (await say(piece, voice, lang, { signal, onStart }));
        }
        if (!said) return false;
      }
      return true;
    },

    /** Browsers do not share the sound of their own voice, so the drawing moves with each word instead. */
    level(): number {
      if (!speaking) return 0;
      const now = performance.now();
      if (marksWords) return 0.2 + 0.7 * Math.exp((lastWordAt - now) / 180);
      return 0.45 + 0.25 * Math.sin(now / 95) * Math.sin(now / 260);
    },
  };
}
