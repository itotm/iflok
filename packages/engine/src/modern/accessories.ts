// Generators of the accessories: the windmill, the bridge and ten farm
// objects, in the style of the 2010 levels (almost black outline 1.1-1.4 pt,
// flat colours with one side in shade, low right, fixed even when the object
// turns; drop shadow 3 pt, up to 9 for the high parts; slightly wobbly lines).
// The shape seed decides the proportions (and the footprint), the look seed
// colours, wear and details. The parts above the animals (roof, sails, arms,
// clothes, the sign's board, the cart's shafts) have no footprint.
//
// Each object is laid out in a local frame F(lx, ly): x along the object, y
// to its left; the "front" of an object is +y. The element's `rot` turns the
// finished model (generate.ts), so here every object is generated unturned.
// Same rules as nature.ts: pure, exact arithmetic and detmath only.

import type { Point } from "../level.ts";
import { atan2, cos, pow, sin } from "../detmath.ts";
import type { BridgeParams, HivesParams, MillParams, PumpkinsParams, RoundParams, SpanParams } from "./format.ts";
import type { ModelBase, RawFoot } from "./foot.ts";
import { TAU, asin, bboxPts, chaikin, clamp, closestOnSeg, convexHull, dist, len, polyLen, resample, ringOf, sampler } from "./geom.ts";
import { hsl, pickOf, rng, rr, subSeed, type Rnd } from "./random.ts";
import { scatter } from "./nature.ts";

type Disc = Point & { r: number };
type Frame = (lx: number, ly: number) => Point;
/** a light and a dark (shaded) colour */
export interface Shade {
  light: string;
  dark: string;
}

/** the INK of every outline */
export const INK = "#1a1209";

const frame = (c: Point, ux: number, uy: number): Frame => (lx, ly) => ({ x: c.x + ux * lx - uy * ly, y: c.y + uy * lx + ux * ly });
const rectL = (F: Frame, x0: number, y0: number, x1: number, y1: number): Point[] => [F(x0, y0), F(x1, y0), F(x1, y1), F(x0, y1)];

/** a closed outline with a hand-drawn edge: each side cut into short steps nudged off the line, corners softened */
function handPoly(pts: Point[], rnd: Rnd, amp = 0.4, step = 5): Point[] {
  const out: Point[] = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const l = dist(a, b) || 1e-6;
    const k = Math.max(1, Math.round(l / step));
    const nx = -(b.y - a.y) / l;
    const ny = (b.x - a.x) / l;
    for (let j = 0; j < k; j++) {
      const t = j / k;
      const o = j ? (rnd() - 0.5) * 2 * amp : 0;
      out.push({ x: a.x + (b.x - a.x) * t + nx * o, y: a.y + (b.y - a.y) * t + ny * o });
    }
  }
  return chaikin(out, 1, true);
}

/** an open stroke with a hand-drawn wobble (ends exact) */
function handLine(a: Point, b: Point, rnd: Rnd, amp = 0.35, step = 6): Point[] {
  const l = dist(a, b) || 1e-6;
  const k = Math.max(1, Math.round(l / step));
  const nx = -(b.y - a.y) / l;
  const ny = (b.x - a.x) / l;
  const out: Point[] = [];
  for (let j = 0; j <= k; j++) {
    const t = j / k;
    const o = j && j < k ? (rnd() - 0.5) * 2 * amp : 0;
    out.push({ x: a.x + (b.x - a.x) * t + nx * o, y: a.y + (b.y - a.y) * t + ny * o });
  }
  return out;
}

/** the frame of a span element (bridge, log, washing line): centre, axis, length */
function spanFrame(p: { pts: Point[] }) {
  const a = p.pts[0];
  const b = p.pts[p.pts.length - 1];
  const L = dist(a, b) || 1e-6;
  const c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const ux = (b.x - a.x) / L;
  const uy = (b.y - a.y) / L;
  return { c, ux, uy, L, hl: L / 2, F: frame(c, ux, uy) };
}

/** a rounded rectangle in a local frame */
function roundRectL(F: Frame, x0: number, y0: number, x1: number, y1: number, rc: number, n = 4): Point[] {
  const out: Point[] = [];
  const cs: [number, number, number][] = [[x1 - rc, y0 + rc, -Math.PI / 2], [x1 - rc, y1 - rc, 0], [x0 + rc, y1 - rc, Math.PI / 2], [x0 + rc, y0 + rc, Math.PI]];
  for (const [cx, cy, a0] of cs) {
    for (let k = 0; k <= n; k++) {
      const a = a0 + (k / n) * (Math.PI / 2);
      out.push(F(cx + cos(a) * rc, cy + sin(a) * rc));
    }
  }
  return out;
}

// ---------------------------------------------------------------- mill

/**
 * the 2010 windmill from above: a tan base ring with the doorway cut at the
 * front, the round red roof, windows; four ladder sails across the front,
 * turning (above the animals, no footprint: see millBlades). Footprint: the base circle
 */
export interface MillModel extends ModelBase {
  x: number;
  y: number;
  r: number;
  outline: Point[];
  roof: { c: Point; r: number; light: string; dark: string; ring: string };
  baseCol: Shade;
  doorQ: Point[];
  windows: { q: Point[]; bars: [Point, Point][] }[];
  dots: Disc[];
  blades: {
    hub: Point;
    /** across the front (the rotor's horizontal axis) and towards the front, turned with the mill */
    rv: { tx: number; ty: number };
    fv: { tx: number; ty: number };
    L: number;
    W: number;
    /** foreshortening of the rotor's vertical axis seen from above */
    k: number;
    rungs: number;
    canvas: string;
    frameCol: string;
    /** a torn sail (index) or -1 */
    torn: number;
    phase: number;
    /** radians per second */
    speed: number;
  };
  /** the box swept by the sails */
  ext: Point[];
}

export function genMill(p: MillParams, shape: number, look: number): MillModel {
  const sr = rng(shape);
  const lr = rng(look);
  const R = p.r;
  const F = frame(p, 1, 0);
  const door = rr(sr, 0.26, 0.36) * R;
  const notch = Math.min(1.6, R * 0.07);
  const roofR = R * rr(sr, 0.74, 0.8);
  const roofY = -R * rr(sr, 0.03, 0.07);
  const L = R * rr(sr, 2.0, 2.45);
  const W = L * rr(sr, 0.2, 0.25);
  const dl = asin(door / 2 / R);
  const yd = cos(dl) * R;
  const base: Point[] = [];
  for (let i = 0; i <= 56; i++) {
    const a = Math.PI / 2 + dl + ((TAU - 2 * dl) * i) / 56;
    base.push(F(cos(a) * R, sin(a) * R));
  }
  base.push(F(door / 2, yd - notch), F(-door / 2, yd - notch));
  const outline = handPoly(base, lr, 0.25, 4);
  const hue = pickOf(lr, [2, 4, 0, 6, 358, 12]);
  const sat = rr(lr, 72, 88);
  const lt = rr(lr, 44, 52);
  const roof = { c: F(0, roofY), r: roofR, light: hsl(hue, sat, lt), dark: hsl(hue, sat, lt - 15), ring: hsl(hue, 70, 20) };
  const tanH = rr(lr, 34, 42);
  const tanL = rr(lr, 50, 58);
  const baseCol = { light: hsl(tanH, 40, tanL), dark: hsl(tanH - 2, 38, tanL - 17) };
  const doorQ = rectL(F, -door * 0.34, yd - notch - 4, door * 0.34, yd - notch - 0.3);
  const windows: MillModel["windows"] = [];
  const nw = lr() < 0.65 ? 1 : 2;
  for (let i = 0; i < nw; i++) {
    const wa = -Math.PI / 2 + (i === 0 ? (lr() - 0.5) * 0.7 : (lr() < 0.5 ? -1 : 1) * rr(lr, 0.9, 1.3));
    const h = R * 0.11;
    const cx = cos(wa) * roofR * 0.55;
    const cy = roofY + sin(wa) * roofR * 0.55;
    windows.push({ q: rectL(F, cx - h, cy - h, cx + h, cy + h), bars: [[F(cx, cy - h), F(cx, cy + h)], [F(cx - h, cy), F(cx + h, cy)]] });
  }
  const dots = Array.from({ length: 3 + Math.floor(lr() * 5) }, () => {
    const a = rr(lr, -0.2, Math.PI + 0.2) + Math.PI;
    const d = R * rr(lr, 0.84, 0.94);
    return { ...F(cos(a) * d, sin(a) * d), r: rr(lr, 0.5, 1) };
  });
  const hub = F(0, roofY + roofR + 1.4);
  const blades = {
    hub, rv: { tx: 1, ty: 0 }, fv: { tx: 0, ty: 1 }, L, W, k: 0.34, rungs: 3 + Math.floor(lr() * 3),
    canvas: pickOf(lr, ["#f6ead2", "#efe1c0", "#f8f2e0", "#e9d7b0"]), frameCol: hsl(rr(lr, 36, 42), rr(lr, 70, 85), rr(lr, 30, 37)),
    torn: lr() < 0.35 ? Math.floor(lr() * 4) : -1, phase: lr() * TAU, speed: rr(lr, 1.3, 2.0),
  };
  const ext = [F(-L * 1.05, roofY + roofR - L * 0.4), F(L * 1.05, roofY + roofR - L * 0.4), F(L * 1.05, roofY + roofR + L * 0.45), F(-L * 1.05, roofY + roofR + L * 0.45)];
  return {
    x: p.x, y: p.y, r: R, outline, roof, baseCol, doorQ, windows, dots, blades, ext,
    foot: [{ t: "circle", x: p.x, y: p.y, r: R, ...(p.exact ? { exact: true } : {}) }],
    bbox: bboxPts([...ext, { x: p.x, y: p.y, r: R + 4 }]),
  };
}

