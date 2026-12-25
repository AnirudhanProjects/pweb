/**
 * Hears when someone has finished talking, from loudness alone, in a quiet kitchen or a loud hall.
 *
 * Each decision looks back over the recording instead of building on earlier ones. That way a first guess about
 * the room can be corrected: someone who answers at once hides the background noise until their first pause.
 */

/** `waiting`: nobody has spoken yet. `finished`: they have, and it has been quiet since. `nothing`: time is up and nobody spoke. */
export type Hearing = 'waiting' | 'talking' | 'finished' | 'nothing';

/** Quiet after an answer. Longer after a word or two, because "um" is followed by thinking. */
const QUIET_MS = 1_600;
const QUIET_AFTER_A_WORD_MS = 2_200;
const A_WORD_MS = 450;
export const LONGEST_MS = 20_000;

/** The room is judged on the last few seconds, so noise that starts midway is learned too. */
const ROOM_MS = 6_000;
/** Claps, clicks and a cup put down are shorter than half of this. Syllables are not. */
const SMOOTH_MS = 300;
/** Digital silence would make any room seem loud. */
const QUIETEST_DB = -60;
/** Softer than this is breathing and rustling. */
const SOFTEST_VOICE_DB = -48;

export const decibels = (loudness: number) => Math.max(QUIETEST_DB, 20 * Math.log10(loudness + 1e-9));

function at(sorted: number[], fraction: number): number {
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * fraction))] ?? QUIETEST_DB;
}
const ascending = (values: number[]) => [...values].sort((a, b) => a - b);

export function createQuietDetector() {
  const times: number[] = [];
  const raw: number[] = [];
  /** `raw` with short bangs removed: the middle value of each moment and the ones just before it. */
  const smooth: number[] = [];
  let room = QUIETEST_DB;

  /** `ms` since recording began, and the loudness (0 to 1) of the moment that just passed. */
  function add(ms: number, loudness: number): Hearing {
    // A microphone that is still waking up sends nothing at all, which says nothing about the room.
    if (loudness === 0 && raw.length === 0) return ms >= LONGEST_MS ? 'nothing' : 'waiting';
    times.push(ms);
    raw.push(decibels(loudness));
    const from = times.findIndex((t) => t > ms - SMOOTH_MS);
    smooth.push(at(ascending(raw.slice(from)), 0.5));
    return judge(ms);
  }

  function judge(now: number): Hearing {
    const recent = ascending(smooth.slice(times.findIndex((t) => t > now - ROOM_MS)));
    room = at(recent, 0.15);
    // A crowd's own ups and downs. A voice at the microphone has to stand clear of them.
    const restless = at(recent, 0.3) - at(recent, 0.05);
    const loudest = ascending(smooth).at(-3) ?? QUIETEST_DB;
    const rise = loudest - room;
    const overtime = now >= LONGEST_MS;
    if (loudest < SOFTEST_VOICE_DB || rise < Math.max(9, 2.5 * restless)) return overtime ? 'nothing' : 'waiting';

    const line = room + Math.max(5, 0.4 * rise);
    let last = 0;
    let spokenMs = 0;
    for (let i = 0; i < smooth.length; i++) {
      if (smooth[i]! < line) continue;
      last = times[i]!;
      spokenMs += Math.min(100, last - (times[i - 1] ?? 0));
    }
    if (overtime) return 'finished';
    return now - last >= (spokenMs < A_WORD_MS ? QUIET_AFTER_A_WORD_MS : QUIET_MS) ? 'finished' : 'talking';
  }

  return {
    add,
    /** Loudness above the room's own noise, 0 to 1, for drawing. */
    level: (loudness: number) => Math.min(1, Math.max(0, (decibels(loudness) - room - 3) / 27)),
  };
}
