// Levels made with the editor (format 2). A level has the same elements as a
// classic one and runs on the same engine, with the catalog of the 2010 game
// built into the site: a file holds only its levels, so it stays small and a
// small level fits in a QR code. A level either keeps the hand-drawn images of
// the 2010 level it was copied from, or has no images and its scenery is drawn
// from its elements (walls, rocks, ponds, streams, bridges…).
//
// Everything that comes from a file or a link goes through sanitizeLevel():
// only known fields, finite numbers within bounds, types from the catalog.

import type { Catalog, Level, LevelStyle, Point, RockLook, Segment, WallLook } from "./level.ts";
import { sc, sincos } from "./detmath.ts";
import { isIntersectionCC, isIntersectionCS } from "./math.ts";
import { DISPLAY } from "./world.ts";

export interface UserPack {
  format: "iflok-levels";
  version: 2;
  name: string;
  levels: Level[];
}

export const LIMITS = {
  minWidth: DISPLAY.width,
  minHeight: DISPLAY.height,
  maxSide: 2048,
  /** elements of one kind in a level */
  maxItems: 1000,
  /** above this the game may slow down on phones (the flock is quadratic) */
  manyAnimals: 300,
  nameLength: 60,
  /** a level that waits more than an hour for gold is a mistake */
  maxGold: 3600,
} as const;

export const MUSIC = ["back1", "back2", "back3", "back4", "back5"] as const;
export const WALL_LOOKS: WallLook[] = ["wall", "fence", "none"];
export const ROCK_LOOKS: RockLook[] = ["rock", "tree", "none"];

/** the style every classic level shares */
export const CLASSIC_STYLE: LevelStyle = {
  borderExponent: 2,
  borderMultiplier: 100000,
  borderEffectDistance: 60,
  images: { timer: "timer.png", sheepArrow: "arrow_white.png", objectiveArrow: "arrow_red.png" },
  sounds: { timer: "timer" },
  timer: { x: 30, y: 30, totalR: 17.95, totalWidth: 3.3, objectiveR: 27.4, objectiveWidth: 1.5 },
};

/** the bonus of the classic levels: a bone, shown after 30 s in one of five points */
export const BONUS_DEFAULTS = { type: 1, showProbability: 0.00035, animation: "2" } as const;

/** the lists of elements of a level, as named in Level */
export const KINDS = [
  "sheep", "dogs", "linearObstacles", "circularObstacles", "foods", "muds", "objectives", "sliders", "gates", "statics", "bonuses",
  "decorations",
] as const;
export type Kind = (typeof KINDS)[number];

export function randomId(): string {
  let s = "";
  for (let i = 0; i < 16; i++) s += Math.floor(Math.random() * 36).toString(36);
  return s;
}

/** a new level: one screen, a dog, a pen and five sheep */
export function newLevel(name: string): Level {
  return {
    id: randomId(),
    number: 0,
    name,
    size: { x: 320, y: 480 },
    offset: { x: 0, y: 0 },
    images: { background: "", top: "" },
    sounds: { background: "back1" },
    timeForGold: [30, 30, 30],
    shadowOffset: { x: 3, y: 3 },
    rain: { enabled: false, density: 0 },
    style: structuredClone(CLASSIC_STYLE),
    sheep: [
      { x: 110, y: 330, type: "1", upper: false }, { x: 160, y: 310, type: "1", upper: false }, { x: 210, y: 330, type: "1", upper: false },
      { x: 135, y: 365, type: "1", upper: false }, { x: 185, y: 365, type: "1", upper: false },
    ],
    dogs: [{ x: 160, y: 430, type: "1", upper: false }],
    linearObstacles: [],
    circularObstacles: [],
    dangers: [],
    foods: [],
    muds: [],
    objectives: [{ x: 160, y: 120, r: 70 }],
    sliders: [],
    gates: [],
    statics: [],
    bonuses: [],
    decorations: [],
  };
}

/** a copy of a classic level to edit: the 2010 campaign itself never changes */
export function copyLevel(level: Level, name: string): Level {
  const copy = JSON.parse(JSON.stringify(level)) as Level; // plain data, also from reactive proxies
  copy.id = randomId();
  copy.number = 0;
  copy.name = name;
  copy.decorations ??= [];
  for (const o of copy.linearObstacles) o.look ??= "wall";
  for (const o of copy.circularObstacles) o.look ??= "rock";
  return copy;
}

