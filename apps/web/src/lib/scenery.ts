// The scenery of a level of format 2: either the images of the 2010 level it
// was copied from, or, without images, drawn from its elements in the flat
// style of the 2010 levels: dark green field, stone walls, wooden fences,
// white rocks, ponds and streams, hay, trees, bridges. Over both, the
// decorations. Two layers, as the classic images: "below" goes under the
// animals, "above" over them (tree crowns, bridge decks), like the "top"
// image of 2010. Everything is in level points.

import type { Catalog, Decoration, Level, Point, Segment } from "@iflok/engine";

/** gives the loaded picture of a name, or null (renderer.ts, Images) */
export interface ImageSource {
  get(name: string): HTMLImageElement | null;
  /** pixels per level point of the pictures */
  readonly scale: number;
}

export const GROUND = "rgb(46,109,54)";

const WALL = { edge: "#3a3a37", fill: "#a9a8a1", stones: "#d2d1ca" };
const FENCE = { edge: "#2e1c0e", fill: "#7a4e2a", post: "#a0703f" };
const ROCK = { edge: "#2b2b2b", fill: "#e4e2dd", shade: "#b5b3ad" };
const WATER = { edge: "#0d3a63", fill: "#1f7fd0", flow: "rgba(190,230,255,0.55)" };
const MUD = { edge: "#3f2814", fill: "#76532f", spot: "#8a6640" };
const HAY = { edge: "#6a4b1c", fill: "#e0bf73", ring: "#b38b3a" };
const TREE = { edge: "#0f451c", dark: "#1f7a32", light: "#46b54b" };
const WOOD = { edge: "#3e2712", deck: "#9a6a3a", plank: "#74491f", rail: "#5a3a1c" };
const SHADOW = "rgba(0,0,0,0.3)";

/** a stream drags what is within its effect distance, 24.5 points for every kind of stream */
export const STREAM_WIDTH = 49;

/** the crown of a tree is larger than its trunk, the obstacle */
export const crownRadius = (r: number): number => r + 14;

interface Bridge {
  hull: Point[];
  /** direction of the deck (along the rails) */
  axis: number;
  rails: Segment[];
}

/**
 * bridges: gates and upper walls joined at their ends (within a few points)
 * make one bridge; its deck is the convex hull of their ends
 */
export function findBridges(level: Level): { bridges: Bridge[]; rails: Set<number> } {
  type Seg = Segment & { rail: number };
  const segs: Seg[] = [
    ...level.gates.map((g) => ({ ...g, rail: -1 })),
    ...level.linearObstacles.map((o, i) => ({ ...o, rail: i })).filter((o) => level.linearObstacles[o.rail].upper),
  ];
  const parent = segs.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const ends = (s: Seg) => [{ x: s.x1, y: s.y1 }, { x: s.x2, y: s.y2 }];
  for (let i = 0; i < segs.length; i++) {
    for (let j = i + 1; j < segs.length; j++) {
      if (ends(segs[i]).some((a) => ends(segs[j]).some((b) => Math.hypot(a.x - b.x, a.y - b.y) < 6))) parent[find(i)] = find(j);
    }
  }
  const groups = new Map<number, Seg[]>();
  segs.forEach((s, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), s]));
  const bridges: Bridge[] = [];
  const rails = new Set<number>();
  for (const g of groups.values()) {
    const railSegs = g.filter((s) => s.rail >= 0);
    if (g.length < 3 || railSegs.length === 0 || railSegs.length === g.length) continue;
    const longest = railSegs.reduce((a, b) => (Math.hypot(a.x2 - a.x1, a.y2 - a.y1) >= Math.hypot(b.x2 - b.x1, b.y2 - b.y1) ? a : b));
    bridges.push({ hull: convexHull(g.flatMap(ends)), axis: Math.atan2(longest.y2 - longest.y1, longest.x2 - longest.x1), rails: railSegs });
    for (const r of railSegs) rails.add(r.rail);
  }
  return { bridges, rails };
}

