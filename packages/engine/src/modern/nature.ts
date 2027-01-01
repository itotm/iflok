// Generators of the natural elements and of the lines: element parameters +
// shape seed + look seed -> model. A model is the skeleton (its `foot`, which
// becomes the footprint) and everything the drawing needs, already laid out:
// outlines, colours (CSS strings), details. The drawing reads models and never
// generates anything. Ported from the study page of the editor (round 5).
//
// Rules for everything here: pure functions; the shape seed decides the
// skeleton and nothing else, the look seed only the drawing (so "new look"
// keeps the footprint, D40); random draws are taken in normalised units and
// scaled, so resizing keeps the shape; only exact arithmetic and detmath
// (the look too: it must be the same on every reload and browser).

import type { Point } from "../level.ts";
import { cos, pow, sin } from "../detmath.ts";
import type { FlowersParams, HayParams, LineParams, PenParams, RockParams, RocksParams, StreamParams, TreeParams, TreeSpecies, WallParams, WaterParams, WoodParams } from "./format.ts";
import type { ModelBase, RawFoot } from "./foot.ts";
import {
  TAU, asin, bboxPts, chaikin, clamp, closestOnSeg, convexHull, dist, len, meanPt, minEdge, polyLen, rdp, resample, sampler,
  segIntersection, smoothPath, type Box,
} from "./geom.ts";
import { hsl, rng, subSeed, u32, type Rnd } from "./random.ts";
import { FOOTPRINT_RULES, GENC, HALF_W, PEN_GATE, PEN_POST, STREAM_W, THIN_WALL, penGateMax } from "./rules.ts";

/** what a generator may need from the level besides the element */
export interface GenContext {
  /** the largest passable width of the animals of the level (rules.ts passWidthFor): the entrance of a pen is never narrower */
  passW: number;
}

type Disc = Point & { r: number };

// ---------------------------------------------------------------- scatter

interface ScatterCfg {
  rmin: number;
  rmax: number;
  pow: number;
  /** spacing factor on the radii (trees overlap their crowns: 0.74) */
  k: number;
  /** least gap between pieces */
  gap: number;
  /** area per candidate: smaller is denser */
  cell: number;
  /** passable width: two pieces either touch or leave at least this between them */
  snap?: number;
}

export interface ScatterItem extends Disc {
  seed: number;
}

/**
 * dart throwing along a stroke `w` wide: big pieces first, then smaller ones.
 * With cfg.snap, a candidate in the band between touching and the passable
 * width is moved to touch its nearest neighbour, or dropped. The stroke is
 * done chunk by chunk with one sub-seed per chunk, so painting on leaves what
 * is already there unchanged.
 */
export function scatter(pts: Point[], w: number, seed: number, cfg: ScatterCfg): ScatterItem[] {
  const items: ScatterItem[] = [];
  const gapTo = (o: Disc, x: number, y: number, r: number) => len(o.x - x, o.y - y) - (o.r + r) * cfg.k;
  const fits = (x: number, y: number, r: number) => {
    for (const o of items) {
      const g = gapTo(o, x, y, r);
      if (cfg.snap) {
        if (g < -0.18 * Math.min(o.r, r) || (g > 0.01 && g < cfg.snap)) return false;
      } else if (g < cfg.gap) return false;
    }
    return true;
  };
  const place = (cs: ScatterItem[]) => {
    cs.sort((a, b) => b.r - a.r);
    for (const c of cs) {
      if (cfg.snap && items.length) {
        let near: ScatterItem | null = null;
        let ng = Infinity;
        for (const o of items) {
          const g = gapTo(o, c.x, c.y, c.r);
          if (g < ng) {
            ng = g;
            near = o;
          }
        }
        if (near && ng > 0.01 && ng < cfg.snap) {
          const d = len(c.x - near.x, c.y - near.y) || 1;
          const want = (near.r + c.r) * cfg.k - 1.5;
          c.x = near.x + ((c.x - near.x) / d) * want;
          c.y = near.y + ((c.y - near.y) / d) * want;
        }
      }
      if (fits(c.x, c.y, c.r)) items.push(c);
    }
  };
  const radius = (rnd: Rnd) => cfg.rmin + (cfg.rmax - cfg.rmin) * pow(rnd(), cfg.pow);
  if (pts.length < 2 || polyLen(pts) < 4) {
    // a single dab: a round patch of diameter w
    const rnd = rng(seed);
    const c0 = pts[0];
    const cs: ScatterItem[] = [];
    const n = Math.max(2, Math.round((Math.PI * w * w) / 4 / cfg.cell) * 2);
    for (let i = 0; i < n; i++) {
      const a = rnd() * TAU;
      const r = (Math.sqrt(rnd()) * w) / 2;
      cs.push({ x: c0.x + cos(a) * r, y: c0.y + sin(a) * r, r: radius(rnd), seed: u32(rnd) });
    }
    place(cs);
    return items;
  }
  const path = resample(pts, 8);
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i];
    const b = path[i + 1];
    const l = dist(a, b) || 1;
    const nx = -(b.y - a.y) / l;
    const ny = (b.x - a.x) / l;
    const rnd = rng(subSeed(seed, i));
    const n = Math.max(1, Math.round((l * w) / cfg.cell));
    const cs: ScatterItem[] = [];
    for (let k = 0; k < n; k++) {
      const t = rnd();
      const o = (rnd() - 0.5) * w;
      cs.push({ x: a.x + (b.x - a.x) * t + nx * o, y: a.y + (b.y - a.y) * t + ny * o, r: radius(rnd), seed: u32(rnd) });
    }
    place(cs);
  }
  return items;
}

