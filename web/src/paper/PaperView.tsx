import { AdvancedImage } from '@cloudinary/react';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Photo, PlanItem } from '../../../shared/types.ts';
import { wholePage } from '../cloudinary/photo.ts';
import { defineStrings, useStrings } from '../lib/lang.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Marks } from './Marks.tsx';
import { place, regionOf, type Size } from './geometry.ts';
import './paper.css';

const strings = defineStrings(
  { page: 'Your paper', whole: 'Whole page', line: 'This line' },
  { page: 'Votre feuille', whole: 'Feuille entière', line: 'Cette ligne' },
);

interface PaperViewProps {
  photo: Photo;
  /** Address of the photo when our own server holds it. */
  url: string | null;
  items: PlanItem[];
  activeId: string | null;
  /** Shows a slow pass of light while the photo is being read. */
  reading?: boolean;
}

/** The photo of the paper. Moves to the line being talked about and marks it. */
export function PaperView({ photo, url, items, activeId, reading = false }: PaperViewProps) {
  const t = useStrings(strings);
  const frame = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size | null>(null);
  const [wholeFor, setWholeFor] = useState<string | null>(null);

  useLayoutEffect(() => {
    const element = frame.current;
    if (!element) return;
    const measure = () => setSize({ w: element.clientWidth, h: element.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const active = items.find((item) => item.id === activeId) ?? null;
  const region = active && regionOf(active);
  const whole = !region || wholeFor === activeId;
  const at = size && place(size, { w: photo.width, h: photo.height }, whole ? null : region);
  const cloudinary = useMemo(() => (photo.source.kind === 'cloudinary' ? wholePage(photo.source) : null), [photo]);

  return (
    <figure className="paper" ref={frame} aria-label={t.page}>
      {at && (
        <div
          className="paper-sheet"
          style={{ width: at.width, height: at.height, transform: `translate(${at.x}px, ${at.y}px) scale(${at.zoom})` }}
        >
          {cloudinary ? <AdvancedImage cldImg={cloudinary} alt="" /> : url ? <img src={url} alt="" /> : <div className="paper-loading" />}
          <Marks photo={photo} items={items} activeId={activeId} />
          {reading && <div className="paper-light" aria-hidden="true" />}
        </div>
      )}
      {region && (
        <button type="button" className="paper-toggle" onClick={() => setWholeFor(whole ? null : activeId)}>
          <Icon name={whole ? 'zoom' : 'paper'} />
          {whole ? t.line : t.whole}
        </button>
      )}
    </figure>
  );
}
