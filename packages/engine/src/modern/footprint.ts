// The footprint: from the skeletons of the models (their raw `foot`) to what
// the engine plays. There is one static primitive, the capsule: a segment
// with a radius, a circle being a capsule of length zero. Besides capsules a
// footprint has zones without collision (mud and ponds slow the animals, the
// deck of a bridge is on the upper layer), streams (the current of the 2010
// sliders along a course), gates (crossing one switches layer, as in 2010),
// food and the goal circles of the pens.
//
// The rules (rules.ts, PIANO F5), applied here:
// - lines: Ramer–Douglas–Peucker, then sides shorter than minSeg joined to a
//   neighbour while the line stays within maxDev of the stroke; concave
//   corners sharper than cornerMin get a filling segment across the pocket
// - the passable width is per animal (D66): 2 x its radius + 6, rounded up
//   to 10 (30 for sheep, lambs and the dog, 60 for cows). A gap narrower than
//   an animal's width is a trap for it (it gets in and not through). The
//   rules work up to the largest width of the level (maxW) and every
//   capsule they add to close a gap (a "closer") carries the width of the
//   gap it closes (`gap`): an animal collides with it only when that gap is
//   narrower than its own passable width. So sheep pass between trunks 40
//   apart and cows do not, and neither gets wedged. Base capsules and welds
//   have gap 0: they hold everyone
// - gaps between pieces up to weldGap are always welded; gaps between
//   weldGap and maxW are closed when both pieces come from the same gesture
//   and only reported (flags) between different elements (D39 c); the
//   entrance of a pen is never closed, only reported when too narrow. A gap
//   with another piece inside the circle across it is not a gap of its own
//   (Gabriel test): the two gaps on either side of that piece close it, so a
//   wood gets a mesh of closers, not one between every pair of trunks
// - pockets of a line (a stretch that comes back near itself, opening under
//   maxW and deeper than half the opening) are closed
// - compact pieces closer than the smallest passable width of the level
//   (minW: closed for everyone anyway) fuse into one simple shape per group,
//   inset by about 3 points (D46): a capsule for two round pieces, a rounded
//   convex hull for more; unless that shape would be much bigger than the
//   pieces with their closing segments, in which case they stay apart,
//   joined by closing segments. Between minW and maxW they get closers
// - elements copied 1:1 from a 2010 level (exact) keep their geometry: no
//   simplification, no welding or closing between two of them
//
// Every capsule carries the element it comes from (`group`): the modern
// engine pushes once per element, from its nearest capsule (D38).

import type { Point, Segment } from "../level.ts";
import { cos, sin } from "../detmath.ts";
import type { RawFoot } from "./foot.ts";
import type { ElementModel } from "./generate.ts";
import { fluidPatches, type FluidPatch } from "./fluids.ts";
import {
  TAU, acos, bboxPts, closestOnSeg, convexHull, dist, len, lineMeet, pointInPoly, polyArea, polyCentroid, polyLen, rdpIdx, segSeg, type Box,
} from "./geom.ts";
import { FOOTPRINT_RULES, STREAM_EFFECT, STREAM_STRENGTH } from "./rules.ts";

/** a static obstacle of the engine: segment (x1, y1)-(x2, y2) with radius r */
export interface Capsule extends Segment {
  r: number;
  /** on the upper layer (the rails of a bridge) */
  upper: boolean;
  /** index of the element it comes from, in the level's order: one push per group */
  group: number;
  /** a closing segment added by the rules (weld, trap gap, pocket, corner fill) */
  link?: boolean;
  /**
   * the free width of the gap this capsule closes, 0 for everything that
   * holds every animal (the elements' own capsules, welds, corner fills).
   * An animal collides with the capsule only when gap < its passable width
   */
  gap: number;
  /** the one shape of a fused group */
  merged?: boolean;
}

