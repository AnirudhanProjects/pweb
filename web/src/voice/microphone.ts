/** Records one spoken answer, and lets go of the microphone every time, however it ends. */
import { pickRecordingType } from './pick.ts';
import { createQuietDetector, LONGEST_MS, type Hearing } from './quiet.ts';
import { pause } from './wait.ts';

export interface Listening {
  /** Drop everything. */
  signal: AbortSignal;
  /** "I'm done talking": keep what was said. */
  done: AbortSignal;
  /** When the person can start talking. */
  onOpen(): void;
}

export interface Answer {
  sound: Blob;
  spoke: boolean;
}

const LOOK_MS = 50;

function rootMeanSquare(samples: Float32Array): number {
  let sum = 0;
  for (const s of samples) sum += s * s;
  return Math.sqrt(sum / samples.length);
}

/** Loudness of the microphone, without the rumble of fans and footsteps. */
function meterOf(stream: MediaStream) {
  const context = new AudioContext();
  const source = context.createMediaStreamSource(stream);
  const rumble = new BiquadFilterNode(context, { type: 'highpass', frequency: 180 });
  const analyser = new AnalyserNode(context, { fftSize: 2_048 });
  source.connect(rumble).connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  return {
    read() {
      analyser.getFloatTimeDomainData(samples);
      return rootMeanSquare(samples);
    },
    wake: () => void context.resume().catch(() => {}),
    close: () => void context.close().catch(() => {}),
  };
}

export function createMicrophone() {
  let level: () => number = () => 0;

  /** The answer, why there is none, or null when it was stopped. */
  async function record({ signal, done, onOpen }: Listening): Promise<Answer | 'mic_blocked' | 'mic_missing' | null> {
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch (error) {
      const name = error instanceof DOMException ? error.name : '';
      return name === 'NotAllowedError' || name === 'SecurityError' ? 'mic_blocked' : 'mic_missing';
    }
    const release = () => stream.getTracks().forEach((track) => track.stop());
    if (signal.aborted || done.aborted) {
      release();
      return null;
    }
    // The microphone light goes out in the same moment as the tap that stops it.
    signal.addEventListener('abort', release);

    const type = pickRecordingType((t) => MediaRecorder.isTypeSupported(t));
    const recorder = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 48_000 });
    const parts: Blob[] = [];
    recorder.ondataavailable = ({ data }) => {
      if (data.size > 0) parts.push(data);
    };
    const ended = new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
      recorder.onerror = () => resolve();
    });

    const detector = createQuietDetector();
    let meter: ReturnType<typeof meterOf> | null = null;
    try {
      meter = meterOf(stream);
    } catch {
      // Without a meter the answer still ends by button or by time.
    }
    let heardAnything = false;
    let hearing = 'waiting' as Hearing;
    let look: ReturnType<typeof setInterval> | undefined;

    try {
      recorder.start();
      const openedAt = performance.now();
      onOpen();
      if (meter) {
        const { read, wake } = meter;
        level = () => detector.level(read());
        wake();
      }
      await new Promise<void>((resolve) => {
        look = setInterval(() => {
          const now = performance.now() - openedAt;
          const loudness = meter?.read() ?? 0;
          if (loudness > 0) heardAnything = true;
          hearing = detector.add(now, loudness);
          if (hearing === 'finished' || hearing === 'nothing' || now >= LONGEST_MS) resolve();
        }, LOOK_MS);
        signal.addEventListener('abort', () => resolve());
        done.addEventListener('abort', () => resolve());
        // The microphone was unplugged, or the browser took it away.
        void ended.then(resolve);
      });
      if (signal.aborted) return null;
      if (recorder.state !== 'inactive') recorder.stop();
      await Promise.race([ended, pause(1_500, signal)]);
      if (signal.aborted) return null;
      // Someone who pressed "done", or whose loudness could not be measured, gets the benefit of the doubt.
      const spoke = hearing === 'talking' || hearing === 'finished' || done.aborted || !heardAnything;
      return { sound: new Blob(parts, { type: recorder.mimeType || type || 'audio/webm' }), spoke };
    } finally {
      clearInterval(look);
      level = () => 0;
      signal.removeEventListener('abort', release);
      release();
      meter?.close();
    }
  }

  return { record, level: () => level() };
}
