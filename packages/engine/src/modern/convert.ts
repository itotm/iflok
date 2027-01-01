// Conversion 1:1 of a classic level (the 40 levels of 2010, or a level of
// the F4 editor) into a modern level (D36 a): the same geometry, made of
// modern elements marked `exact`, so that the footprint keeps the 2010
// points (no simplification, rails without thickness, rocks and ponds as
// their circles), and the player can then change the kind of each element
// with a tap. Walls and fences are as thick as they are drawn (D70), so the
// animals do not walk over the stones; the gaps of 2010 get about 10 points
// narrower, and an animal that would start inside a wall is moved off it.
//
// - the stone walls of 2010 are 22 points wide and their obstacle is the line
//   of each face: two lines that run side by side at that distance become one
//   wall between them, as wide (D98)
// - the other chains of lower segments become thin stone walls (one element
//   per chain, its exact points); upper segments that join two gates become, with the
//   gates, a bridge (an exact one, its deck the rectangle between the middles
//   of the gates)
// - circles become rocks (or trees, for the F4 "tree" look: the circle is
//   the trunk); a circle under a food is a solid haystack with that food
// - mud and water circles become exact mud and ponds; chains of sliders of
//   the same strength become exact streams
// - pens keep their goal circle (fence false: the 2010 fence is in the walls)
// - animals and dogs keep their position and look towards the first pen
// - the decorations of F4 map to the nearest modern kind where it is obvious
//   (trees, flowers, troughs; rocks, mud, ponds, hay and bridges through
//   their effects) and are otherwise dropped
//
// What cannot be kept is listed in the report, per level.

import type { Catalog, Decoration, Level, Point, Segment } from "../level.ts";
import { expandDecorations } from "../userlevel.ts";
import {
  GENERATOR_VERSION, MODERN_FORMAT_VERSION, MODERN_LIMITS, MODERN_MUSIC, cleanParams, sanitizeModernLevel, type AnimalKind, type AnimalStart,
  type Element, type ElementKind, type ModernLevel, type ParamsOf,
} from "./format.ts";
import { atan2 } from "../detmath.ts";
import { animalRadius } from "./animals.ts";
import { closestOnSeg, dist, lineMeet } from "./geom.ts";
import { DOG_RADIUS, HALF_W, THIN_WALL } from "./rules.ts";
import { subSeed } from "./random.ts";

export interface ConversionNote {
  /** dropped: not in the modern level; changed: kept, but not exactly as it was */
  kind: "dropped" | "changed";
  what: string;
  count: number;
}

export interface ConversionReport {
  id: string;
  name: string;
  notes: ConversionNote[];
  /** elements of the modern level, per kind */
  elements: Partial<Record<ElementKind, number>>;
}

/** points closer than this are the same point of a chain */
const JOIN = 0.5;
/** a food this close to the centre of a circle is the food of a haystack */
const HAY_MATCH = 8;
/** a rail end this close to a gate belongs to it */
const RAIL_MATCH = 4;
/** strokes are cut below the limits of the format */
const MAX_STROKE_POINTS = 300;
const MAX_STROKE_LENGTH = 5000;

const CLASSIC_ANIMALS: Record<string, { kind: AnimalKind; v?: number }> = {
  "1": { kind: "sheep" }, "2": { kind: "blacksheep" }, "3": { kind: "lamb" }, "4": { kind: "ram" },
  "5": { kind: "cow", v: 0 }, "6": { kind: "cow", v: 1 }, "7": { kind: "cow", v: 2 }, "8": { kind: "bull" },
};

/** the two faces of a stone wall: how far apart they are, and for how long at least they run side by side */
const FACES: [number, number] = [19.5, 27];
const FACES_ALONG = 30;
/** a face that goes on alone (rocks lean on the other) is still that wall when the two run together for at least this part of it */
const FACES_SHARE = 0.35;

interface WidePiece {
  a: Point;
  b: Point;
  w: number;
}

/**
 * the stone walls of 2010 among the lower segments: pairs of segments side by
 * side become the axis of one wall; the pieces of axis are joined where a
 * wall went on behind the mouth of another, and prolonged to meet at the
 * corners. What is left of the segments (the lines around rocks, trees and
 * banks) comes back in `rest`
 */
