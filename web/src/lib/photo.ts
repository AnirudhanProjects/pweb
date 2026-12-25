/**
 * Prepares a phone photo before it leaves the device: upright, a sensible size for slow wifi,
 * and with the location and other hidden details gone, because redrawing it drops them.
 */
const LONG_EDGE = 2600;

export class PhotoProblem extends Error {
  readonly code: 'not_a_picture' | 'too_small';
  constructor(code: PhotoProblem['code']) {
    super(code);
    this.name = 'PhotoProblem';
    this.code = code;
  }
}

export async function preparePhoto(file: Blob): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new PhotoProblem('not_a_picture');
  }
  try {
    if (Math.max(bitmap.width, bitmap.height) < 600) throw new PhotoProblem('too_small');
    const scale = Math.min(1, LONG_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext('2d');
    if (!context) throw new PhotoProblem('not_a_picture');
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
    if (!blob) throw new PhotoProblem('not_a_picture');
    return blob;
  } finally {
    bitmap.close();
  }
}
