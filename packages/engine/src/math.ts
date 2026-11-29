// Port of MathUtils.m: the force fields and collision tests of the original.
// The formulas are kept exactly, including their quirks, so that the classic
// levels behave as they did on the iPhone.

import type { Point } from "./level.ts";
import type { Rng } from "./rng.ts";
import { atan2, pow } from "./detmath.ts";

const DELTA = 0.01;

/** v², as a plain multiplication (the original wrote pow(v, 2)) */
export const square = (v: number): number => v * v;

export function randomize(rng: Rng, value: number): number {
  return value * (0.9 + rng.next() * 0.2);
}

export const modulusV = (x: number, y: number): number => Math.sqrt(x * x + y * y);
export const modulus = (p1: Point, p2: Point): number => modulusV(p2.x - p1.x, p2.y - p1.y);
export const squareModulus = (p1: Point, p2: Point): number => square(p2.x - p1.x) + square(p2.y - p1.y);

/** sum of `sigma` uniform numbers, centred on 0 (sigma may be fractional, as in the original) */
export function pseudoGaussian(rng: Rng, sigma: number): number {
  let result = 0;
  for (let i = 0; i < sigma; i++) result += rng.next();
  return result / sigma - 0.5;
}

export const randomDirection = (rng: Rng, sigma: number, max: number): number => pseudoGaussian(rng, sigma) * max;

/** angle of the vector from p1 to p2 */
export const atan2P = (p1: Point, p2: Point): number => atan2(p2.y - p1.y, p2.x - p1.x);