// ---------------------------------------------------------------- trees

/** a broadleaf tree from above: a lobed crown, a lighter inner crown up-left, highlights */
export interface BroadTreeModel extends ModelBase {
  sp: "broad";
  x: number;
  y: number;
  R: number;
  trunkR: number;
  crown: Point[];
  inner: Point[];
  hi: Disc[];
  col: { dark: string; light: string; hi: string; edge: string };
}

/** a fir from above: tiers of uneven points narrowing towards the top */
export interface FirTreeModel extends ModelBase {
  sp: "fir";
  x: number;
  y: number;
  R: number;
  trunkR: number;
  crown: Point[];
  layers: { pts: Point[]; col: string }[];
  edge: string;
  top: Disc & { col: string };
}

/** a bare tree (or early spring): branches forking outwards, thin enough to see through; a few leaves sometimes */
export interface BareTreeModel extends ModelBase {
  sp: "bare";
  x: number;
  y: number;
  R: number;
  trunkR: number;
  segs: { x1: number; y1: number; x2: number; y2: number; w: number }[];
  leaves: (Disc & { col: string })[];
  col: string;
}

export type TreeModel = BroadTreeModel | FirTreeModel | BareTreeModel;

/** the trunk of a tree of crown radius r (as the tree generators, which get the rounded radius) */
export const trunkOf = (r: number): number => Math.max(4, Math.round(Math.round(r) * 0.24));

function trunkFoot(p: { x: number; y: number }, trunkR: number, exact: boolean): RawFoot[] {
  return [exact ? { t: "circle", x: p.x, y: p.y, r: trunkR, exact: true } : { t: "circle", x: p.x, y: p.y, r: trunkR }];
}

function genBroad(p: TreeParams, look: number): BroadTreeModel {
  const rnd = rng(look);
  const R = p.r;
  rnd(); // the draw of the old spiky variant, kept so that the looks stay
  const n = 5 + Math.floor(rnd() * 4);
  const ph = rnd() * TAU;
  const amps = Array.from({ length: n }, () => 0.6 + rnd() * 0.8);
  const ell = rnd() * 0.07;
  const ella = rnd() * TAU;
  const depth = 0.16;
  const crown: Point[] = [];
  const N = 96;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * TAU;
    let u = (((a - ph) / TAU) * n) % n;
    if (u < 0) u += n;
    const k = Math.floor(u);
    const fr = u - k;
    const bump = pow(sin(fr * Math.PI), 0.7);
    const r = R * (1 - depth + (depth * bump * amps[k]) / 1.4) * (1 + ell * cos(2 * (a - ella)));
    crown.push({ x: p.x + cos(a) * r, y: p.y + sin(a) * r });
  }
  const ox = -R * (0.06 + rnd() * 0.08);
  const oy = -R * (0.06 + rnd() * 0.08);
  const sc = 0.82 + rnd() * 0.06;
  const inner = crown.map((q) => ({ x: p.x + (q.x - p.x) * sc + ox, y: p.y + (q.y - p.y) * sc + oy }));
  const hi: Disc[] = [];
  const nh = 2 + Math.floor(rnd() * 3);
  for (let i = 0; i < nh; i++) {
    const a = -2.3 + (rnd() - 0.5) * 1.6;
    const d = R * (0.2 + rnd() * 0.32);
    hi.push({ x: p.x + cos(a) * d, y: p.y + sin(a) * d, r: R * (0.1 + rnd() * 0.1) });
  }
  const hue = 126 + (rnd() - 0.5) * 20;
  const sat = 45 + rnd() * 17;
  const L = 26 + rnd() * 7;
  const dl = 15 + rnd() * 8;
  const trunkR = p.trunk ? p.trunk : trunkOf(R);
  return {
    sp: "broad", x: p.x, y: p.y, R, trunkR, crown, inner, hi,
    col: { dark: hsl(hue, sat, L), light: hsl(hue - 4, sat - 5, L + dl), hi: hsl(hue - 8, sat - 10, L + dl + 12, 0.55), edge: hsl(hue, sat, 11) },
    foot: trunkFoot(p, trunkR, !!p.trunk),
    bbox: bboxPts(crown, 2),
  };
}