export type Zone =
  | { kind: "mud" | "pond" | "deck"; upper: boolean; shape: "circle"; x: number; y: number; r: number }
  | { kind: "mud" | "pond" | "deck"; upper: boolean; shape: "poly"; outer: Point[]; holes: Point[][] };

/** a stream for the engine: its course (simplified) and the current of the 2010 sliders */
export interface StreamPath {
  pts: Point[];
  strength: number;
  effectDistance: number;
  /** the element it comes from */
  group: number;
}

/** a gap the rules did not close: between weldGap and the passable width, between different elements; or a narrow pen entrance */
export interface GapFlag {
  kind: "narrowGap" | "penNarrow";
  /** free width */
  d: number;
  p: Point;
  q: Point;
  /** ids of the two elements (the same for a pen) */
  a: number;
  b: number;
}

export interface FootprintStats {
  capsules: number;
  /** capsules of length zero (circles) */
  circles: number;
  links: number;
  welded: number;
  trapClosed: number;
  merged: number;
  mergedPieces: number;
  corners: number;
  /** sides shorter than minSeg left in lines (not counting solid capsules and exact elements) */
  under: number;
}

/** the passable widths the footprint was built for: the smallest and the largest of the animals of the level (dog included) */
export interface PassWidths {
  min: number;
  max: number;
}

export interface Footprint {
  widths: PassWidths;
  capsules: Capsule[];
  zones: Zone[];
  streams: StreamPath[];
  gates: Segment[];
  foods: (Point & { r: number })[];
  /** the goal circles of the pens, with the id of their element */
  goals: (Point & { r: number; id: number })[];
  flags: GapFlag[];
  /** the fused ponds and mud, for the drawing */
  patches: FluidPatch[];
  stats: FootprintStats;
}

interface Cap {
  a: Point;
  b: Point;
  r: number;
}

/** a piece of footprint while the rules work on it */
interface Unit {
  kind: "circle" | "poly";
  x: number;
  y: number;
  r: number;
  pts: Point[];
  closed: boolean;
  rad: number;
  /** a capsule of a rock or a log: no corners, its axis may be short */
  solid: boolean;
  /** a rail of a bridge */
  open: boolean;
  pen: boolean;
  /** a corner filling segment */
  fill: boolean;
  merged: boolean;
  exact: boolean;
  upper: boolean;
  /** element index */
  el: number;
  caps: Cap[];
  area: number;
  outline: Point[];
  bbox: Box;
  compact: boolean;
}

type R = typeof FOOTPRINT_RULES & { passW: number; minW: number };

function unit(u: Partial<Unit> & { kind: Unit["kind"]; el: number }): Unit {
  const out: Unit = {
    x: 0, y: 0, r: 0, pts: [], closed: false, rad: 0, solid: false, open: false, pen: false, fill: false, merged: false, exact: false, upper: false,
    caps: [], area: 0, outline: [], bbox: { x0: 0, y0: 0, x1: 0, y1: 0 }, compact: false, ...u,
  };
  if (out.kind === "circle") {
    out.caps = [{ a: { x: out.x, y: out.y }, b: { x: out.x, y: out.y }, r: out.r }];
    out.area = Math.PI * out.r * out.r;
    out.rad = out.r;
    const ro = out.r / cos(Math.PI / 16); // circumscribed: the 16-gon covers the circle
    out.outline = Array.from({ length: 16 }, (_, i) => ({ x: out.x + cos((i / 16) * TAU) * ro, y: out.y + sin((i / 16) * TAU) * ro }));
    out.bbox = { x0: out.x - out.r, y0: out.y - out.r, x1: out.x + out.r, y1: out.y + out.r };
  } else {
    const n = out.pts.length;
    for (let i = 0; i < (out.closed ? n : n - 1); i++) out.caps.push({ a: out.pts[i], b: out.pts[(i + 1) % n], r: out.rad });
    out.area = out.closed
      ? polyArea(out.pts) + (out.rad ? polyLen([...out.pts, out.pts[0]]) * out.rad + Math.PI * out.rad * out.rad : 0)
      : 2 * out.rad * polyLen(out.pts) + Math.PI * out.rad * out.rad;
    const ro = out.rad / cos(Math.PI / 8);
    out.outline = out.rad ? out.pts.flatMap((q) => Array.from({ length: 8 }, (_, i) => ({ x: q.x + cos((i / 8) * TAU) * ro, y: q.y + sin((i / 8) * TAU) * ro }))) : out.pts;
    out.bbox = bboxPts(out.pts, out.rad);
  }
  out.compact = out.kind === "circle" || out.closed || out.solid;
  return out;
}

