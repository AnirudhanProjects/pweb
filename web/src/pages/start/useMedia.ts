import { useCallback, useSyncExternalStore } from 'react';

/** A finger on glass, so a device with its own camera. A laptop with a touch screen still answers no. */
export const TOUCH = '(pointer: coarse)';
export const STILL = '(prefers-reduced-motion: reduce)';

export function useMedia(query: string): boolean {
  const subscribe = useCallback(
    (changed: () => void) => {
      const media = matchMedia(query);
      media.addEventListener('change', changed);
      return () => media.removeEventListener('change', changed);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => matchMedia(query).matches);
}

function onVisibility(changed: () => void) {
  document.addEventListener('visibilitychange', changed);
  return () => document.removeEventListener('visibilitychange', changed);
}

/** True while the person is looking at another tab or has locked the phone. */
export function useHidden(): boolean {
  return useSyncExternalStore(onVisibility, () => document.hidden);
}
