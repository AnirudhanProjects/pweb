/**
 * Reads the printed words on a photo with Tesseract, on this machine. No network, and nothing is
 * written to disk.
 *
 * The photo is evened out and straightened first, because Tesseract drops words from lines that
 * tilt or sit next to a ruled line. Every position that leaves this file has been mapped back to
 * the photo the person sees.
 */
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type { Worker as Thread } from 'node:worker_threads';
import sharp from 'sharp';
import Tesseract from 'tesseract.js';
import type { Box, Mark } from '../../shared/types.ts';
import type { CleanImage } from '../ports.ts';

/** Stands for words that are on the paper but cannot be read. */
export const UNREAD = '[?]';

export interface Word {
  text: string;
  /** How sure Tesseract is, 0 to 100. */
  conf: number;
  /** Space before this word, in text heights. 0 for the first word of a line. */
  gap: number;
  /** Top corners of the text at this word, as fractions of the photo. */
  left: Point;
  right: Point;
}

export interface Point {
  x: number;
  y: number;
}

/** Everything printed at the same height on the page, left to right. */
export interface TextLine {
  words: Word[];
  /** Height of the text as a fraction of the photo's height. */
  height: number;
}

/* ------------------------------------------------------------------ places on the photo */

const round = (n: number) => Math.round(n * 1e4) / 1e4;

/** A mark over part of a line, from one word to another. */
export function markOf(line: TextLine, from = 0, to = line.words.length - 1): Mark {
  const { left } = line.words[from]!;
  const { right } = line.words[to]!;
  return {
    x: round(left.x),
    y: round(left.y),
    w: round(Math.max(0, right.x - left.x)),
    h: round(line.height),
    drop: round(right.y - left.y),
  };
}

/** The upright box around some marks. */
export function boxAround(marks: Mark[]): Box | null {
  if (marks.length === 0) return null;
  const x0 = Math.max(0, Math.min(...marks.map((m) => m.x)));
  const y0 = Math.max(0, Math.min(...marks.map((m) => Math.min(m.y, m.y + m.drop))));
  const x1 = Math.min(1, Math.max(...marks.map((m) => m.x + m.w)));
  const y1 = Math.min(1, Math.max(...marks.map((m) => Math.max(m.y, m.y + m.drop) + m.h)));
  return { x: round(x0), y: round(y0), w: round(x1 - x0), h: round(y1 - y0) };
}

/* ------------------------------------------------------------------ the worker */

type Worker = Awaited<ReturnType<typeof Tesseract.createWorker>>;

interface Engine {
  worker: Worker;
  thread: Thread;
  /** Rejects if the thread dies, which Tesseract itself never reports. */
  died: Promise<never>;
}

let engine: Promise<Engine> | null = null;
let busy = 0;

const languageData = join(dirname(createRequire(import.meta.url).resolve('@tesseract.js-data/eng/package.json')), '4.0.0_best_int');

async function start(): Promise<Engine> {
  const worker = await Tesseract.createWorker('eng', Tesseract.OEM.LSTM_ONLY, {
    langPath: languageData,
    cacheMethod: 'none',
    // Without a handler Tesseract throws from an event listener, which would take the server down.
    errorHandler: () => {},
  });
  // Tesseract prints remarks about the page to the console unless told where else to put them.
  await worker.setParameters({ debug_file: '/dev/null' } as Partial<Tesseract.WorkerParams>);
  const { worker: thread } = worker as unknown as { worker: Thread };
  const died = new Promise<never>((_, reject) => {
    const fail = () => {
      engine = null;
      reject(new Error('The text reader stopped'));
    };
    thread.once('error', fail);
    thread.once('exit', fail);
  });
  died.catch(() => {});
  return { worker, thread, died };
}

/** Starts the worker ahead of the first photo, so nobody waits for it. */
export function warmUp(): void {
  engine ??= start();
  engine.then(({ thread }) => busy === 0 && thread.unref()).catch(() => (engine = null));
}

export async function closeOcr(): Promise<void> {
  const running = engine;
  engine = null;
  await running?.then(({ worker }) => worker.terminate()).catch(() => {});
}

