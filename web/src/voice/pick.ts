/** Choosing among what a browser offers: a voice to speak with, and a format to record in. */
import type { Lang } from '../../../shared/types.ts';

/** The parts of SpeechSynthesisVoice that matter here. */
export interface SpeechVoice {
  name: string;
  lang: string;
  localService: boolean;
  default: boolean;
}

/** Closest to home first: Spanish-speaking patients in the United States mostly hear Latin American Spanish. */
const regions: Record<Lang, string[]> = {
  en: ['en-us', 'en-ca', 'en-gb', 'en-au'],
  es: ['es-us', 'es-mx', 'es-419', 'es-co', 'es-pe', 'es-pr', 'es-es'],
};
const lifelike = /natural|neural|premium|enhanced|siri/i;
const calmNames = /\b(?:ava|jenny|emma|aria|michelle|samantha|allison|dalia|paloma|paulina|sabina|m[oó]nica|elvira)\b/i;
/** Apple's joke voices, its robotic ones, and Edge's child voices. */
const unfit =
  /\b(?:albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|fred|junior|kathy|ralph|eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley|ana|maisie)\b/i;

/** Android writes "es_US" where others write "es-US". */
export const voiceLang = (voice: Pick<SpeechVoice, 'lang'>) => voice.lang.replace('_', '-');

function score(voice: SpeechVoice, lang: Lang): number {
  const region = regions[lang].indexOf(voiceLang(voice).toLowerCase());
  let points = region === -1 ? 0 : 10 - region;
  if (lifelike.test(voice.name)) points += 40;
  else if (/google/i.test(voice.name)) points += 20;
  if (calmNames.test(voice.name)) points += 5;
  if (unfit.test(voice.name)) points -= 60;
  if (voice.default) points += 1;
  return points;
}

/** The most natural voice for the language, or null when the browser has none for it. */
export function pickVoice<V extends SpeechVoice>(voices: readonly V[], lang: Lang, localOnly = false): V | null {
  let best: V | null = null;
  for (const voice of voices) {
    if (!voiceLang(voice).toLowerCase().startsWith(lang) || (localOnly && !voice.localService)) continue;
    if (!best || score(voice, lang) > score(best, lang)) best = voice;
  }
  return best;
}

/** Chrome, Edge and Firefox record webm; Safari records mp4. Null leaves the choice to the browser. */
export function pickRecordingType(supported: (type: string) => boolean): string | null {
  return ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus'].find(supported) ?? null;
}