/** RDP, then merge sides shorter than minSeg only where the line stays within maxDev of the stroke */
export function simplifyLine(pts: Point[], rules: { rdpEps: number; minSeg: number; maxDev: number }): Point[] {
  const idx = rdpIdx(pts, rules.rdpEps);
  const devIf = (k: number) => {
    const a = pts[idx[k - 1]];
    const b = pts[idx[k + 1]];
    let m = 0;
    for (let j = idx[k - 1] + 1; j < idx[k + 1]; j++) m = Math.max(m, closestOnSeg(pts[j], a, b).d);
    return m;
  };
  const kept = new Set<number>();
  for (;;) {
    let mi = -1;
    let ml = Infinity;
    for (let i = 0; i < idx.length - 1; i++) {
      if (kept.has(idx[i] * 1e5 + idx[i + 1])) continue;
      const l = dist(pts[idx[i]], pts[idx[i + 1]]);
      if (l < ml) {
        ml = l;
        mi = i;
      }
    }
    if (mi < 0 || ml >= rules.minSeg || idx.length <= 2) break;
    let best: { k: number; d: number } | null = null;
    for (const k of [mi, mi + 1]) {
      if (k <= 0 || k >= idx.length - 1) continue;
      const d = devIf(k);
      if (d <= rules.maxDev && (!best || d < best.d)) best = { k, d };
    }
    if (best) idx.splice(best.k, 1);
    else kept.add(idx[mi] * 1e5 + idx[mi + 1]);
  }
  return idx.map((i) => pts[i]);
}

/**
 * every corner sharper than minDeg gets a filling segment of about minSeg
 * across its inner pocket; the corner itself stays, so the outer side is
 * still covered
 */
function chamfer(pts: Point[], minDeg: number, minSeg: number): Point[][] {
  const fills: Point[][] = [];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1];
    const v = pts[i];
    const b = pts[i + 1];
    const ux = a.x - v.x;
    const uy = a.y - v.y;
    const wx = b.x - v.x;
    const wy = b.y - v.y;
    const la = len(ux, uy);
    const lb = len(wx, wy);
    if (la < 1e-6 || lb < 1e-6) continue;
    const c = (ux * wx + uy * wy) / (la * lb);
    const ang = (acos(c < -1 ? -1 : c > 1 ? 1 : c) * 180) / Math.PI;
    if (ang < minDeg) {
      const th = (Math.max(ang, 3) * Math.PI) / 180;
      const d = Math.min(minSeg / (2 * sin(th / 2)), la * 0.45, lb * 0.45);
      fills.push([{ x: v.x + (ux / la) * d, y: v.y + (uy / la) * d }, { x: v.x + (wx / lb) * d, y: v.y + (wy / lb) * d }]);
    }
  }
  return fills;
}

interface Simplified {
  units: Unit[];
  zones: Zone[];
  corners: number;
}

