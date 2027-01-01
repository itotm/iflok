// The simulation of a modern level. ModernWorld extends the classic World
// (which stays byte-identical: the classic fingerprints lock it) and changes
// only what touches the static scenery (D38):
//
// - static obstacles are capsules (footprint.ts), found through a uniform
//   grid of 64-point cells built at load: each cell lists, in index order,
//   the capsules that can matter to an animal in it, so the grid gives
//   exactly the same results as walking every capsule (bit-identical,
//   checked by the tests)
// - the push of the obstacles is one per element: from the nearest capsule
//   of each element, weight multiplier / (free distance)^exponent of the 2010
//   obstacles, within the 2010 range (50 points from the surface); the
//   direction is the normal (dx/d, dy/d), without atan2
// - collisions slide: a proposed position inside a capsule is pushed out
//   along the normal (three passes); the move is rejected only when that
//   fails. A move longer than the animal's radius is also checked along its
//   path, so a fast dog cannot jump across a thin wall
// - contacts between animals: a move that would overlap another animal is
//   first pushed out along the line of the centres, and rejected only if
//   it still collides
// - each animal has its passable width (D66): the capsules that close a gap
//   (closers) carry the width of the gap, and an animal feels them only
//   when the gap is narrower than its width
// - mud and ponds are zones (circles or polygons): the first one an animal
//   stands in slows it as the 2010 mud; inside a pond, all of it in the
//   water, it is drawn underwater. Streams are the 2010 sliders; gates and
//   the upper layer work as in 2010 (the rails of a bridge are upper
//   capsules, the current and the mud are on the lower layer); but a gate
//   leads onto the deck only from outside: who comes out from under a bridge
//   stays on the ground (in 2010 it went up, and nothing reached it any more)
// - animals start with their heading. The ducks and the geese swim: a pond
//   does not slow them; the mud does not slow the pigs (D100)
// - the wolf (D101) goes after the nearest small animal it sees, and the
//   animals near it run away from it; it runs from the dog and keeps away
//   for a while; it does not go into a pen, and the animals in a pen do not
//   mind it. A hungry wolf also eats the animals it catches, and then rests:
//   when it has eaten more than a quarter of those that had to reach a pen,
//   the level is lost
//
// The defects of 2010 it corrects (section 10 of the plan):
//
// - A1: the pull towards the centre of the pen is weak enough for a dog
//   close by to drive the animals out again
// - A2: the random turns are centred on 0, so nobody walks in circles
// - A3: collisions slide (above)
// - A4: cows and the rest of the flock keep away from each other
// - A5: the scenery does not push the dog, it only stops it: left still next
//   to a wall it stays there
// - A7: the pull of the food has a limit
// - B4: the bone is taken when the dog touches its picture
// - B7: the pens are checked before the time
//
// A6 stays as it was on purpose: the dog goes right under the finger, which
// hides it but steers it more precisely.
//
// The camera shows a view of any size (the whole screen, landscape too)
// instead of the 320×480 of 2010.
//
// Everything that moves the animals uses only + - * / sqrt and detmath.

import type { Catalog, Difficulty, Level, Point } from "../level.ts";
import { pow, sc, sincos, atan2, log, powLog } from "../detmath.ts";
import { DISPLAY, World, Dog, Sheep, type Actor, type ControlType, type Input, type SoundEvent } from "../world.ts";
import {
  angleNormalize, atan2P, isIntersectionCC, isIntersectionSS, modulusV, sat, satMin, satMinDelta,
  satThreshold, sign, simpleDistance, square, squareModulus,
} from "../math.ts";
import { BONUS_DEFAULTS, CLASSIC_STYLE } from "../userlevel.ts";
import type { AnimalKind, AnimalStart, ModernLevel } from "./format.ts";
import { MUD_LOVERS, SWIMMERS, animalType, isPrey, modernCatalog } from "./animals.ts";
import { buildScene, type Scene } from "./scene.ts";
import { isPenned } from "./format.ts";
import { passWidthFor } from "./rules.ts";
import type { Zone } from "./footprint.ts";
import { segSeg } from "./geom.ts";

/** the pull towards the centre of a pen near its edge, per difficulty: a dog pushes harder from about 50, 60 and 80 points (A1) */
const PEN_PULL = [120, 60, 30] as const;
/** the same with no dog around: strong, or the animals wander out by themselves (measured: with less than 300 up to half of them) */
const PEN_REST = 1000;
/** how far from the edge of the field the water of a stream that leaves it turns to the bank, and how fast it pushes there */
const MOUTH = 20;
const MOUTH_SPEED = 5;
/** square of the distance a dog frightens the animals from (its effect distance in 2010, 120 points) */
const DOG_AWAY = 120 * 120;
/** the food pulls no harder than from this distance (A7) */
const FOOD_NEAR = 5;
/** how much cows give way to the flock, against how much the flock gives way to them (A4) */
const COW_YIELD = 0.3;
/** radius of the bone: the picture is 32 points wide (B4) */
const BONE_RADIUS = 16;
/** the camera: how much of the view the dog keeps from the edges, and the longest movement in a step */
const VIEW_MARGIN = 0.32;
const VIEW_SPEED = 12;
/** the wolf (D101): how far it sees an animal, and how far from it the animals take fright */
const WOLF_SIGHT = 300;
const WOLF_FEAR = 95;
/** the push of the wolf on an animal, as the one of the dog (which is 1e7) */
const WOLF_PUSH = 2e6;
/** the dog frightens it from here, and it stays away this long (steps) */
const WOLF_DOG = 150;
const WOLF_AWAY = 75;
/** how far it keeps from a pen */
const WOLF_PEN = 45;
/** its speed, points per step: prowling, after an animal when hungry (per difficulty), the last leap, running from the dog */
const WOLF_PROWL = 2.2;
const WOLF_HUNT = [2.8, 3.1, 3.4] as const;
const WOLF_LEAP = [4.4, 5, 5.6] as const;
const WOLF_LEAP_FROM = 48;
const WOLF_RUN = 6;
/** how long it rests after eating (steps) */
const WOLF_REST = 240;
/** it sleeps at the beginning of the level (steps) */
const WOLF_WAKE = 150;
/** the part of the animals to pen that may be eaten before the level is lost */
const WOLF_SHARE = 0.25;
export const GRID_CELL = 64;
/** beyond its radius, how far a capsule can matter: the field range (50), an animal (25) and a fast step (30), with margin */
const GRID_REACH = 60;