function genFir(p: TreeParams, look: number): FirTreeModel {
  const rnd = rng(look);
  const R = p.r;
  const tiers = Math.max(3, Math.min(5, Math.round(R / 11) + Math.floor(rnd() * 2)));
  const hue = 156 + rnd() * 26;
  const sat = 26 + rnd() * 20;
  const L0 = 13 + rnd() * 7;
  const asymA = rnd() * TAU;
  const asym = 0.06 + rnd() * 0.16; // a few longer branches on one side
  const lean = { x: cos(rnd() * TAU) * R * 0.05, y: sin(rnd() * TAU) * R * 0.05 };
  const layers: { pts: Point[]; col: string }[] = [];
  for (let t = 0; t < tiers; t++) {
    const fr = t / tiers;
    const ro = R * (1 - fr * 0.82) * (0.94 + rnd() * 0.08);
    const cx = p.x + lean.x * fr * 2 + (rnd() - 0.5) * R * 0.05;
    const cy = p.y + lean.y * fr * 2 + (rnd() - 0.5) * R * 0.05;
    const k = 6 + Math.floor(rnd() * 6);
    const rot = rnd() * TAU;
    const step = TAU / k;
    const angs = Array.from({ length: k }, (_, i) => rot + (i + (rnd() - 0.5) * 0.55) * step).sort((a, b) => a - b);
    const pts: Point[] = [];
    for (let i = 0; i < k; i++) {
      const a = angs[i];
      const b = i + 1 < k ? angs[i + 1] : angs[0] + TAU;
      const side = 1 + asym * cos(a - asymA) * (t === 0 ? 1.4 : 0.8);
      const l = ro * (0.8 + rnd() * 0.28) * side;
      pts.push({ x: cx + cos(a) * l, y: cy + sin(a) * l });
      const m = (a + b) / 2 + (rnd() - 0.5) * step * 0.2;
      const ri = ro * (t === 0 ? 0.58 + rnd() * 0.12 : 0.5 + rnd() * 0.14) * (1 + asym * 0.5 * cos(m - asymA));
      pts.push({ x: cx + cos(m) * ri, y: cy + sin(m) * ri });
    }
    layers.push({ pts, col: hsl(hue + (rnd() - 0.5) * 12, sat + (rnd() - 0.5) * 8, L0 + t * (4.5 + rnd() * 3) + rnd() * 2) });
  }
  const trunkR = p.trunk ? p.trunk : trunkOf(R);
  const tc = meanPt(layers[layers.length - 1].pts);
  return {
    sp: "fir", x: p.x, y: p.y, R, trunkR, crown: layers[0].pts, layers, edge: hsl(hue, sat, 8),
    top: { x: tc.x - R * 0.03, y: tc.y - R * 0.04, r: Math.max(1.5, R * (0.06 + rnd() * 0.05)), col: hsl(hue - 12, sat + 8, L0 + 26 + rnd() * 6) },
    foot: trunkFoot(p, trunkR, !!p.trunk),
    bbox: bboxPts(layers[0].pts, 2),
  };
}

function genBare(p: TreeParams, look: number): BareTreeModel {
  const rnd = rng(look);
  const R = p.r;
  const trunkR = p.trunk ? p.trunk : trunkOf(R);
  const n = 5 + Math.floor(rnd() * 4);
  const a0 = rnd() * TAU;
  const levels = R > 26 ? 3 : 2;
  const segs: BareTreeModel["segs"] = [];
  const tips: Point[] = [];
  const grow = (x: number, y: number, a: number, l: number, w: number, lvl: number): void => {
    const x2 = x + cos(a) * l;
    const y2 = y + sin(a) * l;
    segs.push({ x1: x, y1: y, x2, y2, w });
    if (lvl === 0) {
      tips.push({ x: x2, y: y2 });
      return;
    }
    const forks = rnd() < 0.3 ? 3 : 2;
    for (let i = 0; i < forks; i++) {
      const da = forks === 2 ? (i ? 1 : -1) * (0.25 + rnd() * 0.35) : (i - 1) * (0.35 + rnd() * 0.25);
      grow(x2, y2, a + da, l * (0.55 + rnd() * 0.2), w * 0.62, lvl - 1);
    }
  };
  const first = R * (levels === 3 ? 0.4 : 0.48);
  for (let i = 0; i < n; i++) {
    const a = a0 + ((i + (rnd() - 0.5) * 0.6) / n) * TAU;
    grow(p.x + cos(a) * trunkR * 0.6, p.y + sin(a) * trunkR * 0.6, a, first * (0.9 + rnd() * 0.2), Math.max(1.4, R * 0.065), levels);
  }
  const leaves: BareTreeModel["leaves"] = [];
  if (rnd() < 0.6) {
    const lh = 82 + rnd() * 20;
    for (const t of tips) {
      const nl = Math.floor(rnd() * 3);
      for (let i = 0; i < nl; i++) {
        leaves.push({ x: t.x + (rnd() - 0.5) * 5, y: t.y + (rnd() - 0.5) * 5, r: 1.1 + rnd() * 1, col: hsl(lh + rnd() * 10, 55 + rnd() * 15, 58 + rnd() * 12) });
      }
    }
  }
  return {
    sp: "bare", x: p.x, y: p.y, R, trunkR, segs, leaves, col: hsl(25 + rnd() * 10, 25 + rnd() * 15, 22 + rnd() * 8),
    foot: trunkFoot(p, trunkR, !!p.trunk),
    bbox: bboxPts([...tips, { x: p.x, y: p.y, r: trunkR }], 2),
  };
}

export function genTree(p: TreeParams, _shape: number, look: number): TreeModel {
  return p.sp === "fir" ? genFir(p, look) : p.sp === "bare" ? genBare(p, look) : genBroad(p, look);
}

// ---------------------------------------------------------------- rocks

/** the skeleton of a rock, which is its footprint: a circle, a convex 6-10-gon with sides of at least GENC.minSeg, or a capsule */
export type RockSkeleton =
  | { type: "circle"; x: number; y: number; r: number }
  | { type: "poly"; pts: Point[] }
  | { type: "capsule"; a: Point; b: Point; r: number };

export interface RockModel extends ModelBase {
  x: number;
  y: number;
  r: number;
  /** the drawn outline, within about 2 points of the skeleton */
  pts: Point[];
  crack: Point[] | null;
  sk: RockSkeleton;
  /** a shaded disc clipped to the outline (lower right) */
  shade: Disc;
  col: { fill: string; shade: string; edge: string };
}