function simplifyRaw(raw: RawFoot, el: number, rules: R, out: Simplified, extra: Omit<Footprint, "capsules" | "flags" | "stats" | "widths" | "patches" | "zones">, id: number): void {
  switch (raw.t) {
    case "circle":
      out.units.push(unit({ kind: "circle", x: raw.x, y: raw.y, r: raw.r, exact: !!raw.exact, el }));
      break;
    case "poly":
      out.units.push(unit({ kind: "poly", pts: raw.pts, closed: true, el }));
      break;
    case "capsule":
      out.units.push(unit({ kind: "poly", pts: [raw.a, raw.b], rad: raw.r, solid: true, open: !!raw.open, upper: !!raw.upper, exact: !!raw.exact, el }));
      break;
    case "line": {
      const pen = !!raw.pen;
      if (raw.exact) {
        out.units.push(unit({ kind: "poly", pts: raw.pts, rad: raw.rad, exact: true, pen, el }));
        break;
      }
      const l = polyLen(raw.pts);
      if (l < rules.minSeg) {
        const a = raw.pts[0];
        const b = raw.pts[raw.pts.length - 1];
        out.units.push(unit({ kind: "circle", x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, r: l / 2 + raw.rad, pen, el }));
        break;
      }
      const pts = simplifyLine(raw.pts, rules);
      const fills = chamfer(pts, rules.cornerMin, rules.minSeg);
      out.units.push(unit({ kind: "poly", pts, rad: raw.rad, pen, el }));
      for (const f of fills) out.units.push(unit({ kind: "poly", pts: f, rad: 0, fill: true, el }));
      out.corners += fills.length;
      break;
    }
    case "deck":
      out.zones.push({ kind: "deck", upper: true, shape: "poly", outer: raw.pts, holes: [] });
      break;
    case "gate":
      extra.gates.push({ x1: raw.a.x, y1: raw.a.y, x2: raw.b.x, y2: raw.b.y });
      break;
    case "stream": {
      const pts = raw.exact ? raw.pts : simplifyLine(raw.pts, rules);
      extra.streams.push({ pts, strength: STREAM_STRENGTH[Math.max(1, Math.min(3, raw.force)) - 1], effectDistance: STREAM_EFFECT, group: el });
      break;
    }
    case "food":
      extra.foods.push({ x: raw.x, y: raw.y, r: raw.r });
      break;
    case "goal":
      extra.goals.push({ x: raw.x, y: raw.y, r: raw.r, id });
      break;
  }
}

/** the free gap between two capsules, with the closest points of their surfaces */
function capGap(c1: Cap, c2: Cap): { d: number; p: Point; q: Point } {
  const g = segSeg(c1.a, c1.b, c2.a, c2.b);
  const D = g.d;
  const d = D - c1.r - c2.r;
  const ux = D > 1e-6 ? (g.q.x - g.p.x) / D : 1;
  const uy = D > 1e-6 ? (g.q.y - g.p.y) / D : 0;
  return { d, p: { x: g.p.x + ux * c1.r, y: g.p.y + uy * c1.r }, q: { x: g.q.x - ux * c2.r, y: g.q.y - uy * c2.r } };
}

function unitGap(A: Unit, B: Unit): { d: number; p: Point; q: Point } {
  let best = { d: Infinity, p: { x: 0, y: 0 }, q: { x: 0, y: 0 } };
  for (const a of A.caps) {
    for (const b of B.caps) {
      const g = capGap(a, b);
      if (g.d < best.d) best = g;
    }
  }
  if (best.d > 0) {
    if (A.closed && pointInPoly(B.outline[0], A.pts)) best.d = 0;
    else if (B.closed && pointInPoly(A.outline[0], B.pts)) best.d = 0;
  }
  return best;
}

/** the thickness of a unit: radius of a circle or capsule, inradius of a rock polygon */
function effR(u: Unit): number {
  if (u.kind === "circle") return u.r;
  if (u.closed && !u.rad) {
    const c = polyCentroid(u.pts);
    let m = Infinity;
    for (let i = 0; i < u.pts.length; i++) m = Math.min(m, closestOnSeg(c, u.pts[i], u.pts[(i + 1) % u.pts.length]).d);
    return m;
  }
  return u.rad;
}

