/** Where things are on the photo. Everything is in fractions of the photo unless it says pixels. */
import type { Box, Mark, PlanItem } from '../../../shared/types.ts';

export function marksOf(item: PlanItem): Mark[] {
  if (item.marks?.length) return item.marks;
  return item.box ? [{ ...item.box, drop: 0 }] : [];
}

/** The upright box around a sloping line. */
function around(mark: Mark): Box {
  return { x: mark.x, y: mark.y + Math.min(0, mark.drop), w: mark.w, h: mark.h + Math.abs(mark.drop) };
}

export function union(boxes: Box[]): Box | null {
  if (boxes.length === 0) return null;
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  const right = Math.max(...boxes.map((b) => b.x + b.w));
  const bottom = Math.max(...boxes.map((b) => b.y + b.h));
  return { x, y, w: right - x, h: bottom - y };
}

export function pad(box: Box, dx: number, dy: number): Box {
  const x = Math.max(0, box.x - dx);
  const y = Math.max(0, box.y - dy);
  return { x, y, w: Math.min(1, box.x + box.w + dx) - x, h: Math.min(1, box.y + box.h + dy) - y };
}

/** The part of the page to cut out for one item: its lines with a little of the page around them. */
export function regionOf(item: PlanItem): Box | null {
  const box = union(marksOf(item).map(around));
  return box && pad(box, 0.035, 0.013);
}

export interface Size {
  w: number;
  h: number;
}

export interface Placement {
  /** Size of the whole photo in pixels before zooming. */
  width: number;
  height: number;
  zoom: number;
  x: number;
  y: number;
}

/** Fits the whole page in the window, or moves in on one region without ever showing past the photo's edge. */
export function place(window: Size, photo: Size, region: Box | null): Placement {
  const fit = Math.min(window.w / photo.w, window.h / photo.h);
  const width = photo.w * fit;
  const height = photo.h * fit;
  const zoom = region
    ? Math.min(2.6, Math.max(1, Math.min((window.w * 0.94) / (region.w * width), (window.h * 0.62) / (region.h * height))))
    : 1;
  const along = (space: number, length: number, centre: number) => {
    const scaled = length * zoom;
    if (scaled <= space) return (space - scaled) / 2;
    return Math.min(0, Math.max(space - scaled, space / 2 - centre * scaled));
  };
  return {
    width,
    height,
    zoom,
    x: along(window.w, width, region ? region.x + region.w / 2 : 0.5),
    y: along(window.h, height, region ? region.y + region.h / 2 : 0.5),
  };
}
