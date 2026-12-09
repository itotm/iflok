// Plane geometry for the generated scenery (modern mode). Everything here is
// deterministic: only + - * / and Math.sqrt (exact in IEEE 754 on every
// browser), Math.floor/round/min/max/abs, and the trigonometry of detmath.ts.
// The footprint of a level is computed from these functions at load time, so
// it must come out identical to the bit on every browser (see PIANO §4.1).

import type { Point } from "../level.ts";
import { atan2, cos, sin } from "../detmath.ts";

export const TAU = Math.PI * 2;

/** a point with an optional radius (a disc), as used by bounding boxes */
export type Disc = Point & { r?: number };

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
export const dist = (a: Point, b: Point): number => Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y));
export const len = (x: number, y: number): number => Math.sqrt(x * x + y * y);
/** arc cosine and arc sine from atan2 (detmath), so that they are the same everywhere */
export const acos = (v: number): number => atan2(Math.sqrt(Math.max(0, 1 - v * v)), v);
export const asin = (v: number): number => atan2(v, Math.sqrt(Math.max(0, 1 - v * v)));
export const lerpP = (a: Point, b: Point, t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/** the closest point of segment ab to p, its parameter t in [0, 1] and the distance */
export function closestOnSeg(p: Point, a: Point, b: Point): { x: number; y: number; t: number; d: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / l2, 0, 1) : 0;
  const x = a.x + dx * t;
  const y = a.y + dy * t;
  return { x, y, t, d: len(p.x - x, p.y - y) };
}

/** distance from p to segment ab, without allocating */
export function distToSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const x = px - (ax + dx * t);
  const y = py - (ay + dy * t);
  return Math.sqrt(x * x + y * y);
}

/** where segments ab and cd cross, or null */
export function segIntersection(a: Point, b: Point, c: Point, d: Point): Point | null {
  const rx = b.x - a.x;
  const ry = b.y - a.y;
  const sx = d.x - c.x;
  const sy = d.y - c.y;
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-12) return null;
  const t = ((c.x - a.x) * sy - (c.y - a.y) * sx) / den;
  const u = ((c.x - a.x) * ry - (c.y - a.y) * rx) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { x: a.x + rx * t, y: a.y + ry * t };
}

/** shortest distance between segments ab and cd, with the closest points p (on ab) and q (on cd) */
export function segSeg(a: Point, b: Point, c: Point, d: Point): { d: number; p: Point; q: Point } {
  const x = segIntersection(a, b, c, d);
  if (x) return { d: 0, p: x, q: x };
  let best: { d: number; p: Point; q: Point } | null = null;
  const tries: [Point, Point, Point, boolean][] = [[a, c, d, false], [b, c, d, false], [c, a, b, true], [d, a, b, true]];
  for (const [p, s1, s2, swap] of tries) {
    const q = closestOnSeg(p, s1, s2);
    if (!best || q.d < best.d) best = swap ? { d: q.d, p: { x: q.x, y: q.y }, q: p } : { d: q.d, p, q: { x: q.x, y: q.y } };
  }
  return best!;
}

/** where the line through a, b meets the line through c, d (null when parallel) */
export function lineMeet(a: Point, b: Point, c: Point, d: Point): Point | null {
  const rx = b.x - a.x;
  const ry = b.y - a.y;
  const qx = d.x - c.x;
  const qy = d.y - c.y;
  const den = rx * qy - ry * qx;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((c.x - a.x) * qy - (c.y - a.y) * qx) / den;
  return { x: a.x + rx * t, y: a.y + ry * t };
}

export function polyLen(pts: Point[]): number {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += dist(pts[i - 1], pts[i]);
  return l;
}

export function polyArea(pts: Point[]): number {
  let a = 0;
  for (let i = 0, n = pts.length; i < n; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % n];
    a += p.x * q.y - q.x * p.y;
  }
  return Math.abs(a) / 2;
}

export function meanPt(pts: Point[]): Point {
  let x = 0;
  let y = 0;
  for (const p of pts) {
    x += p.x;
    y += p.y;
  }
  return { x: x / pts.length, y: y / pts.length };
}

export function polyCentroid(pts: Point[]): Point {
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0, n = pts.length; i < n; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % n];
    const f = p.x * q.y - q.x * p.y;
    a += f;
    cx += (p.x + q.x) * f;
    cy += (p.y + q.y) * f;
  }
  return Math.abs(a) < 1e-9 ? meanPt(pts) : { x: cx / (3 * a), y: cy / (3 * a) };
}

export function pointInPoly(p: Point, pts: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i];
    const b = pts[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

export function bboxPts(pts: Disc[], pad = 0): Box {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of pts) {
    const r = (p.r ?? 0) + pad;
    if (p.x - r < x0) x0 = p.x - r;
    if (p.y - r < y0) y0 = p.y - r;
    if (p.x + r > x1) x1 = p.x + r;
    if (p.y + r > y1) y1 = p.y + r;
  }
  return { x0, y0, x1, y1 };
}

