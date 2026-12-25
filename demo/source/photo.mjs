// Turns a flat sheet into a phone photo of that sheet on a table.
// Pixel work happens here, in inches. The camera is a CSS 3D transform in a real browser (see `scene`).

import sharp from 'sharp';
import { clamp, cloudNoise, mix, random, smoothNoise, smoothstep } from './noise.mjs';
import { cloth, wood } from './tables.mjs';

// The server keeps photos up to 1600 by 2100, so this size reaches the reader without being shrunk again.
export const FRAME = { width: 1575, height: 2100 };
const PAPER = { width: 8.5, height: 11 };
const PX_PER_INCH = 168; // of the finished photo, straight above the middle of the page
const SHARPER = 1.6; // the scene is drawn this much larger, then shrunk
const CAMERA_HEIGHT = 14; // inches above the table
const TABLE = { width: 11.6, height: 15.6 };
const PAPER_EDGE = 0.25; // room around the sheet for edges that lift and shift
const SHADOW_EDGE = 1.4;
const HEADROOM = 0.78; // drawn this dark, brightened when developed, so paper facing the window cannot clip

/** `folds` is top fold then bottom fold: which way the crease points and how much the paper springs back up. */
export const LOOKS = {
  heart: {
    seed: 100,
    table: 'wood',
    turn: 'rotateX(4.6deg) rotateY(-1.3deg) rotateZ(-1.3deg)',
    shift: { x: 0.02, y: 0.05 },
    folds: [
      { depth: -0.0055, rise: 0.034 },
      { depth: 0.005, rise: 0.05 },
    ],
    corner: { x: 1, y: 1, size: 1.9, lift: 0.17 },
    window: { x: 0.1, y: 0.02 },
    hand: { x: 1.05, y: 0.98 },
  },
  stained: {
    seed: 200,
    table: 'cloth',
    turn: 'rotateX(5deg) rotateY(1.5deg) rotateZ(1.2deg)',
    shift: { x: 0.06, y: 0.0 },
    folds: [
      { depth: 0.005, rise: 0.045 },
      { depth: -0.0055, rise: 0.036 },
    ],
    corner: { x: 0, y: 1, size: 1.7, lift: 0.13 },
    window: { x: 0.85, y: 0.0 },
    hand: { x: -0.05, y: 1.02 },
  },
};

/* ---------------------------------------------------------------- the paper's shape */

/** How high the sheet stands off the table at each spot. A sheet that was folded in three never lies flat. */
function paperShape(look, [top, bottom]) {
  const wave = cloudNoise(look.seed + 1, 2);
  const step = 1 / 16;
  const columns = Math.round(PAPER.width / step) + 1;
  const rows = Math.round(PAPER.height / step) + 1;
  const heights = new Float32Array(columns * rows);
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const x = column * step;
      const y = row * step;
      const above = Math.max(0, top - y);
      const below = Math.max(0, y - bottom);
      const fromCorner = Math.abs(x - look.corner.x * PAPER.width) + Math.abs(y - look.corner.y * PAPER.height);
      heights[row * columns + column] =
        0.022 +
        0.075 * wave(x * 0.33 + 3, y * 0.33) +
        above * look.folds[0].rise * (1 - above * 0.09) +
        below * look.folds[1].rise * (1 - below * 0.09) +
        0.035 * Math.sin((Math.PI * (clamp(y, top, bottom) - top)) / (bottom - top)) +
        look.corner.lift * Math.max(0, 1 - fromCorner / look.corner.size) ** 2;
    }
  }
  return (x, y) => {
    const gx = clamp(x / step, 0, columns - 1.001);
    const gy = clamp(y / step, 0, rows - 1.001);
    const column = gx | 0;
    const row = gy | 0;
    const fx = gx - column;
    const fy = gy - row;
    const at = row * columns + column;
    return (
      (heights[at] * (1 - fx) + heights[at + 1] * fx) * (1 - fy) +
      (heights[at + columns] * (1 - fx) + heights[at + columns + 1] * fx) * fy
    );
  };
}

