// Seeded random numbers for the generators of the modern scenery: the same
// sfc32 as the simulation (rng.ts), so an element's shape and look come out
// the same on every reload and on every browser. Seeds are unsigned 32-bit
// integers; subSeed() derives independent seeds for the pieces of an element
// (the trees of a wood, the chunks of a painted stroke) with integer
// arithmetic only.

import { Rng } from "../rng.ts";

/** a draw in [0, 1) */
export type Rnd = () => number;

export function rng(seed: number): Rnd {
  const r = new Rng(seed >>> 0);
  return () => r.next();
}

/** an independent seed for piece i of something seeded with `seed` (a 32-bit integer hash) */
export function subSeed(seed: number, i: number): number {
  let h = (seed ^ Math.imul(i + 1, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/** a new 32-bit seed drawn from a generator */
export const u32 = (rnd: Rnd): number => Math.floor(rnd() * 4294967296) >>> 0;
/** uniform in [a, b) */
export const rr = (rnd: Rnd, a: number, b: number): number => a + (b - a) * rnd();
export const pickOf = <T>(rnd: Rnd, arr: readonly T[]): T => arr[Math.floor(rnd() * arr.length) % arr.length];

/**
 * a CSS colour from hue, saturation and lightness, written with one decimal:
 * the looks keep their colours as strings, ready for the canvas
 */
export const hsl = (h: number, s: number, l: number, a?: number): string =>
  a === undefined ? `hsl(${h.toFixed(1)},${s.toFixed(1)}%,${l.toFixed(1)}%)` : `hsla(${h.toFixed(1)},${s.toFixed(1)}%,${l.toFixed(1)}%,${a})`;