/** the four sails at rotor angle th (phase + time · speed), back to front; a drawing helper */
export function millBlades(m: MillModel, th: number) {
  const B = m.blades;
  const H = B.hub;
  const P = (X: number, Z: number): Point => ({ x: H.x + B.rv.tx * X - B.fv.tx * Z * B.k, y: H.y + B.rv.ty * X - B.fv.ty * Z * B.k });
  const out = [];
  for (let i = 0; i < 4; i++) {
    const ph = th + (i * Math.PI) / 2;
    const co = cos(ph);
    const si = sin(ph);
    const at = (s: number, w: number) => P(s * co - w * si, s * si + w * co);
    const s0 = B.L * 0.28;
    out.push({
      spar: [at(B.L * 0.05, 0), at(B.L, 0)],
      sail: [at(s0, 0), at(B.L, 0), at(B.L, B.W), at(s0, B.W)],
      edge: [at(s0, B.W), at(B.L, B.W)],
      inner: [at(s0, 0), at(s0, B.W)],
      rungs: Array.from({ length: B.rungs }, (_, j) => {
        const s = s0 + ((B.L - s0) * (j + 1)) / (B.rungs + 1);
        return [at(s, 0), at(s, B.W)];
      }),
      torn: i === B.torn,
      depth: -(si + 0.3 * co),
    });
  }
  return out.sort((a, b) => a.depth - b.depth);
}

// ---------------------------------------------------------------- bridge

/**
 * the plank bridge of the 2010 levels: planks across the way, two log rails
 * along it with round posts. Footprint: the two rails on the upper layer
 * (never closed to each other), a gate at each end (crossing it gets on or
 * off the deck, as the 2010 bridges) and the deck as an upper zone, where
 * the current and the mud of the ground do not act
 */
export interface BridgeModel extends ModelBase {
  deck: { pts: Point[]; col: string; grain: [Point, Point][]; nails: Point[]; knot: Disc | null }[];
  rails: Point[][];
  railCol: string;
  posts: (Disc & { col: string })[];
  outline: Point[];
}

export function genBridge(p: BridgeParams, shape: number, look: number): BridgeModel {
  const sr = rng(shape);
  const lr = rng(look);
  const { L, hl, F } = spanFrame(p);
  const hw = (p.w || 44) / 2;
  const railR = p.exact ? 0 : 3;
  const ext = p.exact ? 0 : 1;
  const planks: [number, number][] = [];
  for (let s = -hl; s < hl - 1;) {
    const w = rr(sr, 6.5, 10);
    const s1 = Math.min(hl, s + w);
    if (s1 - s > 2.5) planks.push([s, s1]);
    s = s1 + rr(sr, 0.5, 1.3);
  }
  const posts = [-hl - 1, hl + 1];
  const nm = Math.floor(L / rr(sr, 44, 58));
  for (let i = 1; i <= nm; i++) posts.push(-hl + (L * i) / (nm + 1));
  const H0 = rr(lr, 22, 30);
  const S0 = rr(lr, 45, 60);
  const L0 = rr(lr, 26, 33);
  const deck = planks.map(([s0, s1]) => {
    const e = () => rr(lr, 0.3, 1.8);
    const j = () => (lr() - 0.5) * 1.2;
    const lt = L0 + (lr() - 0.5) * 8;
    const worn = lr() < 0.15;
    const grain: [Point, Point][] = [];
    for (let g = 0, ng = 1 + Math.floor(lr() * 2); g < ng; g++) {
      const sg = s0 + (s1 - s0) * rr(lr, 0.25, 0.75);
      const y0 = -hw + rr(lr, 3, hw * 0.6);
      const y1 = Math.min(hw - 3, y0 + rr(lr, 6, hw));
      grain.push([F(sg, y0), F(sg + (lr() - 0.5) * 1.5, y1)]);
    }
    return {
      pts: [F(s0 + j(), -hw + e()), F(s1 + j(), -hw + e()), F(s1 + j(), hw - e()), F(s0 + j(), hw - e())],
      col: hsl(H0 + (lr() - 0.5) * 6, S0, worn ? lt + 10 : lt), grain,
      nails: [F((s0 + s1) / 2, -hw + 3.4), F((s0 + s1) / 2, hw - 3.4)],
      knot: lr() < 0.2 ? { ...F((s0 + s1) / 2, rr(lr, -hw * 0.5, hw * 0.5)), r: rr(lr, 0.8, 1.4) } : null,
    };
  });
  const rails = [-1, 1].map((sd) => handLine(F(-hl - 1, sd * hw), F(hl + 1, sd * hw), lr, 0.4, 7));
  const postL = posts.flatMap((s) => [-1, 1].map((sd) => ({ ...F(s, sd * hw), r: rr(lr, 3.0, 3.5), col: hsl(H0, 32 + lr() * 10, 22 + lr() * 8) })));
  const outline = [F(-hl, -hw), F(hl, -hw), F(hl, hw), F(-hl, hw)];
  const foot: RawFoot[] = [-1, 1].map((sd) => ({ t: "capsule" as const, a: F(-hl - ext, sd * hw), b: F(hl + ext, sd * hw), r: railR, open: true, upper: true, ...(p.exact ? { exact: true } : {}) }));
  foot.push({ t: "gate", a: F(-hl, -hw), b: F(-hl, hw) }, { t: "gate", a: F(hl, -hw), b: F(hl, hw) });
  foot.push({ t: "deck", pts: [F(-hl, -hw + railR), F(hl, -hw + railR), F(hl, hw - railR), F(-hl, hw - railR)] });
  return { deck, rails, railCol: hsl(H0 - 2, S0 - 10, L0 - 7), posts: postL, outline, foot, bbox: bboxPts([...outline, ...postL], 4) };
}

// ---------------------------------------------------------------- well

/**
 * a stone well, after the 2010 rocks: a ring of few big rounded stones round
 * dark water; sometimes a thick beam across (above the animals, along the
 * element's x axis) and a wooden bucket on the rim. Footprint: one circle
 */
export interface WellModel extends ModelBase {
  x: number;
  y: number;
  r: number;
  rin: number;
  stones: ({ pts: Point[] } & Shade)[];
  water: Shade;
  beam: { bar: Point[]; posts: Point[][]; col: Shade } | null;
  bucket: Disc | null;
  ring: Point[];
}