/** Tesseract now and then glues two words together ("Feverover"). The gap between the letters still shows. */
function apart({ text, confidence, bbox, symbols }: Tesseract.Word, height: number): Piece[] {
  const conf = Math.round(confidence);
  const lower = /^[a-z]$/;
  const cut = symbols.findIndex(
    (s, i) => i > 0 && lower.test(s.text) && lower.test(symbols[i - 1]!.text) && s.bbox.x0 - symbols[i - 1]!.bbox.x1 > height * 0.25,
  );
  if (cut < 0) return [{ text, conf, ...bbox }];
  const halves = [symbols.slice(0, cut), symbols.slice(cut)];
  return halves.map((part) => ({
    text: part.map((s) => s.text).join(''),
    conf,
    ...bbox,
    x0: part[0]!.bbox.x0,
    x1: part.at(-1)!.bbox.x1,
  }));
}

async function recognize({ data, width, height }: Grey, mode: Tesseract.PSM): Promise<Found[]> {
  engine ??= start();
  const current = engine;
  // An idle worker must not keep the process alive, and a working one must.
  busy += 1;
  try {
    const { worker, thread, died } = await current;
    thread.ref();
    const image = Buffer.concat([Buffer.from(`P5\n${width} ${height}\n255\n`), data]);
    const settings = { tessedit_pageseg_mode: mode, user_defined_dpi: '200' } as Partial<Tesseract.RecognizeOptions>;
    const result = await Promise.race([worker.recognize(image, settings, { text: false, blocks: true }), died]);
    return (result.data.blocks ?? [])
      .flatMap((block) => block.paragraphs.flatMap((paragraph) => paragraph.lines))
      .map((line) => ({
        foot: line.baseline,
        pieces: line.words.flatMap((word) => apart(word, line.rowAttributes.rowHeight)),
      }));
  } catch (error) {
    if (engine === current) engine = null;
    throw error;
  } finally {
    busy -= 1;
    if (busy === 0) current.then(({ thread }) => thread.unref()).catch(() => {});
  }
}

/* ------------------------------------------------------------------ getting the photo ready */

interface Grey {
  data: Uint8Array;
  width: number;
  height: number;
}

/** The straightened page, and the way back from it to the photo. */
interface Page extends Grey {
  toPhoto(x: number, y: number): Point;
  photoHeight: number;
}

const INK = 140;

async function toGrey(input: Buffer | Uint8Array): Promise<Grey> {
  const { data, info } = await sharp(input).greyscale().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

/**
 * Makes the paper evenly white under shadows, folds and lamplight. A patch much darker than the
 * paper around it stays dark: a stain has to stay visible as a stain.
 */
function evenLight({ data, width, height }: Grey): Grey {
  const cell = Math.max(8, Math.round(width / 100));
  const cols = Math.ceil(width / cell);
  const rows = Math.ceil(height / cell);
  const bright = new Float32Array(cols * rows);
  const counts = new Uint32Array(256);
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      counts.fill(0);
      const x1 = Math.min(width, (col + 1) * cell);
      const y1 = Math.min(height, (row + 1) * cell);
      let n = 0;
      for (let y = row * cell; y < y1; y++) for (let x = col * cell; x < x1; x++, n++) counts[data[y * width + x]!]!++;
      let left = n * 0.12;
      let value = 255;
      while (value > 0 && (left -= counts[value]!) > 0) value--;
      bright[row * cols + col] = value;
    }
  }
  const near = blurred(brightest(bright, cols, rows, 1), cols, rows, 1);
  const wide = blurred(brightest(bright, cols, rows, 7), cols, rows, 3);
  const paper = near.map((v, i) => Math.max(40, v, wide[i]! * 0.62));

  const out = new Uint8Array(width * height);
  const across = Array.from({ length: width }, (_, x) => between(x, cell, cols));
  for (let y = 0; y < height; y++) {
    const v = between(y, cell, rows);
    const top = v.i * cols;
    const bottom = v.j * cols;
    for (let x = 0; x < width; x++) {
      const u = across[x]!;
      const a = paper[top + u.i]! + (paper[top + u.j]! - paper[top + u.i]!) * u.t;
      const b = paper[bottom + u.i]! + (paper[bottom + u.j]! - paper[bottom + u.i]!) * u.t;
      const level = (data[y * width + x]! * 255) / (a + (b - a) * v.t);
      out[y * width + x] = Math.max(0, Math.min(255, (level - 30) * 1.35));
    }
  }
  return { data: out, width, height };
}