export function angleNormalize(a: number): number {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

export const sat = (min: number, max: number, value: number): number => (value < min ? min : value > max ? max : value);
export const satMin = (min: number, value: number): number => (value < min ? min : value);
export const satMinDelta = (value: number): number => (value < DELTA ? DELTA : value);

/** 0 below the threshold, capped at the saturation */
export function satThreshold(threshold: number, saturation: number, value: number): number {
  if (value > saturation) return saturation;
  if (value < threshold) return 0;
  return value;
}

export const sign = (v: number): number => (v > 0 ? 1 : v < 0 ? -1 : 0);

export const isIntersectionCC = (p1: Point, r1: number, p2: Point, r2: number): boolean => modulus(p1, p2) < r1 + r2;

/** circle against segment */
export function isIntersectionCS(p: Point, r: number, p1: Point, p2: Point): boolean {
  const u = ((p.x - p1.x) * (p2.x - p1.x) + (p.y - p1.y) * (p2.y - p1.y)) / (square(p2.x - p1.x) + square(p2.y - p1.y));
  if (u >= 0 && u <= 1) {
    const den = p2.x - p1.x;
    if (den === 0) {
      return Math.abs(p.x - p1.x) < r;
    }
    const m = (p2.y - p1.y) / den;
    const d = Math.abs(m * p.x - p.y + p1.y - m * p1.x) / Math.sqrt(m * m + 1);
    if (d < r) return true;
  }
  const normLength = r / modulus(p1, p2);
  if (u < 0 && u >= -normLength && modulus(p, p1) < r) return true;
  if (u > 1 && u <= 1 + normLength && modulus(p, p2) < r) return true;
  return false;
}

/** segment against segment; writes the crossing point in `out` when given */
export function isIntersectionSS(p1: Point, p2: Point, p3: Point, p4: Point, out?: Point): boolean {
  const det = (p4.y - p3.y) * (p2.x - p1.x) - (p4.x - p3.x) * (p2.y - p1.y);
  if (det !== 0) {
    const ua = ((p4.x - p3.x) * (p1.y - p3.y) - (p4.y - p3.y) * (p1.x - p3.x)) / det;
    const ub = ((p2.x - p1.x) * (p1.y - p3.y) - (p2.y - p1.y) * (p1.x - p3.x)) / det;
    if (ua >= 0 && ua <= 1 && ub >= 0 && ub <= 1) {
      if (out) {
        out.x = p1.x + ua * (p2.x - p1.x);
        out.y = p1.y + ua * (p2.y - p1.y);
      }
      return true;
    }
  }
  return false;
}

/** a segment with the values the original precomputed */
export interface LinearShape {
  p1: Point;
  p2: Point;
  middle: Point;
  alpha: number; // direction from p1 to p2
  m: number; // slope (Infinity for vertical segments, as in C)
}

export function linearShape(x1: number, y1: number, x2: number, y2: number): LinearShape {
  const p1 = { x: x1, y: y1 };
  const p2 = { x: x2, y: y2 };
  return { p1, p2, middle: { x: (x1 + x2) / 2, y: (y1 + y2) / 2 }, alpha: atan2P(p1, p2), m: (y2 - y1) / (x2 - x1) };
}

/**
 * Repulsion of a segment on a circle (centre p, radius r): returns the weight
 * (0 when out of range) and the direction of the push.
 */
export function segmentField(
  p: Point, r: number, s: LinearShape, multiplier: number, exponent: number,
  effectDistance: number, squareEffectDistance: number, out: { weight: number; angle: number },
): void {
  const { p1, p2, alpha, m } = s;
  let distance: number;
  let direction = 0;
  const u = ((p.x - p1.x) * (p2.x - p1.x) + (p.y - p1.y) * (p2.y - p1.y)) / (square(p2.x - p1.x) + square(p2.y - p1.y));
  if (u >= 1) {
    const sq = squareModulus(p, p2);
    if (sq <= squareEffectDistance) {
      distance = Math.sqrt(sq);
      direction = atan2(p.y - p2.y, p.x - p2.x);
    } else distance = -1;
  } else if (u <= 0) {
    const sq = squareModulus(p, p1);
    if (sq <= squareEffectDistance) {
      distance = Math.sqrt(sq);
      direction = atan2(p.y - p1.y, p.x - p1.x);
    } else distance = -1;
  } else {
    const den = p2.x - p1.x;
    if (den === 0) {
      distance = Math.abs(p.x - p1.x);
      if (distance <= effectDistance) direction = ((1 - sign(p.x - p1.x)) / 2) * Math.PI;
      else distance = -1;
    } else {
      distance = Math.abs(m * p.x - p.y + p1.y - m * p1.x) / Math.sqrt(m * m + 1);
      if (distance <= effectDistance) {
        const side = sign(p.y - p1.y - m * (p.x - p1.x));
        direction = alpha < Math.PI / 2 && alpha > -Math.PI / 2 ? alpha + side * (Math.PI / 2) : alpha - side * (Math.PI / 2);
      } else distance = -1;
    }
  }
  if (distance !== -1) {
    out.weight = multiplier / pow(satMinDelta(distance - r), exponent);
    out.angle = direction;
  } else {
    out.weight = 0;
    out.angle = 0;
  }
}

/** distance of p from segment s; `near.p2` tells whether the closest point is the end p2 */
export function simpleDistance(p: Point, s: LinearShape, near: { p2: boolean }): number {
  const { p1, p2, m } = s;
  near.p2 = false;
  const u = ((p.x - p1.x) * (p2.x - p1.x) + (p.y - p1.y) * (p2.y - p1.y)) / (square(p2.x - p1.x) + square(p2.y - p1.y));
  if (u >= 1) {
    near.p2 = true;
    return modulus(p, p2);
  }
  if (u <= 0) return modulus(p, p1);
  const den = p2.x - p1.x;
  if (den === 0) return Math.abs(p.x - p1.x);
  return Math.abs(m * p.x - p.y + p1.y - m * p1.x) / Math.sqrt(m * m + 1);
}

export type Medal = "gold" | "silver" | "bronze" | null;

/**
 * Medal for a time, as a ratio of the gold time. Like the original switch
 * without breaks, easy falls through to the stricter thresholds.
 */
export function medalFor(timeRatio: number, difficulty: 1 | 2 | 3): Medal {
  const limits = { 1: [1, 1.5, 2], 2: [1, 1.3, 1.6], 3: [1, 1.2, 1.4] } as const;
  for (let d = difficulty; d <= 3; d++) {
    const [g, s, b] = limits[d as 1 | 2 | 3];
    if (timeRatio < g) return "gold";
    if (timeRatio < s) return "silver";
    if (timeRatio < b) return "bronze";
  }
  return null;
}