/** where the camera starts: on the (first) dog, as close to the centre as the level allows */
export function startOffset(level: Level): Point {
  const d = level.dogs[0] ?? { x: level.size.x / 2, y: level.size.y / 2 };
  const clamp = (v: number, min: number) => Math.min(0, Math.max(min, v));
  return {
    x: Math.round(clamp(DISPLAY.width / 2 - d.x, DISPLAY.width - level.size.x)),
    y: Math.round(clamp(DISPLAY.height / 2 - d.y, DISPLAY.height - level.size.y)),
  };
}

// ---------------------------------------------------------------- sanitize

export type LevelErrorCode = "notLevel" | "notPack" | "badSize" | "tooLarge" | "badLink";

export class LevelError extends Error {
  readonly code: LevelErrorCode;
  constructor(code: LevelErrorCode) {
    super(code);
    this.code = code;
  }
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown, min: number, max: number, fallback: number): number =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
const coord = (v: unknown): number => num(v, -LIMITS.maxSide, 2 * LIMITS.maxSide, 0);
const radius = (v: unknown): number => num(v, 1, LIMITS.maxSide, 10);
const bool = (v: unknown): boolean => v === true || v === 1;
const pick = <T extends string>(v: unknown, values: readonly T[], fallback: T): T => (values.includes(v as T) ? (v as T) : fallback);
const list = (v: unknown): Record<string, unknown>[] => {
  if (!Array.isArray(v)) return [];
  if (v.length > LIMITS.maxItems) throw new LevelError("tooLarge");
  return v.filter(isObj);
};
const keyOf = (v: unknown, table: Record<string, unknown>, fallback: string): string =>
  typeof v === "string" && Object.hasOwn(table, v) ? v : fallback;
const IMAGE = /^l0[0-4]\d[bt]?\.png$/;