const unitCentre = (u: Unit): Point =>
  u.kind === "circle" ? { x: u.x, y: u.y } : u.closed ? polyCentroid(u.pts) : { x: (u.pts[0].x + u.pts[u.pts.length - 1].x) / 2, y: (u.pts[0].y + u.pts[u.pts.length - 1].y) / 2 };

/** a closing segment across a gap, stretched into the obstacles to reach minSeg (never through a thin line) */
function linkSeg(g: { d: number; p: Point; q: Point }, A: Unit, B: Unit, rules: R, gap: number): Capsule {
  const d = dist(g.p, g.q) || 1e-6;
  const ux = (g.q.x - g.p.x) / d;
  const uy = (g.q.y - g.p.y) / d;
  const short = Math.max(0, rules.minSeg - d);
  const inA = A.compact ? 1.5 : Math.min(1.5, A.rad);
  const inB = B.compact ? 1.5 : Math.min(1.5, B.rad);
  let ea = inA;
  let eb = inB;
  if (short > 0) {
    if (A.compact && B.compact) ea = eb = short / 2 + 1.5;
    else if (A.compact) ea = short + 1.5;
    else if (B.compact) eb = short + 1.5;
  }
  // as thick as the thinner of the two things it joins (a fence stays a fence, two rocks get a rock-thick bridge)
  const r = Math.min(effR(A), effR(B));
  return { x1: g.p.x - ux * ea, y1: g.p.y - uy * ea, x2: g.q.x + ux * eb, y2: g.q.y + uy * eb, r, upper: A.upper, group: A.el, link: true, gap };
}

/** the unit shrunk by e: grown back by e (a rounded shape) it covers the unit. Circles go circumscribed */
function erodedPts(u: Unit, e: number): Point[] {
  const k16 = cos(Math.PI / 16);
  const ring = (x: number, y: number, r: number): Point[] =>
    r < 0.05 ? [{ x, y }] : Array.from({ length: 16 }, (_, i) => ({ x: x + (cos((i / 16) * TAU) * r) / k16, y: y + (sin((i / 16) * TAU) * r) / k16 }));
  if (u.kind === "circle") return ring(u.x, u.y, u.r - e);
  if (u.closed && !u.rad) {
    const c = polyCentroid(u.pts);
    return u.pts.map((q) => {
      const d = dist(c, q) || 1;
      const k = Math.max(0, d - e) / d;
      return { x: c.x + (q.x - c.x) * k, y: c.y + (q.y - c.y) * k };
    });
  }
  return u.pts.flatMap((q) => ring(q.x, q.y, u.rad - e));
}

/**
 * fewer, longer sides for a convex polygon without ever cutting into it: a
 * short side is dropped by extending its two neighbours until they meet (the
 * polygon only grows, by the smallest triangle each time)
 */
function growSimplify(P: Point[], minSeg: number, maxV: number): Point[] {
  const Q = P.slice();
  for (let guard = 0; guard < 200 && Q.length > 3; guard++) {
    const n = Q.length;
    let best: { i: number; X: Point; pri: number } | null = null;
    for (let i = 0; i < n; i++) {
      const a = Q[(i - 1 + n) % n];
      const b = Q[i];
      const c = Q[(i + 1) % n];
      const d = Q[(i + 2) % n];
      const l = dist(b, c);
      if (l >= minSeg && n <= maxV) continue;
      const X = lineMeet(a, b, d, c);
      if (!X) continue;
      if ((X.x - b.x) * (b.x - a.x) + (X.y - b.y) * (b.y - a.y) < -1e-9 || (X.x - c.x) * (c.x - d.x) + (X.y - c.y) * (c.y - d.y) < -1e-9) continue;
      const add = Math.abs((c.x - b.x) * (X.y - b.y) - (X.x - b.x) * (c.y - b.y)) / 2;
      const pri = (l < minSeg ? 0 : 1e9) + add;
      if (!best || pri < best.pri) best = { i, X, pri };
    }
    if (!best) break;
    if (best.i === n - 1) {
      Q[n - 1] = best.X;
      Q.shift();
    } else Q.splice(best.i, 2, best.X);
  }
  return Q;
}