function rockSkeleton(p: { x: number; y: number; r: number }, seed: number, exact: boolean): RockSkeleton {
  if (exact) return { type: "circle", x: p.x, y: p.y, r: p.r };
  const rnd = rng(seed);
  const r = p.r;
  const pick = rnd();
  const ang = rnd() * TAU;
  const thick = 0.45 + rnd() * 0.25;
  const kr = rnd();
  const rad = Array.from({ length: 10 }, () => 0.84 + rnd() * 0.16);
  const jit = Array.from({ length: 10 }, () => (rnd() - 0.5) * 0.4);
  if (r > GENC.smallR && pick < 0.3) {
    const cr = r * thick;
    const hl = r - cr;
    if (2 * hl >= GENC.minSeg) {
      return { type: "capsule", a: { x: p.x - cos(ang) * hl, y: p.y - sin(ang) * hl }, b: { x: p.x + cos(ang) * hl, y: p.y + sin(ang) * hl }, r: cr };
    }
  }
  if (r > GENC.smallR && pick < 0.8) {
    for (let k = 6 + Math.floor(kr * 5); k >= 6; k--) {
      const pts = convexHull(Array.from({ length: k }, (_, i) => {
        const a = ang + ((i + jit[i]) / k) * TAU;
        return { x: p.x + cos(a) * r * rad[i], y: p.y + sin(a) * r * rad[i] };
      }));
      if (pts.length >= 6 && minEdge(pts, true) >= GENC.minSeg) return { type: "poly", pts };
    }
  }
  return { type: "circle", x: p.x, y: p.y, r: r * 0.96 };
}

/** distance from the centre c to the skeleton's edge along a direction */
function skeletonRadius(sk: RockSkeleton, c: Point, ux: number, uy: number): number {
  if (sk.type === "circle") return sk.r;
  if (sk.type === "poly") {
    let best = 0;
    const far = { x: c.x + ux * 1e4, y: c.y + uy * 1e4 };
    for (let i = 0; i < sk.pts.length; i++) {
      const x = segIntersection(c, far, sk.pts[i], sk.pts[(i + 1) % sk.pts.length]);
      if (x) best = Math.max(best, dist(c, x));
    }
    return best;
  }
  let lo = 0;
  let hi = dist(sk.a, sk.b) + sk.r * 2 + 2;
  for (let i = 0; i < 24; i++) {
    const m = (lo + hi) / 2;
    if (closestOnSeg({ x: c.x + ux * m, y: c.y + uy * m }, sk.a, sk.b).d < sk.r) lo = m;
    else hi = m;
  }
  return lo;
}

export function genRock(p: RockParams, shape: number, look: number): RockModel {
  const sk = rockSkeleton(p, shape, !!p.exact);
  // the drawing: a noisy band within about GENC.band points of the skeleton
  const rnd = rng(look);
  const N = p.r > 12 ? 36 : 24;
  const hs = [2, 3, 4, 5, 6].map((k) => ({ k, a: rnd() / k, ph: rnd() * TAU }));
  const sum = hs.reduce((s, h) => s + h.a, 0) || 1;
  const amp = (2.1 * Math.min(1, p.r / 12)) / sum;
  const bias = -0.9 * Math.min(1, p.r / 12);
  const ring: Point[] = [];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * TAU;
    const ux = cos(a);
    const uy = sin(a);
    let n = bias;
    for (const h of hs) n += h.a * amp * sin(h.k * a + h.ph);
    const r = Math.max(1.5, skeletonRadius(sk, p, ux, uy) + n);
    ring.push({ x: p.x + ux * r, y: p.y + uy * r });
  }
  // the drawing hugs the skeleton: never more than 2 pt inside it nor 1.5 pt outside, also where the smoothing cuts a corner
  const pts = chaikin(ring, 1, true).map((q) => {
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const d = len(dx, dy) || 1e-6;
    const sr = skeletonRadius(sk, p, dx / d, dy / d);
    const dd = clamp(d, sr - 2, sr + 1.5);
    return { x: p.x + (dx / d) * dd, y: p.y + (dy / d) * dd };
  });
  const hue = 30 + rnd() * 25;
  const sat = 3 + rnd() * 10;
  const L = 82 + rnd() * 9;
  const sha = Math.PI / 4 + (rnd() - 0.5) * 0.8;
  let crack: Point[] | null = null;
  if (p.r > 9 && rnd() < 0.45) {
    const a = rnd() * TAU;
    const c1 = { x: p.x + cos(a) * p.r * 0.6, y: p.y + sin(a) * p.r * 0.6 };
    const b = a + Math.PI + (rnd() - 0.5) * 1.2;
    crack = [c1, { x: p.x + (rnd() - 0.5) * p.r * 0.3, y: p.y + (rnd() - 0.5) * p.r * 0.3 }, { x: p.x + cos(b) * p.r * 0.3, y: p.y + sin(b) * p.r * 0.3 }];
  }
  const foot: RawFoot = sk.type === "circle" ? { t: "circle", x: sk.x, y: sk.y, r: sk.r, ...(p.exact ? { exact: true } : {}) }
    : sk.type === "poly" ? { t: "poly", pts: sk.pts.map((q) => ({ x: q.x, y: q.y })) }
    : { t: "capsule", a: { ...sk.a }, b: { ...sk.b }, r: sk.r };
  return {
    x: p.x, y: p.y, r: p.r, pts, crack, sk,
    shade: { x: p.x + cos(sha) * p.r * 0.6, y: p.y + sin(sha) * p.r * 0.6, r: p.r * 0.9 },
    col: { fill: hsl(hue, sat, L), shade: hsl(hue, sat + 2, L - 18), edge: "#2b2b2b" },
    foot: [foot],
    bbox: bboxPts(pts, 4),
  };
}

export interface RocksModel extends ModelBase {
  /** drawn top to bottom */
  rocks: RockModel[];
}

