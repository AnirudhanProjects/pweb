import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { defineStrings, useLang, useStrings } from '../../lib/lang.tsx';
import { Marks } from '../../paper/Marks.tsx';
import { marksOf, place, regionOf, type Size } from '../../paper/geometry.ts';
import { Icon } from '../../ui/Icon.tsx';
import { plainly, sampleItems, samplePhoto } from './sample.ts';

const strings = defineStrings(
  {
    sample: 'This is a sample paper, not a real patient.',
    turns: 'CarryCare marks a line on the paper and writes it in plain words:',
  },
  {
    sample: 'Cette feuille est un exemple, pas celle d’un vrai patient.',
    turns: 'CarryCare marque une ligne de la feuille et l’écrit en mots simples\u00a0:',
  },
);

/** The stroke is drawn, the sentence is read, the sentence leaves. */
const BEATS = [1050, 4300, 220];

export function SamplePaper() {
  const { lang } = useLang();
  const t = useStrings(strings);
  const frame = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size | null>(null);
  const [tick, setTick] = useState(0);
  const still = false;

  useLayoutEffect(() => {
    const element = frame.current;
    if (!element) return;
    const measure = () => setSize({ w: element.clientWidth, h: element.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const beat = tick % BEATS.length;
  useEffect(() => {
    if (still) return;
    const timer = setTimeout(() => setTick((n) => n + 1), BEATS[beat]);
    return () => clearTimeout(timer);
  }, [still, tick, beat]);

  const index = Math.floor(tick / BEATS.length) % sampleItems.length;
  const active = sampleItems[index]!;
  const items = sampleItems.slice(0, index + 1).map((item) => (item === active ? item : { ...item, status: 'confirmed' as const }));
  const region = regionOf(active);
  const at = size && region && place(size, { w: samplePhoto.width, h: samplePhoto.height }, { ...region, x: 0.03, w: 0.94 });
  const last = marksOf(active).at(-1)!;
  const said = plainly(active, lang);

  return (
    <figure className="start-stage">
      <div className="start-clip" aria-hidden="true">
        <div className="start-window" ref={frame}>
          {at && (
            <div className="start-sheet" style={{ width: at.width * at.zoom, height: at.height * at.zoom, transform: `translate(${at.x}px, ${at.y}px)` }}>
              <div className="start-cut">
                <img src={samplePhoto.source.kind === 'local' ? samplePhoto.source.url : ''} alt="" />
              </div>
              <Marks photo={samplePhoto} items={items} activeId={active.id} />
            </div>
          )}
        </div>
      </div>
      {at && beat !== 0 && (
        <div className="start-slip" data-leaving={beat === 2 || undefined} data-red={said.red || undefined} style={{ top: at.y + (last.y + last.h) * at.height * at.zoom }} aria-hidden="true">
          <Icon name={said.icon} size={30} />
          <p>
            <strong className="numerals">{said.main}</strong>
            {said.more && <span>{said.more}</span>}
          </p>
        </div>
      )}
      <figcaption>{t.sample}</figcaption>
    </figure>
  );
}
