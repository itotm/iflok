// What the editor does to a modern level: picking what is under a finger,
// the handles of the selection (size, turn, the pen's entrance) and the
// changes they make. A level is never changed in place: every change makes a
// new level object with new arrays, sharing what did not change, so that the
// undo history is a plain list of levels.

import { modern, type Catalog, type Point } from "@iflok/engine";

type Level = modern.ModernLevel;
type Element = modern.Element;
type Scene = modern.Scene;
const { dist, clamp, closestOnSeg, pointInPoly, bboxPts, rotPt } = modern.geom;
const TAU = Math.PI * 2;

/** what is selected: an element by id, an animal or a dog by index, one of the five points of a bone */
export type Sel = { t: "el"; id: number } | { t: "animal"; i: number } | { t: "dog"; i: number } | { t: "bone"; i: number; p: number };

export const elIndex = (level: Level, id: number): number => level.elements.findIndex((e) => e.id === id);
export const nextId = (level: Level): number => level.elements.reduce((m, e) => Math.max(m, e.id), 0) + 1;

/** does the selection still exist in this level? */
export function exists(level: Level, s: Sel | null): s is Sel {
  if (!s) return false;
  if (s.t === "el") return elIndex(level, s.id) >= 0;
  if (s.t === "bone") return s.p < (level.bonuses[s.i]?.points.length ?? 0);
  return s.t === "animal" ? s.i < level.animals.length : s.i < level.dogs.length;
}

// ---------------------------------------------------------------- picking

/** how close a point is to an element: a priority (lower wins), or null when it misses */
function hitModel(e: modern.ElementModel, w: Point): number | null {
  const b = e.model.bbox;
  if (w.x < b.x0 - 8 || w.x > b.x1 + 8 || w.y < b.y0 - 8 || w.y > b.y1 + 8) return null;
  const nearLine = (pts: Point[], tol: number) => {
    for (let i = 1; i < pts.length; i++) if (closestOnSeg(w, pts[i - 1], pts[i]).d <= tol) return true;
    return false;
  };
  switch (e.kind) {
    case "rock": return dist(w, e.model) <= e.model.r + 2 ? 2 : null;
    case "rocks": return e.model.rocks.some((r) => dist(w, r) <= r.r + 2) ? 2 : null;
    case "hay": return dist(w, e.model) <= e.model.r + 2 ? 2 : null;
    case "wall": return nearLine(e.model.path, e.model.w / 2 + 3) ? 3 : null;
    case "fence": return nearLine(e.model.path, 6) ? 3 : null;
    case "hedge": return nearLine(e.model.path, 12) ? 3 : null;
    case "pen": {
      const g = e.model.goal;
      const d = dist(w, g);
      return Math.abs(d - (g.r ?? 0)) <= 8 ? 3 : d < (g.r ?? 0) ? 6 : null;
    }
    case "tree": return dist(w, e.model) <= e.model.R ? 4 : null;
    case "wood": return e.model.trees.some((t) => dist(w, t) <= t.R) ? 4 : null;
    case "flowers": return e.model.items.some((it) => dist(w, it) <= 9) ? 5 : null;
    case "stream": return nearLine(e.model.path, e.model.w / 2) ? 6 : null;
    case "pond":
    case "mud": return e.model.blobs.some((bl) => dist(w, bl) <= modern.blobRadius(bl, Math.atan2(w.y - bl.y, w.x - bl.x))) ? 6 : null;
    case "mill":
    case "well": return dist(w, e.model) <= e.model.r + 2 ? 2 : null;
    case "scarecrow": return pointInPoly(w, e.model.hull) || nearLine([e.model.post, e.model.post.top], 6) ? 2 : null;
    case "sign": return pointInPoly(w, e.model.board) || e.model.posts.some((q) => dist(w, q) <= 6) ? 2 : null;
    case "barn": return pointInPoly(w, e.model.roofO) || pointInPoly(w, e.model.walls) ? 3 : null;
    case "cart": return pointInPoly(w, e.model.box) || e.model.shafts.some((s) => nearLine(s, 4)) ? 2 : null;
    case "trough": return pointInPoly(w, e.model.outer) ? 2 : null;
    case "log": return closestOnSeg(w, e.model.axis[0], e.model.axis[1]).d <= e.model.R + 2 ? 2 : null;
    case "bridge": return pointInPoly(w, e.model.outline) || e.model.rails.some((r) => nearLine(r, 5)) ? 3 : null;
    case "hives": return e.model.hives.some((h) => dist(w, h) <= h.s * 1.5 + 1) ? 2 : null;
    case "pumpkins": return e.model.pumpkins.some((q) => dist(w, q) <= q.r * 2 + 2) ? 5 : null;
    case "washing": return nearLine(e.model.line, 7) || e.model.posts.some((q) => dist(w, q) <= 6) || e.model.items.some((it) => pointInPoly(w, it.pts)) ? 3 : null;
  }
  return null;
}