/** The sheet as the camera sees it: shaded by its own bends and shifted where it lifts. */
export async function paperTexture(sheetPng, id, folds) {
  const look = LOOKS[id];
  const { data: ink, info } = await sharp(sheetPng).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const scale = PX_PER_INCH * SHARPER;
  const inkScale = info.width / PAPER.width;
  const width = Math.round((PAPER.width + PAPER_EDGE * 2) * scale);
  const height = Math.round((PAPER.height + PAPER_EDGE * 2) * scale);
  const pixels = Buffer.alloc(width * height * 4);

  const lift = paperShape(look, folds);
  const wobble = smoothNoise(look.seed + 2);
  const fibre = smoothNoise(look.seed + 3);
  const mottle = cloudNoise(look.seed + 4, 3);
  const light = { x: (look.window.x - 0.5) * 1.5, y: -0.95 };
  const reach = 0.05;

  // Bends change slowly, so their shading is worked out on a coarse grid. Only creases need every pixel.
  const coarse = 8;
  const gridWidth = Math.ceil(width / coarse) + 2;
  const gridHeight = Math.ceil(height / coarse) + 2;
  const grid = new Float32Array(gridWidth * gridHeight * 3);
  for (let row = 0; row < gridHeight; row++) {
    for (let column = 0; column < gridWidth; column++) {
      const px = (column * coarse) / scale - PAPER_EDGE;
      const py = (row * coarse) / scale - PAPER_EDGE;
      let x = px;
      let y = py;
      for (let pass = 0; pass < 2; pass++) {
        const closer = lift(x, y) / CAMERA_HEIGHT;
        x = px - (px - PAPER.width / 2) * closer;
        y = py - (py - PAPER.height / 2) * closer;
      }
      const slopeX = (lift(x + reach, y) - lift(x - reach, y)) / (2 * reach);
      const slopeY = (lift(x, y + reach) - lift(x, y - reach)) / (2 * reach);
      const at = (row * gridWidth + column) * 3;
      grid[at] = x;
      grid[at + 1] = y;
      grid[at + 2] = 1 - (slopeX * light.x + slopeY * light.y) * 0.9 + (mottle(x * 1.1, y * 1.1) - 0.5) * 0.02;
    }
  }

  for (let row = 0; row < height; row++) {
    const gy = row / coarse;
    const gridRow = gy | 0;
    const fy = gy - gridRow;
    for (let column = 0; column < width; column++) {
      const gx = column / coarse;
      const gridColumn = gx | 0;
      const fx = gx - gridColumn;
      const a = (gridRow * gridWidth + gridColumn) * 3;
      const b = a + gridWidth * 3;
      const x = (grid[a] * (1 - fx) + grid[a + 3] * fx) * (1 - fy) + (grid[b] * (1 - fx) + grid[b + 3] * fx) * fy;
      const y = (grid[a + 1] * (1 - fx) + grid[a + 4] * fx) * (1 - fy) + (grid[b + 1] * (1 - fx) + grid[b + 4] * fx) * fy;
      const inside = Math.min(x, y, PAPER.width - x, PAPER.height - y) * scale + 0.5;
      if (inside <= 0) continue;

      let shade = (grid[a + 2] * (1 - fx) + grid[a + 5] * fx) * (1 - fy) + (grid[b + 2] * (1 - fx) + grid[b + 5] * fx) * fy;
      shade += (fibre(x * 95, y * 95) - 0.5) * 0.022;
      for (let i = 0; i < 2; i++) {
        const near = y - folds[i];
        if (near > 0.12 || near < -0.12) continue;
        const wander = (wobble(x * 1.7, folds[i]) - 0.5) * 0.02 + (wobble(x * 9, folds[i] + 7) - 0.5) * 0.01;
        const off = (near + wander) / 0.024;
        const strength = (look.folds[i].depth / 0.024) * (0.65 + 0.7 * wobble(x * 2.3, folds[i] + 20));
        const hollow = Math.exp(-off * off);
        shade += 0.85 * off * hollow * strength * -light.y - 0.022 * hollow * hollow;
      }

      const sx = clamp(x * inkScale - 0.5, 0, info.width - 1.001);
      const sy = clamp(y * inkScale - 0.5, 0, info.height - 1.001);
      const left = sx | 0;
      const top = sy | 0;
      const wx = sx - left;
      const wy = sy - top;
      const p = (top * info.width + left) * 3;
      const q = p + info.width * 3;
      const at = (row * width + column) * 4;
      for (let c = 0; c < 3; c++) {
        const printed =
          (ink[p + c] * (1 - wx) + ink[p + 3 + c] * wx) * (1 - wy) + (ink[q + c] * (1 - wx) + ink[q + 3 + c] * wx) * wy;
        // Toner is a soft black, and copier paper is a touch off white.
        pixels[at + c] = clamp((TONER + (printed / 255) * (COPIER_WHITE[c] - TONER)) * shade * HEADROOM, 0, 255);
      }
      pixels[at + 3] = Math.min(1, inside) * 255;
    }
  }
  return encode(pixels, width, height, 4);
}

