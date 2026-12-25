/**
 * The four outside services, as plain interfaces. Each has a live version and a version
 * that needs no key, and nothing else in the server knows which one it is talking to.
 *
 *   reader  server/reader/index.ts   createReader(config)   claude        | offline
 *   media   server/media/index.ts    createMedia(config)    cloudinary    | local
 *   voice   server/voice/index.ts    createVoice(config)    elevenlabs    | browser
 *   wallet  server/wallet/index.ts   createWallet(config)   walletwallet  | preview
 */
import type { CardFace, Clinic, Lang, Leftover, Photo, PlanItem, ReadError, ReadingStage } from '../shared/types.ts';

export interface CleanImage {
  /** JPEG bytes of the cleaned photo, upright, at most 1600 x 2100. Boxes are measured on this. */
  bytes: Uint8Array;
  mime: 'image/jpeg';
  width: number;
  height: number;
}

/* ---------------------------------------------------------------- reader */

/** What a reader found. Every item has status "unconfirmed" and edited false. */
export interface PaperReading {
  firstName: string | null;
  clinic: Clinic;
  items: PlanItem[];
  leftovers: Leftover[];
  crossChecked: boolean;
  /** The paper itself prints "Not a real patient". Decided by code from the copied words, never by a model's opinion. */
  sample: boolean;
}

export interface LabelReading {
  /** Every word on the label, for matching. */
  text: string;
  name: string | null;
  strength: string | null;
}

/** Thrown when a photo cannot be used. `code` goes to the person as a plain explanation. */
export class ReadFailure extends Error {
  readonly code: ReadError;
  constructor(code: ReadError, message: string) {
    super(message);
    this.name = 'ReadFailure';
    this.code = code;
  }
}

export interface Reader {
  readonly name: 'claude' | 'offline';
  readPaper(image: CleanImage, onStage?: (stage: ReadingStage) => void): Promise<PaperReading>;
  readLabel(image: CleanImage): Promise<LabelReading>;
}

/* ---------------------------------------------------------------- media */

export interface StoredPhoto {
  photo: Photo;
  /** The same picture as `photo`, as bytes, for the reader. */
  clean: CleanImage;
  /** Opaque handle for `remove`. */
  ref: string;
}

export interface Media {
  readonly name: 'cloudinary' | 'local';
  /** Cleans and stores an uploaded photo. Rejects anything that is not a JPEG, PNG or WebP picture. */
  storePaper(planId: string, bytes: Uint8Array): Promise<StoredPhoto>;
  /** Cleans a photo without keeping it. Used for bottle checks. */
  clean(bytes: Uint8Array): Promise<CleanImage>;
  /** Bytes for GET /api/plans/:id/photo. Null when the photo is served from Cloudinary. */
  load(ref: string): Promise<{ bytes: Uint8Array; mime: string } | null>;
  remove(ref: string): Promise<void>;
}

/* ---------------------------------------------------------------- voice */

export interface Voice {
  readonly name: 'elevenlabs' | 'browser';
  /** Null means the browser should speak the line itself. */
  speak(text: string, lang: Lang): Promise<{ bytes: Uint8Array; mime: string } | null>;
  /** Null means the browser should listen itself. `hints` are medicine names likely to be said. */
  listen(audio: Uint8Array, mime: string, lang: Lang, hints: string[]): Promise<string | null>;
}

/* ---------------------------------------------------------------- wallet */

export interface CreatedCard {
  serial: string;
  /** Hosted install page. Null for the preview, whose install page is our own patient page. */
  installUrl: string | null;
}

export interface PushResult {
  ok: boolean;
  /** Phones the update went to, when the service reports it. */
  devices: number | null;
}

export interface Wallet {
  readonly name: 'walletwallet' | 'preview';
  create(face: CardFace, options: { organization: string; expiresAt: string }): Promise<CreatedCard>;
  /** Replaces the whole card. A changed `face.notification` is what makes the phone buzz. */
  update(serial: string, face: CardFace, options: { organization: string; expiresAt: string }): Promise<PushResult>;
  installs(serial: string): Promise<number>;
  revoke(serial: string): Promise<void>;
}