/** a clean level from untrusted data (a file, a link); throws LevelError when it is not a level */
export function sanitizeLevel(raw: unknown, catalog: Catalog): Level {
  if (!isObj(raw) || !isObj(raw.size)) throw new LevelError("notLevel");
  const w = Math.round(num(raw.size.x, 0, 1e9, 0));
  const h = Math.round(num(raw.size.y, 0, 1e9, 0));
  if (w < LIMITS.minWidth || h < LIMITS.minHeight || w > LIMITS.maxSide || h > LIMITS.maxSide) throw new LevelError("badSize");

  const sheepTypes = Object.fromEntries(Object.entries(catalog.sheep).filter(([, t]) => t.params));
  const images = isObj(raw.images) ? raw.images : {};
  const gold = Array.isArray(raw.timeForGold) ? raw.timeForGold : [];
  const sounds = isObj(raw.sounds) ? raw.sounds : {};
  const upper = (o: Record<string, unknown>) => bool(o.upper);
  const animal = (table: Record<string, unknown>) => (o: Record<string, unknown>) =>
    ({ x: coord(o.x), y: coord(o.y), type: keyOf(o.type, table, "1"), upper: upper(o) });
  const segment = (o: Record<string, unknown>) => ({ x1: coord(o.x1), y1: coord(o.y1), x2: coord(o.x2), y2: coord(o.y2) });
  const circle = (o: Record<string, unknown>) => ({ x: coord(o.x), y: coord(o.y), r: radius(o.r) });

  const level: Level = {
    id: typeof raw.id === "string" && /^[\w-]{1,40}$/.test(raw.id) ? raw.id : randomId(),
    number: 0,
    name: typeof raw.name === "string" ? raw.name.slice(0, LIMITS.nameLength) : "",
    size: { x: w, y: h },
    offset: { x: 0, y: 0 },
    images: {
      background: typeof images.background === "string" && IMAGE.test(images.background) ? images.background : "",
      top: typeof images.top === "string" && IMAGE.test(images.top) ? images.top : "",
    },
    sounds: { background: pick(sounds.background, MUSIC, "back1") },
    timeForGold: [0, 1, 2].map((i) => Math.round(num(gold[i], 1, LIMITS.maxGold, 30))) as [number, number, number],
    shadowOffset: { x: 3, y: 3 },
    rain: { enabled: false, density: 0 },
    style: structuredClone(CLASSIC_STYLE),
    sheep: list(raw.sheep).map(animal(sheepTypes)),
    dogs: list(raw.dogs).map(animal(catalog.dogs)),
    linearObstacles: list(raw.linearObstacles).map((o) =>
      ({ ...segment(o), type: keyOf(o.type, catalog.obstacles, "1"), upper: upper(o), look: pick(o.look, WALL_LOOKS, "wall") })),
    circularObstacles: list(raw.circularObstacles).map((o) =>
      ({ ...circle(o), type: keyOf(o.type, catalog.obstacles, "1"), upper: upper(o), look: pick(o.look, ROCK_LOOKS, "rock") })),
    dangers: [], // in the format but never used by the 2010 game
    foods: list(raw.foods).map((o) => ({ ...circle(o), type: keyOf(o.type, catalog.foods, "1"), upper: upper(o) })),
    muds: list(raw.muds).map((o) => ({ ...circle(o), type: keyOf(o.type, catalog.muds, "1"), upper: upper(o), underwater: bool(o.underwater) })),
    objectives: list(raw.objectives).map(circle),
    sliders: list(raw.sliders).map((o) =>
      ({ ...segment(o), type: keyOf(o.type, catalog.sliders, "1"), upper: upper(o), underwater: bool(o.underwater) })),
    gates: list(raw.gates).map(segment),
    statics: list(raw.statics).map((o) =>
      ({ x: coord(o.x), y: coord(o.y), z: o.z === 1 || o.z === 2 ? o.z : 0, animation: keyOf(o.animation, catalog.animations, "1") })),
    bonuses: list(raw.bonuses).map((o) => {
      const points = Array.isArray(o.points) ? o.points.filter(isObj).slice(0, 5).map((p) => ({ x: coord(p.x), y: coord(p.y) })) : [];
      return {
        upper: upper(o),
        type: BONUS_DEFAULTS.type,
        showProbability: num(o.showProbability, 0, 1, BONUS_DEFAULTS.showProbability),
        animation: keyOf(o.animation, catalog.animations, BONUS_DEFAULTS.animation),
        points,
      };
    }),
    decorations: list(raw.decorations)
      .filter((o) => typeof o.type === "string" && catalog.decorations && Object.hasOwn(catalog.decorations, o.type))
      .map((o) => ({
        type: o.type as string,
        x: coord(o.x),
        y: coord(o.y),
        angle: ((num(o.angle, -1e6, 1e6, 0) % 360) + 360) % 360,
        scale: num(o.scale, 0.25, 4, 1),
        solid: o.solid !== false && o.solid !== 0,
      })),
  };
  level.offset = startOffset(level);
  return level;
}

/** the levels of a pack file (format 2, or a format 1 pack such as classic.json) */
export function sanitizePack(raw: unknown, catalog: Catalog): UserPack {
  if (!isObj(raw)) throw new LevelError("notPack");
  if (raw.format !== "iflok-levels" || !Array.isArray(raw.levels)) {
    // a single level
    return { format: "iflok-levels", version: 2, name: "", levels: [sanitizeLevel(raw, catalog)] };
  }
  if (raw.levels.length > 200) throw new LevelError("tooLarge");
  return {
    format: "iflok-levels",
    version: 2,
    name: typeof raw.name === "string" ? raw.name.slice(0, LIMITS.nameLength) : "",
    levels: raw.levels.map((l) => sanitizeLevel(l, catalog)),
  };
}

export function makePack(name: string, levels: Level[]): UserPack {
  return { format: "iflok-levels", version: 2, name, levels: levels.map(stripLevel) };
}

/** what a file keeps of a level: the fields that sanitizeLevel reads back */
function stripLevel(l: Level): Level {
  const { dangers: _d, rain: _r, style: _s, shadowOffset: _o, offset: _f, number: _n, ...rest } = JSON.parse(JSON.stringify(l)) as Level; // not structuredClone: the level may be a Svelte proxy
  return rest as Level;
}

// ---------------------------------------------------------------- compact form, for links and QR codes

