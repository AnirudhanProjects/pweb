/** What a request may send, and how often. */
import type { ApiError } from '../shared/types.ts';

/** An answer other than success, with a short code for the app and plain words for a person. */
export class HttpProblem extends Error {
  readonly status: 400 | 404 | 409 | 413 | 415 | 429 | 502 | 503;
  readonly code: string;
  readonly retryAfter: number | null;
  constructor(status: HttpProblem['status'], code: string, message: string, retryAfter: number | null = null) {
    super(message);
    this.name = 'HttpProblem';
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
  toJSON(): ApiError {
    return { error: this.code, message: this.message };
  }
}

/** Also the answer to a wrong token, so that nobody can find out which plans exist. */
export const notFound = () => new HttpProblem(404, 'not_found', 'We could not find that. It may have been deleted.');

const MB = 1024 * 1024;
export const PHOTO_LIMIT = 12 * MB;
export const AUDIO_LIMIT = 5 * MB;
const JSON_LIMIT = 64 * 1024;
/** Room for the lines a browser wraps around an uploaded file. */
const WRAPPING = 8 * 1024;

/** Counts while reading, because the size a sender declares can be missing or wrong. */
async function readBody(request: Request, limit: number, tooLarge: string): Promise<Buffer> {
  const refuse = () => new HttpProblem(413, 'too_large', tooLarge);
  if (Number(request.headers.get('content-length') ?? 0) > limit) throw refuse();
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) throw refuse();
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

export async function readJson(request: Request): Promise<unknown> {
  const body = await readBody(request, JSON_LIMIT, 'That is too much text for one request.');
  try {
    return JSON.parse(body.toString('utf8') || '{}');
  } catch {
    throw new HttpProblem(400, 'bad_request', 'That request could not be understood.');
  }
}

/** The bytes of one uploaded file. Its name and declared type are ignored on purpose. */
export async function readUpload(request: Request, field: 'photo' | 'audio'): Promise<Uint8Array> {
  const missing = () => new HttpProblem(400, `no_${field}`, field === 'photo' ? 'No photo arrived. Please try again.' : 'No recording arrived. Please try again.');
  const type = request.headers.get('content-type') ?? '';
  if (!type.toLowerCase().startsWith('multipart/form-data')) throw missing();
  const [limit, tooLarge] =
    field === 'photo'
      ? [PHOTO_LIMIT, 'That photo is larger than 12 MB. Take a normal photo with your phone and send that.']
      : [AUDIO_LIMIT, 'That recording is too long. Please give a shorter answer.'];
  const body = await readBody(request, limit + WRAPPING, tooLarge);
  const form = await new Response(new Uint8Array(body), { headers: { 'content-type': type } }).formData().catch(() => null);
  const file = form?.get(field);
  if (!(file instanceof Blob) || file.size === 0) throw missing();
  if (file.size > limit) throw new HttpProblem(413, 'too_large', tooLarge);
  return file.bytes();
}

/** What kind of recording this is, from its first bytes. Null when it is not one a browser makes. */
export function audioType(b: Uint8Array): string | null {
  const text = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'audio/webm';
  if (text(4, 8) === 'ftyp') return 'audio/mp4';
  if (text(0, 4) === 'OggS') return 'audio/ogg';
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WAVE') return 'audio/wav';
  if (text(0, 3) === 'ID3' || (b[0] === 0xff && (b[1]! & 0xe6) === 0xe2)) return 'audio/mpeg';
  return null;
}

/* ------------------------------------------------------------------ how often */

const WINDOW_MS = 10 * 60_000;

/**
 * Requests per address in ten minutes. Generous, because everyone in a hackathon hall shares one
 * address, yet low enough that a script cannot empty an account at an outside service.
 */
const ALLOWED = { create: 120, photo: 60, audio: 900, listen: 300, answers: 300, bottle: 90, card: 120 };
export type Costly = keyof typeof ALLOWED;

/** Kept in memory: a restart forgets it, which is fine for slowing someone down. */
export function createRateLimit(now: () => number = Date.now, allowed: Record<Costly, number> = ALLOWED) {
  const seen = new Map<string, { count: number; until: number }>();
  return function check(kind: Costly, address: string): void {
    const at = now();
    if (seen.size > 5000) for (const [key, entry] of seen) if (entry.until <= at) seen.delete(key);
    const key = `${kind} ${address}`;
    let entry = seen.get(key);
    if (!entry || entry.until <= at) seen.set(key, (entry = { count: 0, until: at + WINDOW_MS }));
    if (++entry.count > allowed[kind]) {
      const seconds = Math.ceil((entry.until - at) / 1000);
      throw new HttpProblem(429, 'slow_down', 'That is a lot of requests in a short time. Please wait a few minutes and try again.', seconds);
    }
  };
}
export type RateLimit = ReturnType<typeof createRateLimit>;