/** a capsule ready for the queries */
interface Cap {
  x1: number;
  y1: number;
  dx: number;
  dy: number;
  l2: number;
  r: number;
  gap: number;
  group: number;
  upper: boolean;
}

interface ZoneItem {
  zone: Zone;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  underwater: boolean;
}

export interface ModernWorldOptions {
  /** the scene already built for this level (buildScene); built here when missing */
  scene?: Scene;
  /** size of what the screen shows, in points; the 2010 screen when missing. It moves only the camera */
  view?: Point;
  /** false: walk every capsule instead of the grid (same results, for tests) */
  grid?: boolean;
}

/** the classic Level the World constructor reads: animals, pens, food, streams, gates, bones; no static obstacle */
function engineLevel(level: ModernLevel, scene: Scene, sliderType: (strength: number, effect: number) => string): Level {
  const f = scene.footprint;
  const sliders: Level["sliders"] = [];
  for (const s of f.streams) {
    const type = sliderType(s.strength, s.effectDistance);
    for (let i = 0; i + 1 < s.pts.length; i++) {
      const a = s.pts[i];
      const b = s.pts[i + 1];
      sliders.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, type, upper: false, underwater: true });
    }
  }
  return {
    id: level.id,
    number: 0,
    name: level.name,
    size: { ...level.size },
    offset: { x: 0, y: 0 }, // placed by setView
    images: { background: "", top: "" },
    sounds: { background: level.music },
    timeForGold: [...level.timeForGold],
    shadowOffset: { x: 3, y: 3 },
    rain: { enabled: false, density: 0 },
    style: structuredClone(CLASSIC_STYLE),
    sheep: level.animals.map((a) => ({ x: a.x, y: a.y, type: animalType(a), upper: false })),
    dogs: level.dogs.map((d) => ({ x: d.x, y: d.y, type: "1", upper: false })),
    linearObstacles: [],
    circularObstacles: [],
    dangers: [],
    foods: f.foods.map((o) => ({ x: o.x, y: o.y, r: o.r, type: "1", upper: false })),
    muds: [],
    objectives: f.goals.map((g) => ({ x: g.x, y: g.y, r: g.r })),
    sliders,
    gates: f.gates.map((g) => ({ ...g })),
    statics: [],
    bonuses: level.bonuses.map((b) => ({ upper: false, ...BONUS_DEFAULTS, points: b.points.map((p) => ({ ...p })) })),
    decorations: [],
  };
}

function inPolygon(x: number, y: number, pts: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i];
    const b = pts[j];
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

function edgeDistance(x: number, y: number, pts: Point[]): number {
  let m = Infinity;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[j];
    const dx = pts[i].x - a.x;
    const dy = pts[i].y - a.y;
    const l2 = dx * dx + dy * dy;
    let t = l2 > 0 ? ((x - a.x) * dx + (y - a.y) * dy) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = x - a.x - t * dx;
    const ey = y - a.y - t * dy;
    const d = Math.sqrt(ex * ex + ey * ey);
    if (d < m) m = d;
  }
  return m;
}

export class ModernWorld extends World {
  readonly modern: ModernLevel;
  readonly scene: Scene;
  /** what the screen shows, in points */
  view: Point = { x: DISPLAY.width, y: DISPLAY.height };
  /** the kind of each animal of `sheep`, same index, and how it is in the level (the wolf takes some away) */
  readonly kinds: AnimalKind[];
  readonly starts: AnimalStart[];
  /** how many of the animals to pen the wolf has eaten, and how many it takes to lose the level */
  eaten = 0;
  readonly eatenToLose: number;
  /** where the wolf has eaten (for the drawing) */
  remains: Point[] = [];
  protected caps: Cap[] = [];
  protected zones: ZoneItem[] = [];
  protected useGrid: boolean;
  protected gx = 1;
  protected gy = 1;
  protected cells: Int32Array[] = [];
  protected all: Int32Array = new Int32Array(0);
  /** passable width of each actor, by actor index */
  protected passOf: number[] = [];
  /** per actor: 0 no wolf, 1 a wolf, 2 a hungry one; and until which step it stays away from the dog, or rests */
  protected wolf: number[] = [];
  protected wolfAway: number[] = [];
  protected wolfRest: number[] = [];
  /** per actor: goes through the ponds, or the mud, at full speed */
  protected swims: boolean[] = [];
  protected wallows: boolean[] = [];
  /** per actor: a cow, which the others keep away from as from an obstacle */
  protected pushes: boolean[] = [];
  /** per gate: towards the middle of its bridge */
  protected inward: Point[] = [];
  protected obstacleField: { multiplier: number; exponent: number; effectDistance: number };
  protected mudSpeed: number;
  private acc = { x: 0, y: 0 };
  private q = { x: 0, y: 0 };

