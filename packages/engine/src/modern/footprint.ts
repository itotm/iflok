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
//   an animal's width is a trap for it (it gets in and not through), so every
//   such gap is closed for it, whatever the pieces are (D97): the same
//   gesture, two elements, a 2010 copy. The capsule that closes it (a
//   "closer") carries the free width of the gap (`gap`): an animal collides
//   with it only when that is less than its own passable width. So sheep pass
//   between trunks 40 apart and cows do not, and neither gets wedged. Base
//   capsules, welds (gaps up to weldGap) and gaps too narrow for every animal
//   of the level have gap 0: they hold everyone
// - between two compact pieces (rocks, trunks) there is one closer, across
//   the gap, as thin as it can be: every piece keeps its own shape. A gap with
//   another piece inside the circle across it is not a gap of its own (Gabriel
//   test): the two gaps on either side of that piece are closed
// - beside a line (wall, fence, hedge) a gap can be long, a corridor: it is
//   closed at its mouths, where it becomes wide enough, so nobody gets into a
//   dead end; two lines that touch at less than 45 degrees likewise
// - pockets of a line (a stretch that comes back near itself, deeper than half
//   its opening) are closed at the mouth; the entrance of a pen is never
//   closed, only reported when too narrow
// - the edge of the meadow counts as a wall: a rock just off it leaves a trap
//   like any other
// - elements copied 1:1 from a 2010 level (exact) keep their geometry: no
//   simplification
//
// Every capsule carries the element it comes from (`group`): the modern
// engine pushes once per element, from its nearest capsule (D38).

import type { Point, Segment } from "../level.ts";
import { cos, sin } from "../detmath.ts";
import type { RawFoot } from "./foot.ts";
import type { ElementModel } from "./generate.ts";
import { fluidPatches, type FluidPatch } from "./fluids.ts";
import { TAU, acos, bboxPts, closestOnSeg, dist, len, pointInPoly, polyCentroid, polyLen, rdpIdx, segSeg, type Box } from "./geom.ts";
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

/** the entrance of a pen narrower than the widest animal of the level needs: the one gap the rules leave open */
export interface GapFlag {
  /** free width */
  d: number;
  p: Point;
  q: Point;
  /** id of the pen */
  id: number;
}

export interface FootprintStats {
  capsules: number;
  /** capsules of length zero (circles) */
  circles: number;
  /** closing capsules: for everyone, and only for the animals too wide for the gap */
  welds: number;
  closers: number;
  corners: number;
  /** sides shorter than minSeg left in lines (not counting solid capsules and exact elements) */
  under: number;
}

/** the passable widths the footprint was built for: the smallest and the largest of the animals of the level (dog included), and all of them */
export interface PassWidths {
  min: number;
  max: number;
  all?: number[];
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
  exact: boolean;
  upper: boolean;
  /** element index */
  el: number;
  caps: Cap[];
  outline: Point[];
  bbox: Box;
  compact: boolean;
}

type R = typeof FOOTPRINT_RULES;