export function genRocks(p: RocksParams, shape: number, look: number): RocksModel {
  const items = scatter(p.pts, p.w, shape, {
    rmin: p.rmin, rmax: Math.max(p.rmin, p.rmax), pow: 1.4, k: 1, gap: 2, cell: p.gap ? 45 : 110, snap: p.gap || 0,
  });
  const rocks = items.map((it, i) => genRock({ x: it.x, y: it.y, r: it.r }, it.seed, subSeed(look, i))).sort((a, b) => a.y - b.y);
  return {
    rocks,
    foot: rocks.flatMap((r) => r.foot),
    bbox: rocks.length ? bboxPts(rocks.flatMap((r) => [{ x: r.bbox.x0, y: r.bbox.y0 }, { x: r.bbox.x1, y: r.bbox.y1 }])) : bboxPts(p.pts, 4),
  };
}

// ---------------------------------------------------------------- wood

export interface WoodModel extends ModelBase {
  sp: TreeSpecies;
  /** drawn top to bottom */
  trees: TreeModel[];
}

/**
 * so that no gap between two trunks is a trap, a trunk whose gap to one
 * already placed would fall between the weld and the passable width W is
 * moved out to W, or in to a welded gap, or left out (D47)
 */
function spaceTrunks(items: ScatterItem[], W: number, weld: number): ScatterItem[] {
  const kept: ScatterItem[] = [];
  const bad = (c: ScatterItem) => kept.find((o) => {
    const g = len(o.x - c.x, o.y - c.y) - trunkOf(o.r) - trunkOf(c.r);
    return g > weld - 0.5 && g < W;
  });
  for (const c of items) {
    const o = bad(c);
    if (!o) {
      kept.push(c);
      continue;
    }
    const d = len(c.x - o.x, c.y - o.y) || 1;
    const ux = (c.x - o.x) / d;
    const uy = (c.y - o.y) / d;
    const rr = trunkOf(o.r) + trunkOf(c.r);
    const out = { ...c, x: o.x + ux * (rr + W + 1), y: o.y + uy * (rr + W + 1) };
    const inn = { ...c, x: o.x + ux * (rr + weld * 0.5), y: o.y + uy * (rr + weld * 0.5) };
    if (!bad(out)) kept.push(out);
    else if (!bad(inn)) kept.push(inn);
  }
  return kept;
}

export function genWood(p: WoodParams, shape: number, look: number): WoodModel {
  const items0 = scatter(p.pts, p.w, shape, { rmin: p.rmin, rmax: Math.max(p.rmin, p.rmax), pow: 1.3, k: p.sp === "bare" ? 0.8 : 0.74, gap: 0, cell: 300 });
  const items = spaceTrunks(items0, p.gap, FOOTPRINT_RULES.weldGap);
  const trees = items.map((it, i) => genTree({ x: it.x, y: it.y, r: Math.round(it.r), sp: p.sp }, it.seed, subSeed(look, i))).sort((a, b) => a.y - b.y);
  return {
    sp: p.sp,
    trees,
    foot: trees.flatMap((t) => t.foot),
    bbox: trees.length ? bboxPts(trees.map((t) => ({ x: t.x, y: t.y, r: t.R + 3 }))) : bboxPts(p.pts, 4),
  };
}

// ---------------------------------------------------------------- flowers

export type FlowerItem =
  | { t: "tuft"; x: number; y: number; blades: Point[]; col: string }
  | { t: "flower"; x: number; y: number; r: number; petals: number; rot: number; col: string };

export interface FlowersModel extends ModelBase {
  items: FlowerItem[];
}

export function genFlowers(p: FlowersParams, shape: number, look: number): FlowersModel {
  const rmin = p.rmin ?? 3;
  const items = p.one ? [{ x: p.pts[0].x, y: p.pts[0].y, r: p.r ?? 4 + rng(shape)() * 3, seed: shape }]
    : scatter(p.pts, p.w, shape, { rmin, rmax: Math.max(rmin, p.rmax ?? 7), pow: 1.4, k: 1, gap: 2, cell: 70 });
  const COLS = ["#ffffff", "#fff27a", "#ffb3d1", "#c9a6ff", "#a9d8ff", "#ffffff", "#fff27a"];
  const out: FlowerItem[] = items.map((it, i) => {
    const rnd = rng(subSeed(look, i));
    if (p.one || rnd() < 0.55) {
      const n = 4 + Math.floor(rnd() * 4);
      const blades: Point[] = [];
      for (let b = 0; b < n; b++) {
        const a = -Math.PI / 2 + (rnd() - 0.5) * 2.2;
        const l = it.r * (1.1 + rnd() * 0.9);
        blades.push({ x: it.x + cos(a) * l, y: it.y + sin(a) * l });
      }
      return { t: "tuft", x: it.x, y: it.y, blades, col: hsl(95 + rnd() * 40, 40 + rnd() * 20, 28 + rnd() * 22) };
    }
    return { t: "flower", x: it.x, y: it.y, r: it.r * 0.6, petals: 5 + Math.floor(rnd() * 2), rot: rnd() * TAU, col: COLS[Math.floor(rnd() * COLS.length)] };
  });
  return { items: out, foot: [], bbox: out.length ? bboxPts(out.map((o) => ({ x: o.x, y: o.y, r: 8 }))) : bboxPts(p.pts, 6) };
}

// ---------------------------------------------------------------- lines

export interface WallModel extends ModelBase {
  /** the centre line, smoothed for a freehand stroke */
  path: Point[];
  /** face to face */
  w: number;
  /** seed of its stones: they are laid by the drawing, for all the walls that touch together (D98) */
  look: number;
}

export interface FenceModel extends ModelBase {
  path: Point[];
  posts: (Disc & { col: string; s: number })[];
  spans: { pts: Point[]; col: string }[];
}