  constructor(level: ModernLevel, classic: Catalog, difficulty: Difficulty, control: ControlType, seed: number, opts: ModernWorldOptions = {}) {
    const scene = opts.scene ?? buildScene(level, classic);
    const catalog = modernCatalog(classic);
    const sliders = { ...catalog.sliders };
    const sliderType = (strength: number, effectDistance: number): string => {
      const key = Object.keys(sliders).find((k) => sliders[k].strength === strength && sliders[k].effectDistance === effectDistance)
        ?? `stream:${strength}:${effectDistance}`;
      sliders[key] = { strength, effectDistance };
      return key;
    };
    const engine = engineLevel(level, scene, sliderType);
    super(engine, { ...catalog, sliders }, difficulty, control, seed);
    this.modern = level;
    this.scene = scene;
    this.useGrid = opts.grid !== false;
    this.obstacleField = { ...classic.obstacles["1"] };
    this.mudSpeed = classic.muds["1"]?.speedMultiplier ?? 0.33;

    // the World keeps the order of the animals (their types are not numbers): sheep[i] is level.animals[i]
    this.kinds = level.animals.map((a) => a.kind);
    this.starts = [...level.animals];
    this.sheep.forEach((s, i) => {
      const a = level.animals[i];
      s.orientation = a.a;
      this.passOf[s.index] = passWidthFor(s.r);
      this.wolf[s.index] = a.kind !== "wolf" ? 0 : a.v === 1 ? 2 : 1;
      this.wolfAway[s.index] = 0;
      this.wolfRest[s.index] = WOLF_WAKE;
      this.swims[s.index] = SWIMMERS.has(a.kind);
      this.wallows[s.index] = MUD_LOVERS.has(a.kind);
      // two things that were one in 2010 (D99): the cows push the others aside, and the animals the level says go to the pen
      this.pushes[s.index] = s.movingObstacle && a.kind !== "wolf";
      s.movingObstacle = !isPenned(a);
    });
    this.objectiveNumber = this.sheep.filter((s) => !s.movingObstacle).length;
    this.eatenToLose = Math.floor(this.objectiveNumber * WOLF_SHARE) + 1;
    this.dogs.forEach((d, i) => {
      d.orientation = level.dogs[i].a;
      this.passOf[d.index] = passWidthFor(d.r);
      this.wolf[d.index] = 0;
    });

    // the two gates of a bridge come one after the other (footprint.ts)
    const gates = scene.footprint.gates;
    this.inward = gates.map((g, i) => {
      const o = gates[i % 2 ? i - 1 : i + 1] ?? g;
      const n = { x: g.y2 - g.y1, y: g.x1 - g.x2 };
      const side = n.x * (o.x1 + o.x2 - g.x1 - g.x2) + n.y * (o.y1 + o.y2 - g.y1 - g.y2);
      return side < 0 ? { x: -n.x, y: -n.y } : n;
    });

    for (const c of scene.footprint.capsules) {
      const dx = c.x2 - c.x1;
      const dy = c.y2 - c.y1;
      this.caps.push({ x1: c.x1, y1: c.y1, dx, dy, l2: dx * dx + dy * dy, r: c.r, gap: c.gap, group: c.group, upper: c.upper });
    }
    for (const z of scene.footprint.zones) {
      if (z.kind === "deck") continue; // the deck only tells the drawing where the bridge is: the current is on the lower layer
      if (z.shape === "circle") this.zones.push({ zone: z, x0: z.x - z.r, y0: z.y - z.r, x1: z.x + z.r, y1: z.y + z.r, underwater: z.kind === "pond" });
      else {
        let x0 = Infinity;
        let y0 = Infinity;
        let x1 = -Infinity;
        let y1 = -Infinity;
        for (const p of z.outer) {
          x0 = Math.min(x0, p.x);
          y0 = Math.min(y0, p.y);
          x1 = Math.max(x1, p.x);
          y1 = Math.max(y1, p.y);
        }
        this.zones.push({ zone: z, x0, y0, x1, y1, underwater: z.kind === "pond" });
      }
    }
    this.pensFirst = true;
    this.setView(opts.view ?? this.view);
    this.all = Int32Array.from(this.caps.map((_, i) => i));
    this.buildGrid();
  }

  /** a new size of the view (the window changed, the phone was turned): the camera goes straight to the dog */
  setView(view: Point): void {
    this.view = { x: view.x, y: view.y };
    const d = this.dogs[0];
    this.offset = {
      x: this.keepIn(d ? this.view.x / 2 - d.position.x : 0, this.view.x, this.size.x),
      y: this.keepIn(d ? this.view.y / 2 - d.position.y : 0, this.view.y, this.size.y),
    };
  }

  /** the camera never shows what is past the edge of the level; a side smaller than the view stays in the middle */
  private keepIn(offset: number, view: number, size: number): number {
    return size <= view ? (view - size) / 2 : sat(view - size, 0, offset);
  }

  /** the camera follows the dog when it gets near the edge of the view, slowing down as it arrives */
  protected override updateOffset(): void {
    const n = this.dogs.length;
    if (n === 0) return;
    let x = 0;
    let y = 0;
    for (const d of this.dogs) {
      x += d.position.x / n;
      y += d.position.y / n;
    }
    const follow = (o: number, p: number, view: number, size: number): number => {
      const m = view * VIEW_MARGIN;
      const want = this.keepIn(sat(m - p, view - m - p, o), view, size);
      const d = want - o;
      return Math.abs(d) < 0.5 ? want : o + sat(-VIEW_SPEED, VIEW_SPEED, d * 0.5);
    };
    this.offset = { x: follow(this.offset.x, x, this.view.x, this.size.x), y: follow(this.offset.y, y, this.view.y, this.size.y) };
  }