export function wideWalls(segs: Segment[]): { walls: { pts: Point[]; w: number }[]; rest: Segment[] } {
  const S = segs.map((s) => {
    const a = p1(s);
    const b = p2(s);
    const l = dist(a, b);
    return { a, b, l, ux: (b.x - a.x) / l, uy: (b.y - a.y) / l, used: [] as [number, number][] };
  });
  const along = (s: { a: Point; ux: number; uy: number }, p: Point) => (p.x - s.a.x) * s.ux + (p.y - s.a.y) * s.uy;
  const across = (s: { a: Point; ux: number; uy: number }, p: Point) => (p.y - s.a.y) * s.ux - (p.x - s.a.x) * s.uy;
  const at = (s: { a: Point; ux: number; uy: number }, t: number): Point => ({ x: s.a.x + s.ux * t, y: s.a.y + s.uy * t });
  const pairs: { i: number; j: number; lo: number; hi: number; d: number }[] = [];
  for (let i = 0; i < S.length; i++) {
    for (let j = i + 1; j < S.length; j++) {
      if (Math.abs(S[i].ux * S[j].uy - S[i].uy * S[j].ux) > 0.06) continue;
      const t1 = along(S[i], S[j].a);
      const t2 = along(S[i], S[j].b);
      const lo = Math.max(0, Math.min(t1, t2));
      const hi = Math.min(S[i].l, Math.max(t1, t2));
      if (hi - lo < FACES_ALONG) continue;
      const d = closestOnSeg(at(S[i], (lo + hi) / 2), S[j].a, S[j].b).d;
      if (d >= FACES[0] && d <= FACES[1]) pairs.push({ i, j, lo, hi, d });
    }
  }
  pairs.sort((p, q) => p.d - q.d);
  const free = (used: [number, number][], lo: number, hi: number) => used.every(([a, b]) => Math.min(b, hi) - Math.max(a, lo) < 5);
  let pieces: WidePiece[] = [];
  const found: { s: number; from: Point; to: Point; lo: number; hi: number; n: number }[] = [];
  for (const { i, j, lo, hi, d } of pairs) {
    const q1 = at(S[i], lo);
    const q2 = at(S[i], hi);
    const r1 = closestOnSeg(q1, S[j].a, S[j].b);
    const r2 = closestOnSeg(q2, S[j].a, S[j].b);
    const u1 = along(S[j], r1);
    const u2 = along(S[j], r2);
    if (!free(S[i].used, lo, hi) || !free(S[j].used, Math.min(u1, u2), Math.max(u1, u2))) continue;
    S[i].used.push([lo, hi]);
    S[j].used.push([Math.min(u1, u2), Math.max(u1, u2)]);
    pieces.push({ a: { x: (q1.x + r1.x) / 2, y: (q1.y + r1.y) / 2 }, b: { x: (q2.x + r2.x) / 2, y: (q2.y + r2.y) / 2 }, w: d });
    // both faces, with the ends of the piece in the order of each
    const n = pieces.length - 1;
    const { a, b } = pieces[n];
    found.push({ s: i, from: a, to: b, lo, hi, n });
    found.push(u1 < u2 ? { s: j, from: a, to: b, lo: u1, hi: u2, n } : { s: j, from: b, to: a, lo: u2, hi: u1, n });
  }
  // where only one face goes on, the wall goes on with it, up to the next piece or to its end
  for (const { s, from, to, lo, hi, n } of found) {
    const f = S[s];
    if (hi - lo < FACES_SHARE * f.l) continue;
    const before = Math.max(0, ...f.used.filter(([, b]) => b <= lo + 1).map(([, b]) => b));
    const after = Math.min(f.l, ...f.used.filter(([a]) => a >= hi - 1).map(([a]) => a));
    const grow = (p: Point, t: number) => {
      const q = { x: p.x + f.ux * t, y: p.y + f.uy * t };
      const o = pieces[n];
      if (p === from ? t < 0 : t > 0) pieces[n] = near(o.a, p) ? { ...o, a: q } : near(o.b, p) ? { ...o, b: q } : o;
    };
    // the same face may go on as another segment in line with this one, which has no other face either
    const more = (p: Point, dir: number): number => {
      const q = S.find((o) => o !== f && !o.used.length && Math.abs(o.ux * f.uy - o.uy * f.ux) < 0.06 && (dist(o.a, p) < 3 || dist(o.b, p) < 3));
      if (!q) return 0;
      const far = dist(q.a, p) < 3 ? q.b : q.a;
      const t = ((far.x - p.x) * f.ux + (far.y - p.y) * f.uy) * dir;
      if (t <= 0) return 0;
      q.used.push([0, q.l]);
      return t;
    };
    grow(from, before - lo - (before === 0 ? more(f.a, -1) : 0));
    grow(to, after - hi + (after === f.l ? more(f.b, 1) : 0));
  }
  const frame = (p: WidePiece) => {
    const l = dist(p.a, p.b);
    return { a: p.a, l, ux: (p.b.x - p.a.x) / l, uy: (p.b.y - p.a.y) / l };
  };
  // the face on the side of a branch stops at it: the two pieces of axis are one wall
  for (let again = true; again;) {
    again = false;
    for (let i = 0; i < pieces.length && !again; i++) {
      for (let j = i + 1; j < pieces.length && !again; j++) {
        const f = frame(pieces[i]);
        const g = frame(pieces[j]);
        if (Math.abs(f.ux * g.uy - f.uy * g.ux) > 0.06) continue;
        if (Math.abs(across(f, pieces[j].a)) > 4 || Math.abs(across(f, pieces[j].b)) > 4) continue;
        const t = [along(f, pieces[j].a), along(f, pieces[j].b)].sort((a, b) => a - b);
        if (t[0] - f.l > 32 || t[1] < -32) continue;
        const ends = [pieces[i].a, pieces[i].b, pieces[j].a, pieces[j].b].sort((p, q) => along(f, p) - along(f, q));
        const w = (pieces[i].w * f.l + pieces[j].w * g.l) / (f.l + g.l);
        pieces = [...pieces.filter((_, k) => k !== i && k !== j), { a: ends[0], b: ends[3], w }];
        again = true;
      }
    }
  }
  // each end goes to the axis of the wall it meets; a free one stops half a width short, where the square end covers it
  const out = pieces.map((p) => {
    const f = frame(p);
    const end = (E: Point, dir: number): Point => {
      for (const q of pieces) {
        if (q === p) continue;
        const g = frame(q);
        if (Math.abs(f.ux * g.uy - f.uy * g.ux) < 0.5) continue;
        const X = lineMeet(p.a, p.b, q.a, q.b);
        if (!X || dist(X, E) > 30) continue;
        const t = along(g, X);
        if (t > -30 && t < g.l + 30) return X;
      }
      return { x: E.x - (f.ux * dir * p.w) / 2, y: E.y - (f.uy * dir * p.w) / 2 };
    };
    return { a: end(p.a, -1), b: end(p.b, 1), w: p.w };
  }).filter((p) => dist(p.a, p.b) > 4);

  // what the walls do not cover of the 2010 segments stays
  const frames = out.map((p) => ({ ...frame(p), h: p.w / 2 + 2 }));
  const inside = (q: Point) => frames.some((f) => along(f, q) > -f.h && along(f, q) < f.l + f.h && Math.abs(across(f, q)) < f.h);
  const rest: Segment[] = [];
  S.forEach((s, i) => {
    const n = Math.max(2, Math.ceil(s.l));
    let from = -1;
    for (let k = 0; k <= n + 1; k++) {
      const open = k <= n && !inside(at(s, (s.l * k) / n));
      if (open && from < 0) from = k;
      if (open || from < 0) continue;
      const to = k - 1;
      if (from === 0 && to === n) rest.push(segs[i]);
      else if (((to - from) * s.l) / n >= 3) {
        const a = from === 0 ? s.a : at(s, (s.l * from) / n);
        const b = to === n ? s.b : at(s, (s.l * to) / n);
        rest.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y });
      }
      from = -1;
    }
  });
  const walls = chainSegments(out.map((p) => ({ x1: p.a.x, y1: p.a.y, x2: p.b.x, y2: p.b.y }))).map((pts) => {
    // the width of a chain: the mean of its pieces
    const mine = out.filter((p) => pts.some((q, k) => k > 0 && ((near(pts[k - 1], p.a) && near(q, p.b)) || (near(pts[k - 1], p.b) && near(q, p.a)))));
    return { pts, w: mine.reduce((t, p) => t + p.w, 0) / Math.max(1, mine.length) };
  });
  return { walls, rest };
}