/** Which two cell centres a pixel lies between, and how far along. */
function between(pixel: number, cell: number, cells: number): { i: number; j: number; t: number } {
  const at = Math.max(0, Math.min(cells - 1, (pixel + 0.5) / cell - 0.5));
  const i = Math.floor(at);
  return { i, j: Math.min(cells - 1, i + 1), t: at - i };
}

function alongBoth(grid: Float32Array, cols: number, rows: number, reach: number, pick: (values: number[]) => number): Float32Array {
  const pass = (from: Float32Array, step: 'x' | 'y') => {
    const out = new Float32Array(from.length);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const values: number[] = [];
        for (let d = -reach; d <= reach; d++) {
          const cx = Math.max(0, Math.min(cols - 1, step === 'x' ? x + d : x));
          const cy = Math.max(0, Math.min(rows - 1, step === 'y' ? y + d : y));
          values.push(from[cy * cols + cx]!);
        }
        out[y * cols + x] = pick(values);
      }
    }
    return out;
  };
  return pass(pass(grid, 'x'), 'y');
}

const brightest = (grid: Float32Array, cols: number, rows: number, reach: number) =>
  alongBoth(grid, cols, rows, reach, (v) => Math.max(...v));
const blurred = (grid: Float32Array, cols: number, rows: number, reach: number) =>
  alongBoth(grid, cols, rows, reach, (v) => v.reduce((a, b) => a + b, 0) / v.length);

/** How far the lines of print slope, in degrees, positive when they fall to the right. Looks up to 8 degrees either way. */
function slopeOf({ data, width, height }: Grey): number {
  // The lower edge of ink: the bottoms of letters line up far more sharply than the letters do.
  const xs: number[] = [];
  const ys: number[] = [];
  for (let y = 0; y + 2 < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      if (data[y * width + x]! < INK && data[(y + 2) * width + x]! >= INK) {
        xs.push(x);
        ys.push(y);
      }
    }
  }
  const bins = new Float64Array(Math.ceil((height + width * 0.3) / 2) + 2);
  const sharpness = (degrees: number) => {
    const slope = Math.tan((degrees * Math.PI) / 180);
    const offset = slope > 0 ? slope * width : 0;
    bins.fill(0);
    for (let i = 0; i < xs.length; i++) bins[Math.floor((ys[i]! - xs[i]! * slope + offset) / 2)]!++;
    return bins.reduce((sum, n) => sum + n * n, 0);
  };
  const best = (from: number, to: number, step: number) => {
    let angle = 0;
    let top = -1;
    for (let a = from; a <= to + 1e-9; a += step) {
      const score = sharpness(a);
      if (score > top) [top, angle] = [score, a];
    }
    return angle;
  };
  const coarse = best(-8, 8, 0.25);
  return best(coarse - 0.25, coarse + 0.25, 0.05);
}

/** Turns the page so its lines run level. */
async function straighten({ data: grey, width, height }: Grey, degrees: number): Promise<Page> {
  const turn = (-degrees * Math.PI) / 180;
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const { data, info } = await sharp(grey, { raw: { width, height, channels: 1 } })
    .affine([cos, -sin, sin, cos], { background: '#fff', interpolator: 'bicubic' })
    .extractChannel(0)
    .raw()
    .toBuffer({ resolveWithObject: true });
  // sharp moves the turned picture so that its top left corner is at the origin.
  const left = Math.min(0, cos * width, -sin * height, cos * width - sin * height);
  const top = Math.min(0, sin * width, cos * height, sin * width + cos * height);
  return {
    data,
    width: info.width,
    height: info.height,
    photoHeight: height,
    toPhoto(x, y) {
      const u = x + left;
      const v = y + top;
      return { x: (cos * u + sin * v) / width, y: (cos * v - sin * u) / height };
    },
  };
}