// Every element becomes an array of its values in a fixed order; trailing
// values equal to the default are dropped, booleans become 0/1, numbers are
// rounded to tenths (the scale of decorations to hundredths). With deflate on top, a small level is a few hundred bytes.

type Field = [name: string, fallback: unknown, decimals?: number];
const SCHEMA: Record<Exclude<Kind, "bonuses">, { key: string; fields: Field[] }> = {
  sheep: { key: "s", fields: [["x", 0], ["y", 0], ["type", "1"], ["upper", false]] },
  dogs: { key: "d", fields: [["x", 0], ["y", 0], ["type", "1"], ["upper", false]] },
  linearObstacles: { key: "l", fields: [["x1", 0], ["y1", 0], ["x2", 0], ["y2", 0], ["look", "wall"], ["upper", false], ["type", "1"]] },
  circularObstacles: { key: "c", fields: [["x", 0], ["y", 0], ["r", 10], ["look", "rock"], ["upper", false], ["type", "1"]] },
  foods: { key: "f", fields: [["x", 0], ["y", 0], ["r", 10], ["upper", false], ["type", "1"]] },
  muds: { key: "m", fields: [["x", 0], ["y", 0], ["r", 10], ["underwater", false], ["upper", false], ["type", "1"]] },
  objectives: { key: "o", fields: [["x", 0], ["y", 0], ["r", 10]] },
  sliders: { key: "r", fields: [["x1", 0], ["y1", 0], ["x2", 0], ["y2", 0], ["type", "1"], ["underwater", false], ["upper", false]] },
  gates: { key: "g", fields: [["x1", 0], ["y1", 0], ["x2", 0], ["y2", 0]] },
  statics: { key: "t", fields: [["x", 0], ["y", 0], ["z", 0], ["animation", "1"]] },
  decorations: { key: "e", fields: [["type", ""], ["x", 0], ["y", 0], ["angle", 0], ["scale", 1, 2], ["solid", true]] },
};

const round = (v: number, decimals = 1) => Math.round(v * 10 ** decimals) / 10 ** decimals;
const enc = (v: unknown, decimals?: number): unknown => (typeof v === "boolean" ? (v ? 1 : 0) : typeof v === "number" ? round(v, decimals) : v);

function trimDefaults(values: unknown[], fallbacks: unknown[]): unknown[] {
  let n = values.length;
  while (n > 0 && values[n - 1] === enc(fallbacks[n - 1])) n--;
  return values.slice(0, n);
}

export function toCompact(l: Level): Record<string, unknown> {
  const out: Record<string, unknown> = {
    v: 2,
    h: trimDefaults(
      [l.name, l.size.x, l.size.y, ...l.timeForGold.map(round), l.sounds.background, l.images.background, l.images.top],
      ["", 320, 480, 30, 30, 30, "back1", "", ""],
    ),
  };
  for (const [kind, { key, fields }] of Object.entries(SCHEMA)) {
    const items = (l[kind as keyof typeof SCHEMA] ?? []) as unknown as Record<string, unknown>[];
    if (items.length) out[key] = items.map((o) => trimDefaults(fields.map(([f, , decimals]) => enc(o[f], decimals)), fields.map(([, d]) => d)));
  }
  if (l.bonuses.length) {
    out.b = l.bonuses.map((b) => trimDefaults(
      [b.points.flatMap((p) => [round(p.x), round(p.y)]), enc(b.upper), b.showProbability, b.animation],
      [[], false, BONUS_DEFAULTS.showProbability, BONUS_DEFAULTS.animation],
    ));
  }
  return out;
}

