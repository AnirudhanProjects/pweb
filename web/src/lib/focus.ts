import { useEffect, useRef } from 'react';

/**
 * Moves focus to the heading when what is on screen changes, so a screen reader reads the new question
 * and a keyboard starts from there. Give the heading `tabIndex={-1}`. Does nothing on the first load.
 */
export function useHeadingFocus(shown: string) {
  const heading = useRef<HTMLHeadingElement>(null);
  const before = useRef(shown);
  useEffect(() => {
    if (before.current === shown) return;
    before.current = shown;
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [shown]);
  return heading;
}
