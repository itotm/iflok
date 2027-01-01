// A dog that plays the modern levels by itself: it tells whether a level can
// be won, and how long it takes. Used by modern-levels.ts to check the campaign and
// to set its times; it is not part of the site.
//
// For every kind of animal it knows the way to the nearest pen from every
// point (walls, mud, streams and bridges included). A move is "get behind
// that animal and push it along its way"; every few steps the dog tries a
// number of moves on copies of the game, a couple of seconds ahead, and keeps
// the one that leaves the animals nearest to the pen. The copies have other
// random numbers than the game: it does not see the future.

import { modern, type Catalog, type Difficulty, type Point } from "../packages/engine/src/index.ts";

const CELL = 8;
const { distToSeg } = modern.geom;
type World = modern.ModernWorld;
type Capsule = modern.Capsule;

const cross = (a: Point, b: Point, c: Point, d: Point): boolean => {
  const o = (p: Point, q: Point, r: Point) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
};

/** steps of a path on the grid: the 8 neighbours and longer, slanted ones (a strong stream is crossed at a slant) */
const MOVES: [number, number][] = [];
for (const [a, b] of [[1, 0], [1, 1], [2, 1], [3, 1]]) {
  for (const [x, y] of [[a, b], [b, a]]) for (const sx of [1, -1]) for (const sy of [1, -1]) {
    const m: [number, number] = [x * sx, y * sy];
    if (!MOVES.some((k) => k[0] === m[0] && k[1] === m[1])) MOVES.push(m);
  }
}

/** the ground as an actor of radius r feels it, on two layers (the ground and the decks of the bridges) */
export class Ground {
  readonly cols: number;
  readonly rows: number;
  readonly n: number;
  /** per node: 0 blocked, 1 tight, 2 open */
  readonly free: Uint8Array;
  private gates: { a: Point; b: Point; mid: Point }[];
  private nearGate: Uint8Array;

  constructor(scene: modern.Scene, size: Point, r: number, pass: number) {
    this.cols = Math.ceil(size.x / CELL);
    this.rows = Math.ceil(size.y / CELL);
    this.n = this.cols * this.rows;
    const f = scene.footprint;
    this.free = new Uint8Array(this.n * 2).fill(2);
    this.gates = f.gates.map((g, i) => {
      const o = f.gates[i % 2 ? i - 1 : i + 1];
      return { a: { x: g.x1, y: g.y1 }, b: { x: g.x2, y: g.y2 }, mid: { x: (g.x1 + g.x2 + o.x1 + o.x2) / 4, y: (g.y1 + g.y2 + o.y1 + o.y2) / 4 } };
    });
    this.nearGate = new Uint8Array(this.n);
    const mark = (c: Capsule) => {
      const R = c.r + r + 9;
      const base = c.upper ? this.n : 0;
      for (let j = Math.max(0, Math.floor((Math.min(c.y1, c.y2) - R) / CELL)); j <= Math.min(this.rows - 1, (Math.max(c.y1, c.y2) + R) / CELL); j++) {
        for (let i = Math.max(0, Math.floor((Math.min(c.x1, c.x2) - R) / CELL)); i <= Math.min(this.cols - 1, (Math.max(c.x1, c.x2) + R) / CELL); i++) {
          const d = distToSeg((i + 0.5) * CELL, (j + 0.5) * CELL, c.x1, c.y1, c.x2, c.y2) - c.r;
          const k = base + j * this.cols + i;
          if (d < r - 0.5) this.free[k] = 0;
          else if (d < r + 9 && this.free[k]) this.free[k] = 1;
        }
      }
    };
    for (const c of f.capsules) if (c.gap < pass) mark(c);
    for (let k = 0; k < this.n; k++) {
      const p = this.at(k);
      if (p.x < r || p.y < r || p.x > size.x - r || p.y > size.y - r) this.free[k] = this.free[k + this.n] = Math.min(this.free[k], 1);
      for (const g of this.gates) if (distToSeg(p.x, p.y, g.a.x, g.a.y, g.b.x, g.b.y) < 4 * CELL) this.nearGate[k] = 1;
    }
  }