/** FNV-1a of a string: the seeds of a converted level depend only on its id */
function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

const near = (a: Point, b: Point): boolean => Math.abs(a.x - b.x) <= JOIN && Math.abs(a.y - b.y) <= JOIN;
const p1 = (s: Segment): Point => ({ x: s.x1, y: s.y1 });
const p2 = (s: Segment): Point => ({ x: s.x2, y: s.y2 });
const segDist = (p: Point, s: Segment): number => closestOnSeg(p, p1(s), p2(s)).d;

/** chains of segments joined end to end (either way round), in the order of the first segment of each */
export function chainSegments(segs: Segment[]): Point[][] {
  const used = new Array<boolean>(segs.length).fill(false);
  const chains: Point[][] = [];
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    used[i] = true;
    const chain = [p1(segs[i]), p2(segs[i])];
    for (let grow = true; grow;) {
      grow = false;
      for (let j = 0; j < segs.length; j++) {
        if (used[j]) continue;
        const a = p1(segs[j]);
        const b = p2(segs[j]);
        const head = chain[0];
        const tail = chain[chain.length - 1];
        if (near(tail, a)) chain.push(b);
        else if (near(tail, b)) chain.push(a);
        else if (near(head, b)) chain.unshift(a);
        else if (near(head, a)) chain.unshift(b);
        else continue;
        used[j] = true;
        grow = true;
      }
    }
    chains.push(chain);
  }
  return chains;
}