/** Rubs out ruled lines and table borders: runs of ink far longer than any stroke of a letter. */
function removeRules(page: Grey): void {
  const { data, width, height } = page;
  // The bars of large lettering, as on a bottle label, reach about 5% of the width.
  const longest = Math.round(width * 0.07);
  const thickest = Math.max(4, Math.round(width / 230));
  const rub = (at: (along: number, across: number) => number, length: number, breadth: number) => {
    for (let across = 0; across < breadth; across++) {
      let from = -1;
      for (let along = 0; along <= length; along++) {
        const ink = along < length && data[at(along, across)]! < INK + 40;
        if (ink && from < 0) from = along;
        if (ink || from < 0) continue;
        if (along - from >= longest) {
          for (let i = from; i < along; i++) {
            let a = across;
            let b = across;
            while (a > 0 && across - a <= thickest && data[at(i, a - 1)]! < 235) a--;
            while (b < breadth - 1 && b - across <= thickest && data[at(i, b + 1)]! < 235) b++;
            // Thicker than a rule: this is where a letter crosses it, or not a rule at all.
            if (b - a <= thickest) for (let c = a; c <= b; c++) data[at(i, c)] = 255;
          }
        }
        from = -1;
      }
    }
  };
  rub((x, y) => y * width + x, width, height);
  rub((y, x) => y * width + x, height, width);
}

async function prepare(image: CleanImage): Promise<Page> {
  const even = evenLight(await toGrey(image.bytes));
  const page = await straighten(even, slopeOf(even));
  removeRules(page);
  return page;
}

/* ------------------------------------------------------------------ rows of words */

