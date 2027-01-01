// The stone walls, as the 2010 ones (D98): a dark mortar with irregular light
// stones in about three rows, square ends, an ink line only around the whole.
// The walls that touch are drawn together: one outline, and one lay of stones
// for all of them, so that a corner or a crossing shows no joint.
//
// The stones are the cells of a Voronoi diagram: a centre is thrown along
// each wall, row by row, a little out of place; every cell is cut by the
// faces of its wall (where no other wall goes on), drawn in by the mortar
// and rounded.

import { modern, type Point } from "@iflok/engine";

type Wall = Pick<modern.WallModel, "path" | "w" | "look" | "bbox">;
const { dist, segSeg, chaikin } = modern.geom;

const INK = "#1f2022";
const MORTAR = "#56575b";
/** height of a row of stones, more or less */
const ROW = 6.4;
/** half the mortar between two stones */
const JOINT = 0.55;
/** a bend with a cosine under this splits the wall into two straight legs */
const BEND = 0.87;

interface Stone {
  pts: Point[];
  col: string;
}

/** a stretch of a wall without sharp bends, prolonged to its square end or to the corner it makes with the next one */
interface Leg {
  pts: Point[];
  /** half the width */
  h: number;
  L: number;
  at(s: number): { x: number; y: number; tx: number; ty: number };
}

/** does a wall end where it starts? */
const isRing = (P: Point[]): boolean => P.length > 3 && dist(P[0], P[P.length - 1]) < 0.5;

function legsOf(w: Wall): Leg[] {
  const P = w.path.filter((p, i) => i === 0 || dist(p, w.path[i - 1]) > 0.01);
  if (P.length < 2) return [];
  const h = w.w / 2;
  const dir = (a: Point, b: Point) => ({ x: (b.x - a.x) / dist(a, b), y: (b.y - a.y) / dist(a, b) });
  const ring = isRing(P);
  // how far a leg goes past the corner (a, b, c): half the width by the tangent of half the turn
  const past = (a: Point, b: Point, c: Point) => {
    const u = dir(a, b);
    const v = dir(b, c);
    const cos = u.x * v.x + u.y * v.y;
    return { cos, d: h * Math.min(1, Math.sqrt((1 - cos) / (1 + cos + 1e-9))) };
  };
  const seam = ring ? past(P[P.length - 2], P[0], P[1]).d : h;
  const out: Leg[] = [];
  let from = 0;
  let before = seam;
  for (let i = 1; i < P.length; i++) {
    let after = seam;
    if (i < P.length - 1) {
      const k = past(P[i - 1], P[i], P[i + 1]);
      if (k.cos > BEND) continue;
      after = k.d;
    }
    const pts = P.slice(from, i + 1).map((p) => ({ ...p }));
    const n = pts.length - 1;
    const a = dir(pts[1], pts[0]);
    const b = dir(pts[n - 1], pts[n]);
    pts[0] = { x: pts[0].x + a.x * before, y: pts[0].y + a.y * before };
    pts[n] = { x: pts[n].x + b.x * after, y: pts[n].y + b.y * after };
    const S = modern.geom.sampler(pts);
    out.push({ pts, h, L: S.L, at: S.at });
    from = i;
    before = after;
  }
  return out;
}

/** is a point in the stones of a leg (its ends are square)? */
function inLeg(g: Leg, p: Point): boolean {
  for (let i = 1; i < g.pts.length; i++) {
    const a = g.pts[i - 1];
    const b = g.pts[i];
    const l = dist(a, b) || 1;
    const u = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l;
    const v = ((p.y - a.y) * (b.x - a.x) - (p.x - a.x) * (b.y - a.y)) / l;
    if (u > 0 && u < l && Math.abs(v) < g.h) return true;
  }
  return false;
}

/** the part of a convex polygon where (p - o)·n <= d */
function cut(poly: Point[], ox: number, oy: number, nx: number, ny: number, d: number): Point[] {
  const out: Point[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const da = (a.x - ox) * nx + (a.y - oy) * ny - d;
    const db = (b.x - ox) * nx + (b.y - oy) * ny - d;
    if (da <= 0) out.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
      const t = da / (da - db);
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  }
  return out;
}

