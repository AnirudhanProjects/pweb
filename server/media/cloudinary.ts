import type { v2 } from 'cloudinary';
import type { Config } from '../config.ts';
import { newToken } from '../db/plans.ts';
import type { Media } from '../ports.ts';
import { asCleanImage, cleanPicture, MAX_HEIGHT, MAX_WIDTH, withoutHiddenDetails } from './clean.ts';

/**
 * How the photo is cleaned: light and contrast, a little sharpening, and a sensible size. The reader
 * gets exactly this picture and the screen shows exactly this picture, so a box drawn on one fits the other.
 *
 * Never add Cloudinary's generative tools here (e_enhance, e_gen_restore, e_upscale and so on). They
 * fill in what they cannot see, and on a medical paper an invented letter or digit is dangerous.
 */
export const CLEANUP = `e_improve/e_sharpen:60/c_limit,h_${MAX_HEIGHT},w_${MAX_WIDTH}`;

const PREFIX = 'cloudinary:';
const TIMEOUT_MS = 30_000;
/** The cleaned page is well under this. Anything bigger is not what we asked for. */
const MAX_DOWNLOAD = 20 * 1024 * 1024;

/** Keeps photos at Cloudinary, and still knows about ones kept here before the key was added. */
export function cloudinaryMedia(settings: NonNullable<Config['cloudinary']>, local: Media, delivery = 'https://res.cloudinary.com'): Media {
  const { cloudName, apiKey, apiSecret } = settings;
  const account = { cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret, timeout: TIMEOUT_MS };

  /** Loaded when first needed. It reads CLOUDINARY_URL for itself and refuses the "CLOUDINARY_URL=" that is easily pasted along. */
  let loading: Promise<typeof v2> | undefined;
  const sdk = (): Promise<typeof v2> => {
    const pasted = process.env.CLOUDINARY_URL;
    if (pasted) process.env.CLOUDINARY_URL = pasted.trim().replace(/^CLOUDINARY_URL=/, '');
    return (loading ??= import('cloudinary').then((module) => module.v2));
  };

  return {
    name: 'cloudinary',

    async storePaper(_planId, bytes) {
      const { uploader } = await sdk();
      // Turned upright and stripped before it leaves this server, so the copy Cloudinary keeps has no
      // location in it either. Its address is public, which is why the id cannot be guessed.
      const original = await withoutHiddenDetails(bytes);
      const upload = await uploader
        .upload(original, { ...account, public_id: `carrycare/${newToken()}`, resource_type: 'image', overwrite: false })
        .catch(asError);
      const ref = PREFIX + upload.public_id;
      try {
        const clean = await asCleanImage(await download(`${delivery}/${cloudName}/image/upload/${CLEANUP}/f_jpg/v${upload.version}/${upload.public_id}`));
        return {
          photo: {
            width: clean.width,
            height: clean.height,
            source: { kind: 'cloudinary', cloudName, publicId: upload.public_id, version: upload.version, cleanup: CLEANUP },
          },
          clean,
          ref,
        };
      } catch (error) {
        await this.remove(ref).catch(() => {});
        throw error;
      }
    },

    clean: cleanPicture,

    load: (ref) => local.load(ref),

    async remove(ref) {
      if (!ref.startsWith(PREFIX)) return local.remove(ref);
      const { uploader } = await sdk();
      const options = { ...account, resource_type: 'image' as const, invalidate: true };
      const { result } = (await uploader.destroy(ref.slice(PREFIX.length), options).catch(asError)) as { result?: string };
      if (result !== 'ok' && result !== 'not found') throw new Error('Cloudinary did not delete the photo');
    },
  };
}

/** The SDK rejects with plain objects. This keeps the status and drops the message, which can repeat the request. */
function asError(problem: { http_code?: number; name?: string; error?: { http_code?: number; name?: string } }): never {
  const { http_code: status, name = 'CloudinaryError' } = problem.error ?? problem;
  throw Object.assign(new Error('Cloudinary did not accept the request'), { name, status });
}

async function download(url: string): Promise<Uint8Array> {
  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw Object.assign(new Error('Cloudinary did not return the cleaned photo'), { status: response.status });
  if (Number(response.headers.get('content-length') ?? 0) > MAX_DOWNLOAD) throw new Error('Cloudinary returned an unexpectedly large photo');
  return new Uint8Array(await response.arrayBuffer());
}