export function genWell(p: RoundParams, shape: number, look: number): WellModel {
  const sr = rng(shape);
  const lr = rng(look);
  const R = p.r;
  const c = { x: p.x, y: p.y };
  const F = frame(c, 1, 0);
  const rin = R * rr(sr, 0.5, 0.57);
  const n = 6 + Math.floor(sr() * 3);
  const a0 = sr() * TAU;
  const stones: WellModel["stones"] = [];
  for (let i = 0; i < n; i++) {
    const t0 = a0 + (i / n) * TAU + 0.06;
    const t1 = a0 + ((i + 1) / n) * TAU - 0.06;
    const ro = R - 0.4;
    const ri = rin + 0.4;
    const pts: Point[] = [];
    for (let j = 0; j <= 6; j++) {
      const t = t0 + ((t1 - t0) * j) / 6;
      pts.push({ x: c.x + cos(t) * ro, y: c.y + sin(t) * ro });
    }
    for (let j = 6; j >= 0; j--) {
      const t = t0 + ((t1 - t0) * j) / 6;
      pts.push({ x: c.x + cos(t) * ri, y: c.y + sin(t) * ri });
    }
    const Ls = rr(lr, 60, 70);
    const hu = rr(lr, 26, 38);
    stones.push({ pts: chaikin(pts, 2, true), light: hsl(hu, 12, Ls), dark: hsl(hu, 12, Ls - 22) });
  }
  const water = { light: hsl(rr(lr, 200, 206), 72, rr(lr, 44, 50)), dark: hsl(208, 78, rr(lr, 20, 25)) };
  let beam: WellModel["beam"] = null;
  if (sr() < 0.6) {
    const e = R + 2;
    const bw = Math.max(1.8, R * 0.09);
    beam = {
      bar: rectL(F, -e, -bw, e, bw),
      posts: [rectL(F, -R + 0.6, -bw - 1.2, -R + 4.6, bw + 1.2), rectL(F, R - 4.6, -bw - 1.2, R - 0.6, bw + 1.2)],
      col: { light: hsl(28, 42, 40), dark: hsl(26, 42, 26) },
    };
  }
  let bucket: Disc | null = null;
  if (lr() < 0.5) {
    const a = (lr() < 0.5 ? 0.25 : 0.75) * Math.PI + rr(lr, -0.3, 0.3);
    const d = (R + rin) / 2;
    bucket = { ...F(cos(a) * d, sin(a) * d), r: (R - rin) * 0.48 };
  }
  const ring = ringOf(c, R - 0.2, 48);
  return { x: p.x, y: p.y, r: R, rin, stones, water, beam, bucket, ring, foot: [{ t: "circle", x: p.x, y: p.y, r: R }], bbox: bboxPts([{ x: p.x, y: p.y, r: R + 6 }]) };
}

// ---------------------------------------------------------------- barn

/**
 * the barn of the 2011 sources, from above: a roof in two slopes (one in
 * shade) of wood, tiles, slate or thatch, a ridge, vents; at the front,
 * under the eave, the red wall with the doors. Footprint: the walls (the roof hangs over)
 */
export interface BarnModel extends ModelBase {
  x: number;
  y: number;
  r: number;
  walls: Point[];
  left: Point[];
  right: Point[];
  roofO: Point[];
  ridge: [Point, Point];
  lines: Point[][];
  mat: "wood" | "tiles" | "slate" | "thatch";
  /** light and shaded slope */
  roofCol: [string, string];
  vents: Point[][];
  cupola: { q: Point[]; x: [Point, Point][] } | null;
  patch: Point[] | null;
  wallCol: string;
  doors: { open: true; q: Point[] } | { open: false; leaves: Point[][] };
  hay: [Point, Point][] | null;
}

export function genBarn(p: RoundParams, shape: number, look: number): BarnModel {
  const sr = rng(shape);
  const lr = rng(look);
  const R = p.r;
  const F = frame(p, 1, 0);
  const hl = R;
  const hw = R * rr(sr, 0.58, 0.7);
  const oh = rr(sr, 3.5, 5.5);
  const front = rr(sr, 8, 11);
  const walls = rectL(F, -hw, -hl, hw, hl);
  const wallsD = handPoly(walls, lr, 0.3, 6);
  const mat = pickOf(lr, ["wood", "wood", "tiles", "slate", "thatch"] as const);
  const MAT: Record<BarnModel["mat"], [string, string]> = {
    wood: [hsl(30, 38, 25), hsl(28, 40, 16)], tiles: [hsl(9, 58, 41), hsl(6, 58, 29)], slate: [hsl(215, 7, 42), hsl(215, 8, 28)], thatch: [hsl(43, 55, 60), hsl(38, 50, 38)],
  };
  const y0 = -hl - oh;
  const y1 = hl - front;
  const x0 = -hw - oh;
  const x1 = hw + oh;
  const left = handPoly(rectL(F, x0, y0, 0, y1), lr, 0.35, 6);
  const right = handPoly(rectL(F, 0, y0, x1, y1), lr, 0.35, 6);
  const roofO = rectL(F, x0, y0, x1, y1);
  const lines: Point[][] = [];
  const step = mat === "thatch" ? 3.2 : rr(lr, 4.2, 5.6);
  for (let y = y0 + step; y < y1 - 1; y += step) {
    for (const [a, b] of [[x0 + 1.5, -1.2], [1.2, x1 - 1.5]]) {
      if (mat === "slate") {
        lines.push(handLine(F(a, y), F(b, y), lr, 0.3, 5));
        continue;
      }
      if (mat === "thatch") {
        for (let x = a + 1; x < b - 1; x += rr(lr, 2, 3.5)) lines.push([F(x, y - rr(lr, 1, 2.6)), F(x + (lr() - 0.5) * 1.2, y)]);
        continue;
      }
      lines.push(handLine(F(a, y + (lr() - 0.5) * 0.6), F(b, y + (lr() - 0.5) * 0.6), lr, mat === "tiles" ? 0.15 : 0.4, 5));
    }
  }
  const vents: Point[][] = [];
  for (let i = 0, nv = Math.floor(lr() * 3); i < nv; i++) {
    const sx = (lr() < 0.5 ? -1 : 1) * hw * rr(lr, 0.35, 0.65);
    const sy = rr(lr, y0 + 8, y1 - 8);
    const s = rr(lr, 2.6, 3.6);
    const d = sx < 0 ? 1 : -1;
    vents.push([F(sx - s * d, sy - s), F(sx + s * d * 1.2, sy), F(sx - s * d, sy + s)]);
  }
  let cupola: BarnModel["cupola"] = null;
  if (lr() < 0.5) {
    const cy = rr(lr, y0 + 0.35 * (y1 - y0), y0 + 0.65 * (y1 - y0));
    const s = Math.min(6, hw * 0.28);
    cupola = { q: rectL(F, -s, cy - s, s, cy + s), x: [[F(-s, cy - s), F(s, cy + s)], [F(s, cy - s), F(-s, cy + s)]] };
  }
  let patch: Point[] | null = null;
  if (lr() < 0.4 && mat !== "thatch") {
    const sx = (lr() < 0.5 ? -1 : 1) * hw * rr(lr, 0.3, 0.6);
    const sy = rr(lr, y0 + 6, y1 - 10);
    patch = rectL(F, sx - 3, sy, sx + 3, sy + rr(lr, 5, 9));
  }
  const wallH = pickOf(lr, [[12, 62, 30], [8, 58, 26], [20, 30, 30], [0, 55, 33]]);
  const wallCol = hsl(wallH[0], wallH[1], wallH[2]);
  const open = lr() < 0.4;
  const dw = hw * rr(lr, 0.36, 0.48);
  const doors: BarnModel["doors"] = open ? { open: true, q: rectL(F, -dw, y1 + 0.6, dw, hl - 0.4) }
    : { open: false, leaves: [rectL(F, -dw, y1 + 0.6, -0.4, hl - 0.4), rectL(F, 0.4, y1 + 0.6, dw, hl - 0.4)] };
  const hay = lr() < 0.5 ? Array.from({ length: 9 }, (_, i): [Point, Point] => {
    const x = -dw * 0.7 + (i / 8) * dw * 1.4;
    return [F(x, y1 - 1.5), F(x + (lr() - 0.5) * 2.5, y1 + rr(lr, 2.5, Math.min(5.5, front - 1)))];
  }) : null;
  return {
    x: p.x, y: p.y, r: R, walls: wallsD, left, right, roofO, ridge: [F(0, y0), F(0, y1)], lines, mat, roofCol: MAT[mat], vents, cupola, patch, wallCol, doors, hay,
    foot: [{ t: "poly", pts: walls }],
    bbox: bboxPts([...roofO, ...walls], 3),
  };
}

// ---------------------------------------------------------------- hay cart

/**
 * a two-wheeled hay cart: a big rounded heap of straw with a ragged fringe on
 * the box, the box ends showing, dark wheels at the sides, the shafts propped
 * up in front (+y, above the animals). Footprint: the box
 */
export interface CartModel extends ModelBase {
  x: number;
  y: number;
  r: number;
  box: Point[];
  wood: Shade;
  wheels: { q: Point[] }[];
  hay: Point[];
  hayCol: Shade & { straw: string };
  straws: Point[][];
  shafts: Point[][];
  bar: [Point, Point];
  ext: Point[];
}

