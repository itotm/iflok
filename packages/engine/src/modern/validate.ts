// The checks of a modern level, in the style of validateLevel (userlevel.ts):
// errors make the level unplayable, warnings are shown to the author.
//
// Reachability is checked per animal class (D66): every class that has to
// reach a pen gets its own grid, with the capsules it feels (the closers of
// gaps narrower than its passable width) and its radius; the cows and the
// wolf need not reach anything. The dog and the bones use the dog's grid.

import type { Catalog, Point } from "../level.ts";
import type { AnimalKind, ModernLevel } from "./format.ts";
import { MODERN_LIMITS } from "./format.ts";
import { buildScene, type Scene } from "./scene.ts";
import { OBSTACLE_ANIMALS, animalRadius } from "./animals.ts";
import { DOG_RADIUS, passWidthFor } from "./rules.ts";
import type { Capsule } from "./footprint.ts";
import { distToSeg } from "./geom.ts";

export type ModernIssueCode =
  | "noDog" | "manyDogs" | "noPen" | "noSheep" | "outside" | "onEdge" | "inObstacle" | "inPen" | "penSmall"
  | "unreachable" | "dogUnreachable" | "bonusPoints" | "bonusInPen" | "bonusUnreachable" | "goldOrder" | "manyAnimals"
  | "narrowGap" | "penNarrow" | "tooComplex";

export interface ModernIssue {
  code: ModernIssueCode;
  severity: "error" | "warning";
  /** what it is about: an element (by id; `other` for a gap between two), an animal, a dog or a bone (by index) */
  ref?: { element?: number; other?: number; animal?: number; dog?: number; bonus?: number; point?: number };
  /** where, for the editor to show it */
  at?: Point;
  /** narrowGap, penNarrow: free width of the gap; unreachable: the animal class */
  width?: number;
  kind?: AnimalKind;
}

const MANY_ANIMALS = 300;
const STEP = 8;

/** the cells of the ground an animal of radius r (that feels the gaps under w) can stand in, and a flood from some circles */
export function reachGrid(size: Point, capsules: Capsule[], r: number, w: number) {
  const cols = Math.ceil(size.x / STEP);
  const rows = Math.ceil(size.y / STEP);
  const free = new Uint8Array(cols * rows).fill(1);
  for (const c of capsules) {
    if (c.upper || c.gap >= w) continue;
    const R = c.r + r;
    const i1 = Math.max(0, Math.floor((Math.min(c.x1, c.x2) - R) / STEP));
    const i2 = Math.min(cols - 1, Math.floor((Math.max(c.x1, c.x2) + R) / STEP));
    const j1 = Math.max(0, Math.floor((Math.min(c.y1, c.y2) - R) / STEP));
    const j2 = Math.min(rows - 1, Math.floor((Math.max(c.y1, c.y2) + R) / STEP));
    for (let j = j1; j <= j2; j++) {
      for (let i = i1; i <= i2; i++) {
        const x = Math.min(size.x - 1, i * STEP + STEP / 2);
        const y = Math.min(size.y - 1, j * STEP + STEP / 2);
        if (distToSeg(x, y, c.x1, c.y1, c.x2, c.y2) < R) free[j * cols + i] = 0;
      }
    }
  }
  const cell = (p: Point): number => {
    const i = Math.floor(p.x / STEP);
    const j = Math.floor(p.y / STEP);
    return i < 0 || j < 0 || i >= cols || j >= rows ? -1 : j * cols + i;
  };
  const flood = (from: (Point & { r: number })[]): Uint8Array => {
    const seen = new Uint8Array(cols * rows);
    const queue: number[] = [];
    for (const o of from) {
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          const k = j * cols + i;
          const x = i * STEP + STEP / 2 - o.x;
          const y = j * STEP + STEP / 2 - o.y;
          if (free[k] && !seen[k] && x * x + y * y <= o.r * o.r) {
            seen[k] = 1;
            queue.push(k);
          }
        }
      }
    }
    for (let q = 0; q < queue.length; q++) {
      const k = queue[q];
      const i = k % cols;
      const j = (k - i) / cols;
      const next = [i > 0 ? k - 1 : -1, i < cols - 1 ? k + 1 : -1, j > 0 ? k - cols : -1, j < rows - 1 ? k + cols : -1];
      for (const n of next) {
        if (n >= 0 && free[n] && !seen[n]) {
          seen[n] = 1;
          queue.push(n);
        }
      }
    }
    return seen;
  };
  /**
   * is the place where an animal stands connected to a flood? Close to a wall
   * the centre of its own cell may be too near for it: then the cells around
   * count (none of them can be on the other side: they are nearer than twice the radius)
   */
  const connected = (seen: Uint8Array, p: Point): boolean => {
    const c = cell(p);
    if (c < 0 || seen[c]) return true;
    if (free[c]) return false;
    const i = c % cols;
    const j = (c - i) / cols;
    for (let y = Math.max(0, j - 1); y <= Math.min(rows - 1, j + 1); y++) {
      for (let x = Math.max(0, i - 1); x <= Math.min(cols - 1, i + 1); x++) if (seen[y * cols + x]) return true;
    }
    return false;
  };
  return { cell, flood, free, connected };
}