function convexHull(points: Point[]): Point[] {
  const p = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (p.length < 3) return p;
  const cross = (o: Point, a: Point, b: Point) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: Point[] = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper: Point[] = [];
  for (const q of [...p].reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

function circle(c: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  c.beginPath();
  c.arc(x, y, Math.max(0.5, r), 0, 2 * Math.PI);
}

function line(c: CanvasRenderingContext2D, s: Segment, dx = 0, dy = 0): void {
  c.beginPath();
  c.moveTo(s.x1 + dx, s.y1 + dy);
  c.lineTo(s.x2 + dx, s.y2 + dy);
  c.stroke();
}

/** a little irregular outline, as the hand-drawn crowns and rocks of 2010 */
function blob(c: CanvasRenderingContext2D, x: number, y: number, r: number, bumps: number, depth: number, seed: number): void {
  c.beginPath();
  const n = bumps * 6;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * 2 * Math.PI;
    const k = 1 + depth * Math.abs(Math.sin((i / 6) * Math.PI)) - depth / 2 + 0.03 * Math.sin(a * 3 + seed);
    const px = x + Math.cos(a) * r * k;
    const py = y + Math.sin(a) * r * k;
    if (i === 0) c.moveTo(px, py);
    else c.lineTo(px, py);
  }
  c.closePath();
}

type Walls = Level["linearObstacles"];
type Rocks = Level["circularObstacles"];

function drawWalls(c: CanvasRenderingContext2D, walls: Walls, shadow: Point): void {
  c.save();
  c.lineCap = "round";
  c.lineJoin = "round";
  const stone = walls.filter((o) => (o.look ?? "wall") === "wall");
  const fence = walls.filter((o) => o.look === "fence");
  c.strokeStyle = SHADOW;
  c.lineWidth = 8;
  for (const o of stone) line(c, o, shadow.x, shadow.y);
  c.lineWidth = 3;
  for (const o of fence) line(c, o, shadow.x, shadow.y);
  c.strokeStyle = WALL.edge;
  c.lineWidth = 9;
  for (const o of stone) line(c, o);
  c.strokeStyle = WALL.fill;
  c.lineWidth = 7;
  for (const o of stone) line(c, o);
  c.strokeStyle = WALL.stones;
  c.lineWidth = 5;
  c.lineCap = "butt";
  c.setLineDash([3, 3]);
  for (const o of stone) line(c, o);
  c.setLineDash([]);
  c.lineCap = "round";
  c.strokeStyle = FENCE.edge;
  c.lineWidth = 4;
  for (const o of fence) line(c, o);
  c.strokeStyle = FENCE.fill;
  c.lineWidth = 2;
  for (const o of fence) line(c, o);
  c.fillStyle = FENCE.post;
  c.strokeStyle = FENCE.edge;
  c.lineWidth = 1.2;
  for (const o of fence) {
    for (const [x, y] of [[o.x1, o.y1], [o.x2, o.y2]]) {
      circle(c, x, y, 3.2);
      c.fill();
      c.stroke();
    }
  }
  c.restore();
}

function drawRocks(c: CanvasRenderingContext2D, rocks: Rocks, shadow: Point): void {
  const list = rocks.filter((o) => (o.look ?? "rock") === "rock");
  c.save();
  c.fillStyle = SHADOW;
  for (const o of list) {
    blob(c, o.x + shadow.x, o.y + shadow.y, o.r, 3, 0.08, o.x);
    c.fill();
  }
  for (const o of list) {
    blob(c, o.x, o.y, o.r, 3, 0.08, o.x);
    c.fillStyle = ROCK.fill;
    c.fill();
    c.save();
    c.clip();
    c.fillStyle = ROCK.shade;
    circle(c, o.x + o.r * 0.55, o.y + o.r * 0.55, o.r * 0.9);
    c.fill();
    c.restore();
    blob(c, o.x, o.y, o.r, 3, 0.08, o.x);
    c.strokeStyle = ROCK.edge;
    c.lineWidth = 1.3;
    c.stroke();
  }
  c.restore();
}

function drawTrees(c: CanvasRenderingContext2D, rocks: Rocks, shadow: Point): void {
  const list = rocks.filter((o) => o.look === "tree");
  c.save();
  c.fillStyle = SHADOW;
  for (const o of list) {
    blob(c, o.x + shadow.x * 3, o.y + shadow.y * 3, crownRadius(o.r), 9, 0.1, o.y);
    c.fill();
  }
  for (const o of list) {
    const R = crownRadius(o.r);
    blob(c, o.x, o.y, R, 9, 0.1, o.y);
    c.fillStyle = TREE.dark;
    c.fill();
    c.save();
    c.clip();
    blob(c, o.x - R * 0.12, o.y - R * 0.12, R * 0.92, 9, 0.1, o.y + 1);
    c.fillStyle = TREE.light;
    c.fill();
    c.restore();
    blob(c, o.x, o.y, R, 9, 0.1, o.y);
    c.strokeStyle = TREE.edge;
    c.lineWidth = 1.4;
    c.stroke();
  }
  c.restore();
}

function drawWater(c: CanvasRenderingContext2D, level: Level): void {
  const ponds = level.muds.filter((m) => m.underwater && !m.upper);
  const streams = level.sliders.filter((s) => !s.upper);
  c.save();
  c.lineCap = "round";
  c.lineJoin = "round";
  // outline of the union first, then the water over it
  c.fillStyle = WATER.edge;
  c.strokeStyle = WATER.edge;
  for (const m of ponds) {
    circle(c, m.x, m.y, m.r + 1.5);
    c.fill();
  }
  for (const s of streams) {
    c.lineWidth = STREAM_WIDTH + 3;
    line(c, s);
  }
  c.fillStyle = WATER.fill;
  c.strokeStyle = WATER.fill;
  for (const m of ponds) {
    circle(c, m.x, m.y, m.r);
    c.fill();
  }
  for (const s of streams) {
    c.lineWidth = STREAM_WIDTH;
    line(c, s);
  }
  // the current: small chevrons along the stream, closer when it is faster
  c.strokeStyle = WATER.flow;
  c.lineWidth = 1.5;
  for (const s of streams) {
    const len = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
    if (len < 1) continue;
    const gap = s.type === "3" ? 18 : s.type === "2" ? 26 : 38;
    const ux = (s.x2 - s.x1) / len;
    const uy = (s.y2 - s.y1) / len;
    for (let d = gap / 2; d < len; d += gap) {
      const x = s.x1 + ux * d;
      const y = s.y1 + uy * d;
      c.beginPath();
      c.moveTo(x - ux * 4 - uy * 6, y - uy * 4 + ux * 6);
      c.lineTo(x, y);
      c.lineTo(x - ux * 4 + uy * 6, y - uy * 4 - ux * 6);
      c.stroke();
    }
  }
  c.restore();
}

function drawMud(c: CanvasRenderingContext2D, level: Level): void {
  const muds = level.muds.filter((m) => !m.underwater && !m.upper);
  c.save();
  c.fillStyle = MUD.edge;
  for (const m of muds) {
    blob(c, m.x, m.y, m.r + 1.5, 5, 0.06, m.x);
    c.fill();
  }
  c.fillStyle = MUD.fill;
  for (const m of muds) {
    blob(c, m.x, m.y, m.r, 5, 0.06, m.x);
    c.fill();
  }
  c.fillStyle = MUD.spot;
  for (const m of muds) {
    for (let i = 0; i < 5; i++) {
      const a = i * 2.4 + m.x;
      circle(c, m.x + Math.cos(a) * m.r * 0.5, m.y + Math.sin(a) * m.r * 0.5, Math.max(2, m.r * 0.12));
      c.fill();
    }
  }
  c.restore();
}

function drawHay(c: CanvasRenderingContext2D, level: Level, shadow: Point): void {
  const foods = level.foods.filter((f) => !f.upper);
  c.save();
  for (const f of foods) {
    c.fillStyle = SHADOW;
    circle(c, f.x + shadow.x, f.y + shadow.y, f.r);
    c.fill();
    blob(c, f.x, f.y, f.r, 7, 0.08, f.y);
    c.fillStyle = HAY.fill;
    c.fill();
    c.strokeStyle = HAY.edge;
    c.lineWidth = 1.3;
    c.stroke();
    c.strokeStyle = HAY.ring;
    c.lineWidth = 1;
    for (const k of [0.65, 0.35]) {
      c.beginPath();
      c.arc(f.x, f.y, f.r * k, 0.3, 2 * Math.PI - 0.6);
      c.stroke();
    }
  }
  c.restore();
}

function drawBridges(c: CanvasRenderingContext2D, bridges: Bridge[], shadow: Point): void {
  c.save();
  for (const b of bridges) {
    const path = () => {
      c.beginPath();
      b.hull.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
      c.closePath();
    };
    c.save();
    c.translate(shadow.x * 2, shadow.y * 2);
    path();
    c.fillStyle = SHADOW;
    c.fill();
    c.restore();
    path();
    c.fillStyle = WOOD.deck;
    c.fill();
    c.save();
    c.clip();
    // planks across the deck
    const cx = b.hull.reduce((s, p) => s + p.x, 0) / b.hull.length;
    const cy = b.hull.reduce((s, p) => s + p.y, 0) / b.hull.length;
    const reach = Math.max(...b.hull.map((p) => Math.hypot(p.x - cx, p.y - cy)));
    c.translate(cx, cy);
    c.rotate(b.axis);
    c.strokeStyle = WOOD.plank;
    c.lineWidth = 1;
    for (let d = -reach; d <= reach; d += 6) {
      c.beginPath();
      c.moveTo(d, -reach);
      c.lineTo(d, reach);
      c.stroke();
    }
    c.restore();
    path();
    c.strokeStyle = WOOD.edge;
    c.lineWidth = 1.2;
    c.stroke();
    c.lineCap = "round";
    c.strokeStyle = WOOD.edge;
    c.lineWidth = 5;
    for (const r of b.rails) line(c, r);
    c.strokeStyle = WOOD.rail;
    c.lineWidth = 3;
    for (const r of b.rails) line(c, r);
  }
  c.restore();
}

/** a decoration: its picture turned and scaled around its centre */
export function drawDecoration(c: CanvasRenderingContext2D, d: Decoration, catalog: Catalog, images: ImageSource): void {
  const t = catalog.decorations?.[d.type];
  const img = t && images.get(t.image);
  if (!t || !img) return;
  c.save();
  c.translate(d.x, d.y);
  c.rotate((d.angle * Math.PI) / 180);
  c.scale(d.scale, d.scale);
  c.drawImage(img, -t.size.x / 2, -t.size.y / 2, t.size.x, t.size.y);
  c.restore();
}

function drawDecorations(c: CanvasRenderingContext2D, level: Level, catalog: Catalog | undefined, images: ImageSource | undefined, layer: "below" | "above"): void {
  if (!catalog || !images) return;
  for (const d of level.decorations ?? []) if (catalog.decorations?.[d.type]?.layer === layer) drawDecoration(c, d, catalog, images);
}

/** a 2010 level image: a power-of-two texture with the level in its top-left corner */
function levelImage(c: CanvasRenderingContext2D, images: ImageSource | undefined, name: string, level: Level): void {
  const img = images?.get(name);
  if (!img) return;
  const w = Math.min(level.size.x, img.naturalWidth / images!.scale);
  const h = Math.min(level.size.y, img.naturalHeight / images!.scale);
  c.drawImage(img, 0, 0, w * images!.scale, h * images!.scale, 0, 0, w, h);
}

/** what goes under the animals: field, water, mud, decorations, walls, rocks, hay */
export function drawBelow(c: CanvasRenderingContext2D, level: Level, catalog?: Catalog, images?: ImageSource): void {
  const shadow = level.shadowOffset;
  c.fillStyle = GROUND;
  c.fillRect(0, 0, level.size.x, level.size.y);
  if (level.images.background) {
    levelImage(c, images, level.images.background, level);
    drawDecorations(c, level, catalog, images, "below");
    return;
  }
  drawMud(c, level);
  drawWater(c, level);
  drawDecorations(c, level, catalog, images, "below");
  drawHay(c, level, shadow);
  drawWalls(c, level.linearObstacles.filter((o) => !o.upper), shadow);
  drawRocks(c, level.circularObstacles.filter((o) => !o.upper), shadow);
}

/** what goes over the animals of the ground: bridges, what stands on them, tree crowns */
export function drawAbove(c: CanvasRenderingContext2D, level: Level, catalog?: Catalog, images?: ImageSource): void {
  if (level.images.background) {
    if (level.images.top) levelImage(c, images, level.images.top, level);
    drawDecorations(c, level, catalog, images, "above");
    return;
  }
  const shadow = level.shadowOffset;
  const { bridges, rails } = findBridges(level);
  drawBridges(c, bridges, shadow);
  drawDecorations(c, level, catalog, images, "above");
  drawWalls(c, level.linearObstacles.filter((o, i) => o.upper && !rails.has(i)), shadow);
  drawRocks(c, level.circularObstacles.filter((o) => o.upper), shadow);
  drawTrees(c, level.circularObstacles, shadow);
}

/**
 * the two layers drawn once into canvases, for the game: drawing them at
 * every frame would cost more. The resolution is lowered for large levels,
 * to stay within the canvas memory of phones.
 */
export class Scenery {
  readonly below: HTMLCanvasElement;
  readonly above: HTMLCanvasElement;
  readonly scale: number;

  /** the level images and those of the decorations must be loaded already */
  constructor(level: Level, catalog: Catalog, images: ImageSource) {
    this.scale = Math.min(2, Math.sqrt(8e6 / (level.size.x * level.size.y)));
    this.below = this.layer(level, (c) => drawBelow(c, level, catalog, images));
    this.above = this.layer(level, (c) => drawAbove(c, level, catalog, images));
  }

  private layer(level: Level, draw: (c: CanvasRenderingContext2D) => void): HTMLCanvasElement {
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(level.size.x * this.scale);
    canvas.height = Math.ceil(level.size.y * this.scale);
    const c = canvas.getContext("2d")!;
    c.scale(this.scale, this.scale);
    draw(c);
    return canvas;
  }
}