export function genCart(p: RoundParams, shape: number, look: number): CartModel {
  const sr = rng(shape);
  const lr = rng(look);
  const R = p.r;
  const F = frame(p, 1, 0);
  const hl = R;
  const hw = R * rr(sr, 0.62, 0.72);
  const wl = R * rr(sr, 0.42, 0.5);
  const wy = R * rr(sr, -0.1, 0.12);
  const wt = 2.3;
  const wx = hw + 0.3;
  const shaftL = R * rr(sr, 0.8, 1.05);
  const spread = hw * rr(sr, 0.3, 0.42);
  const box = rectL(F, -hw, -hl, hw, hl);
  const boxD = handPoly(box, lr, 0.25, 6);
  const woodH = pickOf(lr, [[28, 48, 34], [8, 55, 36], [205, 22, 40], [110, 25, 32], [34, 34, 42]]);
  const wood = { light: hsl(woodH[0], woodH[1], woodH[2] + 10), dark: hsl(woodH[0], woodH[1], woodH[2] - 8) };
  const wheels = [-1, 1].map((sd) => ({ q: handPoly(rectL(F, sd * wx - wt, wy - wl, sd * wx + wt, wy + wl), lr, 0.15, 5) }));
  // the heap: a rounded box (superellipse) a little inside the box, with straw tufts sticking out
  const rx = hw - 0.4;
  const ry = hl * rr(sr, 0.74, 0.82);
  const hayPts: Point[] = [];
  const e = 2 / 3.2;
  const se = (c: number) => Math.sign(c) * pow(Math.abs(c), e);
  for (let i = 0; i < 72; i++) {
    const t = (i / 72) * TAU;
    const co = cos(t);
    const si = sin(t);
    const fr = 1 + (lr() - 0.5) * 0.05;
    hayPts.push(F(se(co) * rx * fr, se(si) * ry * fr));
    if (lr() < 0.16) {
      const k = 1 + rr(lr, 1.2, 2.0) / Math.max(rx, ry);
      const t2 = t + (0.5 / 72) * TAU;
      hayPts.push(F(se(cos(t2)) * rx * k, se(sin(t2)) * ry * k));
    }
  }
  const hue = rr(lr, 39, 44);
  const hayCol = { light: hsl(hue, rr(lr, 58, 66), rr(lr, 64, 70)), dark: hsl(hue - 3, 50, rr(lr, 30, 36)), straw: hsl(hue - 4, 50, 38) };
  const straws = Array.from({ length: 3 }, (_, i) => {
    const y = (i - 1) * ry * 0.42 + rr(lr, -1.5, 1.5);
    const x0 = rr(lr, -rx * 0.5, -rx * 0.1);
    return handLine(F(x0, y), F(x0 + rr(lr, rx * 0.5, rx * 0.8), y + rr(lr, -2, 2)), lr, 0.4, 3);
  });
  const shafts = [-1, 1].map((sd) => handLine(F(sd * hw * 0.6, hl - 1), F(sd * spread, hl + shaftL), lr, 0.3, 6));
  const bar: [Point, Point] = [F(-spread - (hw * 0.6 - spread) * 0.25, hl + shaftL * 0.72), F(spread + (hw * 0.6 - spread) * 0.25, hl + shaftL * 0.72)];
  const ext = [...shafts.flat(), F(-wx - wt - 2, 0), F(wx + wt + 2, 0)];
  return {
    x: p.x, y: p.y, r: R, box: boxD, wood, wheels, hay: hayPts, hayCol, straws, shafts, bar, ext,
    foot: [{ t: "poly", pts: box }],
    bbox: bboxPts([...ext, ...box], 3),
  };
}

// ---------------------------------------------------------------- fallen log

/**
 * a fallen log seen from above and a little from the front, as the sign and
 * the barn: a round bark body, and the cut face of one end only, the nearer
 * one, as a narrow ellipse with its rings (or hollow); the other end is just
 * the bark curving away. Long grooves, a light streak along the top, the
 * stump of a branch or two, a cushion of moss, sometimes mushrooms.
 * Footprint: one capsule
 */
export interface LogModel extends ModelBase {
  L: number;
  R: number;
  outline: Point[];
  face: { rim: Point[]; wood: Point[]; rings: Point[][]; hole: Point[] | null; crack: [Point, Point] };
  bark: Shade & { streak: string; groove: string };
  grooves: Point[][];
  streaks: Point[][];
  stubs: { q: Point[]; cut: Point[] }[];
  moss: Point[][];
  shrooms: Disc[];
  shroomCol: string;
  axis: [Point, Point];
}

export function genLog(p: SpanParams, shape: number, look: number): LogModel {
  const sr = rng(shape);
  const lr = rng(look);
  const { c, ux, uy, L } = spanFrame(p);
  const hl = L / 2;
  const R = clamp(L * 0.11, 6, 12) * rr(sr, 0.85, 1.12);
  const taper = rr(sr, 0.88, 1);
  // the near end is the lower one on the screen, once the element is turned; a level log shows either
  const rot = p.rot ?? 0;
  const slope = ux * sin(rot) + uy * cos(rot);
  const coin = lr() < 0.5;
  const flip = Math.abs(slope) < 0.2 ? coin : slope < 0;
  const F = flip ? frame(c, -ux, -uy) : frame(c, ux, uy);
  // how open the cut face is: a narrow ellipse, rounder when the log points at who looks
  const sq = 0.4 + 0.22 * Math.abs(slope);
  const A = -hl + sq * R;
  const B = hl - sq * R;
  const rAt = (x: number) => R * (taper + ((1 - taper) * (x - A)) / (B - A || 1)); // the near end is the thick one
  const arc = (x: number, r: number, from: number, to: number, n: number) =>
    Array.from({ length: n + 1 }, (_, i) => {
      const t = from + ((to - from) * i) / n;
      return F(x + cos(t) * r * sq, sin(t) * r);
    });
  const ring = (k: number, dx = 0) => arc(B + dx, rAt(B) * k, 0, TAU, 26).slice(0, -1);
  const side = (sd: number) => Array.from({ length: 11 }, (_, i) => {
    const x = A + ((B - A) * (i + 0.5)) / 11;
    return F(x, sd * (rAt(x) + rr(lr, -0.55, 0.35)));
  });
  const outline = [...arc(A, rAt(A), Math.PI / 2, (3 * Math.PI) / 2, 10), ...side(-1), ...arc(B, rAt(B), -Math.PI / 2, Math.PI / 2, 12), ...side(1).reverse()];
  const ca = rr(lr, -2.4, -0.7);
  const hollow = lr() < 0.3;
  const face: LogModel["face"] = {
    rim: ring(1), wood: ring(0.82), rings: hollow ? [] : [ring(0.58), ring(0.33)], hole: hollow ? ring(0.52) : null,
    crack: [F(B + cos(ca) * R * sq * 0.12, sin(ca) * R * 0.12), F(B + cos(ca) * R * sq * 0.78, sin(ca) * R * 0.78)],
  };
  const h = rr(lr, 22, 30);
  const sat = rr(lr, 34, 44);
  const li = rr(lr, 35, 41);
  const bark = { light: hsl(h, sat, li), dark: hsl(h - 2, sat, li - 14), streak: hsl(h + 4, sat - 4, li + 11), groove: hsl(h - 4, sat, li - 24) };
  // bark furrows: rows of broken lines, closer together towards the sides, as on a round body
  const grooves: Point[][] = [];
  const end = B - rAt(B) * sq * 0.2;
  for (const row of [-0.62, -0.2, 0.28, 0.7]) {
    let x = A + rr(lr, -0.1, 0.5) * R;
    while (x < end - 5) {
      const x1 = Math.min(end - 2, x + rr(lr, 9, 24));
      if (x1 - x > 4) grooves.push(handLine(F(x, (row + rr(lr, -0.07, 0.07)) * rAt(x)), F(x1, (row + rr(lr, -0.07, 0.07)) * rAt(x1)), lr, 0.45, 5));
      x = x1 + rr(lr, 3, 8);
    }
  }
  const streaks: Point[][] = [];
  for (let x = A + R * 0.4; x < end - 8;) {
    const x1 = Math.min(end - 3, x + rr(lr, 8, 20));
    const up = ux * cos(rot) - uy * sin(rot) > 0 !== flip ? -1 : 1; // the side towards the light
    streaks.push(handLine(F(x, up * 0.42 * rAt(x)), F(x1, up * 0.42 * rAt(x1)), lr, 0.3, 5));
    x = x1 + rr(lr, 6, 14);
  }
  const nStub = L < 46 ? 1 : 1 + Math.floor(sr() * 2);
  const stubs = Array.from({ length: nStub }, (_, i) => {
    const x = A + (B - A) * (nStub === 1 ? rr(lr, 0.3, 0.62) : i ? rr(lr, 0.6, 0.74) : rr(lr, 0.2, 0.38));
    const sd = (i % 2 === 0) === coin ? -1 : 1;
    const w = R * rr(lr, 0.24, 0.3);
    const y0 = rAt(x) * 0.72;
    const y1 = rAt(x) + R * rr(lr, 0.34, 0.5);
    const lean = R * rr(lr, 0.25, 0.5);
    const tip = Array.from({ length: 12 }, (_, k) => F(x + lean + cos((k / 12) * TAU) * w, sd * (y1 + sin((k / 12) * TAU) * w * 0.55)));
    return { q: [F(x - w * 1.5, sd * y0), F(x + lean - w, sd * y1), F(x + lean + w, sd * y1), F(x + w * 1.3, sd * y0)], cut: tip };
  });
  const moss = Array.from({ length: lr() < 0.75 ? (L > 80 && lr() < 0.6 ? 2 : 1) : 0 }, (_, i) => {
    const x = A + (B - A) * (i ? rr(lr, 0.68, 0.8) : rr(lr, 0.12, 0.5));
    const rx = R * rr(lr, 0.6, 1);
    const y = rr(lr, -0.4, 0.05) * R;
    const ph = lr() * TAU;
    // round swellings with soft notches between them
    return Array.from({ length: 40 }, (_, k) => {
      const t = (k / 40) * TAU;
      const f = 0.84 + 0.2 * Math.abs(sin(t * 3.5 + ph * 0.5 + 0.35 * sin(t)));
      return F(x + cos(t) * rx * f, y + sin(t) * R * 0.4 * f);
    });
  });
  const mx = A + (B - A) * rr(lr, 0.55, 0.64);
  const shrooms = lr() < 0.35 ? [[0, 0.78, 0.32], [0.62, 0.9, 0.24]].map(([dx, y, r]) => ({ ...F(mx + dx * R, y * rAt(mx) * (coin ? 1 : -1)), r: r * R })) : [];
  return {
    L, R, outline, face, bark, grooves, streaks, stubs, moss, shrooms, shroomCol: lr() < 0.5 ? "#d9a05a" : "#efe2c4",
    axis: [F(-hl + R, 0), F(hl - R, 0)],
    foot: [{ t: "capsule", a: F(-hl + R, 0), b: F(hl - R, 0), r: R }],
    bbox: bboxPts([...outline, ...stubs.flatMap((q) => q.cut)], 4),
  };
}

