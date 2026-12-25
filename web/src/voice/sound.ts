/**
 * Plays recorded lines through one sound element that lives as long as the page. Phones only let an element
 * make sound later if it was first played inside a tap, so it is unlocked once and kept.
 *
 * The element plays by itself, not through Web Audio: a sleeping audio context would mute the voice, and an
 * iPhone's silent switch would too. Its loudness, for drawing, is worked out from the file beforehand.
 */

/** A spoken line, and how loud it is 20 times a second (0 to 1). */
export interface Recording {
  sound: Blob;
  loudness: number[];
}

export interface Playing {
  signal: AbortSignal;
  /** When sound first comes out. */
  onStart(): void;
}

const PER_SECOND = 20;
/** Sound that stands still this long is not coming back: a phone call, or a speaker that went away. */
const STUCK_MS = 3_000;

/** Empty when the browser cannot decode it, which only affects the drawing. */
export async function loudnessOf(sound: Blob): Promise<number[]> {
  try {
    const decoded = await new OfflineAudioContext(1, 1, 22_050).decodeAudioData(await sound.arrayBuffer());
    const samples = decoded.getChannelData(0);
    const size = Math.floor(decoded.sampleRate / PER_SECOND);
    const steps: number[] = [];
    for (let from = 0; from < samples.length; from += size) {
      let sum = 0;
      const to = Math.min(samples.length, from + size);
      for (let i = from; i < to; i++) sum += samples[i]! * samples[i]!;
      steps.push(Math.sqrt(sum / (to - from)));
    }
    const loudest = Math.max(...steps, 1e-6);
    return steps.map((step) => step / loudest);
  } catch {
    return [];
  }
}

/** A tenth of a second of silence, as a WAV file. */
function silence(): string {
  const samples = 800;
  const file = new DataView(new ArrayBuffer(44 + samples));
  const text = (at: number, value: string) => [...value].forEach((c, i) => file.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  file.setUint32(4, 36 + samples, true);
  text(8, 'WAVEfmt ');
  file.setUint32(16, 16, true);
  file.setUint16(20, 1, true);
  file.setUint16(22, 1, true);
  file.setUint32(24, 8_000, true);
  file.setUint32(28, 8_000, true);
  file.setUint16(32, 1, true);
  file.setUint16(34, 8, true);
  text(36, 'data');
  file.setUint32(40, samples, true);
  for (let i = 0; i < samples; i++) file.setUint8(44 + i, 128);
  return `data:audio/wav;base64,${btoa(String.fromCharCode(...new Uint8Array(file.buffer)))}`;
}

let element: HTMLAudioElement | null = null;
let unlocked = false;

export function createPlayer() {
  let playing: Recording | null = null;
  let muted = false;

  function unlock() {
    element ??= new Audio();
    if (unlocked || playing) return;
    // Playing while muted is always allowed, so it unlocks nothing.
    element.muted = false;
    element.src = silence();
    element.play().then(
      () => (unlocked = true),
      () => {}, // Not inside a tap. The next tap tries again.
    );
  }

  /** True when the whole line was played. False when the browser would not, so something else should say it. */
  function play(recording: Recording, { signal, onStart }: Playing): Promise<boolean> {
    if (signal.aborted) return Promise.resolve(false);
    const audio = (element ??= new Audio());
    const address = URL.createObjectURL(recording.sound);
    return new Promise((resolve) => {
      let position = 0;
      let movedAt = performance.now();
      let over = false;
      const finish = (played: boolean) => {
        // The refusal of a cancelled play() arrives late, when the next line may already be using the element.
        if (over) return;
        over = true;
        clearInterval(watch);
        signal.removeEventListener('abort', cancel);
        audio.onplaying = audio.onended = audio.onerror = null;
        audio.pause();
        audio.removeAttribute('src');
        URL.revokeObjectURL(address);
        playing = null;
        resolve(played);
      };
      const cancel = () => finish(false);
      const watch = setInterval(() => {
        if (audio.currentTime !== position) movedAt = performance.now();
        else if (performance.now() - movedAt > STUCK_MS) finish(false);
        position = audio.currentTime;
      }, 500);

      signal.addEventListener('abort', cancel);
      audio.onplaying = onStart;
      audio.onended = () => finish(true);
      audio.onerror = cancel;
      playing = recording;
      audio.muted = muted;
      audio.src = address;
      audio.play().catch(cancel);
    });
  }

  return {
    unlock,
    play,
    setMuted(next: boolean) {
      muted = next;
      if (element && playing) element.muted = next;
    },
    level(): number {
      if (!playing || !element || muted) return 0;
      const place = element.currentTime * PER_SECOND;
      const before = playing.loudness[Math.floor(place)] ?? 0;
      const after = playing.loudness[Math.floor(place) + 1] ?? before;
      return before + (after - before) * (place % 1);
    },
  };
}