  /** A2: a whole number of draws, divided by that number, so the mean is 0 */
  protected override noise(sigma: number): number {
    const n = Math.max(1, Math.round(sigma));
    let sum = 0;
    for (let i = 0; i < n; i++) sum += this.rng.next();
    return sum / n - 0.5;
  }

  protected override bonusSquareReach(dog: Dog): number {
    return square(dog.r + BONE_RADIUS);
  }

  /** the passable width of an actor (D66) */
  passWidth(a: Actor): number {
    return this.passOf[a.index];
  }

  /** number of capsules in the grid cells (for the measurements) */
  gridStats(): { cells: number; max: number; mean: number } {
    const n = this.cells.map((c) => c.length);
    return { cells: n.length, max: Math.max(0, ...n), mean: n.reduce((s, v) => s + v, 0) / Math.max(1, n.length) };
  }

  private buildGrid(): void {
    const C = GRID_CELL;
    this.gx = Math.ceil(this.size.x / C) + 1;
    this.gy = Math.ceil(this.size.y / C) + 1;
    const lists: number[][] = Array.from({ length: this.gx * this.gy }, () => []);
    const hd = C * 0.7072; // half the diagonal of a cell, rounded up
    this.caps.forEach((c, k) => {
      const R = c.r + GRID_REACH;
      const x2 = c.x1 + c.dx;
      const y2 = c.y1 + c.dy;
      const i1 = Math.max(0, Math.floor((Math.min(c.x1, x2) - R) / C));
      const i2 = Math.min(this.gx - 1, Math.floor((Math.max(c.x1, x2) + R) / C));
      const j1 = Math.max(0, Math.floor((Math.min(c.y1, y2) - R) / C));
      const j2 = Math.min(this.gy - 1, Math.floor((Math.max(c.y1, y2) + R) / C));
      for (let j = j1; j <= j2; j++) {
        for (let i = i1; i <= i2; i++) {
          if (this.axisDistance(c, (i + 0.5) * C, (j + 0.5) * C) <= R + hd) lists[j * this.gx + i].push(k);
        }
      }
    });
    this.cells = lists.map((l) => Int32Array.from(l));
  }

  private cellList(p: Point): Int32Array {
    if (!this.useGrid) return this.all;
    let i = Math.floor(p.x / GRID_CELL);
    let j = Math.floor(p.y / GRID_CELL);
    i = i < 0 ? 0 : i >= this.gx ? this.gx - 1 : i;
    j = j < 0 ? 0 : j >= this.gy ? this.gy - 1 : j;
    return this.cells[j * this.gx + i];
  }

  /** distance of (x, y) from the axis of a capsule; the closest point goes to this.q */
  private axisDistance(c: Cap, x: number, y: number): number {
    let t = c.l2 > 0 ? ((x - c.x1) * c.dx + (y - c.y1) * c.dy) / c.l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = c.x1 + t * c.dx;
    const qy = c.y1 + t * c.dy;
    this.q.x = qx;
    this.q.y = qy;
    return Math.sqrt((x - qx) * (x - qx) + (y - qy) * (y - qy));
  }

  /**
   * the push of the scenery on an actor, added to acc: per element, from its
   * nearest capsule. The capsules are sorted by element, so a change of
   * group closes the previous one
   */
  private obstaclePush(a: Actor, mul: number, acc: { x: number; y: number }): void {
    const list = this.cellList(a.position);
    const w = this.passOf[a.index];
    const f = this.obstacleField;
    const px = a.position.x;
    const py = a.position.y;
    let group = -1;
    let best = Infinity;
    let bx = 0;
    let by = 0;
    let bd = 0;
    for (let n = 0; n <= list.length; n++) {
      const c = n < list.length ? this.caps[list[n]] : null;
      if (c && (c.upper !== a.upper || c.gap >= w)) continue;
      if (!c || c.group !== group) {
        if (group >= 0 && best <= f.effectDistance && bd > 1e-9) {
          const weight = f.multiplier / pow(satMinDelta(best - a.r), f.exponent);
          const ux = bx / bd;
          const uy = by / bd;
          acc.x += mul * weight * ux;
          acc.y += mul * weight * uy;
        }
        if (!c) break;
        group = c.group;
        best = Infinity;
      }
      const d = this.axisDistance(c, px, py);
      const s = d - c.r;
      if (s < best) {
        best = s;
        bx = px - this.q.x;
        by = py - this.q.y;
        bd = d;
      }
    }
  }

  /** does a circle at p hit a capsule this actor feels? */
  protected staticHit(p: Point, r: number, upper: boolean, w: number): boolean {
    const list = this.cellList(p);
    for (let n = 0; n < list.length; n++) {
      const c = this.caps[list[n]];
      if (c.upper !== upper || c.gap >= w) continue;
      if (this.axisDistance(c, p.x, p.y) < c.r + r) return true;
    }
    return false;
  }

  /** does the path from a to b of a circle of radius r cross a capsule? (only for moves longer than r) */
  private pathHit(a: Point, b: Point, r: number, upper: boolean, w: number): boolean {
    const list = this.cellList(b);
    for (let n = 0; n < list.length; n++) {
      const c = this.caps[list[n]];
      if (c.upper !== upper || c.gap >= w) continue;
      if (segSeg(a, b, { x: c.x1, y: c.y1 }, { x: c.x1 + c.dx, y: c.y1 + c.dy }).d < c.r + r) return true;
    }
    return false;
  }