// ---------------------------------------------------------------- scarecrow

/**
 * a scarecrow standing on its post, in the three-quarter view of the sign: a
 * sack head with a stitched smile under a straw hat, open arms with straw
 * hands, a ragged shirt with a patch. The foot of the post is the footprint;
 * the figure rises from it, above the animals
 */
export interface ScarecrowModel extends ModelBase {
  x: number;
  y: number;
  /** not `r`: the box of a turned model would take it for a disc around the foot */
  size: number;
  post: Disc & { top: Point };
  /** straw under the clothes: hands, hem, neck, hair */
  straw: Point[][];
  hair: Point[][];
  strawCol: Shade;
  torso: Point[];
  sleeves: Point[][];
  shirt: Shade;
  buttons: Disc[];
  patch: { q: Point[]; col: string; seams: [Point, Point][] };
  head: Point[];
  sack: Shade;
  eyes: Disc[];
  nose: Point[];
  smile: Point[];
  stitches: [Point, Point][];
  hat: { brim: Point[]; crown: Point[]; band: Point[]; light: string; dark: string; bandCol: string };
  /** what the figure covers: for the shadow and for picking it */
  hull: Point[];
}

export function genScarecrow(p: RoundParams, shape: number, look: number): ScarecrowModel {
  const sr = rng(shape);
  const lr = rng(look);
  const R = p.r;
  const F0 = frame(p, 1, 0);
  const F: Frame = (x, y) => F0(x * R, y * R); // in units of R, y up is negative
  const oval = (x: number, y: number, rx: number, ry: number, n = 24) => Array.from({ length: n }, (_, i) => F(x + cos((i / n) * TAU) * rx, y + sin((i / n) * TAU) * ry));
  /** a bundle of straw from a point: pointed blades opened around a direction */
  const bundle = (x: number, y: number, dir: number, half: number, l: number, w: number, n: number) => {
    const out = [F(x + cos(dir - Math.PI / 2) * w, y + sin(dir - Math.PI / 2) * w)];
    for (let i = 0; i < n; i++) {
      const t = dir - half + (2 * half * i) / (n - 1);
      const k = l * rr(lr, 0.82, 1.1);
      out.push(F(x + cos(t) * k, y + sin(t) * k));
      if (i < n - 1) out.push(F(x + cos(t + half / (n - 1)) * l * 0.55, y + sin(t + half / (n - 1)) * l * 0.55));
    }
    out.push(F(x + cos(dir + Math.PI / 2) * w, y + sin(dir + Math.PI / 2) * w));
    return out;
  };
  const shoulder = -1.16;
  const hem = -0.5;
  const reach = rr(sr, 0.7, 0.78);
  const droop = [rr(sr, -0.06, 0.1), rr(sr, -0.06, 0.1)];
  const lean = rr(sr, -0.05, 0.05); // the head, a little to one side
  const shirtH = pickOf(lr, [[2, 62, 46], [212, 48, 46], [16, 68, 48], [268, 30, 46], [186, 44, 38]]);
  const shirt = { light: hsl(shirtH[0], shirtH[1], shirtH[2]), dark: hsl(shirtH[0], shirtH[1], shirtH[2] - 14) };
  const sleeves = [-1, 1].map((d, i) => {
    const ye = shoulder + 0.05 + droop[i];
    return [F(d * 0.1, shoulder - 0.07), F(d * reach, ye - 0.13), F(d * (reach + 0.03), ye), F(d * reach, ye + 0.15), F(d * 0.2, shoulder + 0.25), F(d * 0.1, shoulder + 0.2)];
  });
  const hemPts: Point[] = [];
  for (let i = 0; i <= 8; i++) hemPts.push(F(0.33 - (0.66 * i) / 8, hem + (i % 2 ? -0.07 : 0.03) + rr(lr, -0.02, 0.02)));
  const torso = [F(-0.2, shoulder - 0.08), F(0.2, shoulder - 0.08), F(0.27, shoulder + 0.2), ...hemPts, F(-0.27, shoulder + 0.2)];
  const straw = [
    bundle(-reach + 0.02, shoulder + 0.06 + droop[0], Math.PI, 0.75, 0.32, 0.09, 5),
    bundle(reach - 0.02, shoulder + 0.06 + droop[1], 0, 0.75, 0.32, 0.09, 5),
    bundle(0, hem - 0.1, Math.PI / 2, 0.85, 0.34, 0.2, 7),
  ];
  const hy = -1.52;
  const hair = [bundle(lean - 0.2, hy - 0.06, Math.PI * 0.86, 0.5, 0.26, 0.1, 4), bundle(lean + 0.2, hy - 0.06, Math.PI * 0.14, 0.5, 0.26, 0.1, 4), bundle(0, shoulder - 0.14, Math.PI / 2, 1.1, 0.24, 0.16, 6)];
  const head = oval(lean, hy, 0.29, 0.3);
  const eyes = [-0.115, 0.115].map((x) => ({ ...F(lean + x, hy - 0.02), r: R * 0.05 }));
  const nose = [F(lean - 0.045, hy + 0.05), F(lean + 0.045, hy + 0.05), F(lean, hy + 0.13)];
  const mouth = (t: number) => [lean + t * 0.17, hy + 0.2 - t * t * 0.07];
  const smile = Array.from({ length: 9 }, (_, i) => F(mouth(-1 + i / 4)[0], mouth(-1 + i / 4)[1]));
  const stitches = [-0.66, 0, 0.66].map((t): [Point, Point] => [F(mouth(t)[0], mouth(t)[1] - 0.04), F(mouth(t)[0], mouth(t)[1] + 0.04)]);
  const tip = rr(sr, -0.1, 0.1);
  const by = hy - 0.19;
  const hatH = pickOf(lr, [[43, 66, 58], [38, 56, 50], [26, 42, 36]]);
  const hat = {
    brim: oval(lean, by, 0.54, 0.12, 30),
    crown: chaikin([F(lean - 0.29, by + 0.03), F(lean - 0.23, by - 0.3), F(lean - 0.12 + tip, by - 0.42), F(lean + 0.14 + tip, by - 0.39), F(lean + 0.24, by - 0.28), F(lean + 0.29, by + 0.03), F(lean, by + 0.08)], 2, true),
    band: [F(lean - 0.275, by - 0.08), F(lean, by - 0.035), F(lean + 0.275, by - 0.08), F(lean + 0.265, by - 0.17), F(lean, by - 0.125), F(lean - 0.265, by - 0.17)],
    light: hsl(hatH[0], hatH[1], hatH[2]), dark: hsl(hatH[0] - 3, hatH[1], hatH[2] - 17), bandCol: hsl(pickOf(lr, [0, 214, 130]), 55, 36),
  };
  const px = lr() < 0.5 ? -0.13 : 0.13;
  const py = hem - 0.19;
  const P = (x: number, y: number) => F(px + x, py + y);
  const patch: ScarecrowModel["patch"] = {
    q: [P(-0.085, -0.08), P(0.09, -0.095), P(0.085, 0.085), P(-0.095, 0.075)], col: hsl((shirtH[0] + 170) % 360, 42, 58),
    seams: [[P(-0.12, -0.03), P(-0.06, -0.03)], [P(-0.12, 0.04), P(-0.06, 0.04)], [P(0.06, -0.03), P(0.12, -0.03)], [P(0.06, 0.04), P(0.12, 0.04)]],
  };
  const buttons = [0.12, 0.3].map((y) => ({ ...F(0, shoulder + y), r: R * 0.035 }));
  const hull = convexHull([...hat.brim, ...hat.crown, ...straw.flat(), ...torso]).map((q) => ({ x: q.x, y: q.y }));
  return {
    x: p.x, y: p.y, size: R, post: { x: p.x, y: p.y, r: Math.max(2.6, R * 0.1), top: F(0, hem - 0.05) },
    straw, hair, strawCol: { light: hsl(46, 74, 62), dark: hsl(40, 62, 44) }, torso, sleeves, shirt, buttons, patch,
    head, sack: { light: hsl(36, 48, 74), dark: hsl(32, 40, 57) }, eyes, nose, smile, stitches, hat, hull,
    foot: [{ t: "circle", x: p.x, y: p.y, r: 3.5 }],
    bbox: bboxPts([...hull, { x: p.x, y: p.y, r: 4 }], 3),
  };
}

