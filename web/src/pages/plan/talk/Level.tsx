import { useEffect, useRef } from 'react';

/** How loud the microphone is right now, so the person can see they are being heard. Drawn once per frame, outside React. */
export function Level({ level }: { level: () => number }) {
  const bar = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let frame = 0;
    const draw = () => {
      bar.current?.style.setProperty('--level', String(Math.min(1, level())));
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [level]);
  return (
    <span className="talk-level" aria-hidden="true">
      <span ref={bar} />
    </span>
  );
}