/** the radius an animal is picked by (a little more than its body) */
export const animalPickR = (a: modern.AnimalStart, catalog: Catalog): number => Math.max(9, modern.animalRadius(a.kind, catalog) + 3);

/** the radius a point of a bone is picked by, at least a fingertip on the screen */
const bonePickR = (z: number): number => Math.max(12, 16 / z);

/** what is under a point: animals and the dog first, then the points of the bones, then the elements from the top one down by priority */
export function pick(level: Level, scene: Scene, catalog: Catalog, w: Point, z = 1): Sel | null {
  let best: { s: Sel; pr: number } | null = null;
  for (let i = level.dogs.length - 1; i >= 0; i--) if (dist(w, level.dogs[i]) <= 15) return { t: "dog", i };
  for (let i = level.animals.length - 1; i >= 0; i--) {
    const a = level.animals[i];
    if (dist(w, a) <= animalPickR(a, catalog)) return { t: "animal", i };
  }
  let bone: Sel | null = null;
  let bd = bonePickR(z);
  level.bonuses.forEach((b, i) => b.points.forEach((q, p) => {
    const d = dist(w, q);
    if (d <= bd) {
      bd = d;
      bone = { t: "bone", i, p };
    }
  }));
  if (bone) return bone;
  for (let i = scene.models.length - 1; i >= 0; i--) {
    const pr = hitModel(scene.models[i], w);
    if (pr !== null && (!best || pr < best.pr)) best = { s: { t: "el", id: scene.models[i].id }, pr };
  }
  return best?.s ?? null;
}

// ---------------------------------------------------------------- boxes and handles

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export function boxOf(level: Level, scene: Scene, catalog: Catalog, s: Sel): Box {
  if (s.t === "el") {
    const i = elIndex(level, s.id);
    return scene.models[i]?.model.bbox ?? { x0: 0, y0: 0, x1: 0, y1: 0 };
  }
  if (s.t === "bone") {
    const q = level.bonuses[s.i].points[s.p];
    return { x0: q.x - 12, y0: q.y - 12, x1: q.x + 12, y1: q.y + 12 };
  }
  const a = s.t === "animal" ? level.animals[s.i] : level.dogs[s.i];
  const r = s.t === "animal" ? Math.max(12, modern.animalRadius(level.animals[s.i].kind, catalog) + 4) : 14;
  return { x0: a.x - r, y0: a.y - r, x1: a.x + r, y1: a.y + r };
}

type P = { x?: number; y?: number; r?: number; pts?: Point[]; rot?: number; one?: boolean; a?: number; o?: number };
const paramsOf = (e: Element): P => e.p as P;
const hasPts = (p: P): boolean => !!p.pts && p.pts.length > 0;

export type SizeHandle = (Point & { type: "radius"; cx: number; cy: number }) | (Point & { type: "scale"; cx: number; cy: number });

/** the size handle: on the radius for a round element, at the corner of the stroke's box for the others; none for animals and bones */
export function sizeHandle(level: Level, s: Sel): SizeHandle | null {
  if (s.t !== "el") return null;
  const e = level.elements[elIndex(level, s.id)];
  if (!e) return null;
  const p = paramsOf(e);
  if (p.one && hasPts(p)) return { type: "radius", x: p.pts![0].x + (p.r ?? 8), y: p.pts![0].y, cx: p.pts![0].x, cy: p.pts![0].y };
  if (!hasPts(p) && p.r !== undefined) return { type: "radius", x: (p.x ?? 0) + p.r, y: p.y ?? 0, cx: p.x ?? 0, cy: p.y ?? 0 };
  if (!hasPts(p)) return null;
  const b = bboxPts(p.pts!);
  const cx = (b.x0 + b.x1) / 2;
  const cy = (b.y0 + b.y1) / 2;
  const q = rotPt({ x: Math.max(b.x1, b.x0 + 12), y: Math.max(b.y1, b.y0 + 12) }, { x: cx, y: cy }, p.rot ?? 0);
  return { type: "scale", x: q.x, y: q.y, cx, cy };
}

/** the angle a turn changes: the heading of an animal, the entrance of a pen, the turn of the rest */
export function rotValue(level: Level, s: Sel): number {
  if (s.t === "bone") return 0;
  if (s.t === "animal") return level.animals[s.i].a;
  if (s.t === "dog") return level.dogs[s.i].a;
  const e = level.elements[elIndex(level, s.id)];
  return e.kind === "pen" ? e.p.a : (paramsOf(e).rot ?? 0);
}
const ownAngle = (level: Level, s: Sel): boolean => s.t !== "el" || level.elements[elIndex(level, s.id)]?.kind === "pen";