  /**
   * moves p out of the capsules it overlaps, along their normals (towards
   * the side the actor comes from, if p went across an axis). False when it
   * could not, or when that would move the actor farther than its step
   */
  private slideOut(a: Actor, p: Point, upper: boolean, w: number): boolean {
    const ox = a.position.x;
    const oy = a.position.y;
    const step = Math.sqrt((p.x - ox) * (p.x - ox) + (p.y - oy) * (p.y - oy));
    for (let iter = 0; iter < 3; iter++) {
      let moved = false;
      const list = this.cellList(p);
      for (let n = 0; n < list.length; n++) {
        const c = this.caps[list[n]];
        if (c.upper !== upper || c.gap >= w) continue;
        const d = this.axisDistance(c, p.x, p.y);
        const R = c.r + a.r;
        if (d >= R) continue;
        let nx: number;
        let ny: number;
        let push: number;
        const crossOld = c.dx * (oy - c.y1) - c.dy * (ox - c.x1);
        const crossNew = c.dx * (p.y - c.y1) - c.dy * (p.x - c.x1);
        if (c.l2 > 0 && crossOld * crossNew < 0) {
          // went across the axis: back to the old side
          nx = -(p.x - this.q.x);
          ny = -(p.y - this.q.y);
          const l = Math.sqrt(nx * nx + ny * ny);
          if (l < 1e-9) return false;
          nx /= l;
          ny /= l;
          push = d + R + 0.01;
        } else if (d < 1e-9) {
          nx = ox - this.q.x;
          ny = oy - this.q.y;
          const l = Math.sqrt(nx * nx + ny * ny);
          if (l < 1e-9) return false;
          nx /= l;
          ny /= l;
          push = R + 0.01;
        } else {
          nx = (p.x - this.q.x) / d;
          ny = (p.y - this.q.y) / d;
          push = R - d + 0.01;
        }
        p.x += nx * push;
        p.y += ny * push;
        moved = true;
      }
      if (!moved) break;
    }
    p.x = sat(a.r, this.size.x - a.r, p.x);
    p.y = sat(a.r, this.size.y - a.r, p.y);
    const moved = Math.sqrt((p.x - ox) * (p.x - ox) + (p.y - oy) * (p.y - oy));
    if (moved > step + 2) return false;
    return !this.staticHit(p, a.r, upper, w);
  }

  /** the layer an actor is on once it has moved to p: onto the deck through a gate from outside, back to the ground from inside */
  private layerAt(a: Actor, p: Point): boolean {
    let upper = a.upper;
    this.gates.forEach((g, i) => {
      if (isIntersectionSS(g.shape.p1, g.shape.p2, a.position, p)) upper = this.inward[i].x * (p.x - a.position.x) + this.inward[i].y * (p.y - a.position.y) > 0;
    });
    return upper;
  }

  /**
   * is a corrected position still on the layer of the proposed one? A push
   * across a gate would leave the actor on the deck of a bridge while it is
   * on the grass, where nothing reaches it any more
   */
  private sameLayer(a: Actor, q: Point): boolean {
    return this.layerAt(a, q) === a.proposedUpper;
  }

  /** the proposed position of an actor against the scenery: kept, slid, or rejected */
  private settleStatic(a: Actor): void {
    const w = this.passOf[a.index];
    const p = a.proposedPosition;
    const longStep = squareModulus(a.position, p) > a.squareR;
    if (this.staticHit(p, a.r, a.proposedUpper, w)) {
      const q = { x: p.x, y: p.y };
      if (this.slideOut(a, q, a.proposedUpper, w) && !(longStep && this.pathHit(a.position, q, a.r, a.proposedUpper, w)) && this.sameLayer(a, q)) {
        a.proposedPosition = q;
        // pushing into a corner without moving: a rejected step turns the animal at
        // random, as in 2010, otherwise it can stay there for the whole game
        if (a instanceof Sheep && squareModulus(a.position, q) < 0.04) a.reject();
      } else a.reject();
    } else if (longStep && this.pathHit(a.position, p, a.r, a.proposedUpper, w)) a.reject();
  }

  /** the first animal of `others` the proposed position of a overlaps */
  private touching(a: Actor, p: Point, others: Actor[]): Actor | null {
    for (const o of others) {
      if (o !== a && isIntersectionCC(p, a.r, o.position, o.r) && (a.proposedUpper === o.upper || this.gateIntersection(p, o.position))) return o;
    }
    return null;
  }

  /** contact with other animals: pushed out along the line of the centres once, rejected if it still collides */
  private settleContacts(a: Actor, first: Actor[], second: Actor[]): void {
    const o = this.touching(a, a.proposedPosition, first) ?? this.touching(a, a.proposedPosition, second);
    if (!o) return;
    const p = a.proposedPosition;
    let nx = p.x - o.position.x;
    let ny = p.y - o.position.y;
    const d = Math.sqrt(nx * nx + ny * ny);
    if (d < 1e-9) {
      a.reject();
      return;
    }
    nx /= d;
    ny /= d;
    const push = a.r + o.r - d + 0.01;
    const q = { x: sat(a.r, this.size.x - a.r, p.x + nx * push), y: sat(a.r, this.size.y - a.r, p.y + ny * push) };
    const step = modulusV(p.x - a.position.x, p.y - a.position.y);
    if (modulusV(q.x - a.position.x, q.y - a.position.y) > step + 1 || !this.sameLayer(a, q)
      || this.staticHit(q, a.r, a.proposedUpper, this.passOf[a.index])
      || this.touching(a, q, first) || this.touching(a, q, second)) {
      a.reject();
      return;
    }
    a.proposedPosition = q;
  }

