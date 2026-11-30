// Geometry of the editor: references to the elements of a level, hit tests,
// the points that move together, and the compound elements (bridges, fences).

import type { Catalog, Kind, Level, Point, Segment } from "@iflok/engine";
import { crownRadius } from "../scenery.ts";

/** an element of the level; for a bone, `p` is one of its five points */
export interface Ref {
  kind: Kind;
  i: number;
  p?: number;
}

export const sameRef = (a: Ref, b: Ref): boolean => a.kind === b.kind && a.i === b.i && a.p === b.p;
export const refKey = (r: Ref): string => `${r.kind}:${r.i}:${r.p ?? ""}`;

export const POINT_KINDS = ["sheep", "dogs", "statics", "decorations"] as const;
export const CIRCLE_KINDS = ["circularObstacles", "foods", "muds", "objectives"] as const;
export const SEGMENT_KINDS = ["linearObstacles", "sliders", "gates"] as const;
type PointKind = (typeof POINT_KINDS)[number];
type CircleKind = (typeof CIRCLE_KINDS)[number];
type SegmentKind = (typeof SEGMENT_KINDS)[number];

export const isPointKind = (k: Kind): k is PointKind => (POINT_KINDS as readonly Kind[]).includes(k);
export const isCircleKind = (k: Kind): k is CircleKind => (CIRCLE_KINDS as readonly Kind[]).includes(k);
export const isSegmentKind = (k: Kind): k is SegmentKind => (SEGMENT_KINDS as readonly Kind[]).includes(k);

/** a movable point: the centre of an element, an end of a segment, a point of a bone */
export interface Vertex {
  kind: Kind;
  i: number;
  end: "c" | 1 | 2 | "b";
  p?: number;
}

export function getVertex(l: Level, v: Vertex): Point {
  if (v.end === "b") return l.bonuses[v.i].points[v.p!];
  if (v.end === 1 || v.end === 2) {
    const s = l[v.kind as SegmentKind][v.i] as Segment;
    return v.end === 1 ? { x: s.x1, y: s.y1 } : { x: s.x2, y: s.y2 };
  }
  return l[v.kind as PointKind | CircleKind][v.i];
}

export function setVertex(l: Level, v: Vertex, p: Point): void {
  if (v.end === "b") {
    const q = l.bonuses[v.i].points[v.p!];
    q.x = p.x;
    q.y = p.y;
  } else if (v.end === 1 || v.end === 2) {
    const s = l[v.kind as SegmentKind][v.i] as Segment;
    if (v.end === 1) {
      s.x1 = p.x;
      s.y1 = p.y;
    } else {
      s.x2 = p.x;
      s.y2 = p.y;
    }
  } else {
    const o = l[v.kind as PointKind | CircleKind][v.i];
    o.x = p.x;
    o.y = p.y;
  }
}

/** the points that move with an element */
export function verticesOf(l: Level, r: Ref): Vertex[] {
  if (r.kind === "bonuses") {
    if (r.p !== undefined) return [{ kind: r.kind, i: r.i, end: "b", p: r.p }];
    return l.bonuses[r.i].points.map((_, p) => ({ kind: r.kind, i: r.i, end: "b" as const, p }));
  }
  if (isSegmentKind(r.kind)) return [{ kind: r.kind, i: r.i, end: 1 }, { kind: r.kind, i: r.i, end: 2 }];
  return [{ kind: r.kind, i: r.i, end: "c" }];
}

const vkey = (v: Vertex) => `${v.kind}:${v.i}:${v.end}:${v.p ?? ""}`;

/**
 * the given points plus the ends of other segments lying on them: walls,
 * fences and bridges drawn as connected lines stay connected
 */
