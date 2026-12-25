import { newId } from '../db/plans.ts';
import type { Db } from '../db/index.ts';
import type { Media } from '../ports.ts';
import { cleanPicture } from './clean.ts';

const PREFIX = 'local:';

/** Cleans photos on this computer and keeps them in the database. */
export function localMedia(db: Db): Media {
  return {
    name: 'local',

    async storePaper(planId, bytes) {
      const clean = await cleanPicture(bytes);
      const id = newId();
      await db.query('insert into photos (id, plan_id, bytes) values ($1, $2, $3)', [id, planId, clean.bytes]);
      return {
        // The id makes the address new for every photo, so a screen never keeps showing the one it replaced.
        photo: { width: clean.width, height: clean.height, source: { kind: 'local', url: `/api/plans/${planId}/photo?v=${id}` } },
        clean,
        ref: PREFIX + id,
      };
    },

    clean: cleanPicture,

    async load(ref) {
      if (!ref.startsWith(PREFIX)) return null;
      const [row] = await db.query<{ bytes: Uint8Array }>('select bytes from photos where id = $1', [ref.slice(PREFIX.length)]);
      return row ? { bytes: row.bytes, mime: 'image/jpeg' } : null;
    },

    async remove(ref) {
      if (!ref.startsWith(PREFIX)) throw new Error('This photo is at Cloudinary, which needs CLOUDINARY_URL to delete it');
      await db.query('delete from photos where id = $1', [ref.slice(PREFIX.length)]);
    },
  };
}