function unit(u: Partial<Unit> & { kind: Unit["kind"]; el: number }): Unit {
  const out: Unit = {
    x: 0, y: 0, r: 0, pts: [], closed: false, rad: 0, solid: false, open: false, pen: false, fill: false, exact: false, upper: false,
    caps: [], outline: [], bbox: { x0: 0, y0: 0, x1: 0, y1: 0 }, compact: false, ...u,
  };
  if (out.kind === "circle") {
    out.caps = [{ a: { x: out.x, y: out.y }, b: { x: out.x, y: out.y }, r: out.r }];
    out.rad = out.r;
    const ro = out.r / cos(Math.PI / 16); // circumscribed: the 16-gon covers the circle
    out.outline = Array.from({ length: 16 }, (_, i) => ({ x: out.x + cos((i / 16) * TAU) * ro, y: out.y + sin((i / 16) * TAU) * ro }));
    out.bbox = { x0: out.x - out.r, y0: out.y - out.r, x1: out.x + out.r, y1: out.y + out.r };
  } else {
    const n = out.pts.length;
    for (let i = 0; i < (out.closed ? n : n - 1); i++) out.caps.push({ a: out.pts[i], b: out.pts[(i + 1) % n], r: out.rad });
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

/** the square corners of a wide wall, as more capsules of its line */
function withCorners(u: Unit, corners?: { a: Point; b: Point; r: number }[]): Unit {
  if (corners) u.caps.push(...corners);
  return u;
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
        out.units.push(withCorners(unit({ kind: "poly", pts: raw.pts, rad: raw.rad, exact: true, pen, el }), raw.corners));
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
      out.units.push(withCorners(unit({ kind: "poly", pts, rad: raw.rad, pen, el }), raw.corners));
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

/** a free gap: its width and the two closest points of the surfaces */
interface Gap {
  d: number;
  p: Point;
  q: Point;
}

/** the free gap between two capsules, with the closest points of their surfaces */
function capGap(c1: Cap, c2: Cap): Gap {
  const g = segSeg(c1.a, c1.b, c2.a, c2.b);
  const D = g.d;
  const d = D - c1.r - c2.r;
  const ux = D > 1e-6 ? (g.q.x - g.p.x) / D : 1;
  const uy = D > 1e-6 ? (g.q.y - g.p.y) / D : 0;
  return { d, p: { x: g.p.x + ux * c1.r, y: g.p.y + uy * c1.r }, q: { x: g.q.x - ux * c2.r, y: g.q.y - uy * c2.r } };
}

const NO_GAP: Gap = { d: Infinity, p: { x: 0, y: 0 }, q: { x: 0, y: 0 } };

function unitGap(A: Unit, B: Unit): Gap {
  let best = NO_GAP;
  for (const a of A.caps) {
    for (const b of B.caps) {
      const g = capGap(a, b);
      if (g.d < best.d) best = g;
    }
  }
  if (best.d > 0 && ((A.closed && pointInPoly(B.outline[0], A.pts)) || (B.closed && pointInPoly(A.outline[0], B.pts)))) return { ...best, d: 0 };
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

/** two surfaces closer than this touch: nothing to close */
const TOUCH = 0.5;
/**
 * the edge of the meadow is measured from this far outside it: along it an
 * animal needs 2 x its radius + 6, without the rounding up to 10 of the
 * passable widths (26 for sheep and the dog, 56 for cows). The way to a bone
 * of the 2010 level 9 is 28.7 wide
 */
const EDGE_OFF = 4;
/** distance between the points where the gap along a line is measured */
const SAMPLE = 4;

/**
 * the capsule that closes a gap. It is thin, so that the pieces keep their
 * shape: between two large round pieces it only fills the bottom of the
 * notch, where an animal would meet them at less than 45 degrees; a weld
 * between two lines is as thick as the thinner one
 */
function closer(g: Gap, A: Unit, B: Unit, gap: number): Capsule {
  const ra = effR(A);
  const rb = B.el < 0 ? ra : effR(B); // the edge has no thickness of its own
  const thin = Math.min(ra, rb);
  const r = A.compact && B.compact ? Math.min(thin, Math.max(2, 0.38 * ((ra + rb) / 2 + 9) - 9)) : g.d <= FOOTPRINT_RULES.weldGap && !A.compact && !B.compact ? thin : Math.min(thin, 3);
  const d = dist(g.p, g.q) || 1e-6;
  const ux = (g.q.x - g.p.x) / d;
  const uy = (g.q.y - g.p.y) / d;
  const ea = Math.min(ra, r + 1);
  const eb = Math.min(rb, r + 1);
  return { x1: g.p.x - ux * ea, y1: g.p.y - uy * ea, x2: g.q.x + ux * eb, y2: g.q.y + uy * eb, r, upper: A.upper, group: A.el, link: true, gap };
}

/** the points along a line where its gaps are measured: its vertices and one every SAMPLE points between them; s: distance from the start */
function samplesOf(pts: Point[]): (Point & { s: number })[] {
  const out: (Point & { s: number })[] = [{ ...pts[0], s: 0 }];
  let s = 0;
  for (let i = 1; i < pts.length; i++) {
    const l = dist(pts[i - 1], pts[i]);
    const n = Math.max(1, Math.ceil(l / SAMPLE));
    for (let k = 1; k <= n; k++) out.push({ x: pts[i - 1].x + ((pts[i].x - pts[i - 1].x) * k) / n, y: pts[i - 1].y + ((pts[i].y - pts[i - 1].y) * k) / n, s: s + (l * k) / n });
    s += l;
  }
  return out;
}

/** the gaps of a run of samples: the narrowest of them, in the middle of the stretch that is as narrow */
function narrowest(G: Gap[], i0: number, i1: number): Gap {
  let m = Infinity;
  for (let i = i0; i <= i1; i++) m = Math.min(m, G[i].d);
  const as: number[] = [];
  for (let i = i0; i <= i1; i++) if (G[i].d < m + 0.05) as.push(i);
  return G[as[as.length >> 1]];
}

/**
 * where to close the gaps between a line and another piece (or itself): for
 * every passable width, each run along the line where the gap is narrower
 * than it. A short run (a wall end near another wall) is closed at its
 * narrowest point, a long one (a corridor) at its open mouths. `touch` ends
 * of a run need nothing, and a run that starts from a touch is a corner:
 * closed only when sharper than about 45 degrees. Beside a compact piece (a
 * rock, a barn) the gap opens by itself on both sides: only the stretch where
 * it stays as narrow counts
 */
function closePoints(S: (Point & { s: number })[], G: Gap[], widths: number[], beside: "line" | "compact" | "self"): Gap[] {
  const out: Gap[] = [];
  const add = (g: Gap) => {
    if (!out.some((o) => (dist(o.p, g.p) < 8 && dist(o.q, g.q) < 8) || (dist(o.p, g.q) < 8 && dist(o.q, g.p) < 8))) out.push(g);
  };
  const n = S.length;
  for (const w of widths) {
    for (let i = 0; i < n; i++) {
      if (G[i].d >= w || G[i].d <= TOUCH) continue;
      let i0 = i;
      while (i + 1 < n && G[i + 1].d < w && G[i + 1].d > TOUCH) i++;
      let i1 = i;
      const touch0 = i0 > 0 && G[i0 - 1].d <= TOUCH;
      const touch1 = i1 < n - 1 && G[i1 + 1].d <= TOUCH;
      if (beside === "compact" && !touch0 && !touch1) {
        const m = narrowest(G, i0, i1).d + 5;
        while (G[i0].d > m) i0++;
        while (G[i1].d > m) i1--;
      }
      const L = S[i1].s - S[i0].s;
      if (beside === "self") add(L <= 1.5 * w ? narrowest(G, i0, i1) : G[i0]); // the mouth of a pocket is its outer end
      else if (touch0 && touch1) continue;
      else if (touch0 || touch1) {
        if (L > 1.5 * w) add(G[touch0 ? i1 : i0]);
      } else if (L <= 2 * w) add(narrowest(G, i0, i1));
      else {
        add(G[i0]);
        add(G[i1]);
      }
    }
  }
  return out;
}

/** the gap from every sample of a line of radius rad to another piece */
function gapsAlong(S: (Point & { s: number })[], rad: number, T: Unit, max: number): Gap[] {
  const caps = T.caps.map((c) => ({ c, b: bboxPts([c.a, c.b], c.r + rad + max) }));
  return S.map((a) => {
    if (T.closed && pointInPoly(a, T.pts)) return { d: 0, p: a, q: a };
    let best = NO_GAP;
    for (const { c, b } of caps) {
      if (a.x < b.x0 || a.x > b.x1 || a.y < b.y0 || a.y > b.y1) continue;
      const g = capGap({ a, b: a, r: rad }, c);
      if (g.d < best.d) best = g;
    }
    return best;
  });
}

/** the gaps of a line with its own later stretches, where the pocket between them is deeper than half its opening */
function gapsOfPockets(S: (Point & { s: number })[], u: Unit, max: number): Gap[] {
  const n = u.pts.length;
  const cum = [0];
  for (let k = 1; k < n; k++) cum.push(cum[k - 1] + dist(u.pts[k - 1], u.pts[k]));
  const ring = dist(u.pts[0], u.pts[n - 1]) <= TOUCH;
  return S.map((a) => {
    let best = NO_GAP;
    for (let b = 0; b < n - 1; b++) {
      if (cum[b + 1] <= a.s) continue;
      const g = capGap({ a, b: a, r: u.rad }, { a: u.pts[b], b: u.pts[b + 1], r: u.rad });
      if (g.d >= max || g.d >= best.d) continue;
      const k = closestOnSeg(a, u.pts[b], u.pts[b + 1]);
      let along = cum[b] + dist(u.pts[b], k) - a.s;
      if (ring) along = Math.min(along, cum[n - 1] - along);
      if ((along - g.d) / 2 > g.d / 2 + u.rad * 2 + 4) best = g;
    }
    return best;
  });
}

const capsOf = (u: Unit): Capsule[] =>
  u.caps.map((c) => ({ x1: c.a.x, y1: c.a.y, x2: c.b.x, y2: c.b.y, r: c.r, upper: u.upper, group: u.el, gap: 0, ...(u.fill ? { link: true } : {}) }));

/**
 * the footprint of a level from the models of its elements (generateModels,
 * in the level's order), the look seeds of the elements (for the fused
 * ponds), the passable widths of its animals and the size of its meadow
 */
export function buildFootprint(models: ElementModel[], looks: number[], widths: PassWidths, size: Point): Footprint {
  const rules: R = FOOTPRINT_RULES;
  const W = widths.max;
  const minW = Math.min(widths.min, widths.max);
  const classes = [...new Set([minW, ...(widths.all ?? []), W])].sort((a, b) => a - b);
  const units: Unit[] = [];
  const sim: Simplified = { units, zones: [], corners: 0 };
  const extra = { streams: [] as StreamPath[], gates: [] as Segment[], foods: [] as Footprint["foods"], goals: [] as Footprint["goals"] };
  models.forEach((m, el) => {
    for (const raw of m.model.foot) simplifyRaw(raw, el, rules, sim, extra, m.id);
  });

  // ponds and mud: one zone per fused patch; plain circles (2010 copies) stay circles
  const patches = fluidPatches(models.flatMap((m, i) => (m.kind === "pond" || m.kind === "mud" ? [{ id: m.id, look: looks[i], model: m.model }] : [])));
  const zones: Zone[] = [];
  for (const P of patches) if (!P.exact) zones.push({ kind: P.z, upper: false, shape: "poly", outer: P.zone.outer, holes: P.zone.holes });
  for (const m of models) {
    if (m.kind !== "pond" && m.kind !== "mud") continue;
    for (const b of m.model.blobs) if (b.exact) zones.push({ kind: m.kind, upper: false, shape: "circle", x: b.x, y: b.y, r: b.r });
  }
  zones.push(...sim.zones);

  // gaps: every one narrower than a passable width of the level gets its closers
  const links: Capsule[] = [];
  const flags: GapFlag[] = [];
  /** is another piece inside the circle across this gap? Then it is not a gap of its own */
  const blocked = (g: Gap, A: Unit, B: Unit): boolean => {
    const mx = (g.p.x + g.q.x) / 2;
    const my = (g.p.y + g.q.y) / 2;
    const rad = g.d / 2 - 0.5;
    return rad > 0 && units.some((C) => {
      if (C === A || C === B || C.fill || C.upper !== A.upper) return false;
      if (C.bbox.x0 > mx + rad || C.bbox.x1 < mx - rad || C.bbox.y0 > my + rad || C.bbox.y1 < my - rad) return false;
      if (C.closed && pointInPoly({ x: mx, y: my }, C.pts)) return true;
      return C.caps.some((c) => closestOnSeg({ x: mx, y: my }, c.a, c.b).d - c.r < rad);
    });
  };
  const close = (g: Gap, A: Unit, B: Unit) => {
    if (g.d > TOUCH && g.d < W && !blocked(g, A, B)) links.push(closer(g, A, B, g.d <= rules.weldGap || g.d < minW ? 0 : g.d));
  };
  const sampled = new Map<Unit, (Point & { s: number })[]>();
  const samples = (u: Unit) => {
    let S = sampled.get(u);
    if (!S) sampled.set(u, (S = samplesOf(u.pts)));
    return S;
  };
  for (let i = 0; i < units.length; i++) {
    const A = units[i];
    if (A.fill) continue;
    for (let j = i + 1; j < units.length; j++) {
      const B = units[j];
      if (B.fill || A.upper !== B.upper) continue;
      if (B.bbox.x0 > A.bbox.x1 + W || B.bbox.x1 < A.bbox.x0 - W || B.bbox.y0 > A.bbox.y1 + W || B.bbox.y1 < A.bbox.y0 - W) continue;
      if (A.open && B.open && A.el === B.el) continue; // the two rails of a bridge: the way between them stays open
      if (A.compact && B.compact) {
        close(unitGap(A, B), A, B);
        continue;
      }
      // along the line, or along the shorter of two
      const [S, T] = B.compact || (!A.compact && samples(A).length <= samples(B).length) ? [A, B] : [B, A];
      for (const g of closePoints(samples(S), gapsAlong(samples(S), S.rad, T, W), classes, T.compact ? "compact" : "line")) close(g, S, T);
    }
  }
  // the gaps with the edge of the meadow
  const x1 = size.x + EDGE_OFF;
  const y1 = size.y + EDGE_OFF;
  const corner = [{ x: -EDGE_OFF, y: -EDGE_OFF }, { x: x1, y: -EDGE_OFF }, { x: x1, y: y1 }, { x: -EDGE_OFF, y: y1 }];
  const edges = corner.map((p, i) => unit({ kind: "poly", pts: [p, corner[(i + 1) % 4]], el: -1 }));
  for (const u of units) {
    if (u.fill) continue;
    for (const e of edges) {
      if (u.bbox.x0 > e.bbox.x1 + W || u.bbox.x1 < e.bbox.x0 - W || u.bbox.y0 > e.bbox.y1 + W || u.bbox.y1 < e.bbox.y0 - W) continue;
      if (u.compact) close(unitGap(u, e), u, e);
      else for (const g of closePoints(samples(u), gapsAlong(samples(u), u.rad, e, W), classes, "line")) close(g, u, e);
    }
  }
  for (const u of units) {
    if (u.compact || u.kind !== "poly") continue;
    const pockets = closePoints(samples(u), gapsOfPockets(samples(u), u, W), u.pen ? [W] : classes, "self");
    if (!u.pen) for (const g of pockets) close(g, u, u);
    else if (pockets.length) {
      const g = pockets.reduce((a, b) => (b.d < a.d ? b : a));
      flags.push({ d: g.d, p: g.p, q: g.q, id: models[u.el].id });
    }
  }

  const capsules: Capsule[] = [];
  for (const u of units) capsules.push(...capsOf(u));
  capsules.push(...links);
  // in the order of the elements (stable): the engine walks them group by group
  capsules.sort((p, q) => p.group - q.group);
  let under = 0;
  for (const u of units) {
    if (u.kind !== "poly" || u.compact || u.exact || u.fill) continue;
    for (let i = 1; i < u.pts.length; i++) if (dist(u.pts[i - 1], u.pts[i]) < rules.minSeg - 0.01) under++;
  }
  return {
    widths: { min: minW, max: W },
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
      welds: links.filter((c) => c.gap === 0).length,
      closers: links.filter((c) => c.gap > 0).length,
      corners: sim.corners,
      under,
    },
  };
}