/** a long chain in pieces within the limits of a stroke (consecutive pieces share their end point) */
function cutStroke(pts: Point[]): Point[][] {
  const out: Point[][] = [];
  let cur: Point[] = [pts[0]];
  let length = 0;
  for (let i = 1; i < pts.length; i++) {
    const l = dist(pts[i - 1], pts[i]);
    if (cur.length >= MAX_STROKE_POINTS || (length + l > MAX_STROKE_LENGTH && cur.length > 1)) {
      out.push(cur);
      cur = [pts[i - 1]];
      length = 0;
    }
    cur.push(pts[i]);
    length += l;
  }
  out.push(cur);
  return out;
}

class Notes {
  private map = new Map<string, ConversionNote>();
  add(kind: ConversionNote["kind"], what: string, count = 1): void {
    if (count <= 0) return;
    const k = `${kind}:${what}`;
    const n = this.map.get(k);
    if (n) n.count += count;
    else this.map.set(k, { kind, what, count });
  }
  list(): ConversionNote[] {
    return [...this.map.values()];
  }
}

/** the F4 decorations the conversion maps itself (the rest go through their effects) */
function mapDecorations(level: Level, catalog: Catalog, push: <K extends ElementKind>(kind: K, p: Partial<ParamsOf[K]>) => void, notes: Notes): Decoration[] {
  const types = catalog.decorations ?? {};
  const rest: Decoration[] = [];
  for (const d of level.decorations ?? []) {
    const t = types[d.type];
    if (!t) {
      notes.add("dropped", "decoration of an unknown type");
      continue;
    }
    const rot = (d.angle * Math.PI) / 180;
    const side = Math.min(t.size.x, t.size.y) * d.scale;
    if (t.group === "tree") {
      if (/^tree-\d+$/.test(d.type)) {
        push("tree", { x: d.x, y: d.y, r: Math.min(80, side * 0.42), sp: "broad" });
        notes.add("changed", "tree decoration: now a tree with its trunk as obstacle");
      } else notes.add("dropped", "decoration of several trees");
    } else if (t.group === "flowers") {
      push("flowers", { pts: [{ x: d.x, y: d.y }], w: Math.max(10, Math.min(240, side)) });
    } else if (t.group === "trough") {
      if (!d.solid) {
        notes.add("dropped", "trough decoration without effects");
        continue;
      }
      push("trough", { x: d.x, y: d.y, r: (t.size.x * d.scale) / 2, rot });
      notes.add("changed", "trough decoration: now a trough of about the same size");
    } else if (!d.solid && t.effects.length) {
      notes.add("dropped", `${t.group} decoration without effects`);
    } else rest.push(d);
  }
  return rest;
}

