import type { CSSProperties } from 'react';
import type { Box, Mark, Photo, PlanItem } from '../../../shared/types.ts';
import { marksOf } from './geometry.ts';
import './paper.css';

/** Two hand-drawn stroke shapes, stretched over a line. Slightly uneven, like a real highlighter. */
const STROKES = [
  'M0.7 1.5C18 0.3 41 1.7 66 0.7S96 0.5 99.3 1.4L99.6 8.7C82 9.8 57 8.4 31 9.5S4 9.3 0.4 8.5Z',
  'M0.4 0.9C24 1.8 49 0.4 73 1.3S97 0.8 99.6 1.1L99.2 9C77 8.3 52 9.7 27 8.8S2 9.4 0.7 9.1Z',
];

/** Stop, danger, or something a person still has to settle. */
function needsRedPen(item: PlanItem): boolean {
  if (item.status === 'unconfirmed' && item.flag && item.flag !== 'not_translated') return true;
  return item.kind === 'stop' || (item.kind === 'warning' && item.action === 'call_911');
}

interface MarksProps {
  photo: Photo;
  items: PlanItem[];
  activeId: string | null;
  /** The part of the photo being shown. */
  region?: Box;
  /** Draw only the active item, for cut-out strips. */
  only?: boolean;
}

/** Highlighter over each line that came from the paper, a pen tick beside the ones a person confirmed. */
export function Marks({ photo, items, activeId, region = { x: 0, y: 0, w: 1, h: 1 }, only = false }: MarksProps) {
  const at = (mark: Mark, grow = 0): CSSProperties => ({
    left: `${((mark.x - region.x - mark.h * grow * 0.7) / region.w) * 100}%`,
    top: `${((mark.y - region.y - mark.h * grow) / region.h) * 100}%`,
    width: `${((mark.w + mark.h * grow * 1.4) / region.w) * 100}%`,
    height: `${((mark.h * (1 + grow * 2)) / region.h) * 100}%`,
    rotate: `${Math.atan2(mark.drop * photo.height, mark.w * photo.width)}rad`,
  });

  return (
    <div className="marks" aria-hidden="true">
      {items.map((item) => {
        const active = item.id === activeId;
        if (item.status === 'removed' || (only && !active)) return null;
        const marks = marksOf(item);
        const redPen = needsRedPen(item);
        const last = marks.at(-1);
        const first = marks[0];
        return (
          <div key={`${item.id}:${active}`} data-state={active ? 'active' : item.status}>
            {marks.map((mark, i) => (
              <svg key={i} className="mark" style={{ ...at(mark, 0.26), '--i': i } as CSSProperties} viewBox="0 0 100 10" preserveAspectRatio="none">
                <path d={STROKES[i % 2]} />
              </svg>
            ))}
            {active && redPen && last && (
              <svg className="underline" style={{ ...at(last), '--i': marks.length } as CSSProperties} viewBox="0 0 100 10" preserveAspectRatio="none">
                <path d="M0.5 11.6C22 10.7 47 12.3 71 11.2S95 11.9 99.5 11.1" vectorEffect="non-scaling-stroke" />
              </svg>
            )}
            {item.status === 'confirmed' && !only && first && (
              <svg
                className="tick"
                style={{ left: `${((first.x - region.x) / region.w) * 100}%`, top: `${((first.y + first.h / 2 - region.y) / region.h) * 100}%` }}
                viewBox="0 0 24 24"
              >
                <path d="M3.500 13.500C5.600 15 7.400 17.400 8.700 20 11.300 13.500 15.300 7.800 21 3.600" />
              </svg>
            )}
          </div>
        );
      })}
    </div>
  );
}