export function withWelded(l: Level, vs: Vertex[]): Vertex[] {
  const out = new Map(vs.map((v) => [vkey(v), v]));
  for (const v of vs) {
    if (v.end !== 1 && v.end !== 2) continue;
    const p = getVertex(l, v);
    const group = v.kind === "sliders" ? (["sliders"] as const) : (["linearObstacles", "gates"] as const);
    for (const kind of group) {
      l[kind].forEach((s, i) => {
        for (const end of [1, 2] as const) {
          const q = end === 1 ? { x: s.x1, y: s.y1 } : { x: s.x2, y: s.y2 };
          if (Math.abs(q.x - p.x) < 0.5 && Math.abs(q.y - p.y) < 0.5) {
            const w: Vertex = { kind, i, end };
            out.set(vkey(w), w);
          }
        }
      });
    }
  }
  return [...out.values()];
}

/** the ends of every segment, for snapping */
export function segmentEnds(l: Level, skip: Set<string> = new Set()): Point[] {
  const out: Point[] = [];
  for (const kind of SEGMENT_KINDS) {
    l[kind].forEach((s, i) => {
      if (!skip.has(vkey({ kind, i, end: 1 }))) out.push({ x: s.x1, y: s.y1 });
      if (!skip.has(vkey({ kind, i, end: 2 }))) out.push({ x: s.x2, y: s.y2 });
    });
  }
  return out;
}
export const vertexKeys = (vs: Vertex[]): Set<string> => new Set(vs.map(vkey));

export function distToSegment(p: Point, s: Segment): number {
  const dx = s.x2 - s.x1;
  const dy = s.y2 - s.y1;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((p.x - s.x1) * dx + (p.y - s.y1) * dy) / len2)) : 0;
  return Math.hypot(p.x - (s.x1 + t * dx), p.y - (s.y1 + t * dy));
}

/** radius of an animal, for drawing and picking */
export function animalRadius(l: Level, catalog: Catalog, kind: "sheep" | "dogs", i: number): number {
  return kind === "sheep" ? (catalog.sheep[l.sheep[i].type]?.r ?? 10) : (catalog.dogs[l.dogs[i].type]?.r ?? 10);
}

/**
 * the element under a point: small things first, large areas last;
 * `onDecoration` tells whether the drawing of a decoration covers the point
 */
export function hitTest(l: Level, catalog: Catalog, p: Point, tol: number, onDecoration?: (i: number) => boolean): Ref | null {
  const d = (q: Point) => Math.hypot(q.x - p.x, q.y - p.y);
  for (let i = l.bonuses.length - 1; i >= 0; i--) {
    const pts = l.bonuses[i].points;
    for (let k = pts.length - 1; k >= 0; k--) if (d(pts[k]) <= 12 + tol) return { kind: "bonuses", i, p: k };
  }
  for (let i = l.dogs.length - 1; i >= 0; i--) if (d(l.dogs[i]) <= animalRadius(l, catalog, "dogs", i) + tol) return { kind: "dogs", i };
  for (let i = l.sheep.length - 1; i >= 0; i--) if (d(l.sheep[i]) <= animalRadius(l, catalog, "sheep", i) + tol) return { kind: "sheep", i };
  for (let i = l.foods.length - 1; i >= 0; i--) if (d(l.foods[i]) <= l.foods[i].r + tol) return { kind: "foods", i };
  for (let i = l.circularObstacles.length - 1; i >= 0; i--) {
    const o = l.circularObstacles[i];
    if (d(o) <= (o.look === "tree" ? crownRadius(o.r) * 0.8 : o.r) + tol) return { kind: "circularObstacles", i };
  }
  for (let i = l.gates.length - 1; i >= 0; i--) if (distToSegment(p, l.gates[i]) <= 4 + tol) return { kind: "gates", i };
  for (let i = l.linearObstacles.length - 1; i >= 0; i--) if (distToSegment(p, l.linearObstacles[i]) <= 5 + tol) return { kind: "linearObstacles", i };
  for (let i = l.sliders.length - 1; i >= 0; i--) if (distToSegment(p, l.sliders[i]) <= 8 + tol) return { kind: "sliders", i };
  for (let i = l.statics.length - 1; i >= 0; i--) if (d(l.statics[i]) <= 40 + tol) return { kind: "statics", i };
  for (let i = l.objectives.length - 1; i >= 0; i--) if (Math.abs(d(l.objectives[i]) - l.objectives[i].r) <= 5 + tol) return { kind: "objectives", i };
  const decorations = l.decorations ?? [];
  // the ones over the animals first, then the latest placed
  for (const layer of ["above", "below"]) {
    for (let i = decorations.length - 1; i >= 0; i--) {
      if (catalog.decorations?.[decorations[i].type]?.layer !== layer) continue;
      if (onDecoration ? onDecoration(i) : d(decorations[i]) <= 20 + tol) return { kind: "decorations", i };
    }
  }
  for (let i = l.muds.length - 1; i >= 0; i--) if (d(l.muds[i]) <= l.muds[i].r) return { kind: "muds", i };
  for (let i = l.objectives.length - 1; i >= 0; i--) if (d(l.objectives[i]) <= l.objectives[i].r) return { kind: "objectives", i };
  return null;
}