export interface HedgeModel extends ModelBase {
  path: Point[];
  /** leafy discs along the line; hedges that touch are drawn fused (D48): see hedgeGroups in scene.ts */
  bumps: (Disc & { h: number; l: number })[];
}

const lineFoot = (path: Point[], rad: number, p: LineParams): RawFoot[] =>
  [p.exact ? { t: "line", pts: path.map((q) => ({ ...q })), rad: p.thick ? rad : 0, exact: true } : { t: "line", pts: path.map((q) => ({ ...q })), rad }];

/** the radius of the capsules that make the corners of a wide wall square */
const CORNER_R = 4;

/**
 * the corners of a wall, which is drawn with square ends and sharp bends: its
 * capsules are round there, so from each end and each bend a thin one goes
 * out to the corner. A thin wall needs none: they would add two points
 */
function wallCorners(path: Point[], h: number): { a: Point; b: Point; r: number }[] {
  const out: { a: Point; b: Point; r: number }[] = [];
  if (h < 2 * CORNER_R - 1) return out;
  const n = path.length;
  const dir = (a: Point, b: Point) => {
    const l = dist(a, b) || 1;
    return { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
  };
  const k = h - CORNER_R;
  const ring = n > 3 && dist(path[0], path[n - 1]) < 0.5;
  for (const [p, q] of ring ? [] : [[path[0], path[1]], [path[n - 1], path[n - 2]]]) {
    const t = dir(q, p);
    for (const s of [-1, 1]) out.push({ a: { ...p }, b: { x: p.x + (t.x - s * t.y) * k, y: p.y + (t.y + s * t.x) * k }, r: CORNER_R });
  }
  for (let i = ring ? 0 : 1; i < n - 1; i++) {
    const u = dir(path[i ? i - 1 : n - 2], path[i]);
    const v = dir(path[i], path[i + 1]);
    const c = u.x * v.x + u.y * v.y;
    if (c > 0.87 || c < -0.7) continue; // nearly straight, or so sharp that the drawing cuts the corner
    // towards the outer corner: from the axis to it, h / cos(half the turn)
    const m = len(u.x - v.x, u.y - v.y);
    const d = k / Math.sqrt((1 + c) / 2);
    out.push({ a: { ...path[i] }, b: { x: path[i].x + ((u.x - v.x) / m) * d, y: path[i].y + ((u.y - v.y) / m) * d }, r: CORNER_R });
  }
  return out;
}

/** the box of a wall: its corners stick out of the path by w / √2 */
export const wallBox = (m: { path: Point[]; w: number }): Box => bboxPts(m.path, m.w * 0.71 + 2);

export function genWall(p: WallParams, _shape: number, look: number): WallModel {
  const path = smoothPath(p.pts, p.sharp || p.exact);
  const w = p.w ?? THIN_WALL;
  const foot = lineFoot(path, w / 2, p);
  const line = foot[0];
  if (line.t === "line" && line.rad) line.corners = wallCorners(path, w / 2);
  return { path, w, look, foot, bbox: wallBox({ path, w }) };
}

export function genFence(p: LineParams, _shape: number, look: number): FenceModel {
  const rnd = rng(look);
  const path = smoothPath(p.pts, p.sharp || p.exact);
  const S = sampler(path);
  const posts: FenceModel["posts"] = [];
  const spans: FenceModel["spans"] = [];
  let s = 0;
  for (;;) {
    const c = S.at(s);
    posts.push({ x: c.x, y: c.y, r: 2.7 + rnd() * 0.9, col: hsl(26 + rnd() * 8, 38 + rnd() * 15, 34 + rnd() * 14), s });
    if (s >= S.L) break;
    s = Math.min(S.L, s + 17 + rnd() * 9);
    if (S.L - s < 8) s = S.L;
  }
  for (let i = 0; i < posts.length - 1; i++) {
    const pts: Point[] = [];
    for (let q = posts[i].s; q < posts[i + 1].s; q += 4) {
      const a = S.at(q);
      pts.push({ x: a.x, y: a.y });
    }
    const b = S.at(posts[i + 1].s);
    pts.push({ x: b.x, y: b.y });
    spans.push({ pts, col: hsl(24 + rnd() * 8, 45 + rnd() * 10, 28 + rnd() * 10) });
  }
  return { path, posts, spans, foot: lineFoot(path, HALF_W.fence, p), bbox: bboxPts(path, 5) };
}

export function genHedge(p: LineParams, _shape: number, look: number): HedgeModel {
  const rnd = rng(look);
  const path = smoothPath(p.pts, p.sharp || p.exact);
  const S = sampler(path);
  const bumps: HedgeModel["bumps"] = [];
  for (let s = 0; s <= S.L; s += 4.5 + rnd() * 3) {
    const c = S.at(s);
    const off = (rnd() - 0.5) * 2;
    bumps.push({ x: c.x - c.ty * off, y: c.y + c.tx * off, r: 7 + rnd() * 2, h: 108 + rnd() * 26, l: 25 + rnd() * 12 });
  }
  return { path, bumps, foot: lineFoot(path, HALF_W.hedge, p), bbox: bboxPts(path, 13) };
}

// ---------------------------------------------------------------- water and mud

/** one blob of a pond or mud element: radius along angle a is r·(1 + Σ h.a·sin(h.k·(a − rot) + h.ph)) / (1 + sum) */
export interface Blob {
  x: number;
  y: number;
  r: number;
  hs: { k: number; a: number; ph: number }[];
  sum: number;
  /** turned with the element */
  rot: number;
  /** a plain circle (2010 copy): its zone in the engine is that circle */
  exact?: boolean;
}

/** a pond or a mud element: its blobs. The drawing uses the fused patches of all of them (fluids.ts) */
export interface WaterModel extends ModelBase {
  kind: "pond" | "mud";
  blobs: Blob[];
}

function waterBlobs(p: WaterParams, seed: number): Blob[] {
  const rnd = rng(seed);
  const blob = (x: number, y: number, r: number): Blob => {
    const hs = [2, 3, 4, 5].map((k) => ({ k, a: (rnd() * 0.17) / (k * 0.55), ph: rnd() * TAU }));
    return { x, y, r, hs, sum: hs.reduce((s, h) => s + h.a, 0), rot: 0 };
  };
  if (!p.pts || p.pts.length === 0) {
    if (p.exact) return [{ x: p.x ?? 0, y: p.y ?? 0, r: p.r ?? 40, hs: [], sum: 0, rot: 0, exact: true }];
    return [blob(p.x ?? 0, p.y ?? 0, p.r ?? 40)];
  }
  const w = p.w || 80;
  if (p.pts.length < 2 || polyLen(p.pts) < 4) return [blob(p.pts[0].x, p.pts[0].y, w / 2)];
  const path = resample(p.pts, Math.max(8, w * 0.42));
  const out: Blob[] = [];
  for (const q of path) {
    const a = rnd() * TAU;
    const o = rnd() * w * 0.14;
    out.push(blob(q.x + cos(a) * o, q.y + sin(a) * o, (w / 2) * (0.68 + rnd() * 0.4)));
  }
  return out;
}

/** radius of a blob along a direction (never more than b.r) */
export function blobRadius(b: Blob, a: number): number {
  let fr = 1;
  const t = a - b.rot;
  for (const h of b.hs) fr += h.a * sin(h.k * t + h.ph);
  return (b.r * fr) / (1 + b.sum);
}

export function genWater(p: WaterParams, shape: number, _look: number, kind: "pond" | "mud"): WaterModel {
  const blobs = waterBlobs(p, shape);
  return { kind, blobs, foot: [], bbox: bboxPts(blobs.map((b) => ({ x: b.x, y: b.y, r: b.r + 3 }))) };
}

// ---------------------------------------------------------------- stream

export interface StreamModel extends ModelBase {
  /** the course, from upstream to downstream */
  path: Point[];
  /** arrows of the current, every 30 points (x, y and the direction tx, ty) */
  chevrons: { x: number; y: number; tx: number; ty: number }[];
  sparkles: { x: number; y: number; tx: number; ty: number }[];
  pebbles: (Disc & { col: string })[];
  /** width of the drawn water */
  w: number;
  force: number;
}

export function genStream(p: StreamParams, _shape: number, look: number): StreamModel {
  const rnd = rng(look);
  const path = p.exact || p.pts.length === 2 ? p.pts.map((q) => ({ x: q.x, y: q.y })) : chaikin(rdp(p.pts, 2), p.sharp ? 2 : 3, false);
  const S = sampler(path);
  const chevrons: StreamModel["chevrons"] = [];
  const sparkles: StreamModel["sparkles"] = [];
  const pebbles: StreamModel["pebbles"] = [];
  for (let s = 15; s < S.L; s += 30) chevrons.push(S.at(s));
  const ns = Math.floor(S.L / 18);
  for (let i = 0; i < ns; i++) {
    const c = S.at(rnd() * S.L);
    const off = (rnd() - 0.5) * 34;
    const l = 3 + rnd() * 4;
    sparkles.push({ x: c.x - c.ty * off, y: c.y + c.tx * off, tx: c.tx * l, ty: c.ty * l });
  }
  const np = Math.floor(S.L / 25);
  for (let i = 0; i < np; i++) {
    const c = S.at(rnd() * S.L);
    const side = rnd() < 0.5 ? -1 : 1;
    const off = side * (STREAM_W / 2 + 1 + rnd() * 3);
    pebbles.push({ x: c.x - c.ty * off, y: c.y + c.tx * off, r: 1.4 + rnd() * 1.8, col: hsl(40, 5, 70 + rnd() * 20) });
  }
  const force = p.force ?? 2;
  return {
    path, chevrons, sparkles, pebbles, w: STREAM_W, force,
    foot: [{ t: "stream", pts: path.map((q) => ({ ...q })), w: STREAM_W, force, ...(p.exact ? { exact: true } : {}) }],
    bbox: bboxPts(path, STREAM_W / 2 + 5),
  };
}

// ---------------------------------------------------------------- hay

/** a haystack from above, after the 2010 sprites: ragged straw edge, light top, darker crescent low right, a knot */
export interface HayModel extends ModelBase {
  x: number;
  y: number;
  r: number;
  pts: Point[];
  top: Point[];
  knot: Point[];
  col: { light: string; dark: string; knot: string };
}

export function genHay(p: HayParams, _shape: number, look: number): HayModel {
  const rnd = rng(look);
  const R = p.r;
  const N = 90;
  const rag = 0.03 + rnd() * 0.05;
  const pts: Point[] = [];
  const hs = [3, 5, 7].map((k) => ({ k, a: rnd() * 0.025, ph: rnd() * TAU }));
  for (let i = 0; i < N; i++) {
    const a = (i / N) * TAU;
    let fr = 0.95 + (rnd() - 0.5) * rag;
    for (const h of hs) fr += h.a * sin(h.k * a + h.ph);
    pts.push({ x: p.x + cos(a) * R * fr, y: p.y + sin(a) * R * fr });
    if (rnd() < 0.1 + rag * 1.5) {
      const b = a + (0.5 / N) * TAU;
      const l = R * (1.0 + rnd() * (0.04 + rag * 0.8));
      pts.push({ x: p.x + cos(b) * l, y: p.y + sin(b) * l });
    }
  }
  const cres = 0.1 + rnd() * 0.16;
  const top: Point[] = [];
  const ca = -Math.PI * 0.75 + (rnd() - 0.5) * 0.4;
  const tx = p.x + cos(ca) * R * cres;
  const ty = p.y + sin(ca) * R * cres;
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * TAU;
    const fr = 0.93 - cres * 0.25 + (rnd() - 0.5) * (0.05 + rag);
    top.push({ x: tx + cos(a) * R * fr, y: ty + sin(a) * R * fr });
  }
  const kr = Math.max(1.6, R * (0.1 + rnd() * 0.04));
  const krot = rnd() * TAU;
  const knot: Point[] = [];
  for (let i = 0; i < 9; i++) {
    const a = krot + (i / 9) * TAU;
    const fr = (i % 2 ? 0.7 : 1) * (0.8 + rnd() * 0.35);
    knot.push({ x: p.x + cos(a) * kr * fr * 1.25, y: p.y + sin(a) * kr * fr * 0.85 });
  }
  const hue = 38 + rnd() * 6;
  const lt = 62 + rnd() * 6;
  const foot: RawFoot[] = [];
  if (p.solid) foot.push({ t: "circle", x: p.x, y: p.y, r: R, exact: true });
  if (p.food) foot.push({ t: "food", x: p.x, y: p.y, r: p.food });
  return {
    x: p.x, y: p.y, r: R, pts, top, knot,
    col: { light: hsl(hue, 52 + rnd() * 10, lt), dark: hsl(hue - 2, 48, 26 + rnd() * 6), knot: hsl(22, 50, 26 + rnd() * 6) },
    foot,
    bbox: bboxPts(pts, 4),
  };
}

