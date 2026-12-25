import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import './highlighted.css';

/** Uneven like the strokes on the photo of the paper. Stretched over one line of words. */
const STROKES = [
  'M0.6 1.3C21 0.4 44 1.6 69 0.8S97 0.6 99.4 1.5L99.5 8.8C80 9.7 55 8.500 30 9.4S3 9.2 0.3 8.6Z',
  'M0.3 0.8C26 1.7 51 0.5 75 1.2S98 0.9 99.6 1.2L99.1 9.1C75 8.4 50 9.6 25 8.9S2 9.3 0.6 9Z',
];

interface Line {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Words from the paper with the highlighter drawn over them, one printed line after another. */
export function Highlighted({ children, brief = false }: { children: string; brief?: boolean }) {
  const block = useRef<HTMLElement>(null);
  const words = useRef<HTMLSpanElement>(null);
  const [lines, setLines] = useState<Line[]>([]);

  useLayoutEffect(() => {
    const around = block.current;
    const inside = words.current;
    if (!around || !inside) return;
    const measure = () => {
      const from = around.getBoundingClientRect();
      setLines([...inside.getClientRects()].map((r) => ({ left: r.left - from.left, top: r.top - from.top, width: r.width, height: r.height })));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(around);
    return () => observer.disconnect();
  }, [children]);

  return (
    <mark ref={block} className="highlighted" data-brief={brief || undefined}>
      {lines.map((line, i) => (
        <svg key={i} viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true" style={{ ...line, '--i': i } as CSSProperties}>
          <path d={STROKES[i % 2]} />
        </svg>
      ))}
      <span ref={words}>{children}</span>
    </mark>
  );
}