// ---------------------------------------------------------------- sign

export const SIGN_SYMBOLS = ["right", "left", "up", "bang", "sheep"] as const;

/**
 * a wooden sign in three-quarter view, like the windmill's sails: one or two
 * posts on the ground (their feet are the footprint), a big board raised on
 * them showing its front face and top edge, with one painted symbol. The board is above the animals
 */
export interface SignModel extends ModelBase {
  x: number;
  y: number;
  r: number;
  face: Point[];
  top: Point[];
  board: Point[];
  posts: (Disc & { top: Point })[];
  brace: [Point, Point] | null;
  symbol:
    | { kind: "poly"; pts: Point[] }
    | { kind: "bang"; pts: Point[]; dot: Disc }
    | { kind: "sheep"; puffs: Disc[]; head: Disc };
  col: { light: string; dark: string; top: string; paint: string };
}

export function genSign(p: RoundParams, shape: number, look: number): SignModel {
  const sr = rng(shape);
  const lr = rng(look);
  const R = p.r;
  const F = frame(p, 1, 0);
  const two = sr() < 0.5;
  const postsX = two ? [-0.62 * R, 0.62 * R] : [0];
  const hp = R * rr(sr, 0.36, 0.46);
  const faceH = R * rr(sr, 0.62, 0.72);
  const th = Math.max(2.4, R * 0.13);
  const yb = -hp;
  const yt = -hp - faceH;
  const ch = Math.min(3, R * 0.14);
  const face = handPoly([F(-R + ch, yt), F(R - ch, yt), F(R, yt + ch), F(R, yb - ch * 0.6), F(R - ch * 0.6, yb), F(-R + ch * 0.6, yb), F(-R, yb - ch * 0.6), F(-R, yt + ch)], lr, 0.25, 6);
  const top = [F(-R + ch, yt), F(R - ch, yt), F(R - ch - 1, yt - th), F(-R + ch + 1, yt - th)];
  const board = [F(-R, yt - th), F(R, yt - th), F(R, yb), F(-R, yb)];
  const posts = postsX.map((x) => ({ ...F(x, 0), r: 3, top: F(x, yb + 0.5) }));
  const brace: [Point, Point] | null = two ? [F(postsX[0], 0), F(postsX[1], 0)] : null;
  const sym = pickOf(lr, SIGN_SYMBOLS);
  const cy = (yt + yb) / 2;
  const sh = faceH * 0.62;
  const sw = Math.min(R * 1.2, sh * 2.2);
  let symbol: SignModel["symbol"];
  if (sym === "right" || sym === "left") {
    const d = sym === "right" ? 1 : -1;
    const hx = sw / 2;
    const sx = hx - sh * 0.55;
    const pts = [F(-hx * d, cy - sh * 0.2), F(sx * d, cy - sh * 0.2), F(sx * d, cy - sh * 0.5), F(hx * d, cy), F(sx * d, cy + sh * 0.5), F(sx * d, cy + sh * 0.2), F(-hx * d, cy + sh * 0.2)];
    if (d < 0) pts.reverse();
    symbol = { kind: "poly", pts };
  } else if (sym === "up") {
    const w = sh * 0.5;
    symbol = { kind: "poly", pts: [F(0, cy - sh * 0.5), F(w, cy), F(w * 0.4, cy), F(w * 0.4, cy + sh * 0.5), F(-w * 0.4, cy + sh * 0.5), F(-w * 0.4, cy), F(-w, cy)] };
  } else if (sym === "bang") {
    const w = sh * 0.16;
    symbol = { kind: "bang", pts: [F(-w * 1.2, cy - sh * 0.5), F(w * 1.2, cy - sh * 0.5), F(w * 0.7, cy + sh * 0.18), F(-w * 0.7, cy + sh * 0.18)], dot: { ...F(0, cy + sh * 0.38), r: w * 1.05 } };
  } else {
    const r0 = sh * 0.26;
    symbol = {
      kind: "sheep",
      puffs: [[-1.1, 0.1], [-0.4, -0.45], [0.4, -0.45], [1.0, 0.05], [0.35, 0.5], [-0.45, 0.5]].map(([x, y]) => ({ ...F(x * r0, cy + y * r0), r: r0 * 0.62 })),
      head: { ...F(r0 * 1.75, cy - r0 * 0.15), r: r0 * 0.5 },
    };
  }
  const col = { light: hsl(rr(lr, 32, 38), rr(lr, 48, 58), rr(lr, 42, 48)), dark: hsl(32, 50, 24), top: hsl(34, 45, 58), paint: pickOf(lr, ["#2e1c08", "#f4ecd8", "#b8231a"]) };
  const foot: RawFoot[] = two ? [{ t: "capsule", a: F(postsX[0], 0), b: F(postsX[1], 0), r: 3 }] : [{ t: "circle", x: p.x, y: p.y, r: 3 }];
  return { x: p.x, y: p.y, r: R, face, top, board, posts, brace, symbol, col, foot, bbox: bboxPts([...board, ...posts.map((q) => ({ x: q.x, y: q.y, r: 4 }))], 4) };
}

// ---------------------------------------------------------------- hives

/**
 * beehives: one on a tap, a row along the stroke on a drag. Big painted boxes
 * with rounded corners from above, a lid (gabled or flat), the dark entrance
 * and its landing board at the front. Footprint: a circle for one hive; a row
 * is cut into straight runs, one capsule each (a straight row: one capsule)
 */
export interface HiveItem {
  x: number;
  y: number;
  /** half size */
  s: number;
  /** facing (the front is to its left) */
  u: { tx: number; ty: number };
  body: Point[];
  lid: "gable" | "flat";
  inset: Point[];
  ridge: [Point, Point];
  halfL: Point[];
  slot: Point[];
  board: Point[];
  light: string;
  dark: string;
  lidCol: string;
}

export interface HivesModel extends ModelBase {
  hives: HiveItem[];
}