const fuseInset = (us: Unit[], rules: R): number => Math.max(0, Math.min(rules.inset, 0.25 * Math.min(...us.map(effR))));

/**
 * the rounded hull of a group of compact units, drawn in by the inset: one
 * shape around the pieces' own footprints, the closest a convex shape gets to their union
 */
function roundedHull(us: Unit[], rules: R): Unit {
  const e = Math.min(...us.map(effR));
  const ins = fuseInset(us, rules);
  const el = us[0].el;
  const upper = us[0].upper;
  const P0 = convexHull(us.flatMap((u) => erodedPts(u, e)));
  if (P0.length >= 3 && polyArea(P0) > 4) {
    const P = growSimplify(P0, rules.minSeg, 12);
    if (P.length >= 3) return unit({ kind: "poly", pts: P, closed: true, rad: e - ins, solid: true, merged: true, el, upper });
  }
  // (nearly) on a line: one capsule between the two farthest points (two circles: centre to centre)
  let pa = P0[0];
  let pb = P0[0];
  let dm = -1;
  for (let x = 0; x < P0.length; x++) {
    for (let y = x + 1; y < P0.length; y++) {
      const dd = dist(P0[x], P0[y]);
      if (dd > dm) {
        dm = dd;
        pa = P0[x];
        pb = P0[y];
      }
    }
  }
  let extra = 0;
  for (const q of P0) extra = Math.max(extra, closestOnSeg(q, pa, pb).d);
  return unit({ kind: "poly", pts: dm > 0.5 ? [pa, pb] : [pa, { x: pa.x + 0.5, y: pa.y }], rad: e + extra - ins, solid: true, merged: true, el, upper });
}

const capsOf = (u: Unit): Capsule[] =>
  u.caps.map((c) => ({ x1: c.a.x, y1: c.a.y, x2: c.b.x, y2: c.b.y, r: c.r, upper: u.upper, group: u.el, gap: 0, ...(u.fill ? { link: true } : {}), ...(u.merged ? { merged: true } : {}) }));

/**
 * the footprint of a level from the models of its elements (generateModels,
 * in the level's order), the look seeds of the elements (for the fused
 * ponds) and the passable widths of its animals
 */
