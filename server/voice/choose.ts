/**
 * Picks who speaks when nobody chose a voice: warm, calm, clear, and at home in the language.
 * ElevenLabs removes all its old default voices on December 31, 2026, so no fixed list of them can be relied on.
 */
import type { Lang } from '../../shared/types.ts';

/** The fields we use, from an account's own voices and from the public voice library. */
export interface OfferedVoice {
  voice_id: string;
  name?: string | null;
  category?: string | null;
  description?: string | null;
  verified_languages?: { language?: string | null; accent?: string | null; locale?: string | null }[] | null;
  is_owner?: boolean | null;
  is_legacy?: boolean;
  /** An account's voices describe themselves here; library voices use the plain fields below. */
  labels?: Record<string, string> | null;
  sharing?: { disable_at_unix?: number | null; rate?: number | null; live_moderation_enabled?: boolean | null } | null;
  language?: string | null;
  locale?: string | null;
  accent?: string | null;
  descriptive?: string | null;
  use_case?: string | null;
  rate?: number | null;
  live_moderation_enabled?: boolean | null;
}

const welcome =
  /\b(?:warm|calm|clear|gentle|soft|soothing|reassuring|friendly|kind|caring|patient|natural|relaxed|mature|trusted|helpful|articulate|c[aá]lid[ao]|suave|tranquil[ao]|clar[ao]|amable|seren[ao])\b/g;
const unwelcome =
  /\b(?:characters?|cartoon|villain|monster|warrior|trickster|intense|hyped?|energetic|excited|upbeat|shouting|whisper\w*|raspy|husky|sassy|quirky|robot\w*|creepy|asmr|horror|child\w*|dramatic|sarcastic)\b/g;
/** Rosa and most people reading Spanish papers in the United States hear these every day. */
const latinAmerican = /\b(?:latin\w*|mexican\w*|colombian\w*|peruvian\w*|argentin\w*|chilean\w*|venezuelan\w*|es-(?:mx|us|419|co|pe|ar|cl))\b/;

const distinct = (text: string, words: RegExp) => new Set(text.match(words)).size;

function score(voice: OfferedVoice, lang: Lang): number {
  const labels = voice.labels ?? {};
  const spokenHere = (voice.verified_languages ?? []).filter((v) => v.language === lang);
  const native = voice.language ?? labels.language ?? null;
  const about = [voice.name, voice.description, voice.descriptive, voice.use_case, ...Object.values(labels)].join(' ').toLowerCase();

  let points = 2 * Math.min(4, distinct(about, welcome)) - 4 * distinct(about, unwelcome);
  if (native === lang) points += 8;
  else if (spokenHere.length > 0) points += 5;
  else if (native !== null) points -= 4;

  if (lang === 'es') {
    const accents = [voice.accent, voice.locale, labels.accent, labels.locale, ...spokenHere.flatMap((v) => [v.accent, v.locale])];
    if (latinAmerican.test(accents.join(' ').toLowerCase())) points += 2;
  }
  // Voices about to be taken away, billed at a higher rate, or checked by a slower safety step.
  if (voice.category === 'premade' || voice.sharing?.disable_at_unix) points -= 3;
  if (voice.is_legacy) points -= 3;
  if ((voice.rate ?? voice.sharing?.rate ?? 1) > 1) points -= 6;
  if (voice.live_moderation_enabled ?? voice.sharing?.live_moderation_enabled) points -= 2;
  return points;
}

/** A copy of someone's own voice in the account is only used when it was chosen on purpose, by its id. */
function isSomeonesClone(voice: OfferedVoice): boolean {
  return voice.category === 'cloned' || (voice.category === 'professional' && voice.is_owner === true);
}

/** Best first. Voices that score the same keep the order the service gave them. */
export function rankVoices(voices: OfferedVoice[], lang: Lang): string[] {
  return voices
    .filter((voice) => !isSomeonesClone(voice))
    .map((voice) => ({ id: voice.voice_id, points: score(voice, lang) }))
    .sort((a, b) => b.points - a.points)
    .map((voice) => voice.id);
}