export function genHives(p: HivesParams, shape: number, look: number): HivesModel {
  const sr = rng(shape);
  const lo = p.rmin ?? 9;
  const hi = Math.max(lo, p.rmax ?? 12);
  const cs: { x: number; y: number; s: number; tx: number; ty: number }[] = [];
  if (p.one || p.pts.length < 2 || polyLen(p.pts) < 6) {
    const s0 = p.one && p.r ? p.r : lo + sr() * (hi - lo);
    const a = (sr() - 0.5) * 0.8;
    cs.push({ x: p.pts[0].x, y: p.pts[0].y, s: s0, tx: cos(a), ty: sin(a) });
  } else {
    const S = sampler(resample(p.pts, 2));
    const sz = lo + sr() * (hi - lo);
    for (let pos = 0; ;) {
      const s = sz * (1 + (sr() - 0.5) * 0.06);
      if (pos + s > S.L + 2) break;
      const q = S.at(Math.min(S.L, pos + s));
      const o = (sr() - 0.5) * 0.5;
      const tl = (sr() - 0.5) * 0.04;
      const an = atan2(q.ty, q.tx) + tl;
      cs.push({ x: q.x - q.ty * o, y: q.y + q.tx * o, s, tx: cos(an), ty: sin(an) });
      pos += 2 * s + rr(sr, 2.5, 3);
    }
    if (!cs.length) {
      const q = S.at(0);
      cs.push({ x: q.x, y: q.y, s: sz, tx: 1, ty: 0 });
    }
  }
  // footprint first: one circle for one hive; a row cut into straight runs, one capsule each, the hives of a run facing along it
  const foot: RawFoot[] = [];
  if (cs.length === 1) foot.push({ t: "circle", x: cs[0].x, y: cs[0].y, r: cs[0].s * 1.15 });
  else {
    const straight = (i0: number, i1: number) => {
      for (let k = i0 + 1; k < i1; k++) if (closestOnSeg(cs[k], cs[i0], cs[i1]).d > 1.2) return false;
      return true;
    };
    const dirs: Point[][] = cs.map(() => []);
    for (let i0 = 0; i0 < cs.length - 1;) {
      let i1 = i0 + 1;
      while (i1 + 1 < cs.length && straight(i0, i1 + 1)) i1++;
      let sm = 0;
      for (let k = i0; k <= i1; k++) sm = Math.max(sm, cs[k].s);
      foot.push({ t: "capsule", a: { x: cs[i0].x, y: cs[i0].y }, b: { x: cs[i1].x, y: cs[i1].y }, r: sm * 1.1 });
      const l = dist(cs[i0], cs[i1]) || 1;
      const d = { x: (cs[i1].x - cs[i0].x) / l, y: (cs[i1].y - cs[i0].y) / l };
      for (let k = i0; k <= i1; k++) dirs[k].push(d);
      i0 = i1;
    }
    cs.forEach((h, k) => {
      const sx = dirs[k].reduce((a, d) => a + d.x, 0);
      const sy = dirs[k].reduce((a, d) => a + d.y, 0);
      const l = len(sx, sy) || 1;
      h.tx = sx / l;
      h.ty = sy / l;
    });
  }
  const PAINT = [[46, 85, 60], [205, 60, 62], [110, 40, 55], [8, 62, 55], [0, 0, 92], [28, 55, 52], [180, 40, 50]];
  const hives = cs.map((h, i): HiveItem => {
    const r2 = rng(subSeed(look, i));
    const r3 = rng(subSeed(shape, i));
    const G = frame(h, h.tx, h.ty);
    const s = h.s;
    const pc = pickOf(r2, PAINT);
    const lid = r3() < 0.55 ? "gable" : "flat";
    const rc = s * 0.2;
    return {
      x: h.x, y: h.y, s, u: { tx: h.tx, ty: h.ty }, body: roundRectL(G, -s, -s, s, s, rc), lid,
      inset: roundRectL(G, -s * 0.62, -s * 0.62, s * 0.62, s * 0.62, rc * 0.6), ridge: [G(-s + 1.2, 0), G(s - 1.2, 0)],
      halfL: [G(-s + rc * 0.3, -s + rc * 0.3), G(s - rc * 0.3, -s + rc * 0.3), G(s, 0), G(-s, 0)],
      slot: rectL(G, -s * 0.45, s - 2.6, s * 0.45, s - 0.9), board: rectL(G, -s * 0.5, s - 0.4, s * 0.5, s + 1.4),
      light: hsl(pc[0], pc[1], pc[2]), dark: hsl(pc[0], pc[1], pc[2] - 18), lidCol: hsl(pc[0], pc[1] * 0.6, Math.min(92, pc[2] + 18)),
    };
  });
  return { hives, foot, bbox: bboxPts(hives.map((h) => ({ x: h.x, y: h.y, r: h.s * 1.5 + 2 }))) };
}

// ---------------------------------------------------------------- trough

/** the trough of the 2010 levels: a wooden frame (or a stone basin) full of water, short corner posts. Footprint: the rectangle */
export interface TroughModel extends ModelBase {
  r: number;
  outer: Point[];
  inner: Point[];
  stone: boolean;
  frameCol: Shade;
  water: { fill: string; deep: string };
  ripples: Point[][];
  seams: [Point, Point][];
  posts: Disc[];
  leaf: (Point & { rot: number; s: number }) | null;
  crack: Point[] | null;
}

export function genTrough(p: RoundParams, shape: number, look: number): TroughModel {
  const sr = rng(shape);
  const lr = rng(look);
  const R = p.r;
  const F = frame(p, 1, 0);
  const hl = R;
  const hw = Math.max(10, R * rr(sr, 0.42, 0.52));
  const t = rr(sr, 2.6, 3.6);
  const outer = rectL(F, -hl, -hw, hl, hw);
  const outerD = handPoly(outer, lr, 0.3, 5);
  const inner = handPoly(rectL(F, -hl + t, -hw + t, hl - t, hw - t), lr, 0.3, 5);
  const stone = lr() < 0.3;
  const H = rr(lr, 26, 32);
  const frameCol = stone ? { light: hsl(30, 6, rr(lr, 74, 82)), dark: hsl(30, 6, 56) } : { light: hsl(H, rr(lr, 38, 48), rr(lr, 46, 52)), dark: hsl(H, 45, rr(lr, 28, 34)) };
  const water = { fill: hsl(rr(lr, 192, 200), rr(lr, 70, 80), rr(lr, 46, 54)), deep: hsl(200, 75, 38) };
  const ripples = Array.from({ length: 2 + Math.floor(lr() * 3) }, () => {
    const cx = rr(lr, -hl + t + 4, hl - t - 4);
    const cy = rr(lr, -hw + t + 2, hw - t - 2);
    const w = rr(lr, 2, 5);
    const h = rr(lr, 0.8, 1.6);
    return handPoly(Array.from({ length: 8 }, (_, i) => F(cx + cos((i / 8) * TAU) * w, cy + sin((i / 8) * TAU) * h)), lr, 0.3, 1.5);
  });
  const seams: [Point, Point][] = stone ? [] : Array.from({ length: 2 + Math.floor(lr() * 3) }, (): [Point, Point] => {
    const x = rr(lr, -hl + 4, hl - 4);
    const sd = lr() < 0.5 ? -1 : 1;
    return [F(x, sd * (hw - t + 0.3)), F(x, sd * (hw - 0.3))];
  });
  const posts = stone ? [] : [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => ({ ...F(sx * (hl + 0.5), sy * (hw + 0.5)), r: 1.9 }));
  const leaf = lr() < 0.3 ? { ...F(rr(lr, -hl * 0.5, hl * 0.5), rr(lr, -hw * 0.3, hw * 0.3)), rot: lr() * TAU, s: 2.2 } : null;
  const crack = lr() < 0.3 ? handLine(F(rr(lr, -hl * 0.6, hl * 0.6), -hw), F(rr(lr, -hl * 0.6, hl * 0.6), -hw + t), lr, 0.3, 1.5) : null;
  return { r: R, outer: outerD, inner, stone, frameCol, water, ripples, seams, posts, leaf, crack, foot: [{ t: "poly", pts: outer }], bbox: bboxPts(outer, 4) };
}

// ---------------------------------------------------------------- pumpkins

/**
 * pumpkins on their vines: one with its leaves on a tap, a patch along the
 * stroke on a drag. Squat bodies of five swollen lobes seen a little from the
 * front, a thick bent stalk on top, lobed leaves behind. Low: no footprint
 */
export interface PumpkinItem {
  x: number;
  y: number;
  r: number;
  /** what the lobes cover, for the shadow */
  body: Point[];
  /** from the back ones, at the sides, to the middle one */
  lobes: Point[][];
  glint: Point[];
  /** the hollow the stalk comes out of */
  dimple: Point[];
  stalk: Point[];
  stalkCut: Point[];
  leaves: { q: Point[]; veins: [Point, Point][] }[];
  curl: Point[];
  light: string;
  dark: string;
  rib: string;
  shine: string;
  leafCol: string;
  leafDark: string;
}

export interface PumpkinsModel extends ModelBase {
  /** drawn top to bottom */
  pumpkins: PumpkinItem[];
  vine: Point[][];
  vineCol: string;
}