const COPIER_WHITE = [243, 241, 236];
const TONER = 34;

/** Where the lifted sheet blocks the window and the room light, sampled from many directions. */
export async function shadowTexture(id, folds) {
  const look = LOOKS[id];
  const lift = paperShape(look, folds);
  const next = random(look.seed + 5);
  const rays = [];
  const toWindow = { x: (look.window.x - 0.5) * 2.1, y: -1.15 };
  for (let i = 0; i < 72; i++) {
    const around = next() * Math.PI * 2;
    const out = Math.sqrt(next());
    rays.push([toWindow.x + Math.cos(around) * out * 0.75, toWindow.y + Math.sin(around) * out * 0.75, 0.56 / 72]);
    rays.push([Math.cos(around) * out * 3.4, Math.sin(around) * out * 3.4, 0.4 / 72]);
  }
  const scale = 28;
  const width = Math.round((PAPER.width + SHADOW_EDGE * 2) * scale);
  const height = Math.round((PAPER.height + SHADOW_EDGE * 2) * scale);
  const pixels = Buffer.alloc(width * height * 4);
  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      const x = (column + 0.5) / scale - SHADOW_EDGE;
      const y = (row + 0.5) / scale - SHADOW_EDGE;
      const near = lift(x, y);
      let dark = 0;
      for (const [tx, ty, weight] of rays) {
        const above = lift(x + tx * near, y + ty * near);
        const hitX = x + tx * above;
        const hitY = y + ty * above;
        if (hitX > 0 && hitY > 0 && hitX < PAPER.width && hitY < PAPER.height) dark += weight;
      }
      const at = (row * width + column) * 4;
      pixels[at] = 10;
      pixels[at + 1] = 7;
      pixels[at + 2] = 6;
      pixels[at + 3] = dark * 255;
    }
  }
  return encode(pixels, width, height, 4);
}

/* ---------------------------------------------------------------- the table */

export async function tableTexture(id) {
  const look = LOOKS[id];
  const surface = look.table === 'wood' ? wood(look.seed) : cloth(look.seed);
  const tilt = look.table === 'wood' ? 0.045 : -0.07;
  const width = Math.round(TABLE.width * PX_PER_INCH);
  const height = Math.round(TABLE.height * PX_PER_INCH);
  const pixels = Buffer.alloc(width * height * 3);
  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      const x = column / PX_PER_INCH - TABLE.width / 2;
      const y = row / PX_PER_INCH - TABLE.height / 2;
      const colour = surface(x * Math.cos(tilt) - y * Math.sin(tilt), x * Math.sin(tilt) + y * Math.cos(tilt));
      const at = (row * width + column) * 3;
      for (let c = 0; c < 3; c++) pixels[at + c] = clamp(colour[c] * HEADROOM, 0, 255);
    }
  }
  return encode(pixels, width, height, 3);
}

const encode = (pixels, width, height, channels) =>
  sharp(pixels, { raw: { width, height, channels } }).png({ compressionLevel: 2 }).toBuffer();

/* ---------------------------------------------------------------- the camera */

const inches = (value) => `${(value * PX_PER_INCH).toFixed(2)}px`;