/** A word where Tesseract found it, in pixels of the straightened page. */
interface Piece {
  text: string;
  conf: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** One line as Tesseract returned it. `foot` runs along the bottoms of the letters. */
interface Found {
  pieces: Piece[];
  foot: { x0: number; y0: number; x1: number; y1: number };
}

/** Everything at one height on the page, which Tesseract often returns as several lines. */
interface Row extends Found {
  /** How far the text reaches above and below its foot. */
  up: number;
  down: number;
}

const hasLetters = (text: string) => /[a-z0-9]/i.test(text);
const median = (values: number[]) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
const slopeAlong = ({ x0, y0, x1, y1 }: Found['foot']) => (x1 > x0 ? (y1 - y0) / (x1 - x0) : 0);
const footAt = ({ foot }: Found, x: number) => foot.y0 + slopeAlong(foot) * (x - foot.x0);
const heightOf = (row: Row) => row.up + row.down;

function intoRows(found: Found[]): Row[] {
  const lines = found.filter((line) => line.pieces.some((p) => hasLetters(p.text)));
  const sure = lines.flatMap((line) => line.pieces.filter((p) => p.conf >= 80 && p.text.length > 2));
  const height = median(sure.map((p) => p.y1 - p.y0)) || 24;
  const width = (line: Found) => line.foot.x1 - line.foot.x0;
  const usual = median(lines.filter((line) => width(line) > height * 10).map((line) => slopeAlong(line.foot)));

  const rows: Found[] = [];
  for (const line of lines.toSorted((a, b) => width(b) - width(a))) {
    const { foot } = line;
    // Two or three letters are too short to show a slope of their own.
    if (width(line) < height * 6) {
      const y = (foot.y0 + foot.y1) / 2;
      const half = (width(line) / 2) * usual;
      line.foot = { ...foot, y0: y - half, y1: y + half };
    }
    const row = rows.find((r) => {
      const at = (line.foot.x0 + line.foot.x1) / 2;
      const beside = r.pieces.every((p) => p.x1 <= foot.x0 + height / 2 || p.x0 >= foot.x1 - height / 2);
      return beside && Math.abs(footAt(r, at) - footAt(line, at)) < height * 0.4;
    });
    if (row) row.pieces = [...row.pieces, ...line.pieces].toSorted((a, b) => a.x0 - b.x0);
    else rows.push(line);
  }
  /** How far the surest words reach above and below the foot, or null when no word is sure. */
  const reach = (row: Found) => {
    const words = row.pieces.filter((p) => p.conf >= 80 && p.text.length > 2);
    if (words.length === 0) return null;
    // A line may be printed far larger than the rest of the page, so its own words set the limit too.
    const limit = Math.max(height, median(words.map((p) => p.y1 - p.y0))) * 1.3;
    const most = (pick: (p: Piece, y: number) => number) =>
      Math.max(...words.map((p) => pick(p, footAt(row, (p.x0 + p.x1) / 2))).filter((v) => v < limit), 0);
    return { up: most((p, y) => y - p.y0), down: Math.max(height * 0.1, most((p, y) => p.y1 - y)) };
  };
  const reaches = rows.map(reach);
  const typical = {
    up: median(reaches.flatMap((r) => (r ? [r.up] : []))) || height * 0.8,
    down: median(reaches.flatMap((r) => (r ? [r.down] : []))) || height * 0.2,
  };
  return rows.map((row, i) => ({ ...row, ...(reaches[i] ?? typical) })).toSorted((a, b) => footAt(a, 0) - footAt(b, 0));
}

/* ------------------------------------------------------------------ nothing on the paper goes missing */

/** Counts ink in any rectangle at once. */
function inkCounter({ data, width, height }: Grey): (x0: number, y0: number, x1: number, y1: number) => number {
  const sums = new Uint32Array((width + 1) * (height + 1));
  for (let y = 0; y < height; y++) {
    let along = 0;
    for (let x = 0; x < width; x++) {
      if (data[y * width + x]! < INK) along++;
      sums[(y + 1) * (width + 1) + x + 1] = sums[y * (width + 1) + x + 1]! + along;
    }
  }
  const clampX = (x: number) => Math.max(0, Math.min(width, Math.round(x)));
  const clampY = (y: number) => Math.max(0, Math.min(height, Math.round(y))) * (width + 1);
  return (x0, y0, x1, y1) =>
    sums[clampY(y1) + clampX(x1)]! - sums[clampY(y0) + clampX(x1)]! - sums[clampY(y1) + clampX(x0)]! + sums[clampY(y0) + clampX(x0)]!;
}

interface Span {
  x0: number;
  x1: number;
}

class PageReader {
  readonly page: Page;
  readonly ink: ReturnType<typeof inkCounter>;

  constructor(page: Page) {
    this.page = page;
    this.ink = inkCounter(page);
  }

  /** Reads part of one row again, alone and at another size. */
  async again(row: Row, { x0, x1 }: Span, scale: number): Promise<Piece[]> {
    const { data, width, height } = this.page;
    const margin = Math.round(heightOf(row) * 0.28);
    const left = Math.max(0, Math.round(x0 - margin));
    const w = Math.min(width, Math.round(x1 + margin)) - left;
    const h = Math.round(heightOf(row)) + margin * 2;
    if (w < 8) return [];
    // Cut along the slope of the line, so a neighbouring line does not creep in at one end.
    const strip = Buffer.alloc(w * h, 255);
    for (let x = 0; x < w; x++) {
      const top = Math.round(footAt(row, left + x) - row.up - margin);
      for (let y = Math.max(0, -top); y < h && top + y < height; y++) strip[y * w + x] = data[(top + y) * width + left + x]!;
    }
    const pad = 16;
    const large = await sharp(strip, { raw: { width: w, height: h, channels: 1 } })
      .resize({ width: Math.round(w * scale), height: Math.round(h * scale), kernel: 'cubic' })
      .extend({ top: pad, bottom: pad, left: pad, right: pad, background: '#fff' })
      .extractChannel(0)
      .raw()
      .toBuffer({ resolveWithObject: true });
    const found = await recognize({ data: large.data, width: large.info.width, height: large.info.height }, Tesseract.PSM.SINGLE_LINE);
    return found
      .flatMap((line) => line.pieces)
      .map((p) => {
        const px0 = left + (p.x0 - pad) / scale;
        const px1 = left + (p.x1 - pad) / scale;
        const top = footAt(row, (px0 + px1) / 2) - row.up - margin;
        return { ...p, x0: px0, x1: px1, y0: top + (p.y0 - pad) / scale, y1: top + (p.y1 - pad) / scale };
      });
  }

