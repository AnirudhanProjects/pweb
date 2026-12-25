// What the props lie on. Each surface is a function from a spot in inches to a colour from 0 to 255.

import { cloudNoise, mix, random, smoothNoise, smoothstep } from './noise.mjs';

export function wood(seed) {
  const bend = cloudNoise(seed + 10, 3);
  const depth = smoothNoise(seed + 11);
  const streak = smoothNoise(seed + 12);
  const pore = smoothNoise(seed + 13);
  const next = random(seed + 14);
  const boards = Array.from({ length: 12 }, () => ({
    tone: 0.86 + next() * 0.26,
    warm: 0.94 + 0.12 * next(),
    heart: next() * 9 - 3,
    start: 1.4 + next() * 2.4,
    slide: next() * 90,
  }));
  const boardWidth = 3.35;
  return (x, y) => {
    const place = y / boardWidth + 4.42;
    const index = Math.floor(place);
    const board = boards[index];
    const across = (place - index) * boardWidth;
    const along = x + board.slide;

    // A flat-sawn board cuts through the tree's rings at a shallow angle, which draws the long arches.
    const centre = across - board.heart + (bend(along * 0.09, index * 7) - 0.5) * 1.1;
    const cut = board.start + (depth(along * 0.07, index * 13) - 0.5) * 1.6 + (bend(along * 0.4, across * 1.2) - 0.5) * 0.16;
    const ring = Math.hypot(centre, cut) * 8.5 + (streak(along * 0.6, across * 9) - 0.5) * 0.35;
    const phase = ring - Math.floor(ring);
    const late = smoothstep(0.25, 0.88, phase) * smoothstep(1, 0.9, phase);

    let tone = board.tone * (1 - 0.2 * late) * (0.92 + 0.16 * bend(along * 0.3, across * 0.8 + 30));
    tone *= 0.9 + 0.2 * streak(along * 0.9, across * 30);
    tone *= 0.94 + 0.12 * streak(along * 4, across * 95 + 9);
    tone *= 1 - 0.3 * smoothstep(0.68, 0.84, pore(along * 2.2, across * 58)) * (0.4 + 0.6 * late);
    const edge = Math.min(across, boardWidth - across);
    tone *= mix(0.2, 1, smoothstep(0.012, 0.03, edge)) * mix(0.9, 1, smoothstep(0.03, 0.12, edge));
    return [116 * tone * board.warm, 82 * tone, 57 * tone * (2 - board.warm)];
  };
}

const WARP = [60, 75, 88];
const WEFT = [71, 86, 97];
const STRIPE = [36, 45, 62];

export function cloth(seed) {
  const next = random(seed + 20);
  const slub = smoothNoise(seed + 21);
  const crumple = cloudNoise(seed + 22, 3);
  const threads = Array.from({ length: 1024 }, () => 0.86 + next() * 0.28);
  const perInch = 25;
  const striped = (thread) => {
    const place = ((thread % 62) + 62) % 62;
    return place < 3 || place === 6;
  };
  return (x, y) => {
    const u = x * perInch + (slub(x * 1.4, y * 1.4) - 0.5) * 3;
    const v = y * perInch + (slub(x * 1.4 + 50, y * 1.4) - 0.5) * 3;
    const warp = Math.floor(u);
    const weft = Math.floor(v);
    const warpOnTop = ((warp + weft) & 1) === 0;
    const thread = warpOnTop ? warp : weft;
    const across = warpOnTop ? u - warp : v - weft;
    const along = warpOnTop ? v - weft : u - warp;
    const round = Math.sqrt(1 - (2 * across - 1) ** 2 * 0.74);
    const dive = 0.78 + 0.22 * Math.sin(Math.PI * along);
    const twist = 0.93 + 0.14 * slub((along + across * 0.6 + thread) * 3.1, thread * 7.7);
    let tone = threads[(thread * 7 + (warpOnTop ? 0 : 311)) & 1023] * round * dive * twist * 1.24;
    tone *= 1 + 1.1 * (crumple(x * 0.42 + 0.12, y * 0.42 + 0.12) - crumple(x * 0.42 - 0.12, y * 0.42 - 0.12));
    const colour = striped(thread + (warpOnTop ? 9 : 31)) ? STRIPE : warpOnTop ? WARP : WEFT;
    return [colour[0] * tone, colour[1] * tone, colour[2] * tone];
  };
}

/** A pale speckled kitchen worktop. */
export function stone(seed) {
  const cloud = cloudNoise(seed + 40, 4);
  const speck = smoothNoise(seed + 41);
  const chip = smoothNoise(seed + 42);
  return (x, y) => {
    let tone = 0.93 + 0.12 * cloud(x * 0.8, y * 0.8);
    tone *= 1 - 0.42 * smoothstep(0.8, 0.9, speck(x * 17, y * 17)) - 0.16 * smoothstep(0.72, 0.84, speck(x * 41 + 9, y * 41));
    tone *= 1 + 0.12 * smoothstep(0.8, 0.9, chip(x * 13, y * 13));
    return [172 * tone, 167 * tone, 158 * tone];
  };
}