/** Table, shadow and sheet as one flat stack, then tilted in front of a CSS camera. */
function scene(id) {
  const look = LOOKS[id];
  const layer = (name, w, h) =>
    `<img src="https://props.test/${name}" style="width:${inches(w)};height:${inches(h)};left:calc(50% - ${inches(w / 2)});top:calc(50% - ${inches(h / 2)})" alt="">`;
  return `<!doctype html><style>
    * { margin: 0 }
    body { width: ${FRAME.width}px; height: ${FRAME.height}px; overflow: hidden; background: #2a211b;
      perspective: ${CAMERA_HEIGHT * PX_PER_INCH}px; perspective-origin: 50% 50% }
    .table { position: absolute; width: ${inches(TABLE.width)}; height: ${inches(TABLE.height)};
      left: calc(50% - ${inches(TABLE.width / 2 - look.shift.x)}); top: calc(50% - ${inches(TABLE.height / 2 - look.shift.y)});
      transform: ${look.turn}; visibility: hidden }
    img { position: absolute; display: block }
  </style><div class="table">
    ${layer('table', TABLE.width, TABLE.height)}
    ${layer('shadow', PAPER.width + SHADOW_EDGE * 2, PAPER.height + SHADOW_EDGE * 2)}
    ${layer('paper', PAPER.width + PAPER_EDGE * 2, PAPER.height + PAPER_EDGE * 2)}
  </div>`;
}

export async function takePhoto(browser, id, layers) {
  const page = await browser.newPage({ viewport: FRAME, deviceScaleFactor: SHARPER });
  await page.route('https://props.test/*', (route) =>
    route.fulfill({ contentType: 'image/png', body: layers[new URL(route.request().url()).pathname.slice(1)] }),
  );
  await page.setContent(scene(id), { waitUntil: 'load' });
  // The layers arrive in any order. Drawing them once, together, gives the same photo on every run.
  await page.evaluate(async () => {
    /* global document */
    await Promise.all([...document.images].map((image) => image.decode()));
    document.querySelector('.table').style.visibility = 'visible';
  });
  const shot = await page.screenshot({ type: 'jpeg', quality: 100 });
  await page.close();
  return shot;
}

/* ---------------------------------------------------------------- developing */

export function sensorNoise(width, height, next) {
  const count = width * height;
  const grain = Float32Array.from({ length: count }, () => next() + next() + next() - 1.5);
  // Neighbouring pixels share some noise, as they do once a camera has filled in its colours.
  const soft = new Float32Array(count);
  for (let i = width; i < count - width; i++) {
    soft[i] = grain[i] * 0.5 + (grain[i - 1] + grain[i + 1] + grain[i - width] + grain[i + width]) * 0.17;
  }
  return soft;
}

/** Room light, the photographer's soft shadow, a little noise and the sharpening every phone adds. */
export async function develop(shot, id, maxBytes = 880_000) {
  const look = LOOKS[id];
  const { width, height } = FRAME;
  const data = await sharp(shot).removeAlpha().resize(width, height, { kernel: 'mitchell' }).raw().toBuffer();

  const next = random(look.seed + 30);
  const [grain, red, blue] = [0, 1, 2].map(() => sensorNoise(width, height, next));
  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      const i = row * width + column;
      const x = column / width;
      const y = row / height;
      const fromWindow = Math.hypot(x - look.window.x, (y - look.window.y) * 1.33);
      const hand = smoothstep(0.95, 0.15, Math.hypot((x - look.hand.x) / 1.05, (y - look.hand.y) / 0.82));
      const corner = ((x - 0.5) ** 2 + (y - 0.5) ** 2) * 2;
      const light = (1 / (1 + (fromWindow / 2.5) ** 2)) * (1 - 0.13 * hand) * (1 - 0.09 * corner * corner);
      const cool = smoothstep(0.62, 1, light);
      const tint = [mix(1.028, 0.996, cool), 1, mix(0.945, 1.01, cool)];
      for (let c = 0; c < 3; c++) {
        const value = ((data[i * 3 + c] * light) / HEADROOM) * tint[c];
        const speckle = c === 0 ? red[i] * 1.5 : c === 2 ? blue[i] * 1.5 : 0;
        data[i * 3 + c] = clamp(value + grain[i] * (3.4 - value * 0.006) + speckle, 0, 255);
      }
    }
  }
  const photo = sharp(data, { raw: { width, height, channels: 3 } }).sharpen({ sigma: 0.9, m1: 0.4, m2: 1.4 });
  for (let quality = 90; ; quality -= 3) {
    const jpeg = await photo.clone().jpeg({ quality, mozjpeg: true }).toBuffer();
    if (jpeg.length <= maxBytes || quality <= 60) return jpeg;
  }
}
