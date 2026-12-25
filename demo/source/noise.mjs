// Seeded randomness. Every rerun gives the same table, the same creases and the same stain.

export function random(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SIZE = 512;
const MASK = SIZE - 1;

/** Smooth noise from 0 to 1, one blob per unit of x and y. */
export function smoothNoise(seed) {
  const next = random(seed);
  const table = Float32Array.from({ length: SIZE * SIZE }, next);
  return (x, y) => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    let fx = x - x0;
    let fy = y - y0;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const left = x0 & MASK;
    const right = (x0 + 1) & MASK;
    const top = (y0 & MASK) * SIZE;
    const bottom = ((y0 + 1) & MASK) * SIZE;
    const a = table[top + left];
    const b = table[bottom + left];
    return (a + (table[top + right] - a) * fx) * (1 - fy) + (b + (table[bottom + right] - b) * fx) * fy;
  };
}

/** Several sizes of smooth noise added together, still 0 to 1. */
export function cloudNoise(seed, octaves) {
  const noise = smoothNoise(seed);
  return (x, y) => {
    let sum = 0;
    let weight = 1;
    let total = 0;
    for (let i = 0; i < octaves; i++) {
      sum += noise(x + i * 37.7, y + i * 91.3) * weight;
      total += weight;
      weight *= 0.5;
      x *= 2;
      y *= 2;
    }
    return sum / total;
  };
}

export const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));

/** 0 below `from`, 1 above `to`, smooth in between. Works in either direction. */
export function smoothstep(from, to, value) {
  const t = clamp((value - from) / (to - from));
  return t * t * (3 - 2 * t);
}

export const mix = (a, b, t) => a + (b - a) * t;