  /** Solid dark patches no letter could make: a stain, a blot, a thumb. */
  blots(row: Row, { x0, x1 }: Span): Span[] {
    const side = heightOf(row) * 0.42;
    const spans: Span[] = [];
    for (let x = x0; x + side <= x1; x += 2) {
      const foot = footAt(row, x + side / 2);
      let solid = false;
      for (let y = foot - row.up; y + side <= foot + row.down + 1 && !solid; y += 2) {
        solid = this.ink(x, y, x + side, y + side) > side * side * 0.93;
      }
      if (!solid) continue;
      const last = spans.at(-1);
      if (last && x <= last.x1 + side) last.x1 = x + side;
      else spans.push({ x0: x, x1: x + side });
    }
    return spans;
  }

  /** Letter-sized ink in this row that no word accounts for. */
  unclaimed(row: Row, { x0, x1 }: Span): Span[] {
    const height = heightOf(row);
    const spans: Span[] = [];
    for (let x = Math.max(0, x0); x < x1; x++) {
      if (row.pieces.some((p) => x >= p.x0 - 2 && x <= p.x1 + 1)) continue;
      const foot = footAt(row, x);
      if (this.ink(x, foot - row.up, x + 1, foot + 1) === 0) continue;
      const last = spans.at(-1);
      const joined = last && x - last.x1 < height * 0.4 && !row.pieces.some((p) => p.x0 < x && p.x1 > last.x1);
      if (joined) last.x1 = x + 1;
      else spans.push({ x0: x, x1: x + 1 });
    }
    return spans.filter((span) => {
      const foot = footAt(row, (span.x0 + span.x1) / 2);
      const has = (from: number, to: number) => this.ink(span.x0, foot - row.up * from, span.x1, foot - row.up * to) > 0;
      // Tall enough to be a letter, but not a table border that runs on above and below the line.
      const letter = [0.75, 0.5, 0.25].every((level) => has(level, level - 0.25));
      return letter && span.x1 - span.x0 >= height * 0.08 && !(has(1.45, 1.3) && has(-0.3, -0.45));
    });
  }
}

const extent = (pieces: Piece[]): Span => ({ x0: Math.min(...pieces.map((p) => p.x0)), x1: Math.max(...pieces.map((p) => p.x1)) });
const overlap = (a: Span, b: Span) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
/** A wrong digit does more harm than a wrong letter, so numbers get a second look sooner. */
const isDoubtful = (p: Piece) => hasLetters(p.text) && p.conf < (/\d/.test(p.text) ? 90 : 70);
const certainty = (pieces: Piece[]) => {
  const letters = pieces.filter((p) => hasLetters(p.text));
  const size = letters.reduce((n, p) => n + p.text.length, 0);
  return size === 0 ? 0 : letters.reduce((n, p) => n + p.conf * p.text.length, 0) / size;
};

const digitsOf = (text: string) => text.replace(/\D/g, '');
/** The word another look saw at the same place. */
const sameSpot = (p: Piece, look: Piece[]) => look.find((o) => hasLetters(o.text) && overlap(o, p) > (p.x1 - p.x0) * 0.5);
const numbersDiffer = (a: Piece[], b: Piece[]) => a.some((p) => digitsOf(sameSpot(p, b)?.text ?? p.text) !== digitsOf(p.text));

/**
 * Settles on one reading out of two or three looks at the same words. Looks that agree make a word
 * surer. A number that was read two ways and never the same way twice stays in doubt.
 */
function settle(looks: Piece[][], lost: (pieces: Piece[]) => number): Piece[] {
  const [best = [], ...others] = looks.toSorted((a, b) => certainty(b) - lost(b) * 10 - (certainty(a) - lost(a) * 10));
  return best.map((p) => {
    const rivals = others.flatMap((look) => sameSpot(p, look) ?? []);
    const same = rivals.filter((r) => r.text === p.text);
    if (same.length > 0) return { ...p, conf: Math.min(95, Math.max(p.conf, ...same.map((r) => r.conf)) + 20) };
    const [one, two] = rivals.filter((r) => digitsOf(r.text) !== digitsOf(p.text));
    if (!one) return p;
    return two?.text === one.text ? { ...p, text: one.text, conf: Math.max(one.conf, two.conf) } : { ...p, conf: Math.min(p.conf, 40) };
  });
}

/** Looks again at whatever was unclear or overlooked in a row, and says so where something still cannot be read. */
async function finishRow(reader: PageReader, row: Row, column: Span): Promise<void> {
  const height = heightOf(row);
  const whole = { x0: column.x0 - height, x1: column.x1 + height };
  const blots = reader.blots(row, whole);
  row.pieces = row.pieces.filter((p) => !blots.some((b) => overlap(b, p) > (p.x1 - p.x0) * 0.5) || isSure(p));

  // The parts of the line on either side of a stain are read on their own, so the stain cannot spoil them.
  const edges = [whole.x0, ...blots.flatMap((b) => [b.x0, b.x1]), whole.x1];
  const settled: Piece[] = [];
  for (let i = 0; i < edges.length; i += 2) {
    const part = { x0: edges[i]!, x1: edges[i + 1]! };
    const inside = row.pieces.filter((p) => overlap(p, part) > (p.x1 - p.x0) * 0.5);
    const missed = reader.unclaimed(row, part);
    for (const chunk of together([...inside, ...missed], height * 1.2)) {
      const first = inside.filter((p) => overlap(p, chunk) > 0);
      if (!first.some(isDoubtful) && !missed.some((span) => overlap(span, chunk) > 0)) {
        settled.push(...first);
        continue;
      }
      const looks = [first, await reader.again(row, chunk, 1.5)].filter((look) => look.length > 0);
      if (looks.length === 2 && numbersDiffer(looks[0]!, looks[1]!)) looks.push(await reader.again(row, chunk, 1));
      const lost = (pieces: Piece[]) => reader.unclaimed({ ...row, pieces }, chunk).reduce((sum, s) => sum + s.x1 - s.x0, 0) / height;
      const reading = settle(looks, lost);
      // Ink away from the words may be dirt or the edge of the paper: it counts only when it reads as words.
      const text = reading.map((p) => p.text).join(' ');
      if (first.length > 0) settled.push(...reading);
      else if (certainty(reading) >= (/[a-z]{3}/i.test(text) ? 60 : 85) && /[a-z\d]{2}/i.test(text)) settled.push(...reading);
    }
  }

  // A scrap of a word that sticks out from under a stain is not a word, and neither is a smudge.
  const smudges = settled.filter((p) => !hasLetters(p.text) && p.conf < 50 && p.x1 - p.x0 > height * 0.8);
  row.pieces = settled.filter((p) => !smudges.includes(p) && (p.conf >= 80 || !blots.some((b) => overlap(b, p) > height * -0.25)));
  const near = row.pieces.length > 0 ? extent(row.pieces) : whole;
  const reach = { x0: near.x0 - height * 1.2, x1: near.x1 + height * 1.2 };
  const foot = footAt(row, near.x0);
  const inLine = smudges.filter((p) => overlap(p, near) > 0);
  for (const span of together([...blots, ...inLine, ...reader.unclaimed(row, reach)], height * 1.2)) {
    if (overlap(span, reach) <= 0 || row.pieces.some((p) => overlap(span, p) > (span.x1 - span.x0) * 0.5)) continue;
    row.pieces.push({ text: UNREAD, conf: 0, ...span, y0: foot - row.up, y1: foot });
  }
  row.pieces.sort((a, b) => a.x0 - b.x0);
}

/** Lines that lie wholly under a stain, found by the solid dark patch between two lines that could be read. */
function hiddenRows(reader: PageReader, rows: Row[], column: Span): Row[] {
  const pitch = (row: Row, next: Row) => footAt(next, column.x0) - footAt(row, column.x0);
  const usual = median(rows.slice(1).map((row, i) => pitch(rows[i]!, row)));
  return rows.slice(1).flatMap((next, i) => {
    const row = rows[i]!;
    const extra = Math.round(pitch(row, next) / usual) - 1;
    return Array.from({ length: Math.max(0, extra) }, (_, k) => {
      const down = (pitch(row, next) * (k + 1)) / (extra + 1);
      const between: Row = { ...row, pieces: [], foot: { ...row.foot, y0: row.foot.y0 + down, y1: row.foot.y1 + down } };
      const foot = footAt(between, column.x0);
      const blots = reader.blots(between, column).filter((b) => b.x1 - b.x0 > heightOf(row) * 2);
      between.pieces = blots.map((b) => ({ text: UNREAD, conf: 0, ...b, y0: foot - row.up, y1: foot }));
      return between;
    }).filter((between) => between.pieces.length > 0);
  });
}

/** Joins spans that lie closer than `gap`. */
function together(spans: Span[], gap: number): Span[] {
  const joined: Span[] = [];
  for (const span of spans.toSorted((a, b) => a.x0 - b.x0)) {
    const last = joined.at(-1);
    if (last && span.x0 - last.x1 < gap) last.x1 = Math.max(last.x1, span.x1);
    else joined.push({ x0: span.x0, x1: span.x1 });
  }
  return joined;
}

const isSure = (p: Piece) => p.conf >= 80 && /[a-z]{3}/i.test(p.text);

/** Takes away what is not print on this paper: scraps read from the table around it, dashes left over from ruled lines. */
function withoutScraps(rows: Row[]): { rows: Row[]; column: Span } | null {
  const solid = rows.filter((row) => row.pieces.filter(isSure).length >= 2);
  if (solid.length === 0) return null;
  const column = extent(solid.flatMap((row) => row.pieces.filter(isSure)));
  const top = Math.min(...solid.map((row) => footAt(row, column.x0)));
  const bottom = Math.max(...solid.map((row) => footAt(row, column.x0)));
  for (const row of rows) {
    const room = heightOf(row) * 1.5;
    row.pieces = row.pieces.filter((p) => overlap(p, { x0: column.x0 - room, x1: column.x1 + room }) >= (p.x1 - p.x0) * 0.8);
    for (const end of [0, -1]) {
      while (row.pieces.length > 1) {
        const p = row.pieces.at(end)!;
        const next = row.pieces.at(end === 0 ? 1 : -2)!;
        const alone = -overlap(p, next) > room;
        if (!alone || (hasLetters(p.text) && (p.conf >= 70 || p.text.length > 2))) break;
        row.pieces.splice(end, 1);
      }
    }
  }
  const kept = rows.filter((row) => {
    if (row.pieces.some(isSure)) return true;
    const y = footAt(row, column.x0);
    return y > top && y < bottom && row.pieces.some((p) => hasLetters(p.text));
  });
  return { rows: kept, column };
}

/** Every line of print on the photo, top to bottom. */
export async function readPage(image: CleanImage): Promise<TextLine[]> {
  const page = await prepare(image);
  const reader = new PageReader(page);
  const found = withoutScraps(intoRows(await recognize(page, Tesseract.PSM.AUTO)));
  if (!found) return [];
  for (const row of found.rows) await finishRow(reader, row, found.column);
  return [...found.rows, ...hiddenRows(reader, found.rows, found.column)]
    .toSorted((a, b) => footAt(a, found.column.x0) - footAt(b, found.column.x0))
    .map((row) => toLine(page, row))
    .filter((line) => line.words.length > 0);
}

function toLine(page: Page, row: Row): TextLine {
  const height = heightOf(row);
  const top = (x: number) => page.toPhoto(x, footAt(row, x) - row.up);
  return {
    height: height / page.photoHeight,
    words: row.pieces.map((p, i) => ({
      text: p.text,
      conf: p.conf,
      gap: i === 0 ? 0 : (p.x0 - row.pieces[i - 1]!.x1) / height,
      left: top(p.x0),
      right: top(p.x1),
    })),
  };
}