export function rotCentreOf(level: Level, s: Sel): Point {
  if (s.t === "bone") return level.bonuses[s.i].points[s.p];
  if (s.t === "animal") return { x: level.animals[s.i].x, y: level.animals[s.i].y };
  if (s.t === "dog") return { x: level.dogs[s.i].x, y: level.dogs[s.i].y };
  return modern.rotCentre(paramsOf(level.elements[elIndex(level, s.id)]));
}

export interface RotHandle extends Point {
  /** the start of its stalk, on the selection box */
  sx: number;
  sy: number;
  c: Point;
  v: number;
  phi: number;
}

/**
 * the turning handle: on a short stalk just outside the selection box, in the
 * direction the element faces (heading, entrance, "up" for the rest), so it
 * turns with it; on the other side when that is off the canvas. A bone has none
 */
export function rotHandle(level: Level, box: Box, s: Sel, z: number, inView: (p: Point) => boolean): RotHandle | null {
  if (s.t === "bone") return null;
  const v = rotValue(level, s);
  const phi0 = ownAngle(level, s) ? v : v - Math.PI / 2;
  const c = rotCentreOf(level, s);
  const at = (phi: number): RotHandle => {
    const ux = Math.cos(phi);
    const uy = Math.sin(phi);
    const x0 = box.x0 - 4;
    const y0 = box.y0 - 4;
    const x1 = box.x1 + 4;
    const y1 = box.y1 + 4;
    let t = Infinity;
    if (ux > 1e-6) t = Math.min(t, (x1 - c.x) / ux);
    else if (ux < -1e-6) t = Math.min(t, (x0 - c.x) / ux);
    if (uy > 1e-6) t = Math.min(t, (y1 - c.y) / uy);
    else if (uy < -1e-6) t = Math.min(t, (y0 - c.y) / uy);
    t = Math.max(0, t);
    const D = t + 30 / z;
    return { x: c.x + ux * D, y: c.y + uy * D, sx: c.x + ux * t, sy: c.y + uy * t, c, v, phi };
  };
  const h = at(phi0);
  if (!inView(h)) {
    const o = at(phi0 + Math.PI);
    if (inView(o)) return o;
  }
  return h;
}

/** the pen's entrance handle: on the gate post that closes the ring, a little outside it */
export function gateHandle(level: Level, scene: Scene, s: Sel, z: number): Point | null {
  if (s.t !== "el") return null;
  const i = elIndex(level, s.id);
  const m = scene.models[i];
  if (!m || m.kind !== "pen" || !m.model.ring.length) return null;
  const e = level.elements[i] as modern.ElementOf<"pen">;
  const q = m.model.ring[m.model.ring.length - 1];
  const d = dist(q, e.p) || 1;
  const k = 1 + 9 / z / d;
  return { x: e.p.x + (q.x - e.p.x) * k, y: e.p.y + (q.y - e.p.y) * k };
}

// ---------------------------------------------------------------- changes

const r10 = (v: number) => Math.round(v * 10) / 10;

function setElement(level: Level, e: Element): Level {
  return { ...level, elements: level.elements.map((x) => (x.id === e.id ? e : x)) };
}

/** a copy of an element's parameters cleaned for its kind */
const clean = (e: Element, p: Record<string, unknown>): Element => ({ ...e, p: modern.cleanParams(e.kind, p) }) as Element;

export function translate(level: Level, s: Sel, dx: number, dy: number): Level {
  if (s.t === "bone") {
    // one point at a time, never out of the level
    const move = (q: Point): Point => ({ x: r10(clamp(q.x + dx, 0, level.size.x)), y: r10(clamp(q.y + dy, 0, level.size.y)) });
    return { ...level, bonuses: level.bonuses.map((b, i) => (i === s.i ? { ...b, points: b.points.map((q, p) => (p === s.p ? move(q) : q)) } : b)) };
  }
  if (s.t === "animal") return { ...level, animals: level.animals.map((a, i) => (i === s.i ? { ...a, x: r10(a.x + dx), y: r10(a.y + dy) } : a)) };
  if (s.t === "dog") return { ...level, dogs: level.dogs.map((a, i) => (i === s.i ? { ...a, x: r10(a.x + dx), y: r10(a.y + dy) } : a)) };
  const e = level.elements[elIndex(level, s.id)];
  const p = { ...(e.p as Record<string, unknown>) } as P & Record<string, unknown>;
  if (hasPts(p)) p.pts = p.pts!.map((q) => ({ x: r10(q.x + dx), y: r10(q.y + dy) }));
  if (p.x !== undefined) p.x = r10(p.x + dx);
  if (p.y !== undefined) p.y = r10(p.y + dy);
  return setElement(level, clean(e, p));
}