  at(k: number): Point {
    const c = k % this.n;
    return { x: ((c % this.cols) + 0.5) * CELL, y: (Math.floor(c / this.cols) + 0.5) * CELL };
  }

  node(p: Point, upper: boolean): number {
    const i = Math.max(0, Math.min(this.cols - 1, Math.floor(p.x / CELL)));
    const j = Math.max(0, Math.min(this.rows - 1, Math.floor(p.y / CELL)));
    return (upper ? this.n : 0) + j * this.cols + i;
  }

  /** the node where a move from node k ends, or -1: blocked; through a gate the layer changes */
  move(k: number, dx: number, dy: number): number {
    const base = k >= this.n ? this.n : 0;
    const c = k - base;
    const i = c % this.cols;
    const j = (c - i) / this.cols;
    const x = i + dx;
    const y = j + dy;
    if (x < 0 || y < 0 || x >= this.cols || y >= this.rows) return -1;
    let to = y * this.cols + x;
    let layer = base;
    if (this.nearGate[c]) {
      const a = this.at(k);
      const b = this.at(to);
      // through a gate towards the middle of the bridge: on the deck; the other way: on the ground
      for (const g of this.gates) if (cross(a, b, g.a, g.b)) layer = Math.hypot(b.x - g.mid.x, b.y - g.mid.y) < Math.hypot(a.x - g.mid.x, a.y - g.mid.y) ? this.n : 0;
    }
    const n = Math.max(Math.abs(dx), Math.abs(dy));
    for (let s = 1; s < n; s++) if (!this.free[base + (j + Math.round((dy * s) / n)) * this.cols + i + Math.round((dx * s) / n)]) return -1;
    to += layer;
    return this.free[to] ? to : -1;
  }

  /** the nodes from which the move (dx, dy) ends in node k */
  from(k: number, dx: number, dy: number): number[] {
    const c = k % this.n;
    const i = (c % this.cols) - dx;
    const j = Math.floor(c / this.cols) - dy;
    if (i < 0 || j < 0 || i >= this.cols || j >= this.rows) return [];
    const q = j * this.cols + i;
    const out: number[] = [];
    if (this.free[q] && this.move(q, dx, dy) === k) out.push(q);
    if ((k >= this.n || this.nearGate[q]) && this.free[q + this.n] && this.move(q + this.n, dx, dy) === k) out.push(q + this.n);
    return out;
  }

  /** can the actor go straight from a to b on this layer? wide: without brushing past anything on the way */
  straight(a: Point, b: Point, upper: boolean, wide = false): boolean {
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    const base = upper ? this.n : 0;
    for (let s = 6; s < l; s += 6) {
      const v = this.free[base + this.node({ x: a.x + ((b.x - a.x) * s) / l, y: a.y + ((b.y - a.y) * s) / l }, false)];
      if (!v || (wide && v === 1 && s > 16 && s < l - 16)) return false;
    }
    for (const g of this.gates) if (cross(a, b, g.a, g.b)) return false;
    return true;
  }
}

/** a binary heap of nodes by cost */
class Heap {
  private k: number[] = [];
  private c: number[] = [];
  get size(): number { return this.k.length; }
  push(k: number, c: number): void {
    let i = this.k.length;
    this.k.push(k);
    this.c.push(c);
    while (i) {
      const p = (i - 1) >> 1;
      if (this.c[p] <= c) break;
      this.k[i] = this.k[p];
      this.c[i] = this.c[p];
      i = p;
    }
    this.k[i] = k;
    this.c[i] = c;
  }
  pop(): [number, number] {
    const out: [number, number] = [this.k[0], this.c[0]];
    const k = this.k.pop()!;
    const c = this.c.pop()!;
    const n = this.k.length;
    if (n) {
      let i = 0;
      for (;;) {
        let m = 2 * i + 1;
        if (m >= n) break;
        if (m + 1 < n && this.c[m + 1] < this.c[m]) m++;
        if (this.c[m] >= c) break;
        this.k[i] = this.k[m];
        this.c[i] = this.c[m];
        i = m;
      }
      this.k[i] = k;
      this.c[i] = c;
    }
    return out;
  }
}

