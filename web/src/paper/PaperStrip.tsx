import { AdvancedImage } from '@cloudinary/react';
import { useMemo } from 'react';
import type { Photo, PlanItem } from '../../../shared/types.ts';
import { lineCrop } from '../cloudinary/photo.ts';
import { defineStrings, useStrings } from '../lib/lang.tsx';
import { Marks } from './Marks.tsx';
import { regionOf } from './geometry.ts';
import './paper.css';

const strings = defineStrings(
  { says: (words: string) => `Your paper says: ${words}` },
  { says: (words: string) => `Votre feuille dit\u00a0: ${words}` },
);

interface PaperStripProps {
  photo: Photo;
  url: string | null;
  item: PlanItem;
}

/** Just the lines of the paper that one item came from, cut out of the photo. */
export function PaperStrip({ photo, url, item }: PaperStripProps) {
  const t = useStrings(strings);
  const region = useMemo(() => regionOf(item), [item]);
  const crop = useMemo(
    () => (region && photo.source.kind === 'cloudinary' ? lineCrop(photo.source, region, 1400) : null),
    [photo, region],
  );
  if (!region) return null;

  return (
    <figure className="strip" role="img" aria-label={t.says(item.sourceText)}>
      <div className="strip-window" style={{ aspectRatio: `${region.w * photo.width} / ${region.h * photo.height}` }}>
        {crop ? (
          <AdvancedImage cldImg={crop} alt="" />
        ) : (
          url && (
            <img
              src={url}
              alt=""
              className="strip-sheet"
              style={{ width: `${100 / region.w}%`, left: `${(-region.x / region.w) * 100}%`, top: `${(-region.y / region.h) * 100}%` }}
            />
          )
        )}
        <Marks photo={photo} items={[item]} activeId={item.id} region={region} only />
      </div>
    </figure>
  );
}
