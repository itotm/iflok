// Conversion 1:1 of a classic level (the 40 levels of 2010, or a level of
// the F4 editor) into a modern level (D36 a): the same geometry, made of
// modern elements marked `exact`, so that the footprint keeps the 2010
// points (no simplification, rails without thickness, rocks and ponds as
// their circles), and the player can then change the kind of each element
// with a tap. Walls and fences are as thick as they are drawn (D70), so the
// animals do not walk over the stones; the gaps of 2010 get about 10 points
// narrower, and an animal that would start inside a wall is moved off it.
//
// - chains of lower segments become stone walls (one element per chain, its
//   exact points); upper segments that join two gates become, with the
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
import { closestOnSeg, dist } from "./geom.ts";
import { DOG_RADIUS, HALF_W } from "./rules.ts";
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
  // walls and fences are chained apart, so each keeps its kind
  for (const [kind, list] of [["wall", segs.filter((o) => !fence.has(o))], ["fence", segs.filter((o) => fence.has(o))]] as const) {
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
    ...segs.map((o) => ({ a: p1(o), b: p2(o), r: fence.has(o) ? HALF_W.fence : HALF_W.wall })),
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