/**
 * the modern level of a classic or F4 level, with what could not be kept.
 * `catalog` is the classic catalog (with its decorations, for F4 levels)
 */
export function convertClassicLevel(original: Level, catalog: Catalog): { level: ModernLevel; report: ConversionReport } {
  const notes = new Notes();
  const elements: Element[] = [];
  const seedBase = hashString(original.id || original.name);
  const push = <K extends ElementKind>(kind: K, p: Partial<ParamsOf[K]>): void => {
    const i = elements.length;
    elements.push({ id: i + 1, kind, shape: subSeed(seedBase, 2 * i) >>> 0, look: subSeed(seedBase, 2 * i + 1) >>> 0, p: cleanParams(kind, p) } as Element);
  };

  const rest = mapDecorations(original, catalog, push, notes);
  const level = expandDecorations({ ...original, decorations: rest }, catalog);

  // bridges: two gates and the upper segments (rails) that join them
  const gates = level.gates;
  const railsOf = new Map<string, Segment[]>();
  const usedGate = new Array<boolean>(gates.length).fill(false);
  const looseUpper: Segment[] = [];
  const gateNear = (p: Point): number => {
    let best = -1;
    let bd = RAIL_MATCH;
    gates.forEach((g, i) => {
      const d = segDist(p, g);
      if (d <= bd) {
        bd = d;
        best = i;
      }
    });
    return best;
  };
  for (const o of level.linearObstacles) {
    if (!o.upper) continue;
    const a = gateNear(p1(o));
    const b = gateNear(p2(o));
    if (a < 0 || b < 0 || a === b) {
      looseUpper.push(o);
      continue;
    }
    const key = a < b ? `${a},${b}` : `${b},${a}`;
    if (!railsOf.has(key)) railsOf.set(key, []);
    railsOf.get(key)!.push(o);
  }
  for (const [key, rails] of railsOf) {
    const [a, b] = key.split(",").map(Number);
    if (usedGate[a] || usedGate[b]) {
      looseUpper.push(...rails);
      continue;
    }
    usedGate[a] = usedGate[b] = true;
    const ga = gates[a];
    const gb = gates[b];
    const ma = { x: (ga.x1 + ga.x2) / 2, y: (ga.y1 + ga.y2) / 2 };
    const mb = { x: (gb.x1 + gb.x2) / 2, y: (gb.y1 + gb.y2) / 2 };
    const w = (dist(p1(ga), p2(ga)) + dist(p1(gb), p2(gb))) / 2;
    push("bridge", { pts: [ma, mb], w, exact: true });
    // how far the 2010 rails and gates are from the rectangle of the modern bridge
    const L = dist(ma, mb) || 1;
    const nx = -(mb.y - ma.y) / L;
    const ny = (mb.x - ma.x) / L;
    const corners = [-1, 1].flatMap((s) => [{ x: ma.x + nx * s * w / 2, y: ma.y + ny * s * w / 2 }, { x: mb.x + nx * s * w / 2, y: mb.y + ny * s * w / 2 }]);
    let dev = 0;
    for (const q of [...rails.flatMap((r) => [p1(r), p2(r)]), p1(ga), p2(ga), p1(gb), p2(gb)]) dev = Math.max(dev, Math.min(...corners.map((c) => dist(c, q))));
    if (dev > 2) notes.add("changed", `bridge: rails and gates within ${Math.ceil(dev)} points of the 2010 ones`);
    if (rails.length !== 2) notes.add("changed", `bridge with ${rails.length} rails: now two`);
  }
  notes.add("dropped", "gate that is not the end of a bridge", usedGate.filter((u) => !u).length);
  notes.add("dropped", "upper segment that is not a rail of a bridge", looseUpper.length);

  // walls: chains of lower segments
  const lower = level.linearObstacles.filter((o) => !o.upper);
  const zero = lower.filter((o) => dist(p1(o), p2(o)) < JOIN);
  notes.add("dropped", "segment of zero length", zero.length);
  const segs = lower.filter((o) => dist(p1(o), p2(o)) >= JOIN);
  const invisible = segs.filter((o) => o.look === "none").length;
  const fence = new Set(segs.filter((o) => o.look === "fence"));
  const wide = wideWalls(segs.filter((o) => !fence.has(o)));
  for (const { pts, w } of wide.walls) for (const piece of cutStroke(pts)) push("wall", { pts: piece, sharp: true, exact: true, thick: true, w });
  // walls and fences are chained apart, so each keeps its kind
  for (const [kind, list] of [["wall", wide.rest], ["fence", segs.filter((o) => fence.has(o))]] as const) {
    for (const chain of chainSegments(list)) for (const pts of cutStroke(chain)) push(kind, { pts, sharp: true, exact: true, thick: true });
  }
  if (invisible) notes.add("changed", "invisible segment: now a visible wall", invisible);

  // circles: rocks, trees, or the solid part of a haystack
  const circles = level.circularObstacles.filter((o) => !o.upper);
  notes.add("dropped", "circle on the upper layer", level.circularObstacles.length - circles.length);
  const usedCircle = new Set<number>();
  const foods = level.foods.filter((f) => !f.upper);
  notes.add("dropped", "food on the upper layer", level.foods.length - foods.length);
  for (const f of foods) {
    let best = -1;
    let bd = HAY_MATCH;
    circles.forEach((c, i) => {
      const d = dist(c, f);
      if (!usedCircle.has(i) && c.r <= 48 && d <= bd) {
        bd = d;
        best = i;
      }
    });
    if (best >= 0) {
      const c = circles[best];
      usedCircle.add(best);
      push("hay", { x: c.x, y: c.y, r: c.r, food: f.r, solid: true });
      if (bd > 1) notes.add("changed", "food moved onto its haystack, by 1 to 8 points");
    } else push("hay", { x: f.x, y: f.y, r: 16, food: f.r });
  }
  // animated decorations of 2010: only the windmill of level 40, whose base is a circle (D75)
  for (const s of level.statics) {
    const i = circles.findIndex((c, j) => !usedCircle.has(j) && c.r <= 80 && dist(c, s) <= c.r);
    if (i < 0) {
      notes.add("dropped", "animated decoration (windmill) without its base");
      continue;
    }
    usedCircle.add(i);
    push("mill", { x: circles[i].x, y: circles[i].y, r: circles[i].r, exact: true });
  }
  circles.forEach((c, i) => {
    if (usedCircle.has(i)) return;
    if (c.look === "tree" && c.r <= 40) {
      push("tree", { x: c.x, y: c.y, r: Math.min(80, c.r + 14), sp: "broad", trunk: c.r });
    } else {
      push("rock", { x: c.x, y: c.y, r: c.r, exact: true });
      if (c.look === "none") notes.add("changed", "invisible circle: now a visible rock");
    }
  });

  // mud and ponds
  for (const m of level.muds) {
    if (m.upper) {
      notes.add("dropped", "mud on the upper layer");
      continue;
    }
    push(m.underwater ? "pond" : "mud", { x: m.x, y: m.y, r: m.r, exact: true });
  }

  // streams: sliders chained end to start, same strength
  const sliders = level.sliders.filter((s) => !s.upper);
  notes.add("dropped", "stream on the upper layer", level.sliders.length - sliders.length);
  notes.add("changed", "stream out of the water: now in the water", sliders.filter((s) => !s.underwater).length);
  for (let i = 0; i < sliders.length;) {
    const s = sliders[i];
    const pts = [p1(s), p2(s)];
    let j = i + 1;
    while (j < sliders.length && sliders[j].type === s.type && near(pts[pts.length - 1], p1(sliders[j]))) {
      pts.push(p2(sliders[j]));
      j++;
    }
    const force = Math.max(1, Math.min(3, Number(s.type) || 2));
    for (const piece of cutStroke(pts)) push("stream", { pts: piece, sharp: true, exact: true, force });
    i = j;
  }

  // pens
  const pens = level.objectives;
  for (const o of pens) push("pen", { x: o.x, y: o.y, r: o.r, a: 1.571, o: 54, fence: false });

  const toward = (p: Point, fallback: number): number => {
    const pen = pens[0];
    if (!pen) return fallback;
    const a = atan2(pen.y - p.y, pen.x - p.x);
    return a < 0 ? a + 2 * Math.PI : a;
  };
  // a start that touches a wall, now that it has a thickness, moves off it by the shortest way
  const solids = [
    ...wide.walls.flatMap(({ pts, w }) => pts.slice(1).map((b, i) => ({ a: pts[i], b, r: w / 2 }))),
    ...wide.rest.map((o) => ({ a: p1(o), b: p2(o), r: THIN_WALL / 2 })),
    ...[...fence].map((o) => ({ a: p1(o), b: p2(o), r: HALF_W.fence })),
    ...circles.map((c) => ({ a: c, b: c, r: c.r })),
  ];
  const offWalls = (start: Point, r: number, who: string): Point => {
    let p: Point = { x: start.x, y: start.y };
    for (let k = 0; k < 20; k++) {
      let worst: { q: Point; d: number; need: number } | null = null;
      for (const s of solids) {
        const q = closestOnSeg(p, s.a, s.b);
        if (q.d < s.r + r && (!worst || s.r + r - q.d > worst.need - worst.d)) worst = { q, d: q.d, need: s.r + r };
      }
      if (!worst) {
        if (k) notes.add("changed", `${who} moved off a wall, by ${Math.ceil(dist(start, p))} points`);
        return p;
      }
      if (worst.d < 1e-6) break;
      const m = (worst.need + 0.2) / worst.d; // a little more: positions are rounded to tenths
      p = { x: worst.q.x + (p.x - worst.q.x) * m, y: worst.q.y + (p.y - worst.q.y) * m };
    }
    return { x: start.x, y: start.y }; // no room nearby: as it was, and the checks report it
  };
  const animals: AnimalStart[] = [];
  for (const s of level.sheep) {
    const t = CLASSIC_ANIMALS[s.type];
    if (!t) {
      notes.add("dropped", `animal of unknown type ${s.type}`);
      continue;
    }
    if (!catalog.sheep[s.type]?.params) notes.add("changed", `animal of type ${s.type} (no behaviour in 2010): now it plays`);
    if (s.upper) notes.add("changed", "animal on a bridge: now on the ground");
    animals.push({ kind: t.kind, ...offWalls(s, animalRadius(t.kind, catalog), "animal"), a: toward(s, 0), ...(t.v !== undefined ? { v: t.v } : {}) });
  }
  const dogs = level.dogs.map((d) => {
    if (d.upper) notes.add("changed", "dog on a bridge: now on the ground");
    return { ...offWalls(d, DOG_RADIUS, "dog"), a: toward(d, 4.712) };
  });
  const bonuses = level.bonuses.map((b) => ({ points: b.points.map((q) => ({ x: q.x, y: q.y })) }));
  if (level.bonuses.some((b) => b.upper)) notes.add("changed", "bone on a bridge: now on the ground");

  if (elements.length > MODERN_LIMITS.elements) {
    notes.add("dropped", "elements over the limit", elements.length - MODERN_LIMITS.elements);
    elements.length = MODERN_LIMITS.elements;
  }
  const music = (MODERN_MUSIC as readonly string[]).includes(level.sounds.background) ? level.sounds.background : "back1";
  const modern: ModernLevel = {
    v: MODERN_FORMAT_VERSION,
    gen: GENERATOR_VERSION,
    id: level.id,
    name: level.name,
    size: { x: Math.round(level.size.x), y: Math.round(level.size.y) },
    timeForGold: level.timeForGold.map((t) => Math.max(1, Math.min(MODERN_LIMITS.maxGold, Math.round(t)))) as [number, number, number],
    music,
    elements,
    animals,
    dogs,
    bonuses,
  };
  const count: Partial<Record<ElementKind, number>> = {};
  for (const e of elements) count[e.kind] = (count[e.kind] ?? 0) + 1;
  // the values rounded as a saved level keeps them (tenths of a point, thousandths of a radian)
  return { level: sanitizeModernLevel(modern), report: { id: level.id, name: level.name, notes: notes.list(), elements: count } };
}
