// A dried coffee stain: a drip that made the ink run, a few drops, and the ring the mug left.
// Measured in inches from the middle of the hidden words, so the drip always lands on them.
// Everything else stays in blank paper: only the hidden words may be lost.

import { cloudNoise, mix, smoothstep } from './noise.mjs';

const DPI = 300;

/** Where the picture sits around the middle of the hidden words, in inches. */
export const STAIN = { left: -0.6, top: -0.3, width: 7.6, height: 4.3 };

const MUG = { x: 5.32, y: 2.56, radius: 1.3 };

// Three drops that ran together over the words. The gap in the line is 0.49 inches either way.
const DRIP = [
  [-0.215, 0.052, 0.176],
  [0.03, 0.062, 0.2],
  [0.245, 0.044, 0.166],
];

const DROPS = [
  [3.62, 2.05, 0.034],
  [3.44, 2.22, 0.015],
  [3.78, 1.62, 0.014],
  [4.16, 3.72, 0.024],
  [6.1, 1.18, 0.018],
];

// How strongly dried coffee holds back red, green and blue. Thin coffee looks tan, thick looks nearly black.
const COFFEE = [0.62, 1.04, 1.72];

const INK = 0.52; // how dark the loosened ink gets: a grey smear, not a black patch
const NOTHING = { coffee: 0, ink: 0 };

const bump = (value, centre, spread) => Math.exp(-(((value - centre) / spread) ** 2));

export function coffeeStain() {
  const width = Math.round(STAIN.width * DPI);
  const height = Math.round(STAIN.height * DPI);
  const pixels = Buffer.alloc(width * height * 4);
  const wander = cloudNoise(11, 4);
  const patch = cloudNoise(23, 4);
  const grain = cloudNoise(37, 2);

  const ring = (px, py) => {
    const distance = Math.hypot(px - MUG.x, py - MUG.y) - MUG.radius;
    if (Math.abs(distance) > 0.12) return 0;
    const angle = Math.atan2(py - MUG.y, px - MUG.x);
    const away = Math.abs(Math.atan2(Math.sin(angle + 2.5), Math.cos(angle + 2.5)));
    const wobble = (wander(px * 3.2, py * 3.2) - 0.5) * 0.05 + (wander(px * 22, py * 22) - 0.5) * 0.008;
    const across = Math.abs((distance + wobble) / mix(0.034, 0.062, patch(angle * 2.2 + 20, 3)));
    const wet = mix(0.45, 1, bump(away, 0, 1)) * smoothstep(0.2, 0.46, patch(angle * 1.6 + 5, 9) + 0.8 * bump(away, 0, 1.1));
    return wet * smoothstep(1.12, 0.86, across) * (0.2 + 0.4 * bump(across, 0.92, 0.13) + 0.2 * patch(px * 7, py * 7));
  };

  const drops = (px, py) => {
    let coffee = 0;
    for (const [dx, dy, size] of DROPS) {
      const drop = Math.hypot(px - dx, (py - dy) * 1.1) / size + (wander(px * 30, py * 30) - 0.5) * 0.4;
      if (drop < 1.2) coffee += smoothstep(1.08, 0.94, drop) * (0.26 + 0.4 * bump(drop, 0.92, 0.12));
    }
    return coffee;
  };

  /** The drip over the words: see-through coffee with a thin dark rim, and the ink it loosened. */
  const drip = (px, py) => {
    if (Math.abs(px) > 0.5 || Math.abs(py) > 0.36) return NOTHING;
    // Paper soaks unevenly, so the edge wanders, but never as far as the words on either side.
    const x = px + (wander(px * 6 + 9, py * 6) - 0.5) * 0.05 + (wander(px * 30, py * 30) - 0.5) * 0.01;
    const y = py + (wander(px * 6, py * 6 + 40) - 0.5) * 0.05 + (wander(px * 30, py * 30 + 50) - 0.5) * 0.01;
    let pull = 0;
    for (const [dx, dy, size] of DRIP) pull += Math.exp(-6 * (Math.hypot(x - dx, y - dy) / size - 1));
    const depth = Math.log(pull) * 0.03; // inches in from the edge, near enough
    if (depth < -0.02) return NOTHING;

    const blotch = patch(px * 6, py * 6);
    const wet = smoothstep(-0.004, 0.006, depth);
    const coffee = wet * (0.3 + 0.2 * blotch + 0.62 * bump(depth, 0.006, 0.0075) + 0.2 * bump(depth, 0, 0.05));

    // Ink spread through the wet paper: a soft cloud made from noise. The letters are not in this file or on the page.
    const drift = (patch(px * 3 + 12, py * 3) - 0.5) * 0.12;
    const cloud = bump(y + drift, 0.014, 0.08) * smoothstep(0.42, 0.26, Math.abs(x + drift * 0.5));
    const ink = wet * cloud * mix(0.55, 1, smoothstep(0.25, 0.75, patch(px * 3.4 + 5, py * 6 + 8)));
    return { coffee, ink };
  };

  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      const px = STAIN.left + column / DPI;
      const py = STAIN.top + row / DPI;
      const wet = drip(px, py);
      const coffee = ring(px, py) + drops(px, py) + wet.coffee;
      if (coffee < 0.004) continue;
      const strength = coffee * mix(0.88, 1.12, grain(px * 90, py * 90));
      const light = COFFEE.map((pull) => Math.exp(-strength * pull) * (1 - INK * wet.ink));
      const alpha = 1 - Math.min(...light);
      const at = (row * width + column) * 4;
      // The same colour on white paper, but see-through, so print under the thin parts stays black.
      for (let c = 0; c < 3; c++) pixels[at + c] = Math.round((255 * (light[c] - 1 + alpha)) / alpha);
      pixels[at + 3] = Math.round(255 * alpha);
    }
  }
  return { pixels, width, height };
}