/** a search from a goal outwards, which goes on when it is asked about a place farther away: the nodes wait in a list per cost */
interface Field {
  f: Int16Array;
  waiting: number[][];
  /** every node up to this cost is final */
  upTo: number;
}

/** how long an animal takes to the nearest pen from every node, in steps, and where it goes next */
export interface Ways {
  ground: Ground;
  cost: Float64Array;
  next: Int32Array;
}

export function waysHome(world: World, r: number, pass: number, speed: number, at: { swims?: boolean; wallows?: boolean } = {}): Ways {
  const g = new Ground(world.scene, world.size, r, pass);
  const f = world.scene.footprint;
  const total = g.n * 2;
  // the current and the mud of every node of the ground
  const sx = new Float32Array(g.n);
  const sy = new Float32Array(g.n);
  const slow = new Uint8Array(g.n);
  const inPoly = modern.geom.pointInPoly;
  for (let k = 0; k < g.n; k++) {
    const p = g.at(k);
    for (const z of f.zones) {
      if (z.kind === "deck" || (z.kind === "pond" ? at.swims : at.wallows)) continue;
      if (z.shape === "circle" ? Math.hypot(p.x - z.x, p.y - z.y) < z.r : inPoly(p, z.outer) && !z.holes.some((h) => inPoly(p, h))) slow[k] = 1;
    }
    let near = Infinity;
    for (const s of f.streams) {
      for (let i = 0; i + 1 < s.pts.length; i++) {
        const a = s.pts[i];
        const b = s.pts[i + 1];
        const d = distToSeg(p.x, p.y, a.x, a.y, b.x, b.y);
        if (d + r <= s.effectDistance + 1 && d < near) {
          near = d;
          const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
          sx[k] = ((b.x - a.x) / l) * s.strength;
          sy[k] = ((b.y - a.y) / l) * s.strength;
        }
      }
    }
  }
  const time = (k: number, dx: number, dy: number): number => {
    const l = Math.hypot(dx, dy);
    let v = speed;
    if (k < g.n) {
      if (sx[k] || sy[k]) {
        const par = (sx[k] * dx + sy[k] * dy) / l;
        const perp = (sx[k] * dy - sy[k] * dx) / l;
        if (Math.abs(perp) >= speed) return Infinity;
        v = Math.sqrt(speed * speed - perp * perp) + par;
        if (v < 0.5) return Infinity;
      }
      if (slow[k]) v *= 0.33;
    }
    return ((l * CELL) / v) * (g.free[k] === 1 ? 1.6 : 1);
  };
  // from the pens outwards, along the moves turned round
  const cost = new Float64Array(total).fill(Infinity);
  const next = new Int32Array(total).fill(-1);
  const heap = new Heap();
  for (const o of f.goals) {
    for (let k = 0; k < g.n; k++) {
      const p = g.at(k);
      const d = Math.hypot(p.x - o.x, p.y - o.y);
      if (d < o.r * 0.55 && g.free[k]) {
        cost[k] = d / speed / 4;
        heap.push(k, cost[k]);
      }
    }
  }
  // the moves that arrive at a node: the gates make them differ from those that leave, so they are all listed once
  const into: number[][] = Array.from({ length: total }, () => []);
  for (let k = 0; k < total; k++) {
    if (!g.free[k]) continue;
    for (let m = 0; m < MOVES.length; m++) {
      const to = g.move(k, MOVES[m][0], MOVES[m][1]);
      if (to >= 0) into[to].push(k, m);
    }
  }
  while (heap.size) {
    const [k, c] = heap.pop();
    if (c > cost[k]) continue;
    const list = into[k];
    for (let i = 0; i < list.length; i += 2) {
      const from = list[i];
      const t = c + time(from, MOVES[list[i + 1]][0], MOVES[list[i + 1]][1]);
      if (t < cost[from] - 1e-9) {
        cost[from] = t;
        next[from] = k;
        heap.push(from, t);
      }
    }
  }
  return { ground: g, cost, next };
}