export function fromCompact(c: unknown, catalog: Catalog): Level {
  if (!isObj(c) || c.v !== 2 || !Array.isArray(c.h)) throw new LevelError("badLink");
  const [name = "", w = 320, h = 480, g1 = 30, g2 = 30, g3 = 30, music = "back1", background = "", top = ""] = c.h as unknown[];
  const raw: Record<string, unknown> = {
    name, size: { x: w, y: h }, timeForGold: [g1, g2, g3], sounds: { background: music }, images: { background, top },
  };
  for (const [kind, { key, fields }] of Object.entries(SCHEMA)) {
    const items = c[key];
    if (!Array.isArray(items)) continue;
    if (items.length > LIMITS.maxItems) throw new LevelError("tooLarge");
    raw[kind] = items.filter(Array.isArray).map((a: unknown[]) =>
      Object.fromEntries(fields.map(([f, d], i) => [f, i < a.length ? a[i] : d])));
  }
  if (Array.isArray(c.b)) {
    raw.bonuses = c.b.filter(Array.isArray).slice(0, LIMITS.maxItems).map((a: unknown[]) => {
      const flat = Array.isArray(a[0]) ? (a[0] as unknown[]) : [];
      const points = [];
      for (let i = 0; i + 1 < flat.length && points.length < 5; i += 2) points.push({ x: flat[i], y: flat[i + 1] });
      return { points, upper: a[1] ?? false, showProbability: a[2] ?? BONUS_DEFAULTS.showProbability, animation: a[3] ?? BONUS_DEFAULTS.animation };
    });
  }
  return sanitizeLevel(raw, catalog);
}

// ---------------------------------------------------------------- decorations

/**
 * the level as the engine plays it: the effects of the decorations become
 * invisible elements (obstacles, food, mud, water, bridges), added after the
 * ones drawn in the editor
 */
