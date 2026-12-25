import { useEffect, useRef } from 'react';

/**
 * Like useHeadingFocus, for a part of the screen that is new each time it appears, such as the next line
 * of the check. `onArrival` moves focus to the heading as soon as it shows, which is right when the person
 * got here by pressing something, and wrong on the first load of the page.
 */
export function useArrivalFocus(shown: string, onArrival: boolean) {
  const heading = useRef<HTMLHeadingElement>(null);
  const before = useRef<string | null>(onArrival ? null : shown);
  useEffect(() => {
    if (before.current === shown) return;
    before.current = shown;
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [shown]);
  return heading;
}