export function buildFootprint(models: ElementModel[], looks: number[], widths: PassWidths): Footprint {
  const rules: R = { ...FOOTPRINT_RULES, passW: widths.max, minW: Math.min(widths.min, widths.max) };
  const W = rules.passW;
  const units: Unit[] = [];
  const sim: Simplified = { units, zones: [], corners: 0 };
  const extra = { streams: [] as StreamPath[], gates: [] as Segment[], foods: [] as Footprint["foods"], goals: [] as Footprint["goals"] };
  models.forEach((m, el) => {
    for (const raw of m.model.foot) simplifyRaw(raw, el, rules, sim, extra, m.id);
  });
  const idOf = (el: number) => models[el].id;

  // ponds and mud: one zone per fused patch; plain circles (2010 copies) stay circles
  const patches = fluidPatches(models.flatMap((m, i) => (m.kind === "pond" || m.kind === "mud" ? [{ id: m.id, look: looks[i], model: m.model }] : [])));
  const zones: Zone[] = [];
  for (const P of patches) if (!P.exact) zones.push({ kind: P.z, upper: false, shape: "poly", outer: P.zone.outer, holes: P.zone.holes });
  for (const m of models) {
    if (m.kind !== "pond" && m.kind !== "mud") continue;
    for (const b of m.model.blobs) if (b.exact) zones.push({ kind: m.kind, upper: false, shape: "circle", x: b.x, y: b.y, r: b.r });
  }
  zones.push(...sim.zones);

  // gaps: up to weldGap always closed; up to the passable width closed inside a gesture, flagged between elements
  const parent = units.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const pairs: { i: number; j: number; g: { d: number; p: Point; q: Point } }[] = [];
  const links: Capsule[] = [];
  const flags: GapFlag[] = [];
  let welded = 0;
  let trapClosed = 0;
  const gaps: { i: number; j: number; g: { d: number; p: Point; q: Point } }[] = [];
  const handle = (g: { d: number; p: Point; q: Point }, A: Unit, B: Unit, i: number, j: number) => {
    const weld = g.d <= rules.weldGap;
    if (A.exact && B.exact) {
      // two pieces of a 2010 copy: geometry as it was; a trap gap is still reported
      if (!weld) flags.push({ kind: "narrowGap", d: g.d, p: g.p, q: g.q, a: idOf(A.el), b: idOf(B.el) });
      return;
    }
    if (!weld && A.el !== B.el) {
      flags.push({ kind: "narrowGap", d: g.d, p: g.p, q: g.q, a: idOf(A.el), b: idOf(B.el) });
      return;
    }
    if (g.d > 0.5) {
      if (weld) welded++;
      else trapClosed++;
    }
    // closed for everyone: welds, and pieces of a gesture closer than the smallest width (fused when compact)
    const all = weld || g.d < rules.minW;
    if (A.compact && B.compact && i !== j && all) {
      parent[find(i)] = find(j);
      pairs.push({ i, j, g });
    } else if (g.d > 0.5) links.push(linkSeg(g, A, B, rules, weld ? 0 : g.d));
  };
  for (let i = 0; i < units.length; i++) {
    const A = units[i];
    for (let j = i + 1; j < units.length; j++) {
      const B = units[j];
      if (A.upper !== B.upper) continue;
      if (B.bbox.x0 > A.bbox.x1 + W || B.bbox.x1 < A.bbox.x0 - W || B.bbox.y0 > A.bbox.y1 + W || B.bbox.y1 < A.bbox.y0 - W) continue;
      if (A.open && B.open && A.el === B.el) continue; // the two rails of a bridge: the way between them stays open
      const g = unitGap(A, B);
      if (g.d <= rules.weldGap) handle(g, A, B, i, j);
      else if (g.d < W) gaps.push({ i, j, g });
    }
  }
  // a gap with another piece inside the circle across it (Gabriel test) is not a gap of its own:
  // the two smaller gaps on either side of that piece close or flag it
  for (const { i, j, g } of gaps) {
    const mx = (g.p.x + g.q.x) / 2;
    const my = (g.p.y + g.q.y) / 2;
    const rad = g.d / 2 - 0.5;
    const blocked = units.some((C, k) => {
      if (k === i || k === j || C.upper !== units[i].upper) return false;
      if (C.bbox.x0 > mx + rad || C.bbox.x1 < mx - rad || C.bbox.y0 > my + rad || C.bbox.y1 < my - rad) return false;
      if (C.closed && pointInPoly({ x: mx, y: my }, C.pts)) return true;
      return C.caps.some((c) => closestOnSeg({ x: mx, y: my }, c.a, c.b).d - c.r < rad);
    });
    if (!blocked) handle(g, units[i], units[j], i, j);
  }
  // pockets of a line: a stretch that comes back near itself, opening under the passable width
  // and deeper than half the opening, is closed; the entrance of a pen is only flagged when too narrow
  units.forEach((u, ui) => {
    if (u.kind !== "poly" || u.closed || u.solid || u.exact) return;
    const cum = [0];
    for (let k = 1; k < u.pts.length; k++) cum.push(cum[k - 1] + dist(u.pts[k - 1], u.pts[k]));
    let best: { d: number; p: Point; q: Point } | null = null;
    for (let a = 0; a < u.caps.length; a++) {
      for (let b = a + 2; b < u.caps.length; b++) {
        const g = capGap(u.caps[a], u.caps[b]);
        if (g.d >= W || g.d <= 0.5) continue;
        const along = cum[b] + dist(u.pts[b], g.q) - (cum[a] + dist(u.pts[a], g.p));
        const depth = (along - g.d) / 2;
        if (depth > g.d / 2 + u.rad * 2 + 4 && (!best || g.d < best.d)) best = g;
      }
    }
    if (best && u.pen) flags.push({ kind: "penNarrow", d: best.d, p: best.p, q: best.q, a: idOf(u.el), b: idOf(u.el) });
    else if (best) handle(best, u, u, ui, ui);
  });

  // groups of compact obstacles closer than the passable width: one shape each, or closing segments
  const groups = new Map<number, number[]>();
  units.forEach((_, i) => {
    const r = find(i);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r)!.push(i);
  });
  const finalUnits: Unit[] = [];
  let merged = 0;
  let mergedPieces = 0;
  for (const g of groups.values()) {
    if (g.length === 1) {
      finalUnits.push(units[g[0]]);
      continue;
    }
    const us = g.map((i) => units[i]);
    const ins = fuseInset(us, rules);
    // closing segments along a spanning tree (shortest gaps first), as thick as the thinner piece less the inset
    const inG = new Set(g);
    const sub = pairs.filter((p) => inG.has(p.i)).sort((a, b) => a.g.d - b.g.d);
    const par = new Map(g.map((i) => [i, i]));
    const f2 = (i: number): number => {
      const p = par.get(i)!;
      if (p === i) return i;
      const r = f2(p);
      par.set(i, r);
      return r;
    };
    const bridges: Capsule[] = [];
    let treeA = us.reduce((s, u) => s + u.area, 0);
    for (const p of sub) {
      const a = f2(p.i);
      const b = f2(p.j);
      if (a === b) continue;
      par.set(a, b);
      if (p.g.d <= 0.5) continue; // already touching
      const A = units[p.i];
      const B = units[p.j];
      const ca = unitCentre(A);
      const cb = unitCentre(B);
      const r = Math.max(1, Math.min(effR(A), effR(B)) - ins);
      bridges.push({ x1: ca.x, y1: ca.y, x2: cb.x, y2: cb.y, r, upper: A.upper, group: A.el, link: true, gap: p.g.d <= rules.weldGap ? 0 : p.g.d });
      treeA += 2 * r * p.g.d;
    }
    // area already impassable: each piece grown by half the passable width (an overestimate of their union)
    const sumA = us.reduce((s, u) => s + Math.PI * (Math.sqrt(u.area / Math.PI) + rules.minW / 2) * (Math.sqrt(u.area / Math.PI) + rules.minW / 2), 0);
    const H = roundedHull(us, rules);
    if (H.area <= rules.maxInflate * sumA && H.area <= 1.3 * treeA + 1) {
      finalUnits.push(H);
      merged++;
      mergedPieces += g.length;
      continue;
    }
    for (const u of us) finalUnits.push(u);
    links.push(...bridges);
  }

  const capsules: Capsule[] = [];
  for (const u of finalUnits) capsules.push(...capsOf(u));
  capsules.push(...links);
  // in the order of the elements (stable): the engine walks them group by group
  capsules.sort((p, q) => p.group - q.group);
  let under = 0;
  for (const u of finalUnits) {
    if (u.kind !== "poly" || u.solid || u.exact || u.fill) continue;
    for (const c of u.caps) if (dist(c.a, c.b) < rules.minSeg - 0.01) under++;
  }
  return {
    widths: { min: rules.minW, max: W },
    capsules,
    zones,
    streams: extra.streams,
    gates: extra.gates,
    foods: extra.foods,
    goals: extra.goals,
    flags,
    patches,
    stats: {
      capsules: capsules.length,
      circles: capsules.filter((c) => c.x1 === c.x2 && c.y1 === c.y2).length,
      links: links.length,
      welded,
      trapClosed,
      merged,
      mergedPieces,
      corners: sim.corners,
      under,
    },
  };
}