  protected override verifyCollisions(sounds: SoundEvent[]): void {
    for (const s of this.sheep) this.settleStatic(s);
    for (const d of this.dogs) {
      this.settleStatic(d);
      if (d.positionRejected) this.commitDog(d, sounds);
    }
    for (const s of this.sheep) {
      if (!s.positionRejected) this.settleContacts(s, this.dogs, this.sheep);
      this.commitSheep(s);
    }
    for (const d of this.dogs) {
      if (d.positionRejected) continue; // committed above
      this.settleContacts(d, this.dogs, this.sheep);
      this.commitDog(d, sounds);
    }
    for (const s of this.sheep) {
      if (this.wolf[s.index] === 2 && this.steps >= this.wolfAway[s.index] && this.steps >= this.wolfRest[s.index]) this.eat(s, sounds);
    }
  }

  /** a hungry wolf eats the animal it touches */
  private eat(w: Sheep, sounds: SoundEvent[]): void {
    for (let i = 0; i < this.sheep.length; i++) {
      const s = this.sheep[i];
      if (!isPrey(this.kinds[i]) || s.inObjective || s.upper !== w.upper || squareModulus(s.position, w.position) > square(s.r + w.r + 3)) continue;
      this.sheep = this.sheep.filter((o) => o !== s); // step() may be walking the list
      this.kinds.splice(i, 1);
      this.starts.splice(i, 1);
      this.remains.push({ x: s.position.x, y: s.position.y });
      if (!s.movingObstacle) {
        this.objectiveNumber--;
        this.eaten++;
      }
      this.wolfRest[w.index] = this.steps + WOLF_REST;
      sounds.push({ sound: "sheep3", actor: w.index });
      return;
    }
  }

  override step(input: Input): SoundEvent[] {
    const sounds = super.step(input);
    // also when those left are all in the pen
    if (this.eaten >= this.eatenToLose) this.outcome = "fail";
    return sounds;
  }

  /** where a wolf wants to go: a direction in `acc` (0, 0 = nowhere); returns its speed */
  private wolfWill(s: Sheep, acc: Point): number {
    const i = s.index;
    acc.x = 0;
    acc.y = 0;
    const near = (o: Point): number => Math.sqrt(squareModulus(o, s.position));
    const go = (from: Point, to: Point, weight: number): void => {
      const d = near(from === s.position ? to : from);
      if (d < 1e-9) return;
      acc.x += (weight * (to.x - from.x)) / d;
      acc.y += (weight * (to.y - from.y)) / d;
    };
    for (const d of this.dogs) {
      if (near(d.position) < WOLF_DOG && d.upper === s.upper) this.wolfAway[i] = this.steps + WOLF_AWAY;
    }
    for (const o of this.objectives) {
      const free = near(o.position) - o.r - s.r;
      if (free < WOLF_PEN) go(o.position, s.position, 30);
    }
    if (this.steps < this.wolfAway[i]) {
      for (const d of this.dogs) go(d.position, s.position, 12);
      return WOLF_RUN;
    }
    if (this.steps < this.wolfRest[i]) return 0;
    let best = WOLF_SIGHT;
    let prey: Sheep | null = null;
    this.sheep.forEach((o, k) => {
      if (!isPrey(this.kinds[k]) || o.inObjective || o.upper !== s.upper) return;
      const d = near(o.position);
      if (d < best) {
        best = d;
        prey = o;
      }
    });
    if (!prey) {
      // nobody in sight: it wanders
      sincos(s.orientation + this.noise(3) * 0.8);
      acc.x += 4 * sc.cos;
      acc.y += 4 * sc.sin;
      return WOLF_PROWL * 0.6;
    }
    go(s.position, (prey as Sheep).position, 8);
    if (this.wolf[i] === 1) return WOLF_PROWL;
    return (best < WOLF_LEAP_FROM ? WOLF_LEAP : WOLF_HUNT)[this.difficulty - 1];
  }

  /** speed multiplier of the zone the actor stands in (1 = none); also sets `underwater` and `inMud` */
  protected override mud(a: Actor): number {
    this.inMud = false;
    if (a.upper) return 1;
    const x = a.position.x;
    const y = a.position.y;
    let inMud = false;
    for (const z of this.zones) {
      if (z.underwater ? this.swims[a.index] : this.wallows[a.index]) continue;
      if (x < z.x0 || x > z.x1 || y < z.y0 || y > z.y1) continue;
      const g = z.zone;
      let inside: boolean;
      let deep = false;
      if (g.shape === "circle") {
        const sq = square(x - g.x) + square(y - g.y);
        inside = sq < g.r * g.r;
        if (inside && z.underwater && !a.underwater) deep = Math.sqrt(sq) + a.r < g.r;
      } else {
        inside = inPolygon(x, y, g.outer) && !g.holes.some((h) => inPolygon(x, y, h));
        if (inside && z.underwater && !a.underwater) deep = edgeDistance(x, y, g.outer) > a.r && g.holes.every((h) => edgeDistance(x, y, h) > a.r);
      }
      if (inside) {
        inMud = true;
        if (deep) a.underwater = true;
      }
    }
    this.inMud = inMud;
    return inMud ? this.mudSpeed : 1;
  }

  private readonly flow: Point = { x: 0, y: 0 };

