/** Checks and cleans an uploaded picture. Everything here works on bytes: file names and types sent by a browser are never trusted. */
import sharp, { type Metadata, type Sharp } from 'sharp';
import type { CleanImage } from '../ports.ts';

/** A photo we refuse, with words for the person who sent it. */
export class BadPicture extends Error {
  readonly code: 'not_a_picture' | 'picture_too_large' | 'picture_too_small';
  constructor(code: BadPicture['code'], message: string) {
    super(message);
    this.name = 'BadPicture';
    this.code = code;
  }
}

export const MAX_WIDTH = 1600;
export const MAX_HEIGHT = 2100;

/** A little over the 50 megapixels of today's largest everyday phone photos. */
const MAX_PIXELS = 51_000_000;
/** Below this there is nothing to read, and a one-pixel strip can upset an image library. */
const MIN_SIDE = 64;
const MAX_SECONDS = 20;

// Every photo is seen once, so keeping decoded pieces only costs memory, and Render's free plan has 512 MB.
sharp.cache(false);

const notAPicture = () => new BadPicture('not_a_picture', 'That file is not a photo we can open. Send a JPEG, PNG or WebP picture.');

/** Refuses a small file that would unpack to an enormous picture: the size is read from the header before any pixel is. */
const open = (bytes: Uint8Array): Sharp => sharp(bytes, { limitInputPixels: MAX_PIXELS, failOn: 'error' });

function looksLikePicture(b: Uint8Array): boolean {
  const text = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  const jpeg = b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  const png = b[0] === 0x89 && text(1, 4) === 'PNG';
  const webp = text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP';
  return jpeg || png || webp;
}

/** Quick: reads the header only. Run before a photo is accepted, so a wrong file is refused on the spot. */
export async function checkPicture(bytes: Uint8Array): Promise<Metadata> {
  if (!looksLikePicture(bytes)) throw notAPicture();
  let meta: Metadata;
  try {
    meta = await sharp(bytes, { limitInputPixels: false }).metadata();
  } catch {
    throw notAPicture();
  }
  if (meta.width * meta.height > MAX_PIXELS) {
    throw new BadPicture('picture_too_large', 'That picture is too large to open. Take a normal photo with your phone and send that.');
  }
  if (Math.min(meta.width, meta.height) < MIN_SIDE) {
    throw new BadPicture('picture_too_small', 'That picture is too small to read. Take a photo of the whole page.');
  }
  return meta;
}

let lastTurn: Promise<unknown> = Promise.resolve();

/** One photo at a time: unpacking a large one takes a few hundred megabytes, and Render's free plan has 512. */
function toJpeg(picture: Sharp, quality: number): Promise<CleanImage> {
  const turn = lastTurn.then(async (): Promise<CleanImage> => {
    try {
      const { data, info } = await picture.jpeg({ quality }).timeout({ seconds: MAX_SECONDS }).toBuffer({ resolveWithObject: true });
      return { bytes: data, mime: 'image/jpeg', width: info.width, height: info.height };
    } catch {
      throw notAPicture();
    }
  });
  lastTurn = turn.catch(() => {});
  return turn;
}

/**
 * Upright, evenly lit, a little sharper, and at most 1600 by 2100. The new file carries nothing over
 * from the old one, so the place and time a phone writes into a photo are gone.
 *
 * Only plain corrections. A generative "enhance" fills in what it cannot see, and on a medical paper
 * that could turn a smudged 1 into a clear 7.
 */
export async function cleanPicture(bytes: Uint8Array): Promise<CleanImage> {
  await checkPicture(bytes);
  const picture = open(bytes)
    .autoOrient()
    .resize({ width: MAX_WIDTH, height: MAX_HEIGHT, fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#ffffff' })
    .normalise({ lower: 0.5, upper: 99.5 })
    // Letter edges only. Sharpening flat paper would bring out the camera's grain.
    .sharpen({ sigma: 0.8, m1: 0, m2: 2 });
  return toJpeg(picture, 88);
}

/** The photo as taken, but turned upright and with location and other hidden details removed. Unchanged when it has none. */
export async function withoutHiddenDetails(bytes: Uint8Array): Promise<Uint8Array> {
  const meta = await checkPicture(bytes);
  const hidden = meta.exif ?? meta.xmp ?? meta.iptc ?? meta.comments;
  if (!hidden && (meta.orientation ?? 1) === 1) return bytes;
  return (await toJpeg(open(bytes).autoOrient(), 94)).bytes;
}

/** Size of a picture we already trust, such as one that came back from Cloudinary. */
export async function asCleanImage(bytes: Uint8Array): Promise<CleanImage> {
  const { width, height } = await checkPicture(bytes);
  return { bytes, mime: 'image/jpeg', width, height };
}