// ---------------------------------------------------------------- pen

/** a pen: a ring of posts with the fence between them, open towards p.a */
export interface PenModel extends ModelBase {
  goal: Disc;
  /** clear width of the entrance between the two gate posts */
  gate: number;
  /** the passable width it was built with */
  pw: number;
  /** the fence line, from one gate post round to the other; empty without fence */
  ring: Point[];
  posts: (Disc & { col: string })[];
}

/** the entrance a pen really gets: the one asked, never under the passable width nor over what the ring allows */
export const penGate = (p: PenParams, passW: number): number => Math.min(penGateMax(p.r), Math.max(p.o ?? PEN_GATE, passW));

export function genPen(p: PenParams, shape: number, look: number, ctx: GenContext): PenModel {
  const goal = { x: p.x, y: p.y, r: p.r };
  const goalFoot: RawFoot = { t: "goal", x: p.x, y: p.y, r: p.r };
  if (p.fence === false) return { goal, gate: 0, pw: ctx.passW, ring: [], posts: [], foot: [goalFoot], bbox: bboxPts([{ x: p.x, y: p.y, r: p.r + 6 }]) };
  const rnd = rng(shape);
  const lr = rng(look);
  const o = penGate(p, ctx.passW);
  const half = Math.min(1.2, asin(Math.min(1, (o + 2 * PEN_POST) / (2 * p.r))));
  const arc = TAU - 2 * half;
  const n = Math.max(5, Math.ceil((arc * p.r) / 40));
  const ring: Point[] = [];
  for (let i = 0; i <= n; i++) {
    const a = p.a + half + (arc * i) / n;
    const r = p.r + (i > 0 && i < n ? (rnd() - 0.5) * 2 : 0);
    ring.push({ x: p.x + cos(a) * r, y: p.y + sin(a) * r });
  }
  const posts: PenModel["posts"] = ring.map((q, i) => ({ ...q, r: i === 0 || i === n ? PEN_POST : 3.2 + lr() * 0.8, col: hsl(26 + lr() * 8, 38 + lr() * 15, 34 + lr() * 12) }));
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[i + 1];
    posts.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, r: 2.5 + lr() * 0.7, col: hsl(26 + lr() * 8, 38 + lr() * 15, 34 + lr() * 12) });
  }
  return {
    goal, gate: o, pw: ctx.passW, ring, posts,
    foot: [{ t: "line", pts: ring.map((q) => ({ ...q })), rad: 2.2, pen: true }, goalFoot],
    bbox: bboxPts([{ x: p.x, y: p.y, r: p.r + 6 }]),
  };
}

// ---------------------------------------------------------------- flock (an editor tool, not an element)

/**
 * the sheep a flock gesture puts in a circle (x, y, r): about one per 650
 * square points, 22 points apart, facing roughly the same way. The editor
 * stores them as single animals.
 */
export function flockPositions(x: number, y: number, r: number, seed: number): { x: number; y: number; a: number }[] {
  const rnd = rng(seed);
  const sheep: { x: number; y: number; a: number }[] = [];
  if (!r) return [{ x, y, a: rnd() * TAU }];
  const n = clamp(Math.round((Math.PI * r * r) / 650), 2, 40);
  const head = rnd() * TAU;
  for (let t = 0; t < n * 40 && sheep.length < n; t++) {
    const a = rnd() * TAU;
    const rr = Math.sqrt(rnd()) * Math.max(4, r - 9);
    const sx = x + cos(a) * rr;
    const sy = y + sin(a) * rr;
    if (sheep.every((s) => (s.x - sx) * (s.x - sx) + (s.y - sy) * (s.y - sy) >= 22 * 22)) sheep.push({ x: sx, y: sy, a: head + (rnd() - 0.5) * 1.4 });
  }
  return sheep;
}

export type { Box };