/** a copy of a game to try a move on, with its own random numbers */
function copyWorld(w: World, seed: number): World {
  const c = Object.assign(Object.create(Object.getPrototypeOf(w)) as World, w);
  const copy = <T extends object>(o: T): T => Object.assign(Object.create(Object.getPrototypeOf(o)) as T, o);
  c.sheep = w.sheep.map(copy);
  c.dogs = w.dogs.map(copy);
  c.bonuses = w.bonuses.map(copy);
  const inside = c as unknown as Record<"kinds" | "starts" | "remains" | "wolfAway" | "wolfRest", unknown[]>;
  for (const k of ["kinds", "starts", "remains", "wolfAway", "wolfRest"] as const) inside[k] = [...inside[k]];
  c.offset = { ...w.offset };
  const rng = copy(w.rng);
  for (let i = 0; i < 1 + (seed % 7); i++) rng.next();
  (c as unknown as { rng: unknown }).rng = rng;
  return c;
}

interface Move {
  /** actor index of the animal to push */
  who: number;
  /** how far behind it, and turned by how much */
  back: number;
  turn: number;
}

export interface HerdOptions {
  /** steps between two decisions, steps looked ahead, animals considered */
  every?: number;
  ahead?: number;
  targets?: number;
}

export class Herder {
  readonly world: World;
  private ways = new Map<string, Ways>();
  private dogGround: Ground;
  /** per goal: the cost to it from the nodes around, as far out as it was needed until now */
  private fields = new Map<number, Field>();
  /** the nodes that lead into each node with one of the 8 short moves, 16 per node at most: where its list starts, and the lists (node, cost) */
  private intoAt: Int32Array;
  private into: Int32Array;
  private move: Move | null = null;
  private every: number;
  private ahead: number;
  private targets: number;
  private seed = 1;
  /** the nodes the dog can get to */
  private reach: Uint8Array;
  /** where the dog was when it last moved, and when: to notice that it is stuck */
  private lastAt: Point = { x: -99, y: -99 };
  private lastMoved = 0;
  private stall = 40;
  private stallAt: Point = { x: -999, y: -999 };
  private until = 0;

  constructor(world: World, shared?: Map<string, Ways>, o: HerdOptions = {}) {
    this.world = world;
    if (shared) this.ways = shared;
    this.dogGround = new Ground(world.scene, world.size, 10, modern.passWidthFor(10));
    const g = this.dogGround;
    this.reach = new Uint8Array(g.n * 2);
    const queue = [g.node(world.dogs[0].position, false)];
    this.reach[queue[0]] = 1;
    for (let q = 0; q < queue.length; q++) {
      for (let m = 0; m < 8; m++) {
        const to = g.move(queue[q], MOVES[m][0], MOVES[m][1]);
        if (to >= 0 && !this.reach[to]) {
          this.reach[to] = 1;
          queue.push(to);
        }
      }
    }
    this.intoAt = new Int32Array(g.n * 2 + 1);
    const into: number[] = [];
    for (let k = 0; k < g.n * 2; k++) {
      this.intoAt[k] = into.length;
      if (g.free[k]) for (let m = 0; m < 8; m++) for (const from of g.from(k, MOVES[m][0], MOVES[m][1])) into.push(from, (m < 4 ? 2 : 3) * (g.free[from] === 1 ? 3 : 1));
    }
    this.intoAt[g.n * 2] = into.length;
    this.into = Int32Array.from(into);
    // with a large flock it thinks less often: a decision costs as much as the animals are many
    const many = world.sheep.length > 20;
    this.every = o.every ?? (many ? 12 : 8);
    this.ahead = o.ahead ?? 48;
    this.targets = o.targets ?? (many ? 4 : 5);
  }