export function genPumpkins(p: PumpkinsParams, shape: number, look: number): PumpkinsModel {
  const sr = rng(shape);
  const lr = rng(look);
  const lo = p.rmin ?? 8;
  const items = p.one ? [{ x: p.pts[0].x, y: p.pts[0].y, r: p.r ?? 8 + sr() * 4, seed: shape }]
    : scatter(p.pts, p.w || 60, shape, { rmin: lo, rmax: Math.max(lo, p.rmax ?? 12), pow: 1.3, k: 1, gap: 10, cell: 900 });
  const pumpkins = items.map((it, i): PumpkinItem => {
    const r2 = rng(subSeed(look, i));
    const r3 = rng(subSeed(shape, i + 101));
    const white = r2() < 0.07;
    const H = white ? [42, 40, 86] : [rr(r2, 24, 31), rr(r2, 88, 95), rr(r2, 51, 56)];
    const tilt = rr(r3, -0.22, 0.22);
    const G0 = frame(it, cos(tilt), sin(tilt));
    const G: Frame = (x, y) => G0(x * it.r, y * it.r);
    const oval = (x: number, y: number, rx: number, ry: number, n = 22) => Array.from({ length: n }, (_, k) => G(x + cos((k / n) * TAU) * rx, y + sin((k / n) * TAU) * ry));
    const wide = rr(r3, 0.94, 1.08);
    const high = rr(r3, 0.8, 0.92);
    const lobes = [-0.72, 0.72, -0.4, 0.4, 0].map((x) => {
      const k = Math.abs(x);
      return oval(x * wide, 0.05 - k * 0.06, (k > 0.6 ? 0.4 : k ? 0.42 : 0.36) * wide, high * (1 - 0.24 * k));
    });
    const glint = [G(-0.52 * wide, -high * 0.5), G(-0.62 * wide, -high * 0.24), G(-0.62 * wide, high * 0.02)];
    const dimple = oval(0, -high * 0.72, 0.34, 0.13, 16);
    const bend = (r3() < 0.5 ? -1 : 1) * rr(r3, 0.16, 0.34);
    const top = -high - rr(r3, 0.3, 0.42);
    const stalk = [G(-0.24, -high * 0.66), G(-0.1, -high * 0.95), G(bend - 0.13, top), G(bend + 0.15, top + 0.04), G(0.13, -high * 0.95), G(0.25, -high * 0.66), G(0, -high * 0.6)];
    const stalkCut = oval(bend + 0.01, top + 0.02, 0.15, 0.08, 12);
    // two leaves that come out from behind, one on each side, at different heights
    const s0 = r3() < 0.5 ? -1 : 1;
    const leaves = [[s0, rr(r3, -0.75, -0.45), rr(r3, 0.72, 0.84)], [-s0, rr(r3, 0.2, 0.5), rr(r3, 0.56, 0.68)]].map(([sd, y, l]) => {
      const a = atan2(y * 0.8, sd);
      const cx = sd * 1.12 * wide;
      const at = (t: number, k: number) => G(cx + cos(a + t) * k * l, y + sin(a + t) * k * l);
      // five pointed lobes around the leaf, the notch towards the stalk
      const q: Point[] = [];
      for (let k = 0; k < 5; k++) {
        const t = -2.1 + k * 1.05;
        const len1 = k === 2 ? 1.12 : k % 4 ? 0.98 : 0.84;
        q.push(at(t - 0.3, len1 * 0.84), at(t, len1), at(t + 0.3, len1 * 0.84));
        if (k < 4) q.push(at(t + 0.525, 0.62));
      }
      q.push(at(Math.PI, 0.3));
      const root = at(Math.PI, 0.2);
      return { q: chaikin(q, 1, true), veins: [-1.05, 0, 1.05].map((t): [Point, Point] => [{ ...root }, at(t, 0.72)]) };
    });
    const cd = -s0;
    const curl = chaikin([G(0, -high * 0.7), G(cd * 0.5, -high - 0.3), G(cd * 1.0, -high - 0.28), G(cd * 1.2, -high + 0.02), G(cd * 0.98, -high + 0.12), G(cd * 0.9, -high - 0.06), G(cd * 1.04, -high - 0.1)], 2, false);
    return {
      x: it.x, y: it.y, r: it.r, body: convexHull(lobes.flat()).map((q) => ({ x: q.x, y: q.y })), lobes, glint, dimple, stalk, stalkCut, leaves, curl,
      light: hsl(H[0], H[1], H[2]), dark: hsl(H[0] - 7, H[1] - 4, H[2] - 13), rib: hsl(H[0] - 11, H[1] - 8, H[2] - 27), shine: hsl(H[0] + 10, 96, Math.min(94, H[2] + 20)),
      leafCol: hsl(rr(r2, 88, 102), rr(r2, 46, 54), rr(r2, 40, 46)), leafDark: hsl(112, 46, 27),
    };
  });
  const vine: Point[][] = [];
  for (let i = 1; i < pumpkins.length; i++) {
    const a = pumpkins[i - 1];
    const b = pumpkins[i];
    if (dist(a, b) > 80) continue;
    const m = { x: (a.x + b.x) / 2 + (lr() - 0.5) * 16, y: (a.y + b.y) / 2 + (lr() - 0.5) * 16 };
    vine.push(chaikin([{ x: a.x, y: a.y }, m, { x: b.x, y: b.y }], 2, false));
  }
  pumpkins.sort((a, b) => a.y - b.y);
  return {
    pumpkins, vine, vineCol: hsl(rr(lr, 86, 98), 46, 38), foot: [],
    bbox: pumpkins.length ? bboxPts(pumpkins.flatMap((q) => [...q.body, ...q.stalk, ...q.leaves.flatMap((l) => l.q)]), 2) : bboxPts(p.pts, 6),
  };
}

// ---------------------------------------------------------------- washing line

const CLOTH_COLS = [[0, 70, 55], [210, 60, 55], [50, 85, 60], [120, 40, 50], [300, 40, 60], [190, 55, 50], [25, 80, 58], [0, 0, 96], [40, 30, 85], [340, 60, 70]];

/**
 * a washing line between two posts with few big clothes (shirt, trousers,
 * sheet, towel, dress) hanging to one side; above the animals, they hide what
 * passes under. The shape seed hangs them, the look colours them. Footprint: the two posts
 */
export interface WashingModel extends ModelBase {
  line: Point[];
  items: { pts: Point[]; col: string; dark: string; stripes: [Point, Point][] }[];
  posts: Disc[];
}

export function genWashing(p: SpanParams, shape: number, look: number): WashingModel {
  const sr = rng(shape);
  const lr = rng(look);
  const { hl, F } = spanFrame(p);
  const side = sr() < 0.5 ? 1 : -1;
  const sag = rr(sr, 1.5, 3.5);
  const lineAt = (x: number) => side * sag * (1 - (x / hl) * (x / hl));
  const line = Array.from({ length: 17 }, (_, i) => {
    const x = -hl + (i / 16) * 2 * hl;
    return F(x, lineAt(x));
  });
  const TYPES: [string, number, number][] = [["shirt", 22, 17], ["trousers", 15, 22], ["sheet", 32, 22], ["towel", 18, 15], ["dress", 18, 21]];
  const items: WashingModel["items"] = [];
  for (let x = -hl + rr(sr, 5, 9); ;) {
    const [type, w0, h0] = pickOf(sr, TYPES);
    const w = w0 * rr(sr, 0.92, 1.1);
    const h = h0 * rr(sr, 0.92, 1.1);
    if (x + w > hl - 5) break;
    const y0 = lineAt(x + w / 2);
    const x0 = x;
    const Q = (lx: number, ly: number) => F(x0 + lx, y0 + side * ly);
    const cc = pickOf(lr, CLOTH_COLS);
    const col = hsl(cc[0], cc[1], cc[2]);
    const dark = hsl(cc[0], cc[1], cc[2] - 18);
    let pts: Point[];
    if (type === "shirt") pts = [Q(0, 0), Q(w, 0), Q(w + 3, h * 0.42), Q(w * 0.8, h * 0.45), Q(w * 0.8, h), Q(w * 0.2, h), Q(w * 0.2, h * 0.45), Q(-3, h * 0.42)];
    else if (type === "trousers") pts = [Q(0, 0), Q(w, 0), Q(w, h), Q(w * 0.58, h), Q(w * 0.5, h * 0.38), Q(w * 0.42, h), Q(0, h)];
    else if (type === "sheet") pts = [Q(0, 0), Q(w, 0), Q(w, h), Q(w * 0.5, h + 1.5), Q(0, h)];
    else if (type === "dress") pts = [Q(w * 0.22, 0), Q(w * 0.78, 0), Q(w * 0.72, h * 0.32), Q(w + 2, h), Q(-2, h), Q(w * 0.28, h * 0.32)];
    else pts = [Q(0, 0), Q(w, 0), Q(w, h), Q(0, h)];
    const stripes = type === "towel" ? [0.3, 0.7].map((fr): [Point, Point] => [Q(0, h * fr), Q(w, h * fr)]) : [];
    items.push({ pts: handPoly(pts, lr, 0.25, 4), col, dark, stripes });
    x += w + rr(sr, 3, 6);
  }
  const posts = [F(-hl, 0), F(hl, 0)].map((q) => ({ ...q, r: 3.3 }));
  return {
    line, items, posts,
    foot: posts.map((q) => ({ t: "circle" as const, x: q.x, y: q.y, r: 3.4 })),
    bbox: bboxPts([...line, ...items.flatMap((it) => it.pts), ...posts], 3),
  };
}