  /**
   * the push of a stream on a, in this.flow. Where the stream leaves the
   * field the water turns towards the nearer bank: otherwise it holds
   * the animals against the edge for the rest of the game
   */
  private current(a: Actor, s: World["sliders"][number]): void {
    const { slideX, slideY } = s;
    this.flow.x = slideX;
    this.flow.y = slideY;
    const near = a.r + MOUTH;
    const { x, y } = a.position;
    const out = Math.abs(slideY) >= Math.abs(slideX) ? (slideY < 0 ? y : this.size.y - y) : slideX < 0 ? x : this.size.x - x;
    if (out >= near) return;
    const strength = modulusV(slideX, slideY);
    if (strength === 0) return;
    const side = slideX * (y - s.shape.p1.y) - slideY * (x - s.shape.p1.x) < 0 ? -1 : 1;
    const push = (side * Math.min(strength, MOUTH_SPEED)) / strength;
    this.flow.x = -slideY * push;
    this.flow.y = slideX * push;
  }

  protected override updateDog(dog: Dog, pressed: boolean, deltaX: number, deltaY: number): void {
    dog.minimumSheepSquareDistance = Infinity;
    dog.positionRejected = false;
    dog.underwater = false;
    if (!pressed) {
      deltaX = 0;
      deltaY = 0;
    }
    let slideX = 0;
    let slideY = 0;
    dog.inSlider = false;
    for (const s of this.sliders) {
      if (dog.upper === s.upper && squareModulus(s.shape.middle, dog.position) <= s.squareInfluenceDistance) {
        const d = simpleDistance(dog.position, s.shape, this.near);
        if (d + dog.r <= s.effectDistance) {
          this.current(dog, s);
          slideX = this.flow.x;
          slideY = this.flow.y;
          if (s.underwater) dog.underwater = true;
          dog.inSlider = true;
          break;
        }
      }
    }
    const mudMultiplier = this.mud(dog);
    let mod: number;
    let direction: number;
    if (deltaX === 0 && deltaY === 0) {
      mod = 0;
      direction = dog.orientation;
    } else {
      mod = satThreshold(1, dog.t.linearSpeed, modulusV(deltaX, deltaY));
      direction = atan2(deltaY, deltaX);
    }
    if (dog.inSlider) {
      sincos(direction);
      const nx = mod * sc.cos + slideX;
      const ny = mod * sc.sin + slideY;
      mod = modulusV(nx, ny);
      direction = atan2(ny, nx);
    }
    mod *= mudMultiplier;
    sincos(direction);
    dog.proposedPosition = {
      x: sat(dog.r, this.size.x - dog.r, dog.position.x + mod * sc.cos),
      y: sat(dog.r, this.size.y - dog.r, dog.position.y + mod * sc.sin),
    };
    dog.orientation = direction;
    dog.proposedUpper = this.layerAt(dog, dog.proposedPosition);
  }

  protected override updateSheep(s: Sheep): void {
    s.positionRejected = false;
    const p = s.p;
    s.underwater = false;
    s.proposedUpper = s.upper;
    const wolf = this.wolf[s.index] > 0;
    let top = p.modulusSaturation;

    let deltaX = 0;
    let deltaY = 0;
    s.minimumDogSquareDistance = Infinity;
    if (wolf) {
      top = this.wolfWill(s, this.acc);
      if (top === 0) {
        s.proposedPosition = s.position;
        s.proposedOrientation = s.orientation;
        return;
      }
      deltaX = this.acc.x;
      deltaY = this.acc.y;
    } else {
      const modulusRandom = this.noise(p.modulusVariance) * p.randomMultiplier;
      const directionRandom = s.orientation + this.noise(p.orientationVariance) * p.orientationSaturation;
      sincos(directionRandom);
      deltaX = modulusRandom * sc.cos
        + (s.position.x - s.lastPosition.x) * p.speedMultiplier
        + (s.position.x - s.beforeLastPosition.x) * p.inertiaMultiplier;
      deltaY = modulusRandom * sc.sin
        + (s.position.y - s.lastPosition.y) * p.speedMultiplier
        + (s.position.y - s.beforeLastPosition.y) * p.inertiaMultiplier;

      for (const dog of this.dogs) {
        const sq = squareModulus(dog.position, s.position);
        if (sq <= dog.squareEffectDistance && (s.upper === dog.upper || this.gateIntersection(dog.position, s.position))) {
          const distance = satMinDelta(Math.sqrt(sq) - s.r - dog.r);
          const direction = atan2P(dog.position, s.position);
          const weight = (p.dogMultiplier * dog.t.multiplier) / pow(distance, dog.t.exponent);
          sincos(direction);
          deltaX += weight * sc.cos;
          deltaY += weight * sc.sin;
        }
        if (sq < s.minimumDogSquareDistance) s.minimumDogSquareDistance = sq;
        if (sq < dog.minimumSheepSquareDistance) dog.minimumSheepSquareDistance = sq;
      }

      for (const o of this.sheep) {
        if (o === s || this.wolf[o.index]) continue; // nobody flocks to the wolf
        const sq = squareModulus(o.position, s.position);
        if (sq <= o.squareFarFlockEffectDistance && (s.upper === o.upper || this.gateIntersection(o.position, s.position))) {
          const distance = satMinDelta(Math.sqrt(sq) - s.r - o.r);
          const direction = atan2P(o.position, s.position);
          const logDistance = log(distance);
          const weight = p.flockMultiplier * o.p.flockWeight
            * (p.nearFlockCoefficient / powLog(distance, logDistance, p.nearFlockExponent)
              + p.farFlockCoefficient / powLog(distance, logDistance, p.farFlockExponent));
          sincos(direction);
          deltaX += weight * sc.cos;
          deltaY += weight * sc.sin;
        }
      }

      // away from the wolf, but not once in the pen
      for (const o of this.sheep) {
        if (!this.wolf[o.index] || s.inObjective || this.pushes[s.index] || s.upper !== o.upper) continue;
        const dx = s.position.x - o.position.x;
        const dy = s.position.y - o.position.y;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d > WOLF_FEAR || d < 1e-9) continue;
        const free = satMinDelta(d - s.r - o.r);
        const weight = (p.wolfMultiplier * WOLF_PUSH) / (free * free * free);
        deltaX += (weight * dx) / d;
        deltaY += (weight * dy) / d;
      }
    }

