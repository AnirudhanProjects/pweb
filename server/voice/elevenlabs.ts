/**
 * ElevenLabs over plain HTTPS. Everything that can go wrong ends in null, which hands the job to the
 * browser: someone waiting to hear about their medicine must never get silence.
 *
 * Logs carry a status and an error code only. Never the key, the words, or the service's own message.
 */
import { setTimeout as sleep } from 'node:timers/promises';
import type { Lang } from '../../shared/types.ts';
import type { Config } from '../config.ts';
import type { Voice } from '../ports.ts';
import { rankVoices, type OfferedVoice } from './choose.ts';
import { spoken } from './spoken.ts';

type Settings = NonNullable<Config['elevenlabs']>;

/** For tests: a stand-in address, shorter waits, and somewhere to read the log. */
export interface Overrides {
  baseUrl?: string;
  speakMs?: number;
  listenMs?: number;
  retryMs?: number;
  restMs?: number;
  log?: (line: string) => void;
}

/**
 * Speaks when the configured model will not. Documented for this endpoint, about 0.1 seconds to first
 * sound, both languages, half the price of the large models, and it follows the slower pace asked for.
 */
const FALLBACK_MODEL = 'eleven_flash_v2_5';
/** ElevenLabs' lasting replacement for its old voice "Sarah": "Talia - Warm Soft Guide". */
const LIBRARY_VOICE = 'OZ0L6eISlOejga3XjDFt';

/** One full teach-back is about 30 lines, so this holds several plans in both languages. */
const MAX_LINES = 300;
/** Above 100 terms ElevenLabs bills every answer as at least 20 seconds. */
const MAX_TERMS = 100;

interface Failure {
  ok: false;
  /** 0 when there was no answer in time. */
  status: number;
  code: string;
}
type Answer<T> = { ok: true; value: T } | Failure;

const CREDITS = new Set(['insufficient_credits', 'quota_exceeded']);
/** These also arrive as 401, and the key itself is fine. */
const KEY_IS_FINE = new Set([...CREDITS, 'missing_permissions', 'insufficient_permissions']);
const ABOUT_THE_WORDS = new Set(['text_too_long', 'text_too_short', 'empty_text', 'invalid_text']);
const ABOUT_THE_VOICE = new Set(['voice_not_found', 'invalid_voice_id', 'voice_access_denied']);
const NOTHING_TO_HEAR = new Set(['audio_too_short', 'invalid_audio', 'invalid_audio_format', 'invalid_file_type']);

const extensions: Record<string, string> = {
  'audio/webm': 'webm',
  'audio/mp4': 'mp4',
  'audio/ogg': 'ogg',
  'audio/mpeg': 'mp3',
  'audio/wav': 'wav',
};

/**
 * Medicine names the transcriber should listen for. Naming any adds 20 to 25% to the price of the answer.
 * The service refuses the whole request if one term breaks its rules, so terms are made to fit.
 */
export function keyTerms(names: string[]): string[] {
  const terms = new Map<string, string>();
  for (const name of names) {
    const words = name.replace(/[<>{}[\]\\]/g, ' ').trim().split(/\s+/).slice(0, 5);
    while (words.join(' ').length > 50) words.pop();
    const term = words.join(' ');
    if (term && !terms.has(term.toLowerCase())) terms.set(term.toLowerCase(), term);
  }
  return [...terms.values()].slice(0, MAX_TERMS);
}

/** What each family of models accepts. The newest ones set their own pace and read numbers unaided. */
function delivery(model: string, lang: Lang): Record<string, unknown> {
  const even = { stability: 0.5, similarity_boost: 0.75 };
  if (/^eleven_v\d/.test(model)) return { language_code: lang, voice_settings: even };
  const unhurried = { voice_settings: { ...even, speed: 0.9 }, apply_text_normalization: 'on' };
  return model.includes('multilingual') ? unhurried : { ...unhurried, language_code: lang };
}

async function errorCode(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as { detail?: { code?: unknown; status?: unknown } } | null;
  const code = body?.detail?.code ?? body?.detail?.status;
  // Only a plain code word may reach the log.
  return typeof code === 'string' && /^[a-z0-9_]{1,60}$/.test(code) ? code : '';
}