function layStones(walls: Wall[]): Stone[] {
  interface Site extends Point {
    leg: Leg;
    s: number;
    rh: number;
    light: number;
    hue: number;
  }
  const legs = walls.map(legsOf);
  const all = legs.flat();
  const sites: Site[] = [];
  const C = 24;
  const grid = new Map<string, Site[]>();
  const around = (p: Point): Site[] => {
    const i = Math.floor(p.x / C);
    const j = Math.floor(p.y / C);
    const out: Site[] = [];
    for (let x = i - 1; x <= i + 1; x++) for (let y = j - 1; y <= j + 1; y++) out.push(...(grid.get(`${x},${y}`) ?? []));
    return out;
  };
  walls.forEach((w, k) => {
    const rnd = modern.rng(modern.subSeed(w.look, 3));
    const rows = Math.max(1, Math.round(w.w / ROW));
    const rh = w.w / rows;
    for (const leg of legs[k]) {
      for (let r = 0; r < rows; r++) {
        for (let s = rh * (0.25 + rnd() * 0.6); s < leg.L - rh * 0.2; s += rh * (0.85 + rnd() * 0.75)) {
          const v = -leg.h + (r + 0.5 + (rnd() - 0.5) * 0.5) * rh;
          const light = 66 + rnd() * 15;
          const hue = 215 + rnd() * 25;
          const c = leg.at(s);
          const p = { x: c.x - c.ty * v, y: c.y + c.tx * v };
          if (around(p).some((q) => dist(p, q) < 0.66 * Math.min(rh, q.rh))) continue;
          const site = { ...p, leg, s, rh, light, hue };
          sites.push(site);
          const key = `${Math.floor(p.x / C)},${Math.floor(p.y / C)}`;
          if (!grid.has(key)) grid.set(key, []);
          grid.get(key)!.push(site);
        }
      }
    }
  });

  const stones: Stone[] = [];
  for (const p of sites) {
    const R = p.rh * 1.5;
    let cell: Point[] = [{ x: p.x - R, y: p.y - R }, { x: p.x + R, y: p.y - R }, { x: p.x + R, y: p.y + R }, { x: p.x - R, y: p.y + R }];
    for (const q of around(p)) {
      if (q === p) continue;
      const d = dist(p, q);
      if (d < 2.9 * R) cell = cut(cell, p.x, p.y, (q.x - p.x) / d, (q.y - p.y) / d, d / 2 - JOINT);
    }
    // the faces and the ends of its own wall, unless another wall goes on there
    const c = p.leg.at(p.s);
    const spared: [number, number, number][] = [];
    const face = (nx: number, ny: number, d: number) => {
      if (d >= 2.2 * R) return;
      const out = { x: p.x + nx * (d + 1), y: p.y + ny * (d + 1) };
      if (all.some((g) => g !== p.leg && inLeg(g, out))) spared.push([nx, ny, d]);
      else cell = cut(cell, p.x, p.y, nx, ny, d - JOINT);
    };
    const v = (p.y - c.y) * c.tx - (p.x - c.x) * c.ty;
    face(-c.ty, c.tx, p.leg.h - v);
    face(c.ty, -c.tx, p.leg.h + v);
    face(c.tx, c.ty, p.leg.L - p.s);
    face(-c.tx, -c.ty, p.s);
    // across the corner of the other wall it would come out on the meadow: cut there too
    if (spared.length && cell.some((q) => !all.some((g) => inLeg(g, q)))) for (const [nx, ny, d] of spared) cell = cut(cell, p.x, p.y, nx, ny, d - JOINT);
    if (cell.length < 3 || modern.geom.polyArea(cell) < 5) continue;
    stones.push({ pts: chaikin(cell, 2, true), col: `hsl(${p.hue.toFixed(0)} 4% ${p.light.toFixed(0)}%)` });
  }
  return stones;
}

// the same walls are drawn again at every change of the level: their stones are kept
const laid = new Map<string, Stone[]>();
function stonesOf(walls: Wall[]): Stone[] {
  const key = walls.map((w) => `${w.look}:${w.w}:${w.path.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(" ")}`).join("|");
  let s = laid.get(key);
  if (!s) {
    s = layStones(walls);
    if (laid.size > 300) laid.clear();
    laid.set(key, s);
  }
  return s;
}

/** one stroke along all the walls, as wide as each plus `more`: where they cross nothing is painted twice */
function strokeWalls(c: CanvasRenderingContext2D, walls: Wall[], more: number, col: string, dx = 0, dy = 0): void {
  c.lineCap = "square";
  c.lineJoin = "miter";
  c.miterLimit = 2.5;
  c.strokeStyle = col;
  for (const w of new Set(walls.map((q) => q.w))) {
    c.beginPath();
    for (const q of walls) {
      if (q.w !== w) continue;
      q.path.forEach((p, i) => (i ? c.lineTo(p.x + dx, p.y + dy) : c.moveTo(p.x + dx, p.y + dy)));
      if (isRing(q.path)) c.closePath();
    }
    c.lineWidth = w + more;
    c.stroke();
  }
  c.lineCap = "round";
  c.lineJoin = "round";
  c.miterLimit = 10;
}

/** the shadow of walls that touch */
export const wallShadow = (c: CanvasRenderingContext2D, walls: Wall[], col: string, dx: number, dy: number): void => strokeWalls(c, walls, 0, col, dx, dy);

/** walls that touch, as one */
export function drawWalls(c: CanvasRenderingContext2D, walls: Wall[]): void {
  strokeWalls(c, walls, 1.8, INK);
  strokeWalls(c, walls, 0, MORTAR);
  c.lineWidth = 0.5;
  c.strokeStyle = INK;
  for (const s of stonesOf(walls)) {
    c.beginPath();
    s.pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
    c.closePath();
    c.fillStyle = s.col;
    c.fill();
    c.stroke();
  }
}

/** do two walls touch? */
export function wallsTouch(a: Wall, b: Wall): boolean {
  const r = (a.w + b.w) / 2;
  for (let i = 1; i < a.path.length; i++) {
    for (let j = 1; j < b.path.length; j++) if (segSeg(a.path[i - 1], a.path[i], b.path[j - 1], b.path[j]).d < r) return true;
  }
  return false;
}
