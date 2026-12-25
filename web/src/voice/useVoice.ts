/** The voice of the talk screen: it explains the papers, then listens while the person says them back. */
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { Lang, Line } from '../../../shared/types.ts';
import { useStatus } from '../lib/live.ts';
import { createAloud } from './aloud.ts';
import { fetchLine, fetchWords } from './calls.ts';
import { createMicrophone } from './microphone.ts';
import { canRecognize, createRecognizer } from './recognizer.ts';
import { createPlayer, loudnessOf } from './sound.ts';
import { createTalker, type VoiceProblem, type VoiceState } from './talker.ts';

export interface VoiceOptions {
  planId: string;
  ownerToken: string;
  lang: Lang;
  muted: boolean;
}

/** The functions stay the same for as long as the screen is open, so they are safe in effect dependencies. The object is not. */
export interface VoiceControls {
  /** `thinking`: getting the first line ready, or turning speech into words. */
  state: VoiceState;
  /** 0 to 1, current loudness of the voice or the microphone, for drawing. Read it once per frame. */
  level: () => number;
  /** False when there is no microphone or no way to turn speech into text. `problem` says which. */
  canListen: boolean;
  /** `no_speech`: nothing was heard, or it could not be turned into words. Cleared by the next `listen`. */
  problem: VoiceProblem | null;
  /** Says the lines in order. A newer `say`, a `listen`, a `stop` or a change of language ends it with "stopped". */
  say(lines: Line[], onLine?: (line: Line, index: number) => void): Promise<'done' | 'stopped'>;
  /** Resolves with the words, or null if nothing was heard or it was stopped. */
  listen(): Promise<string | null>;
  /** "I'm done talking" */
  finishListening(): void;
  /** Stops speaking or listening straight away. */
  stop(): void;
  /** Call inside a tap, so phones allow sound later. */
  unlock(): void;
}

function createVoice() {
  const player = createPlayer();
  const aloud = createAloud();
  const microphone = createMicrophone();
  const recognizer = createRecognizer();
  const devices = navigator.mediaDevices as MediaDevices | undefined;

  const talker = createTalker({
    can: {
      secure: window.isSecureContext,
      record: devices !== undefined && 'MediaRecorder' in window,
      recognize: canRecognize(),
    },
    async hasMicrophone() {
      const all = await devices?.enumerateDevices().catch(() => []);
      // An empty list means the browser is not telling. Only a list of other things proves there is no microphone.
      return !all?.length || all.some((device) => device.kind === 'audioinput');
    },
    onMicrophones(changed) {
      devices?.addEventListener('devicechange', changed);
      return () => devices?.removeEventListener('devicechange', changed);
    },
    unlock() {
      player.unlock();
      aloud.unlock();
    },
    prepare: aloud.warm,
    async fetchLine(plan, line, signal) {
      const sound = await fetchLine(plan, line, signal);
      return sound && { sound, loudness: await loudnessOf(sound) };
    },
    play: player.play,
    setMuted: player.setMuted,
    speakAloud: aloud.speak,
    record: microphone.record,
    fetchWords,
    recognize: recognizer.recognize,
  });
  // Only one of these ever moves at a time.
  const level = () => Math.max(player.level(), aloud.level(), microphone.level(), recognizer.level());
  return { talker, level };
}

export function useVoice({ planId, ownerToken, lang, muted }: VoiceOptions): VoiceControls {
  const [{ talker, level }] = useState(createVoice);
  const { state, canListen, problem } = useSyncExternalStore(talker.subscribe, talker.view);
  const service = useStatus()?.voice ?? null;

  useEffect(() => talker.setService(service), [talker, service]);
  useEffect(() => talker.setMuted(muted), [talker, muted]);
  useEffect(() => talker.attach({ planId, ownerToken, lang }), [talker, planId, ownerToken, lang]);

  return {
    state,
    level,
    canListen,
    problem,
    say: talker.say,
    listen: talker.listen,
    finishListening: talker.finishListening,
    stop: talker.stop,
    unlock: talker.unlock,
  };
}