/** the elements whose centre (or both ends) lie in a rectangle */
export function inRect(l: Level, a: Point, b: Point): Ref[] {
  const x1 = Math.min(a.x, b.x);
  const x2 = Math.max(a.x, b.x);
  const y1 = Math.min(a.y, b.y);
  const y2 = Math.max(a.y, b.y);
  const inside = (p: Point) => p.x >= x1 && p.x <= x2 && p.y >= y1 && p.y <= y2;
  const out: Ref[] = [];
  for (const kind of [...POINT_KINDS, ...CIRCLE_KINDS]) l[kind].forEach((o, i) => inside(o) && out.push({ kind, i }));
  for (const kind of SEGMENT_KINDS) {
    l[kind].forEach((s, i) => inside({ x: s.x1, y: s.y1 }) && inside({ x: s.x2, y: s.y2 }) && out.push({ kind, i }));
  }
  l.bonuses.forEach((b, i) => b.points.forEach((p, k) => inside(p) && out.push({ kind: "bonuses", i, p: k })));
  return out;
}

/** a bridge from a to b: a gate at each end, an upper rail on each side */
export function makeBridge(a: Point, b: Point, width: number): { gates: Segment[]; rails: Segment[] } {
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const nx = (-(b.y - a.y) / len) * (width / 2);
  const ny = ((b.x - a.x) / len) * (width / 2);
  const r = (v: number) => Math.round(v);
  const A1 = { x: r(a.x + nx), y: r(a.y + ny) };
  const A2 = { x: r(a.x - nx), y: r(a.y - ny) };
  const B1 = { x: r(b.x + nx), y: r(b.y + ny) };
  const B2 = { x: r(b.x - nx), y: r(b.y - ny) };
  const seg = (p: Point, q: Point): Segment => ({ x1: p.x, y1: p.y, x2: q.x, y2: q.y });
  return { gates: [seg(A1, A2), seg(B1, B2)], rails: [seg(A1, B1), seg(A2, B2)] };
}

/** a fence around a pen, open towards `towards` (radians, 0 = east, y down) */
export function makeFence(c: Point & { r: number }, towards: number, gap = (80 * Math.PI) / 180): Segment[] {
  const R = c.r + 6;
  const arc = 2 * Math.PI - gap;
  const n = Math.max(6, Math.round((arc * R) / 32));
  const pts: Point[] = [];
  for (let k = 0; k <= n; k++) {
    const a = towards + gap / 2 + (arc * k) / n;
    pts.push({ x: Math.round(c.x + Math.cos(a) * R), y: Math.round(c.y + Math.sin(a) * R) });
  }
  return pts.slice(1).map((q, k) => ({ x1: pts[k].x, y1: pts[k].y, x2: q.x, y2: q.y }));
}
