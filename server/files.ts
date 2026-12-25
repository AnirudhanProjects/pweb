/** Serves the built web app from dist/. */
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import type { Context } from 'hono';

const TYPES: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.mp3': 'audio/mpeg',
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

/** Plain names only. Nothing that climbs out of dist/ can be written this way, in any encoding. */
const FILE = /^(?:\/[\w-][\w.-]*)+$/;

/** Read whole, not streamed: the files are small, and someone closing the page halfway is then not an error. */
const load = (path: string): Promise<Uint8Array<ArrayBuffer> | null> =>
  readFile(path).then(
    (bytes) => new Uint8Array(bytes),
    () => null,
  );

export function webApp(dist: string) {
  return async (c: Context): Promise<Response> => {
    const { path } = c.req;
    const type = TYPES[extname(path).toLowerCase()];
    if (type || extname(path)) {
      const file = type && FILE.test(path) ? await load(join(dist, path)) : null;
      if (!file) return c.text('Not found', 404);
      // Names in assets/ contain a fingerprint of the content, so a changed file is always a new name.
      const caching = path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'public, max-age=3600';
      return c.body(file, 200, { 'Content-Type': type!, 'Cache-Control': caching });
    }
    // Every page is the same file, which then looks at the address. Never kept, or a new version would not be seen.
    const page = await load(join(dist, 'index.html'));
    if (!page) return c.text('The web app is not built yet. Run "npm run build" in the project folder, then reload this page.', 503);
    return c.body(page, 200, { 'Content-Type': TYPES['.html']!, 'Cache-Control': 'no-cache' });
  };
}
