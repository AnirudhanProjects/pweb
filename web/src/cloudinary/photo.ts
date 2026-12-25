/**
 * Pictures of the paper, built with Cloudinary's React and URL SDKs.
 *
 * Only plain corrections are used (light, sharpness, size, cropping). Cloudinary's generative tools
 * could redraw a smudged "1" as a "7", so they are never used on a medical paper.
 */
import { Cloudinary, type CloudinaryImage } from '@cloudinary/url-gen';
import type { Box, Photo } from '../../../shared/types.ts';

export type CloudinarySource = Extract<Photo['source'], { kind: 'cloudinary' }>;

function original(source: CloudinarySource): CloudinaryImage {
  return new Cloudinary({ cloud: { cloudName: source.cloudName }, url: { secure: true, analytics: false } })
    .image(source.publicId)
    .setVersion(source.version);
}

/** The whole page, cleaned exactly as the reader saw it, so every box lines up. */
export function wholePage(source: CloudinarySource): CloudinaryImage {
  return original(source).addTransformation(source.cleanup).addTransformation('f_auto/q_auto:good');
}

/** One line cut from the full-size original, which is sharper than zooming into the cleaned copy. */
export function lineCrop(source: CloudinarySource, region: Box, widthPx: number): CloudinaryImage {
  // Always four decimals: Cloudinary reads "1" as one pixel but "1.0000" as the full width.
  const n = (value: number) => value.toFixed(4);
  return original(source)
    .addTransformation(`c_crop,h_${n(region.h)},w_${n(region.w)},x_${n(region.x)},y_${n(region.y)}`)
    .addTransformation(`e_improve/e_sharpen:60/c_limit,w_${Math.round(widthPx)}`)
    .addTransformation('f_auto/q_auto:good');
}
