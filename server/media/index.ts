import type { Config } from '../config.ts';
import type { Db } from '../db/index.ts';
import type { Media } from '../ports.ts';
import { cloudinaryMedia } from './cloudinary.ts';
import { localMedia } from './local.ts';

export { BadPicture, checkPicture } from './clean.ts';

export function createMedia(config: Pick<Config, 'cloudinary'>, db: Db): Media {
  const local = localMedia(db);
  return config.cloudinary ? cloudinaryMedia(config.cloudinary, local) : local;
}