export function convexHull(points: Point[]): Point[] {
  const p = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (p.length < 3) return p;
  const cross = (o: Point, a: Point, b: Point) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: Point[] = [];
  const upper: Point[] = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

/** points every `step` along a polyline (the last point kept) */
export function resample(pts: Point[], step: number): Point[] {
  const out: Point[] = [{ x: pts[0].x, y: pts[0].y }];
  if (pts.length < 2) return out;
  let need = step;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const l = dist(a, b);
    let pos = 0;
    while (l - pos >= need) {
      pos += need;
      const t = pos / l;
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      need = step;
    }
    need -= l - pos;
  }
  const last = pts[pts.length - 1];
  if (dist(out[out.length - 1], last) > step * 0.25) out.push({ x: last.x, y: last.y });
  return out;
}

/** Chaikin corner cutting: each pass replaces every corner by two points at 1/4 and 3/4 */
export function chaikin(pts: Point[], iters: number, closed: boolean): Point[] {
  let p = pts;
  for (let k = 0; k < iters; k++) {
    const n = p.length;
    if (n < 3) return p;
    const q: Point[] = [];
    if (!closed) q.push(p[0]);
    const m = closed ? n : n - 1;
    for (let i = 0; i < m; i++) {
      const a = p[i];
      const b = p[(i + 1) % n];
      q.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 }, { x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 });
    }
    if (!closed) q.push(p[n - 1]);
    p = q;
  }
  return p;
}

/** Ramer–Douglas–Peucker: the indices of the points kept */
export function rdpIdx(pts: Point[], eps: number): number[] {
  if (pts.length < 3) return pts.map((_, i) => i);
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop()!;
    let md = -1;
    let mi = -1;
    for (let k = i + 1; k < j; k++) {
      const d = closestOnSeg(pts[k], pts[i], pts[j]).d;
      if (d > md) {
        md = d;
        mi = k;
      }
    }
    if (md > eps) {
      keep[mi] = 1;
      stack.push([i, mi], [mi, j]);
    }
  }
  const out: number[] = [];
  for (let k = 0; k < pts.length; k++) if (keep[k]) out.push(k);
  return out;
}

export const rdp = (pts: Point[], eps: number): Point[] => rdpIdx(pts, eps).map((i) => pts[i]);

export function rdpClosed(pts: Point[], eps: number): Point[] {
  const n = pts.length;
  if (n < 4) return pts.slice();
  let fi = 0;
  let fd = -1;
  for (let k = 1; k < n; k++) {
    const d = dist(pts[0], pts[k]);
    if (d > fd) {
      fd = d;
      fi = k;
    }
  }
  const a = rdp(pts.slice(0, fi + 1), eps);
  const b = rdp([...pts.slice(fi), pts[0]], eps);
  return [...a.slice(0, -1), ...b.slice(0, -1)];
}

export function minEdge(pts: Point[], closed: boolean): number {
  let m = Infinity;
  const n = pts.length;
  for (let i = 0; i < (closed ? n : n - 1); i++) m = Math.min(m, dist(pts[i], pts[(i + 1) % n]));
  return m;
}

/** a polyline walked by arc length: position and unit tangent at any distance from the start */
export interface PathSampler {
  L: number;
  at(s: number): { x: number; y: number; tx: number; ty: number };
}

export function sampler(path: Point[]): PathSampler {
  const cum = [0];
  for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + dist(path[i - 1], path[i]));
  const total = cum[cum.length - 1];
  return {
    L: total,
    at(s: number) {
      s = clamp(s, 0, total);
      let lo = 0;
      let hi = cum.length - 1;
      while (hi - lo > 1) {
        const m = (lo + hi) >> 1;
        if (cum[m] <= s) lo = m;
        else hi = m;
      }
      const a = path[lo];
      const b = path[Math.min(lo + 1, path.length - 1)];
      const t = (s - cum[lo]) / (cum[hi] - cum[lo] || 1);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const l = len(dx, dy) || 1;
      return { x: a.x + dx * t, y: a.y + dy * t, tx: dx / l, ty: dy / l };
    },
  };
}

/** freehand strokes are smoothed; straight pieces (sharp) keep their corners */
export const smoothPath = (pts: Point[], sharp?: boolean): Point[] =>
  pts.length <= 2 || sharp ? pts.map((p) => ({ x: p.x, y: p.y })) : chaikin(rdp(pts, 1.5), 2, false);

/** p turned by angle a around c */
export function rotPt(q: Point, c: Point, a: number): Point {
  const co = cos(a);
  const si = sin(a);
  const dx = q.x - c.x;
  const dy = q.y - c.y;
  return { x: c.x + dx * co - dy * si, y: c.y + dx * si + dy * co };
}

/** n points on a circle */
export function ringOf(c: Point, r: number, n = 40, a0 = 0): Point[] {
  return Array.from({ length: n }, (_, i) => ({ x: c.x + cos(a0 + (i / n) * TAU) * r, y: c.y + sin(a0 + (i / n) * TAU) * r }));
}