/** the problems of a modern level; with errors it cannot be played */
export function validateModernLevel(level: ModernLevel, classic: Catalog, given?: Scene): ModernIssue[] {
  const scene = given ?? buildScene(level, classic);
  const f = scene.footprint;
  const issues: ModernIssue[] = [];
  const err = (code: ModernIssueCode, more: Omit<ModernIssue, "code" | "severity"> = {}) => issues.push({ code, severity: "error", ...more });
  const warn = (code: ModernIssueCode, more: Omit<ModernIssue, "code" | "severity"> = {}) => issues.push({ code, severity: "warning", ...more });
  const size = level.size;
  const goals = f.goals;

  const penned = level.animals.map((a, index) => ({ a, index })).filter((e) => !OBSTACLE_ANIMALS.has(e.a.kind));
  if (level.dogs.length === 0) err("noDog");
  if (level.dogs.length > 1) warn("manyDogs");
  if (goals.length === 0) err("noPen");
  if (penned.length === 0) err("noSheep");
  if (level.animals.length + level.dogs.length > MANY_ANIMALS) warn("manyAnimals");
  if (f.capsules.length > MODERN_LIMITS.capsules) err("tooComplex");

  const feels = (c: Capsule, r: number) => !c.upper && c.gap < passWidthFor(r);
  const actors = [
    ...level.animals.map((a, index) => ({ ref: { animal: index }, p: { x: a.x, y: a.y }, r: animalRadius(a.kind, classic), penned: !OBSTACLE_ANIMALS.has(a.kind) })),
    ...level.dogs.map((d, index) => ({ ref: { dog: index }, p: { x: d.x, y: d.y }, r: DOG_RADIUS, penned: false })),
  ];
  for (const a of actors) {
    const out = Math.max(-a.p.x, -a.p.y, a.p.x - size.x, a.p.y - size.y);
    if (out > a.r) err("outside", { ref: a.ref, at: a.p });
    else if (out > -a.r) warn("onEdge", { ref: a.ref, at: a.p });
    if (f.capsules.some((c) => feels(c, a.r) && distToSeg(a.p.x, a.p.y, c.x1, c.y1, c.x2, c.y2) < c.r + a.r)) err("inObstacle", { ref: a.ref, at: a.p });
    if (a.penned && goals.some((g) => (a.p.x - g.x) * (a.p.x - g.x) + (a.p.y - g.y) * (a.p.y - g.y) <= g.r * g.r)) warn("inPen", { ref: a.ref, at: a.p });
  }

  // the pens must hold the flock: an animal takes about three times its own area
  const penArea = goals.reduce((s, g) => s + Math.PI * g.r * g.r, 0);
  const flockArea = penned.reduce((s, e) => {
    const r = animalRadius(e.a.kind, classic);
    return s + 3 * Math.PI * r * r;
  }, 0);
  if (goals.length && flockArea > penArea) warn("penSmall");

  // gaps the rules left open between elements: a trap for the animals wider than the gap
  const widths = [...scene.widths.byKind.values(), passWidthFor(DOG_RADIUS)];
  for (const g of f.flags) {
    if (!widths.some((w) => g.d < w)) continue;
    const at = { x: (g.p.x + g.q.x) / 2, y: (g.p.y + g.q.y) / 2 };
    if (g.kind === "penNarrow") warn("penNarrow", { ref: { element: g.a }, at, width: g.d });
    else warn("narrowGap", { ref: { element: g.a, other: g.b }, at, width: g.d });
  }

  level.bonuses.forEach((b, index) => {
    if (b.points.length !== 5) err("bonusPoints", { ref: { bonus: index } });
    b.points.forEach((p, point) => {
      if (goals.some((g) => (p.x - g.x) * (p.x - g.x) + (p.y - g.y) * (p.y - g.y) <= g.r * g.r)) warn("bonusInPen", { ref: { bonus: index, point }, at: p });
    });
  });
  const [easy, normal, hard] = level.timeForGold;
  if (!(easy >= normal && normal >= hard)) warn("goldOrder");

  // reachability, per class that has to reach a pen, and for the dog
  if (goals.length && issues.every((i) => i.severity !== "error" || i.code === "noSheep" || i.code === "noDog")) {
    const classes = new Map<AnimalKind, number[]>();
    for (const e of penned) {
      if (!classes.has(e.a.kind)) classes.set(e.a.kind, []);
      classes.get(e.a.kind)!.push(e.index);
    }
    for (const [kind, list] of classes) {
      const r = animalRadius(kind, classic);
      const grid = reachGrid(size, f.capsules, r - 1, passWidthFor(r)); // a little less than the animal: the grid is coarse
      const reached = grid.flood(goals);
      for (const index of list) {
        if (!grid.connected(reached, level.animals[index])) warn("unreachable", { ref: { animal: index }, at: { x: level.animals[index].x, y: level.animals[index].y }, kind });
      }
    }
    const dogGrid = reachGrid(size, f.capsules, DOG_RADIUS - 1, passWidthFor(DOG_RADIUS));
    const reached = dogGrid.flood(goals);
    level.dogs.forEach((d, index) => {
      if (!dogGrid.connected(reached, d)) warn("dogUnreachable", { ref: { dog: index }, at: { x: d.x, y: d.y } });
    });
    level.bonuses.forEach((b, index) => {
      b.points.forEach((p, point) => {
        const c = dogGrid.cell(p);
        if (c >= 0 && !reached[c]) warn("bonusUnreachable", { ref: { bonus: index, point }, at: p });
      });
    });
  }
  return issues;
}