export function rotate(level: Level, s: Sel, v: number): Level {
  if (s.t === "bone") return level;
  v = modern.normAngle(v);
  if (s.t === "animal") return { ...level, animals: level.animals.map((a, i) => (i === s.i ? { ...a, a: v } : a)) };
  if (s.t === "dog") return { ...level, dogs: level.dogs.map((a, i) => (i === s.i ? { ...a, a: v } : a)) };
  const e = level.elements[elIndex(level, s.id)];
  const p = { ...(e.p as Record<string, unknown>) };
  if (e.kind === "pen") p.a = v;
  else p.rot = v;
  return setElement(level, clean(e, p));
}

/** limits of the radius per kind, for the size handle */
const RADIUS: Partial<Record<modern.ElementKind, [number, number]>> = {
  tree: [8, 80], rock: [3, 80], hay: [4, 48], pond: [10, 400], mud: [10, 400], pen: [20, 300], mill: [16, 80], barn: [20, 100],
  well: [8, 40], trough: [10, 44], cart: [12, 44], scarecrow: [14, 48], sign: [10, 40], flowers: [1, 20], hives: [5, 16], pumpkins: [4, 16],
};

export function resize(level: Level, s: Sel, h: SizeHandle, w: Point): Level {
  if (s.t !== "el") return level;
  const e = level.elements[elIndex(level, s.id)];
  const p = { ...(e.p as Record<string, unknown>) } as P & Record<string, unknown>;
  if (h.type === "radius") {
    const [a, b] = RADIUS[e.kind] ?? [4, 300];
    p.r = Math.round(clamp(dist(w, { x: h.cx, y: h.cy }), a, b));
  } else {
    const f = clamp(Math.hypot(w.x - h.cx, w.y - h.cy) / (Math.hypot(h.x - h.cx, h.y - h.cy) || 1), 0.15, 6);
    p.pts = p.pts!.map((q) => ({ x: r10(h.cx + (q.x - h.cx) * f), y: r10(h.cy + (q.y - h.cy) * f) }));
  }
  return setElement(level, clean(e, p));
}

/** dragging the entrance handle round the ring opens or narrows the entrance, never under the passable width */
export function resizeGate(level: Level, s: Sel, w: Point, passW: number): Level {
  if (s.t !== "el") return level;
  const e = level.elements[elIndex(level, s.id)] as modern.ElementOf<"pen">;
  const p = e.p;
  const an = Math.atan2(w.y - p.y, w.x - p.x);
  const half = Math.min(1.2, Math.abs(Math.atan2(Math.sin(an - p.a), Math.cos(an - p.a))));
  const o = Math.round(clamp(2 * p.r * Math.sin(half) - 2 * modern.PEN_POST, passW, modern.penGateMax(p.r)));
  return setElement(level, clean(e, { ...p, o }));
}

/** a bone goes with all its five points: with fewer the level could not be played */
export function remove(level: Level, s: Sel): Level {
  if (s.t === "bone") return { ...level, bonuses: level.bonuses.filter((_, i) => i !== s.i) };
  if (s.t === "animal") return { ...level, animals: level.animals.filter((_, i) => i !== s.i) };
  if (s.t === "dog") return { ...level, dogs: level.dogs.filter((_, i) => i !== s.i) };
  return { ...level, elements: level.elements.filter((e) => e.id !== s.id) };
}

/** a copy moved by (30, 30); returns the new level and the copy's selection */
export function duplicate(level: Level, s: Sel): { level: Level; sel: Sel } {
  if (s.t === "bone") {
    const points = level.bonuses[s.i].points.map((q) => ({ x: Math.min(q.x + 30, level.size.x), y: Math.min(q.y + 30, level.size.y) }));
    return { level: { ...level, bonuses: [...level.bonuses, { points }] }, sel: { t: "bone", i: level.bonuses.length, p: s.p } };
  }
  if (s.t === "animal") {
    const a = level.animals[s.i];
    return { level: { ...level, animals: [...level.animals, { ...a, x: a.x + 30, y: a.y + 30 }] }, sel: { t: "animal", i: level.animals.length } };
  }
  if (s.t === "dog") {
    const a = level.dogs[s.i];
    return { level: { ...level, dogs: [...level.dogs, { ...a, x: a.x + 30, y: a.y + 30 }] }, sel: { t: "dog", i: level.dogs.length } };
  }
  const id = nextId(level);
  const copy = { ...level.elements[elIndex(level, s.id)], id };
  const moved = translate({ ...level, elements: [...level.elements, copy] }, { t: "el", id }, 30, 30);
  return { level: moved, sel: { t: "el", id } };
}

export function updateElement(level: Level, id: number, f: (e: Element) => Element): Level {
  const i = elIndex(level, id);
  if (i < 0) return level;
  return setElement(level, f(level.elements[i]));
}

/** angle difference folded into (-π, π] */
export const angleDiff = (a: number, b: number): number => Math.atan2(Math.sin(a - b), Math.cos(a - b));
export { TAU };