export function createElevenLabs(settings: Settings, overrides: Overrides = {}): Voice {
  const {
    baseUrl = 'https://api.elevenlabs.io',
    speakMs = 6_000,
    listenMs = 15_000,
    retryMs = 400,
    restMs = 15_000,
    log = console.warn,
  } = overrides;

  /** Set for good once the key is refused. */
  let refused = false;
  /** While the service is struggling, lines go straight to the browser instead of each waiting its turn to fail. */
  let restingUntil = 0;
  let model = settings.ttsModel;
  let ownVoices: Promise<OfferedVoice[]> | null = null;
  const libraryVoices: Partial<Record<Lang, Promise<OfferedVoice[]>>> = {};
  const unusableVoices = new Set<string>();
  const lines = new Map<string, Uint8Array>();
  const inProgress = new Map<string, Promise<Answer<Uint8Array>>>();
  const told = new Set<string>();

  function tell(line: string) {
    if (told.has(line)) return;
    told.add(line);
    log(line);
  }

  async function ask<T>(path: string, init: RequestInit, limitMs: number, read: (response: Response) => Promise<T>): Promise<Answer<T>> {
    const giveUpAt = Date.now() + limitMs;
    for (let attempt = 1; ; attempt++) {
      let failure: Failure;
      let waitMs = retryMs;
      try {
        const response = await fetch(`${baseUrl}${path}`, {
          ...init,
          headers: { ...init.headers, 'xi-api-key': settings.apiKey },
          // A redirect would carry the key to another address.
          redirect: 'error',
          signal: AbortSignal.timeout(Math.max(1, giveUpAt - Date.now())),
        });
        if (response.ok) return { ok: true, value: await read(response) };
        failure = { ok: false, status: response.status, code: await errorCode(response) };
        waitMs = Math.max(waitMs, 1_000 * (Number(response.headers.get('retry-after')) || 0));
      } catch {
        return { ok: false, status: 0, code: 'no_answer' };
      }
      const passing = failure.status === 429 || failure.status >= 500;
      if (!passing || attempt === 2 || Date.now() + waitMs >= giveUpAt) return failure;
      await sleep(waitMs);
    }
  }

  /** Notes what a failure means for the calls after it. */
  function learn({ status, code }: Failure) {
    if (status === 401 && !KEY_IS_FINE.has(code)) {
      refused = true;
      tell(`ElevenLabs refused the API key (401${code && ` ${code}`}), so the browser speaks and listens instead. Check ELEVENLABS_API_KEY.`);
    } else if (CREDITS.has(code)) {
      restingUntil = Date.now() + 4 * restMs;
      tell('ElevenLabs is out of credits, so the browser speaks and listens until there are more.');
    } else if (status === 0 || status === 429 || status >= 500) {
      restingUntil = Date.now() + restMs;
      tell(`ElevenLabs did not answer in time or is busy (${status || code}). The browser fills in and it will be tried again.`);
    }
  }

  async function offered(path: string): Promise<OfferedVoice[] | null> {
    const answer = await ask(path, {}, speakMs, async (r) => ((await r.json()) as { voices?: OfferedVoice[] }).voices ?? []);
    if (answer.ok) return answer.value;
    learn(answer);
    // A key may be allowed to speak but not to list voices. That is final; a slow network is not.
    return answer.status >= 400 && answer.status < 500 && answer.status !== 429 ? [] : null;
  }

  /** The best voice this account may still use: the chosen one, then its own, then the public library's. */
  async function voiceFor(lang: Lang): Promise<string | null> {
    const usable = (id: string | null) => id !== null && !unusableVoices.has(id);
    const chosen = lang === 'en' ? settings.voiceEn : settings.voiceEs;
    if (usable(chosen)) return chosen;

    ownVoices ??= offered('/v2/voices?page_size=100&include_total_count=false').then((voices) => {
      if (voices === null) ownVoices = null;
      return voices ?? [];
    });
    const own = rankVoices(await ownVoices, lang).find(usable);
    if (own) return own;
    if (refused || Date.now() < restingUntil) return null;

    if (lang === 'es') {
      // No lasting Spanish voice has a published id, so the library is asked for one: steady, widely used, normal price.
      const search = new URLSearchParams({
        language: 'es',
        category: 'professional',
        sort: 'usage_character_count_1y',
        min_notice_period_days: '90',
        include_custom_rates: 'false',
        include_live_moderated: 'false',
        page_size: '50',
      });
      libraryVoices.es ??= offered(`/v1/shared-voices?${search}`).then((voices) => {
        if (voices === null) libraryVoices.es = undefined;
        return voices ?? [];
      });
      const found = rankVoices(await libraryVoices.es, lang).slice(0, 2).find(usable);
      if (found) return found;
    }
    return usable(LIBRARY_VOICE) ? LIBRARY_VOICE : null;
  }

  async function synthesize(using: { model: string; voice: string }, words: string, lang: Lang): Promise<Answer<Uint8Array>> {
    return ask(
      `/v1/text-to-speech/${encodeURIComponent(using.voice)}?output_format=mp3_44100_64`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
        body: JSON.stringify({ text: words, model_id: using.model, ...delivery(using.model, lang) }),
      },
      speakMs,
      async (response) => new Uint8Array(await response.arrayBuffer()),
    );
  }

  /** Drops a model or voice this account may not use. True when there is something else to try. */
  function useAnother(failure: Failure, used: { model: string; voice: string }, lang: Lang): boolean {
    const { status, code } = failure;
    if (status < 400 || status === 401 || status === 429 || status >= 500 || CREDITS.has(code) || ABOUT_THE_WORDS.has(code)) return false;
    if (used.model !== FALLBACK_MODEL && !ABOUT_THE_VOICE.has(code)) {
      if (model === used.model) {
        model = FALLBACK_MODEL;
        tell(`ElevenLabs would not use the model ${used.model} for this (${status} ${code}), so ${FALLBACK_MODEL} speaks instead.`);
      }
      return true;
    }
    unusableVoices.add(used.voice);
    const name = lang === 'en' ? 'English' : 'Spanish';
    tell(`ElevenLabs would not use one ${name} voice (${status} ${code}), so the next best is tried. ELEVENLABS_VOICE_${lang.toUpperCase()} sets one.`);
    return true;
  }

  async function speak(text: string, lang: Lang) {
    const words = spoken(text, lang);
    if (!words) return null;
    // Each pass ends in sound, in giving up, or with one model or voice fewer to try.
    for (;;) {
      if (refused || Date.now() < restingUntil) return null;
      const voice = await voiceFor(lang);
      if (!voice) return null;
      const using = { model, voice };
      const key = [using.model, voice, lang, words].join('\n');

      const kept = lines.get(key);
      if (kept) {
        lines.delete(key);
        lines.set(key, kept);
        return { bytes: kept, mime: 'audio/mpeg' };
      }

      let making = inProgress.get(key);
      if (!making) {
        making = synthesize(using, words, lang).finally(() => inProgress.delete(key));
        inProgress.set(key, making);
      }
      const made = await making;
      if (made.ok) {
        if (made.value.length === 0) return null;
        lines.set(key, made.value);
        if (lines.size > MAX_LINES) lines.delete(lines.keys().next().value!);
        return { bytes: made.value, mime: 'audio/mpeg' };
      }
      learn(made);
      if (!useAnother(made, using, lang)) return null;
    }
  }

  async function listen(audio: Uint8Array, mime: string, lang: Lang, hints: string[]) {
    if (refused) return null;
    const type = mime.split(';')[0]!.trim().toLowerCase();
    const form = new FormData();
    form.set('model_id', settings.sttModel);
    form.set('file', new Blob([new Uint8Array(audio)], { type }), `answer.${extensions[type] ?? 'webm'}`);
    form.set('language_code', lang);
    form.set('tag_audio_events', 'false');
    form.set('timestamps_granularity', 'none');
    for (const term of keyTerms(hints)) form.append('keyterms', term);

    const answer = await ask('/v1/speech-to-text', { method: 'POST', body: form }, listenMs, async (response) => {
      return ((await response.json()) as { text?: string }).text ?? '';
    });
    if (answer.ok) {
      // Notes about sounds, such as "(coughs)", are not something the person said.
      return answer.value.replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/\s+/g, ' ').trim();
    }
    if (NOTHING_TO_HEAR.has(answer.code)) return '';
    learn(answer);
    return null;
  }

  return {
    /** Changes to "browser" once the key is refused, so the screen never claims a voice that is not there. */
    get name() {
      return refused ? 'browser' : 'elevenlabs';
    },
    speak,
    listen,
  };
}