    // a cow and any other animal keep away from each other, as from an obstacle (A4)
    const f = this.obstacleField;
    for (const o of this.sheep) {
      if (o === s || !(this.pushes[s.index] || this.pushes[o.index]) || s.upper !== o.upper) continue;
      const dx = s.position.x - o.position.x;
      const dy = s.position.y - o.position.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      const free = d - s.r - o.r;
      if (free > f.effectDistance || d < 1e-9) continue;
      const weight = ((this.pushes[s.index] ? COW_YIELD : 1) * p.obstacleMultiplier * f.multiplier) / pow(satMinDelta(free), f.exponent);
      deltaX += (weight * dx) / d;
      deltaY += (weight * dy) / d;
    }

    const acc = this.acc;
    acc.x = deltaX;
    acc.y = deltaY;
    this.obstaclePush(s, p.obstacleMultiplier, acc);
    deltaX = acc.x;
    deltaY = acc.y;
    for (const o of this.foods) {
      if (wolf || s.upper !== o.upper) continue;
      const sq = squareModulus(o.position, s.position);
      if (sq <= o.field.squareEffectDistance) {
        const direction = atan2P(o.position, s.position);
        const weight = o.field.multiplier * (1 / pow(satMin(FOOD_NEAR, Math.sqrt(sq) - s.r - o.r), o.field.exponent));
        sincos(direction);
        deltaX += p.foodMultiplier * weight * sc.cos;
        deltaY += p.foodMultiplier * weight * sc.sin;
      }
    }
    if (!s.movingObstacle) {
      for (const o of this.objectives) {
        const sq = squareModulus(o.position, s.position);
        if (sq <= o.squareR && Math.sqrt(sq) >= o.r - 3 * s.r) {
          sincos(atan2P(o.position, s.position));
          const pull = s.minimumDogSquareDistance <= DOG_AWAY ? PEN_PULL[this.difficulty - 1] : PEN_REST;
          deltaX -= pull * sc.cos;
          deltaY -= pull * sc.sin;
        }
      }
    }

    let slideX = 0;
    let slideY = 0;
    let nearP2X = 0;
    let nearP2Y = 0;
    s.inSlider = false;
    for (const sl of this.sliders) {
      if (s.upper === sl.upper && squareModulus(sl.shape.middle, s.position) <= sl.squareInfluenceDistance) {
        const d = simpleDistance(s.position, sl.shape, this.near);
        if (d + s.r <= sl.effectDistance) {
          this.current(s, sl);
          slideX = this.flow.x;
          slideY = this.flow.y;
          s.inSlider = true;
          if (sl.underwater) s.underwater = true;
          break;
        } else if (this.near.p2 && d <= sl.effectDistance + 50) {
          const ed = satMinDelta(d - sl.effectDistance - s.r);
          const direction = atan2P(sl.shape.p2, s.position);
          const weight = 10000 / square(ed);
          sincos(direction);
          nearP2X += p.obstacleMultiplier * weight * sc.cos;
          nearP2Y += p.obstacleMultiplier * weight * sc.sin;
        }
      }
    }
    const mudMultiplier = this.mud(s);
    if (!s.inSlider && this.inMud) {
      deltaX += nearP2X;
      deltaY += nearP2Y;
    }

    const b = this.border;
    if (s.position.x <= b.effectDistance) deltaX += (p.obstacleMultiplier * b.multiplier) / pow(s.position.x, b.exponent);
    else if (this.size.x - s.position.x <= b.effectDistance) deltaX -= (p.obstacleMultiplier * b.multiplier) / pow(this.size.x - s.position.x, b.exponent);
    if (s.position.y <= b.effectDistance) deltaY += (p.obstacleMultiplier * b.multiplier) / pow(s.position.y, b.exponent);
    else if (this.size.y - s.position.y <= b.effectDistance) deltaY -= (p.obstacleMultiplier * b.multiplier) / pow(this.size.y - s.position.y, b.exponent);

    let mod = satThreshold(p.modulusThreshold, top, modulusV(deltaX, deltaY));
    s.directionDelta = angleNormalize(atan2(deltaY, deltaX) - s.orientation);
    let direction = s.orientation + sign(s.directionDelta) * satThreshold(p.orientationThreshold, p.orientationSaturation, Math.abs(s.directionDelta));
    if (s.inSlider) {
      sincos(direction);
      const nx = mod * sc.cos + slideX;
      const ny = mod * sc.sin + slideY;
      mod = modulusV(nx, ny);
      s.directionDelta = angleNormalize(atan2(ny, nx) - s.orientation);
      direction = s.orientation + s.directionDelta;
    }
    mod *= mudMultiplier;
    sincos(direction);
    s.proposedPosition = {
      x: sat(s.r, this.size.x - s.r, s.position.x + mod * sc.cos),
      y: sat(s.r, this.size.y - s.r, s.position.y + mod * sc.sin),
    };
    s.proposedOrientation = direction;
    s.proposedUpper = this.layerAt(s, s.proposedPosition);
  }
}