  private waysOf(w: World, i: number): Ways {
    const s = w.sheep[i];
    const kind = w.kinds[i];
    const key = `${kind}:${w.difficulty}`;
    let v = this.ways.get(key);
    if (!v) {
      const speed = w.catalog.sheep[kind].params![w.difficulty - 1].modulusSaturation;
      this.ways.set(key, (v = waysHome(w, s.r, modern.passWidthFor(s.r), speed, { swims: modern.SWIMMERS.has(kind), wallows: modern.MUD_LOVERS.has(kind) })));
    }
    return v;
  }

  /** steps an animal still needs to the pen */
  private left(w: World, i: number): number {
    const s = w.sheep[i];
    if (s.inObjective) return 0;
    const v = this.waysOf(w, i);
    let c = v.cost[v.ground.node(s.position, s.upper)];
    if (c === Infinity) {
      // next to a wall the centre of its cell may be too near: the best of those around
      for (const [dx, dy] of MOVES) c = Math.min(c, v.cost[v.ground.node({ x: s.position.x + dx * CELL, y: s.position.y + dy * CELL }, s.upper)] + 4);
    }
    return Math.min(c, 3000);
  }

  /** the direction an animal has to go */
  private heading(w: World, i: number): Point {
    const s = w.sheep[i];
    const v = this.waysOf(w, i);
    let k = v.ground.node(s.position, s.upper);
    if (v.next[k] < 0) {
      let best = Infinity;
      for (const [dx, dy] of MOVES) {
        const q = v.ground.node({ x: s.position.x + dx * CELL, y: s.position.y + dy * CELL }, s.upper);
        if (v.cost[q] < best) {
          best = v.cost[q];
          k = q;
        }
      }
    }
    // as far ahead as it can go straight, up to about 50 points
    let p = v.ground.at(k);
    for (let n = 0; n < 7; n++) {
      const to = v.next[k];
      if (to < 0) break;
      const q = v.ground.at(to);
      if (n > 1 && !v.ground.straight(s.position, q, s.upper)) break;
      p = q;
      k = to;
      if (Math.hypot(p.x - s.position.x, p.y - s.position.y) > 50) break;
    }
    const l = Math.hypot(p.x - s.position.x, p.y - s.position.y);
    if (l < 1) return { x: 1, y: 0 };
    return { x: (p.x - s.position.x) / l, y: (p.y - s.position.y) / l };
  }

  /** the next point the dog runs to for getting to p: straight, or along the shortest way round the obstacles */
  private towards(w: World, p: Point): Point {
    const d = w.dogs[0];
    const g = this.dogGround;
    if (g.straight(d.position, p, d.upper, true)) return p;
    const goal = g.node({ x: Math.floor(p.x / 24) * 24 + 12, y: Math.floor(p.y / 24) * 24 + 12 }, false);
    const start = g.node(d.position, d.upper);
    let field = this.fields.get(goal);
    if (!field) {
      const first = [goal, g.node(p, false)].filter((k) => g.free[k]);
      field = { f: new Int16Array(g.n * 2).fill(-1), waiting: [first], upTo: -1 };
      for (const k of first) field.f[k] = 0;
      if (this.fields.size > 1500) this.fields.clear();
      this.fields.set(goal, field);
    }
    // along the moves turned round, until the dog is reached; brushing past things costs more
    const { f, waiting } = field;
    while (field.upTo + 1 < waiting.length && (f[start] < 0 || f[start] > field.upTo)) {
      const c = ++field.upTo;
      const nodes = waiting[c];
      if (!nodes) continue;
      for (const k of nodes) {
        if (f[k] !== c) continue;
        for (let q = this.intoAt[k]; q < this.intoAt[k + 1]; q += 2) {
          const from = this.into[q];
          const t = c + this.into[q + 1];
          if (t < 32000 && (f[from] < 0 || t < f[from])) {
            f[from] = t;
            (waiting[t] ??= []).push(from);
          }
        }
      }
      waiting[c] = [];
    }
    let k = start;
    let at = d.position;
    for (let n = 0; n < 12; n++) {
      let best = f[k] < 0 ? 32000 : f[k];
      let to = -1;
      for (let m = 0; m < 8; m++) {
        const q = g.move(k, MOVES[m][0], MOVES[m][1]);
        if (q >= 0 && f[q] >= 0 && f[q] < best) {
          best = f[q];
          to = q;
        }
      }
      if (to < 0) break;
      const q = g.at(to);
      if (n && !g.straight(d.position, q, d.upper, true)) {
        if (n < 2) at = q;
        break;
      }
      at = q;
      k = to;
    }
    return at === d.position ? p : at;
  }