export function expandDecorations(level: Level, catalog: Catalog): Level {
  const decorations = level.decorations ?? [];
  const types = catalog.decorations ?? {};
  if (!decorations.some((d) => d.solid && types[d.type]?.effects.length)) return level;
  const out: Level = {
    ...level,
    linearObstacles: [...level.linearObstacles],
    circularObstacles: [...level.circularObstacles],
    foods: [...level.foods],
    muds: [...level.muds],
    gates: [...level.gates],
  };
  const r1 = (v: number) => Math.round(v * 10) / 10;
  for (const d of decorations) {
    const t = types[d.type];
    if (!d.solid || !t) continue;
    sincos((d.angle * Math.PI) / 180);
    const cos = sc.cos;
    const sin = sc.sin;
    const k = d.scale;
    const at = (x: number, y: number): Point => ({ x: r1(d.x + (x * cos - y * sin) * k), y: r1(d.y + (x * sin + y * cos) * k) });
    const seg = (a: Point, b: Point): Segment => ({ x1: a.x, y1: a.y, x2: b.x, y2: b.y });
    for (const e of t.effects) {
      if (e.kind === "rock") {
        const p = at(e.x ?? 0, e.y ?? 0);
        out.circularObstacles.push({ ...p, r: r1(e.r * k), type: "1", upper: false, look: "none" });
      } else if (e.kind === "food") {
        out.foods.push({ x: d.x, y: d.y, r: r1(e.r * k), type: "1", upper: false });
      } else if (e.kind === "mud") {
        out.muds.push({ x: d.x, y: d.y, r: r1(e.r * k), type: "1", upper: false, underwater: !!e.water });
      } else {
        const [a, b, c2, d2] = [at(-e.w / 2, -e.h / 2), at(e.w / 2, -e.h / 2), at(e.w / 2, e.h / 2), at(-e.w / 2, e.h / 2)];
        if (e.kind === "box") {
          for (const [p, q] of [[a, b], [b, c2], [c2, d2], [d2, a]]) out.linearObstacles.push({ ...seg(p, q), type: "1", upper: false, look: "none" });
        } else {
          // bridge: across along x, rails on the long sides
          out.gates.push(seg(a, d2), seg(b, c2));
          for (const [p, q] of [[a, b], [d2, c2]]) out.linearObstacles.push({ ...seg(p, q), type: "1", upper: true, look: "none" });
        }
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------- checks

/** distance; Math.hypot is not used because, like Math.sin, its last bit may differ between browsers (detmath.ts) */
const dist = (dx: number, dy: number): number => Math.sqrt(dx * dx + dy * dy);

export type IssueCode =
  | "noDog" | "manyDogs" | "noPen" | "noSheep" | "outside" | "onEdge" | "inObstacle" | "inPen" | "unreachable"
  | "dogUnreachable" | "bonusPoints" | "bonusInPen" | "bonusUnreachable" | "penSmall" | "zeroSegment" | "manyAnimals"
  | "noGate" | "goldOrder";

export interface Issue {
  code: IssueCode;
  severity: "error" | "warning";
  /** the element concerned, when there is one */
  ref?: { kind: Kind; index: number; point?: number };
}

/** the problems of a level; with errors the level cannot be played */
export function validateLevel(original: Level, catalog: Catalog): Issue[] {
  const level = expandDecorations(original, catalog);
  const issues: Issue[] = [];
  const err = (code: IssueCode, ref?: Issue["ref"]) => issues.push({ code, severity: "error", ref });
  const warn = (code: IssueCode, ref?: Issue["ref"]) => issues.push({ code, severity: "warning", ref });
  const size = level.size;

  const penned = level.sheep
    .map((s, index) => ({ s, index, t: catalog.sheep[s.type] }))
    .filter((e) => e.t?.params && !e.t.movingObstacle);
  if (level.dogs.length === 0) err("noDog");
  if (level.dogs.length > 1) warn("manyDogs");
  if (level.objectives.length === 0) err("noPen");
  if (penned.length === 0) err("noSheep");
  if (level.sheep.length + level.dogs.length > LIMITS.manyAnimals) warn("manyAnimals");

  // animals: inside the field, free to move, not already penned
  const animals: { kind: "sheep" | "dogs"; index: number; p: Point; r: number; upper: boolean; penned: boolean }[] = [
    ...level.sheep.map((s, index) => {
      const t = catalog.sheep[s.type];
      return { kind: "sheep" as const, index, p: s, r: t?.r ?? 10, upper: s.upper, penned: !!t?.params && !t.movingObstacle };
    }),
    ...level.dogs.map((d, index) => ({ kind: "dogs" as const, index, p: d, r: catalog.dogs[d.type]?.r ?? 10, upper: d.upper, penned: false })),
  ];
  for (const a of animals) {
    const ref = { kind: a.kind, index: a.index };
    const out = Math.max(-a.p.x, -a.p.y, a.p.x - size.x, a.p.y - size.y);
    if (out > a.r) err("outside", ref);
    else if (out > -a.r) warn("onEdge", ref);
    const blocked = level.linearObstacles.some((o) => o.upper === a.upper && isIntersectionCS(a.p, a.r, { x: o.x1, y: o.y1 }, { x: o.x2, y: o.y2 }))
      || level.circularObstacles.some((o) => o.upper === a.upper && isIntersectionCC(a.p, a.r, o, o.r));
    if (blocked) err("inObstacle", ref);
    if (a.penned && level.objectives.some((o) => dist(a.p.x - o.x, a.p.y - o.y) <= o.r)) warn("inPen", ref);
  }

  // the pens must hold the flock: the sheep take about three times their own area
  const penArea = level.objectives.reduce((sum, o) => sum + Math.PI * o.r * o.r, 0);
  const flockArea = penned.reduce((sum, e) => sum + 3 * Math.PI * e.t.r * e.t.r, 0);
  if (level.objectives.length && flockArea > penArea) warn("penSmall");

  const segments: [Kind, { x1: number; y1: number; x2: number; y2: number }[]][] =
    [["linearObstacles", level.linearObstacles], ["sliders", level.sliders], ["gates", level.gates]];
  for (const [kind, items] of segments) {
    items.forEach((s, index) => {
      if (dist(s.x2 - s.x1, s.y2 - s.y1) < 0.5) warn("zeroSegment", { kind, index });
    });
  }
  const upperUsed = [...level.sheep, ...level.dogs, ...level.linearObstacles, ...level.circularObstacles, ...level.muds, ...level.sliders, ...level.foods]
    .some((o) => o.upper);
  if (upperUsed && level.gates.length === 0) warn("noGate");

  level.bonuses.forEach((b, index) => {
    if (b.points.length !== 5) err("bonusPoints", { kind: "bonuses", index });
    b.points.forEach((p, point) => {
      if (level.objectives.some((o) => dist(p.x - o.x, p.y - o.y) <= o.r)) warn("bonusInPen", { kind: "bonuses", index, point });
    });
  });

  const [easy, normal, hard] = level.timeForGold;
  if (!(easy >= normal && normal >= hard)) warn("goldOrder");

  // can the sheep reach a pen, and the dog the sheep?
  if (level.objectives.length && issues.every((i) => i.severity !== "error" || i.code === "noSheep" || i.code === "noDog")) {
    const field = reachField(level, 9); // a little less than a sheep: the grid is coarse
    const reached = field.flood(level.objectives);
    const cellOf = (p: Point) => field.cell(p);
    for (const a of animals) {
      if (a.upper) continue; // on a bridge: the grid only follows the ground
      const c = cellOf(a.p);
      if (c >= 0 && !reached[c]) {
        if (a.kind === "dogs") warn("dogUnreachable", { kind: a.kind, index: a.index });
        else if (a.penned) warn("unreachable", { kind: a.kind, index: a.index });
      }
    }
    level.bonuses.forEach((b, index) => {
      if (b.upper) return;
      b.points.forEach((p, point) => {
        const c = cellOf(p);
        if (c >= 0 && !reached[c]) warn("bonusUnreachable", { kind: "bonuses", index, point });
      });
    });
  }
  return issues;
}

/**
 * a grid of the ground layer: a cell is free when an animal of radius r fits
 * in its centre. flood() marks the cells connected to the given pens.
 */
export function reachField(level: Level, r: number) {
  const step = 8;
  const cols = Math.ceil(level.size.x / step);
  const rows = Math.ceil(level.size.y / step);
  const free = new Uint8Array(cols * rows);
  const walls = level.linearObstacles.filter((o) => !o.upper).map((o) => ({ p1: { x: o.x1, y: o.y1 }, p2: { x: o.x2, y: o.y2 } }));
  const rocks = level.circularObstacles.filter((o) => !o.upper);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const p = { x: Math.min(level.size.x - 1, i * step + step / 2), y: Math.min(level.size.y - 1, j * step + step / 2) };
      let ok = true;
      for (const w of walls) {
        if (isIntersectionCS(p, r, w.p1, w.p2)) {
          ok = false;
          break;
        }
      }
      if (ok) for (const o of rocks) if (isIntersectionCC(p, r, o, o.r)) {
        ok = false;
        break;
      }
      free[j * cols + i] = ok ? 1 : 0;
    }
  }
  const cell = (p: Point): number => {
    const i = Math.floor(p.x / step);
    const j = Math.floor(p.y / step);
    return i < 0 || j < 0 || i >= cols || j >= rows ? -1 : j * cols + i;
  };
  return {
    cell,
    flood(starts: (Point & { r: number })[]): Uint8Array {
      const seen = new Uint8Array(cols * rows);
      const queue: number[] = [];
      for (const s of starts) {
        // every free cell inside the pen
        for (let j = Math.max(0, Math.floor((s.y - s.r) / step)); j < Math.min(rows, Math.ceil((s.y + s.r) / step)); j++) {
          for (let i = Math.max(0, Math.floor((s.x - s.r) / step)); i < Math.min(cols, Math.ceil((s.x + s.r) / step)); i++) {
            const c = j * cols + i;
            if (free[c] && !seen[c] && dist(i * step + step / 2 - s.x, j * step + step / 2 - s.y) <= s.r) {
              seen[c] = 1;
              queue.push(c);
            }
          }
        }
      }
      for (let q = 0; q < queue.length; q++) {
        const c = queue[q];
        const i = c % cols;
        const j = (c - i) / cols;
        const visit = (n: number) => {
          if (free[n] && !seen[n]) {
            seen[n] = 1;
            queue.push(n);
          }
        };
        if (i > 0) visit(c - 1);
        if (i < cols - 1) visit(c + 1);
        if (j > 0) visit(c - cols);
        if (j < rows - 1) visit(c + cols);
      }
      // an animal standing in a blocked cell counts as reached when a neighbour is
      const out = seen.slice();
      for (let c = 0; c < cols * rows; c++) {
        if (free[c]) continue;
        const i = c % cols;
        const j = (c - i) / cols;
        for (let dj = -2; dj <= 2 && !out[c]; dj++) for (let di = -2; di <= 2; di++) {
          const ii = i + di;
          const jj = j + dj;
          if (ii >= 0 && jj >= 0 && ii < cols && jj < rows && seen[jj * cols + ii]) {
            out[c] = 1;
            break;
          }
        }
      }
      return out;
    },
  };
}
