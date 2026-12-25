import { useEffect, useState } from 'react';
import type { Photo } from '../../../shared/types.ts';

export type LoadPhoto = (signal?: AbortSignal) => Promise<Blob>;

/**
 * A local address for a photo our own server holds. It needs the owner's secret to fetch,
 * so it cannot be a plain image link. Null while loading, and for photos served by Cloudinary.
 */
export function usePhotoUrl(photo: Photo | null, load: LoadPhoto): string | null {
  const [url, setUrl] = useState<string | null>(null);
  const local = photo?.source.kind === 'local' ? photo.source.url : null;

  useEffect(() => {
    if (!local) return;
    const abort = new AbortController();
    let made: string | null = null;
    load(abort.signal).then(
      (blob) => {
        if (abort.signal.aborted) return;
        made = URL.createObjectURL(blob);
        setUrl(made);
      },
      () => {
        // The words are always shown as text too, so a missing picture never blocks anyone.
      },
    );
    return () => {
      abort.abort();
      if (made) URL.revokeObjectURL(made);
      setUrl(null);
    };
  }, [local, load]);

  return url;
}