  /** where the dog runs for a move, now */
  private aim(w: World, m: Move): Point | null {
    const i = w.sheep.findIndex((s) => s.index === m.who);
    if (i < 0 || w.sheep[i].inObjective) return null;
    const s = w.sheep[i];
    const d = w.dogs[0].position;
    const h = this.heading(w, i);
    const a = Math.atan2(-h.y, -h.x) + m.turn;
    let back = m.back + s.r - 10;
    // round the animal, not through it: at a distance, until the dog is on the right side
    const now = Math.atan2(d.y - s.position.y, d.x - s.position.x);
    const diff = Math.atan2(Math.sin(a - now), Math.cos(a - now));
    const far = Math.hypot(d.x - s.position.x, d.y - s.position.y);
    // (with a wall between them the circle leads nowhere: the shortest way goes round the wall)
    if (Math.abs(diff) > 0.9 && far < 170 && this.dogGround.straight(d, s.position, w.dogs[0].upper)) {
      const t = now + Math.sign(diff) * Math.min(Math.abs(diff), 0.6);
      const q = { x: s.position.x + Math.cos(t) * 128, y: s.position.y + Math.sin(t) * 128 };
      if (q.x > 10 && q.y > 10 && q.x < w.size.x - 10 && q.y < w.size.y - 10 && this.reach[this.dogGround.node(q, false)]) return q;
    }
    const g = this.dogGround;
    for (let n = 0; n < 9; n++) {
      const t = a + (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 0.3;
      const q = { x: s.position.x + Math.cos(t) * back, y: s.position.y + Math.sin(t) * back };
      q.x = Math.max(10, Math.min(w.size.x - 10, q.x));
      q.y = Math.max(10, Math.min(w.size.y - 10, q.y));
      if ((this.reach[g.node(q, false)] || (w.dogs[0].upper && this.reach[g.node(q, true)])) && Math.hypot(q.x - s.position.x, q.y - s.position.y) > s.r + 11) return q;
      if (n === 4) back += 24;
    }
    return d;
  }

  private act(w: World, m: Move | null): void {
    const p = m && this.aim(w, m);
    if (!p) w.step({ pressed: false });
    else {
      const q = this.towards(w, p);
      w.step({ pressed: true, screen: { x: q.x + w.offset.x, y: q.y + w.offset.y } });
    }
  }

  /** how far from the end the game is: less is better */
  private value(w: World): number {
    if (w.outcome === "success") return -1000;
    let sum = 0;
    let max = 0;
    w.sheep.forEach((s, i) => {
      if (s.movingObstacle) return;
      const t = this.left(w, i);
      sum += t + (s.inObjective ? 0 : 40);
      if (t > max) max = t;
    });
    return sum + max + 2000 * (this.world.sheep.length - w.sheep.length) + (w.outcome === "fail" && w.timeLeft > 0 ? 5000 : 0);
  }

  private decide(): void {
    const w = this.world;
    const d = w.dogs[0].position;
    const out = w.sheep.map((s, i) => ({ s, i })).filter(({ s }) => !s.movingObstacle && !s.inObjective)
      .map(({ s, i }) => ({ who: s.index, left: this.left(w, i), near: Math.hypot(s.position.x - d.x, s.position.y - d.y) }));
    if (!out.length) {
      this.move = null;
      return;
    }
    // the farthest from home, the nearest to the dog, the nearest to home, and the one being pushed
    const pick = new Set<number>();
    const far = [...out].sort((a, b) => b.left - a.left);
    const near = [...out].sort((a, b) => a.near - b.near);
    const home = [...out].sort((a, b) => a.left - b.left);
    if (this.move && out.some((o) => o.who === this.move!.who)) pick.add(this.move.who);
    for (let n = 0; pick.size < Math.min(this.targets, out.length); n++) for (const l of [near, far, home]) if (l[n] && pick.size < this.targets) pick.add(l[n].who);
    const moves: (Move | null)[] = [];
    for (const who of pick) {
      for (const [back, turn] of [[42, 0], [80, 0], [55, 0.55], [55, -0.55]]) moves.push({ who, back, turn });
    }
    let best = Infinity;
    let bestMove: Move | null = null;
    this.seed++;
    // stuck for a few seconds: something else for a while, whatever it is worth
    if (Math.hypot(d.x - this.lastAt.x, d.y - this.lastAt.y) > 25) {
      this.lastAt = { ...d };
      this.lastMoved = w.steps;
    } else if (w.steps - this.lastMoved > 75) {
      this.move = moves[(this.seed * 7) % moves.length];
      // longer and longer, if it keeps coming back to the same place
      this.stall = Math.hypot(d.x - this.stallAt.x, d.y - this.stallAt.y) < 60 ? Math.min(this.stall * 2, 240) : 40;
      this.stallAt = { ...d };
      this.until = w.steps + this.stall;
      this.lastMoved = w.steps;
      return;
    }
    for (const m of moves) {
      const c = copyWorld(w, this.seed);
      let sum = 0;
      for (let n = 0; n < this.ahead && c.outcome === "playing"; n++) {
        this.act(c, m);
        if (n === this.ahead >> 1) sum += this.value(c) * 0.4;
      }
      sum += this.value(c) * (sum ? 0.6 : 1);
      // a little faithful to the animal it is after
      if (this.move && m && m.who === this.move.who) sum -= 14;
      if (sum < best) {
        best = sum;
        bestMove = m;
      }
    }
    this.move = bestMove;
  }

  step(): void {
    if (this.world.steps >= this.until && this.world.steps % this.every === 0 || (this.move && !this.world.sheep.some((s) => s.index === this.move!.who && !s.inObjective))) this.decide();
    this.act(this.world, this.move);
  }
}

export interface Played {
  won: boolean;
  seconds: number;
  penned: number;
  of: number;
  lost: number;
  /** the animals still out at the end, and where */
  out: string[];
}

/** plays a level to the end, or for at most `limit` seconds */
export function play(level: modern.ModernLevel, catalog: Catalog, difficulty: Difficulty, seed: number, o: HerdOptions & { scene?: modern.Scene; ways?: Map<string, Ways>; limit?: number; each?: (w: World) => void } = {}): Played {
  const scene = o.scene ?? modern.buildScene(level, catalog);
  const limit = o.limit ?? 600;
  const w = new modern.ModernWorld(level, catalog, difficulty, "touch", seed, { scene });
  w.timeLimit = limit;
  const h = new Herder(w, o.ways, o);
  while (w.outcome === "playing") {
    h.step();
    o.each?.(w);
  }
  return { won: w.outcome === "success", seconds: w.seconds, penned: w.sheepInObjective, of: w.objectiveNumber, lost: w.eaten, out: w.sheep.flatMap((s, i) => (s.movingObstacle || s.inObjective ? [] : [`${w.kinds[i]} ${Math.round(s.position.x)},${Math.round(s.position.y)}${s.upper ? " on a bridge" : ""}`])) };
}
