// Level format of the modern mode (format 3), with its sanitizer and its
// compact form for links and QR codes.
//
// A modern level stores what the player did in the editor, not what the
// engine needs: every element of the scenery is its kind, the parameters of
// the gesture that made it (a centre and a size, a stroke, a turn…) and two
// seeds, one for its shape and one for its look. Its footprint (the capsules
// the animals bump into) is never stored: it is derived again at every load by
// the generators (generate.ts, footprint.ts), deterministically, with sfc32 and
// detmath only. So the generator code is part of the format: a level carries
// the version of the generators it was made with (`gen`), and a generator
// version, once published, never changes (replays and ghosts depend on it).
//
// Animals are stored one by one (a flock painted in the editor becomes its
// sheep), with their heading; the dog likewise.
//
// Everything that comes from a file or a link goes through
// sanitizeModernLevel(): known kinds only, finite numbers within bounds,
// numbers rounded to the precision of the compact form, limits on counts and
// stroke lengths (a painted wood is as heavy as its stroke is long).

import type { Point } from "../level.ts";
import { LevelError } from "../userlevel.ts";
import { DISPLAY } from "../world.ts";
import { atan2 } from "../detmath.ts";
import { THIN_WALL } from "./rules.ts";

/** version of this format */
export const MODERN_FORMAT_VERSION = 1;
/**
 * version of the generators (generate.ts, footprint.ts, fluids.ts). 2: every
 * narrow gap is closed and near pieces keep their shape (D97). The levels of
 * version 1 were only drafts of the editor: they are brought to this one when
 * they are read. From the first published campaign on, a version is frozen
 */
export const GENERATOR_VERSION = 2;

export type TreeSpecies = "broad" | "fir" | "bare";
export const TREE_SPECIES: readonly TreeSpecies[] = ["broad", "fir", "bare"];

// ---------------------------------------------------------------- gesture parameters, per kind
//
// Coordinates in points of the level; angles in radians, measured from +x
// towards +y (clockwise on the screen, y grows downwards). `rot` turns the
// whole element around its centre (the middle of its stroke's box for the
// elements with a stroke): the element is generated unturned and then turned,
// so turning never changes its shape.

interface Turnable {
  /** turn of the whole element, radians (0 = as generated) */
  rot?: number;
}

/** one tree: the trunk at (x, y), r is the radius of the crown */
export interface TreeParams extends Turnable {
  x: number;
  y: number;
  r: number;
  sp: TreeSpecies;
  /** radius of the trunk, 0 = from the crown (a quarter of it); set by the conversion of 2010 levels */
  trunk?: number;
}

/** a painted wood: trees along a stroke `w` wide, crowns between rmin and rmax */
export interface WoodParams extends Turnable {
  pts: Point[];
  w: number;
  rmin: number;
  rmax: number;
  sp: TreeSpecies;
  /** the passable width when it was painted: trunks are spaced so that every gap is welded or at least this */
  gap: number;
}

/** one rock of radius r; exact: a circle of exactly r (a rock copied from a 2010 level) */
export interface RockParams extends Turnable {
  x: number;
  y: number;
  r: number;
  exact?: boolean;
}

/** rocks scattered along a stroke; gap: the passable width when painted (two rocks touch or leave at least that) */
export interface RocksParams extends Turnable {
  pts: Point[];
  w: number;
  rmin: number;
  rmax: number;
  gap: number;
}

/** flowers and tufts of tall grass painted along a stroke (one: a single tuft of radius r at pts[0]) */
export interface FlowersParams extends Turnable {
  pts: Point[];
  w: number;
  rmin?: number;
  rmax?: number;
  one?: boolean;
  r?: number;
}

/**
 * a wall, fence or hedge: the line through pts. sharp: a straight piece (its
 * corners are kept, a freehand stroke is smoothed). exact: the points are the
 * footprint as they are, with no simplification (a wall copied from a 2010
 * level). thick: an exact line as thick as its drawing (D70); without it, it
 * has no thickness, as the walls of 2010 and the copies made before D70
 */
export interface LineParams extends Turnable {
  pts: Point[];
  sharp?: boolean;
  exact?: boolean;
  thick?: boolean;
}

/** a stone wall: w is its width, face to face (22 in 2010, D98) */
export interface WallParams extends LineParams {
  w?: number;
}

/** a stream flowing from pts[0] to its last point; force 1, 2, 3 = the slow, medium and fast currents of 2010 */
export interface StreamParams extends LineParams {
  force?: number;
}

/**
 * a pond or a mud puddle: one blob (x, y, r), or blobs painted along a
 * stroke `w` wide (pts). exact: a plain circle (copied from a 2010 level)
 */
export interface WaterParams extends Turnable {
  x?: number;
  y?: number;
  r?: number;
  pts?: Point[];
  w?: number;
  exact?: boolean;
}

/**
 * a haystack: decoration only, unless food (the radius of its pull on the
 * herd, as the food of 2010) or solid (a round obstacle of radius r, as the
 * 2010 bales)
 */
export interface HayParams extends Turnable {
  x: number;
  y: number;
  r: number;
  food?: number;
  solid?: boolean;
}

/**
 * a pen: goal circle (x, y, r) with a fence round it, the entrance towards
 * angle a, `o` the clear width of the entrance (never under the passable width).
 * fence false: only the goal (a 2010 pen, whose fence is copied as walls)
 */
export interface PenParams {
  x: number;
  y: number;
  r: number;
  a: number;
  o: number;
  fence?: boolean;
}

/** mill, barn, well, trough, cart, scarecrow, sign: a centre and a size */
export interface RoundParams extends Turnable {
  x: number;
  y: number;
  r: number;
}

/** a windmill; exact: the base is a circle of exactly r, kept as it is (the one of the 2010 level 40) */
export interface MillParams extends RoundParams {
  exact?: boolean;
}

/** a bridge from pts[0] to pts[1] (bank to bank), deck `w` wide; exact: rails without thickness (2010 copy) */
export interface BridgeParams extends Turnable {
  pts: Point[];
  w: number;
  exact?: boolean;
}

/** a fallen log or a washing line, from pts[0] to pts[1] */
export interface SpanParams extends Turnable {
  pts: Point[];
}

/** beehives: one (one, size r) or a row along the stroke, sizes between rmin and rmax */
export interface HivesParams extends Turnable {
  pts: Point[];
  one?: boolean;
  r?: number;
  rmin?: number;
  rmax?: number;
}

/** pumpkins: one with its leaf (one, size r) or a patch painted along a stroke `w` wide */
export interface PumpkinsParams extends Turnable {
  pts: Point[];
  w?: number;
  one?: boolean;
  r?: number;
  rmin?: number;
  rmax?: number;
}

export interface ParamsOf {
  tree: TreeParams;
  wood: WoodParams;
  rock: RockParams;
  rocks: RocksParams;
  flowers: FlowersParams;
  wall: WallParams;
  fence: LineParams;
  hedge: LineParams;
  stream: StreamParams;
  pond: WaterParams;
  mud: WaterParams;
  hay: HayParams;
  pen: PenParams;
  mill: MillParams;
  bridge: BridgeParams;
  barn: RoundParams;
  well: RoundParams;
  trough: RoundParams;
  cart: RoundParams;
  log: SpanParams;
  hives: HivesParams;
  pumpkins: PumpkinsParams;
  scarecrow: RoundParams;
  sign: RoundParams;
  washing: SpanParams;
}

export type ElementKind = keyof ParamsOf;

/** every kind, in a fixed order: the compact form writes a kind as its index (append only) */
export const ELEMENT_KINDS: readonly ElementKind[] = [
  "tree", "wood", "rock", "rocks", "flowers", "wall", "fence", "hedge", "stream", "pond", "mud", "hay", "pen",
  "mill", "bridge", "barn", "well", "trough", "cart", "log", "hives", "pumpkins", "scarecrow", "sign", "washing",
];

/** an element of the scenery: what the editor stores */
export type ElementOf<K extends ElementKind> = {
  /** unique in the level, > 0 */
  id: number;
  kind: K;
  /** seed of the shape: it decides the skeleton, that is the footprint */
  shape: number;
  /** seed of the look: colours and details only, the footprint does not depend on it */
  look: number;
  p: ParamsOf[K];
};
export type Element = { [K in ElementKind]: ElementOf<K> }[ElementKind];

// ---------------------------------------------------------------- animals

/** the animals of the modern mode; the compact form writes a kind as its index (append only) */
export const ANIMAL_KINDS = [
  "sheep", "blacksheep", "lamb", "ram", "cow", "bull", "wolf", "hen-white", "hen-brown", "rooster", "chick", "duck",
  "goose-white", "goose-grey", "pig", "pig-spotted", "goat", "donkey", "rabbit",
] as const;
export type AnimalKind = (typeof ANIMAL_KINDS)[number];

export interface AnimalStart {
  kind: AnimalKind;
  x: number;
  y: number;
  /** heading at the start, radians */
  a: number;
  /** variant: the coat of a cow (0, 1, 2 = the three cows of 2010), or a hungry wolf (1), which eats what it catches */
  v?: number;
  /** the dog has to bring it into a pen (D99); missing: all but cows, bulls and wolves (see isPenned in animals.ts) */
  pen?: boolean;
}

/** animals that need not reach a pen unless the level says so: they move (or stand) in the way */
export const OBSTACLE_ANIMALS: ReadonlySet<AnimalKind> = new Set<AnimalKind>(["cow", "bull", "wolf"]);

/** does this animal have to reach a pen? Never the wolf */
export const isPenned = (a: Pick<AnimalStart, "kind" | "pen">): boolean => a.kind !== "wolf" && (a.pen ?? !OBSTACLE_ANIMALS.has(a.kind));

export interface DogStart {
  x: number;
  y: number;
  a: number;
}

/** the bone of 2010: it appears after 30 s at one of its five points and gives 60 s more */
export interface BonusSpec {
  points: Point[];
}

export interface ModernLevel {
  /** format version (MODERN_FORMAT_VERSION) */
  v: number;
  /** generator version the level was made with (GENERATOR_VERSION when saved by this code) */
  gen: number;
  id: string;
  name: string;
  size: Point;
  /** reference time for the gold medal, per difficulty (index 0 = easy) */
  timeForGold: [number, number, number];
  /** background music, back1..back5 */
  music: string;
  elements: Element[];
  animals: AnimalStart[];
  dogs: DogStart[];
  bonuses: BonusSpec[];
}

export interface ModernPack {
  format: "iflok-levels";
  version: 3;
  name: string;
  levels: ModernLevel[];
}

// ---------------------------------------------------------------- limits

export const MODERN_LIMITS = {
  minWidth: DISPLAY.width,
  minHeight: DISPLAY.height,
  maxSide: 2048,
  elements: 1000,
  animals: 1000,
  dogs: 8,
  bonuses: 8,
  /** points of one stroke */
  points: 400,
  /** length of one stroke, in points of the level: a painted element costs as much as its stroke is long */
  strokeLength: 6000,
  nameLength: 60,
  maxGold: 3600,
  /** capsules of the footprint above which the level is refused (checked after the expansion) */
  capsules: 6000,
} as const;

export const MODERN_MUSIC = ["back1", "back2", "back3", "back4", "back5"] as const;

/** a format or generator version newer than this code: the level needs a newer site */
export class ModernLevelError extends LevelError {
  readonly reason: "newerFormat" | "newerGenerator";
  constructor(reason: "newerFormat" | "newerGenerator") {
    super("notLevel");
    this.reason = reason;
  }
}

// ---------------------------------------------------------------- schema
//
// One table drives the sanitizer, the defaults and the compact form. Field
// types: c coordinate (tenths of a point), d size (tenths, within min..max),
// a angle (thousandths of a radian, 0..2π), b boolean, i integer, e one of a
// list, P a stroke (points in tenths).

type FieldType = "c" | "d" | "a" | "b" | "i" | "e" | "P";
interface FieldSpec {
  name: string;
  type: FieldType;
  def: number | boolean | string | Point[];
  min?: number;
  max?: number;
  values?: readonly string[];
  /** the stroke must have exactly 2 points (spans) */
  two?: boolean;
}

const f = (name: string, type: FieldType, def: FieldSpec["def"], min?: number, max?: number, values?: readonly string[]): FieldSpec =>
  ({ name, type, def, min, max, values });
const P = (two = false): FieldSpec => ({ name: "pts", type: "P", def: [], two });
const X = f("x", "c", 0);
const Y = f("y", "c", 0);
const ROT = f("rot", "a", 0);
const round = (rmin: number, rmax: number) => [X, Y, f("r", "d", rmin, rmin, rmax), ROT];

const SCHEMA: { [K in ElementKind]: FieldSpec[] } = {
  tree: [X, Y, f("r", "d", 26, 8, 80), f("sp", "e", "broad", 0, 0, TREE_SPECIES), ROT, f("trunk", "d", 0, 0, 40)],
  wood: [P(), f("w", "d", 110, 10, 240), f("rmin", "d", 16, 8, 80), f("rmax", "d", 34, 8, 80), f("sp", "e", "broad", 0, 0, TREE_SPECIES), f("gap", "d", 30, 0, 80), ROT],
  rock: [X, Y, f("r", "d", 14, 3, 80), ROT, f("exact", "b", false)],
  rocks: [P(), f("w", "d", 50, 10, 240), f("rmin", "d", 5, 3, 80), f("rmax", "d", 22, 3, 80), f("gap", "d", 30, 0, 80), ROT],
  flowers: [P(), f("w", "d", 60, 10, 240), f("rmin", "d", 3, 1, 20), f("rmax", "d", 7, 1, 20), f("one", "b", false), f("r", "d", 5, 1, 20), ROT],
  wall: [P(), f("sharp", "b", false), f("exact", "b", false), ROT, f("thick", "b", false), f("w", "d", THIN_WALL, 8, 40)],
  fence: [P(), f("sharp", "b", false), f("exact", "b", false), ROT, f("thick", "b", false)],
  hedge: [P(), f("sharp", "b", false), f("exact", "b", false), ROT, f("thick", "b", false)],
  stream: [P(), f("sharp", "b", false), f("exact", "b", false), f("force", "i", 2, 1, 3), ROT],
  pond: [X, Y, f("r", "d", 60, 1, 400), P(), f("w", "d", 90, 10, 240), f("exact", "b", false), ROT],
  mud: [X, Y, f("r", "d", 40, 1, 400), P(), f("w", "d", 60, 10, 240), f("exact", "b", false), ROT],
  hay: [X, Y, f("r", "d", 14, 4, 48), ROT, f("food", "d", 0, 0, 200), f("solid", "b", false)],
  pen: [X, Y, f("r", "d", 80, 20, 300), f("a", "a", 1.571), f("o", "d", 54, 10, 300), f("fence", "b", true)],
  mill: [...round(16, 80), f("exact", "b", false)],
  bridge: [P(true), f("w", "d", 44, 16, 90), f("exact", "b", false), ROT],
  barn: round(20, 100),
  well: round(8, 40),
  trough: round(10, 44),
  cart: round(12, 44),
  log: [P(true), ROT],
  hives: [P(), f("one", "b", false), f("r", "d", 10, 5, 16), f("rmin", "d", 9, 5, 16), f("rmax", "d", 11, 5, 16), ROT],
  pumpkins: [P(), f("w", "d", 50, 10, 240), f("one", "b", false), f("r", "d", 10, 4, 16), f("rmin", "d", 8, 4, 16), f("rmax", "d", 12, 4, 16), ROT],
  scarecrow: round(14, 48),
  sign: round(10, 40),
  washing: [P(true), ROT],
};

// ---------------------------------------------------------------- sanitize

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const num = (v: unknown, min: number, max: number, fallback: number): number => (finite(v) ? Math.min(max, Math.max(min, v)) : fallback);
/** tenths, as the compact form keeps them */
const tenth = (v: number): number => Math.round(v * 10) / 10;
const coord = (v: unknown, fallback = 0): number => tenth(num(v, -MODERN_LIMITS.maxSide, 2 * MODERN_LIMITS.maxSide, fallback));
/** an angle in [0, 2π), in thousandths */
export function normAngle(v: number): number {
  const t = Math.PI * 2;
  const x = Math.round((((v % t) + t) % t) * 1000) / 1000;
  return x >= 6.283 ? 0 : x;
}
const angle = (v: unknown, fallback = 0): number => normAngle(finite(v) ? Math.max(-1e6, Math.min(1e6, v)) : fallback);
const seed = (v: unknown): number => (finite(v) ? Math.floor(Math.abs(v)) % 4294967296 : 0) >>> 0;

/** a stroke: points rounded to tenths, at most MODERN_LIMITS.points, cut at MODERN_LIMITS.strokeLength */
function stroke(v: unknown, two: boolean): Point[] {
  if (!Array.isArray(v)) return [];
  const out: Point[] = [];
  let total = 0;
  for (const q of v.slice(0, MODERN_LIMITS.points)) {
    if (!isObj(q)) continue;
    const p = { x: coord(q.x), y: coord(q.y) };
    if (out.length) {
      const l = out[out.length - 1];
      total += Math.sqrt((p.x - l.x) * (p.x - l.x) + (p.y - l.y) * (p.y - l.y));
      if (total > MODERN_LIMITS.strokeLength) break;
    }
    out.push(p);
  }
  if (two) return out.length >= 2 ? [out[0], out[out.length - 1]] : [];
  return out;
}

function field(spec: FieldSpec, v: unknown): unknown {
  switch (spec.type) {
    case "c": return coord(v, spec.def as number);
    case "d": return tenth(num(v, spec.min!, spec.max!, spec.def as number));
    case "a": return angle(v, spec.def as number);
    case "b": return typeof v === "boolean" ? v : v === 1 ? true : v === 0 ? false : spec.def;
    case "i": return Math.round(num(v, spec.min!, spec.max!, spec.def as number));
    case "e": return typeof v === "string" && spec.values!.includes(v) ? v : spec.def;
    case "P": return stroke(v, !!spec.two);
  }
}

/** the parameters of an element of a kind, complete: missing or bad values get their defaults */
export function cleanParams<K extends ElementKind>(kind: K, raw: unknown): ParamsOf[K] {
  const r = isObj(raw) ? raw : {};
  const out: Record<string, unknown> = {};
  for (const spec of SCHEMA[kind]) out[spec.name] = field(spec, r[spec.name]);
  return out as unknown as ParamsOf[K];
}

/** does an element have what its kind needs (a stroke, two ends…)? */
function usable(kind: ElementKind, p: Record<string, unknown>): boolean {
  const pts = p.pts as Point[] | undefined;
  switch (kind) {
    case "wood": case "rocks": case "flowers": case "hives": case "pumpkins": return !!pts && pts.length >= 1;
    case "wall": case "fence": case "hedge": case "stream": case "bridge": case "log": case "washing": return !!pts && pts.length >= 2;
    default: return true;
  }
}

/** an element from the editor or from untrusted data: complete and clean (throws nothing; null when unusable) */
export function cleanElement(raw: unknown, id?: number): Element | null {
  if (!isObj(raw) || typeof raw.kind !== "string" || !(ELEMENT_KINDS as readonly string[]).includes(raw.kind)) return null;
  const kind = raw.kind as ElementKind;
  const p = cleanParams(kind, raw.p);
  if (!usable(kind, p as unknown as Record<string, unknown>)) return null;
  return { id: id ?? Math.max(1, Math.round(num(raw.id, 1, 1e9, 1))), kind, shape: seed(raw.shape), look: seed(raw.look), p } as Element;
}

const animalKind = (v: unknown): AnimalKind | null => (typeof v === "string" && (ANIMAL_KINDS as readonly string[]).includes(v) ? (v as AnimalKind) : null);
const list = (v: unknown, max: number): Record<string, unknown>[] => {
  if (!Array.isArray(v)) return [];
  if (v.length > max) throw new LevelError("tooLarge");
  return v.filter(isObj);
};
const randomId = (): string => {
  let s = "";
  for (let i = 0; i < 16; i++) s += Math.floor(Math.random() * 36).toString(36);
  return s;
};

/** a clean modern level from untrusted data (a file, a link); throws LevelError when it is not one */
export function sanitizeModernLevel(raw: unknown): ModernLevel {
  if (!isObj(raw) || !isObj(raw.size)) throw new LevelError("notLevel");
  const v = finite(raw.v) ? Math.round(raw.v) : MODERN_FORMAT_VERSION;
  if (v > MODERN_FORMAT_VERSION) throw new ModernLevelError("newerFormat");
  if (finite(raw.gen) && Math.round(raw.gen) > GENERATOR_VERSION) throw new ModernLevelError("newerGenerator");
  const w = Math.round(num(raw.size.x, 0, 1e9, 0));
  const h = Math.round(num(raw.size.y, 0, 1e9, 0));
  const L = MODERN_LIMITS;
  if (w < L.minWidth || h < L.minHeight || w > L.maxSide || h > L.maxSide) throw new LevelError("badSize");
  const gold = Array.isArray(raw.timeForGold) ? raw.timeForGold : [];

  const elements: Element[] = [];
  const ids = new Set<number>();
  let nextId = 1;
  for (const e of list(raw.elements, L.elements)) {
    const clean = cleanElement(e);
    if (!clean) continue;
    if (ids.has(clean.id)) {
      while (ids.has(nextId)) nextId++;
      clean.id = nextId;
    }
    ids.add(clean.id);
    elements.push(clean);
  }
  const animals: AnimalStart[] = [];
  for (const a of list(raw.animals, L.animals)) {
    const kind = animalKind(a.kind);
    if (!kind) continue;
    const out: AnimalStart = { kind, x: coord(a.x), y: coord(a.y), a: angle(a.a) };
    if (kind === "cow") out.v = Math.round(num(a.v, 0, 2, 0));
    if (kind === "wolf") out.v = Math.round(num(a.v, 0, 1, 0));
    out.pen = isPenned({ kind, pen: typeof a.pen === "boolean" ? a.pen : undefined });
    animals.push(out);
  }
  const dogs = list(raw.dogs, L.dogs).map((d) => ({ x: coord(d.x), y: coord(d.y), a: angle(d.a, 4.712) }));
  const bonuses = list(raw.bonuses, L.bonuses).map((b) => ({
    points: (Array.isArray(b.points) ? b.points : []).filter(isObj).slice(0, 5).map((q) => ({ x: coord(q.x), y: coord(q.y) })),
  }));
  return {
    v: MODERN_FORMAT_VERSION,
    gen: GENERATOR_VERSION,
    id: typeof raw.id === "string" && /^[\w-]{1,40}$/.test(raw.id) ? raw.id : randomId(),
    name: typeof raw.name === "string" ? raw.name.slice(0, L.nameLength) : "",
    size: { x: w, y: h },
    timeForGold: [0, 1, 2].map((i) => Math.round(num(gold[i], 1, L.maxGold, 30))) as [number, number, number],
    music: typeof raw.music === "string" && (MODERN_MUSIC as readonly string[]).includes(raw.music) ? raw.music : "back1",
    elements,
    animals,
    dogs,
    bonuses,
  };
}

export function sanitizeModernPack(raw: unknown): ModernPack {
  if (!isObj(raw)) throw new LevelError("notPack");
  if (!Array.isArray(raw.levels)) return { format: "iflok-levels", version: 3, name: "", levels: [sanitizeModernLevel(raw)] };
  if (raw.levels.length > 200) throw new LevelError("tooLarge");
  return {
    format: "iflok-levels",
    version: 3,
    name: typeof raw.name === "string" ? raw.name.slice(0, MODERN_LIMITS.nameLength) : "",
    levels: raw.levels.map((l) => sanitizeModernLevel(l)),
  };
}

/** a new empty modern level: one screen, a dog, a pen and five sheep, no scenery */
export function newModernLevel(name: string): ModernLevel {
  return {
    v: MODERN_FORMAT_VERSION,
    gen: GENERATOR_VERSION,
    id: randomId(),
    name,
    size: { x: 320, y: 480 },
    timeForGold: [30, 30, 30],
    music: "back1",
    elements: [{ id: 1, kind: "pen", shape: 1, look: 2, p: cleanParams("pen", { x: 160, y: 120, r: 70, a: 1.571, o: 54 }) }],
    animals: [[110, 330], [160, 310], [210, 330], [135, 365], [185, 365]].map(([x, y]) => ({ kind: "sheep" as const, x, y, a: 4.712, pen: true })),
    dogs: [{ x: 160, y: 430, a: 4.712 }],
    bonuses: [],
  };
}

// ---------------------------------------------------------------- compact form, for links and QR codes
//
// { m: 1, h: [name, width, height, gold1, gold2, gold3, music, gen], e: [...], a: [...], d: [...], b: [...] }
// An element is [kind index, id, shape, look, ...its fields in schema order],
// trailing defaults dropped; numbers are integers: coordinates and sizes in
// tenths, angles in thousandths, booleans 0/1, a stroke a flat list of tenths
// written as differences from the previous point. The last field of an animal
// says whether it must reach a pen: 0 as its kind does, 1 yes, 2 no. With deflate on top, a full
// level of about 150 elements is about 3 KB.

const enc10 = (v: number): number => Math.round(v * 10);
const enc1000 = (v: number): number => Math.round(v * 1000);

function encodeField(spec: FieldSpec, v: unknown): unknown {
  switch (spec.type) {
    case "c": case "d": return enc10(v as number);
    case "a": return enc1000(v as number);
    case "b": return v ? 1 : 0;
    case "i": return v;
    case "e": return spec.values!.indexOf(v as string);
    case "P": {
      const out: number[] = [];
      let px = 0;
      let py = 0;
      for (const q of v as Point[]) {
        const x = enc10(q.x);
        const y = enc10(q.y);
        out.push(x - px, y - py);
        px = x;
        py = y;
      }
      return out;
    }
  }
}

function decodeField(spec: FieldSpec, v: unknown): unknown {
  if (!finite(v) && !(spec.type === "P" && Array.isArray(v))) return spec.def;
  switch (spec.type) {
    case "c": case "d": return (v as number) / 10;
    case "a": return (v as number) / 1000;
    case "b": return v === 1;
    case "i": return v;
    case "e": return spec.values![v as number] ?? spec.def;
    case "P": {
      const a = (v as unknown[]).slice(0, 2 * MODERN_LIMITS.points);
      const out: Point[] = [];
      let x = 0;
      let y = 0;
      for (let i = 0; i + 1 < a.length; i += 2) {
        if (!finite(a[i]) || !finite(a[i + 1])) break;
        x += a[i] as number;
        y += a[i + 1] as number;
        out.push({ x: x / 10, y: y / 10 });
      }
      return out;
    }
  }
}

const sameEncoded = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

function trim(values: unknown[], defaults: unknown[]): unknown[] {
  let n = values.length;
  while (n > 0 && sameEncoded(values[n - 1], defaults[n - 1])) n--;
  return values.slice(0, n);
}

export function toModernCompact(l: ModernLevel): Record<string, unknown> {
  const out: Record<string, unknown> = {
    m: MODERN_FORMAT_VERSION,
    h: trim([l.name, l.size.x, l.size.y, ...l.timeForGold, l.music, l.gen], ["", 320, 480, 30, 30, 30, "back1", 1]),
  };
  if (l.elements.length) {
    out.e = l.elements.map((e) => {
      const specs = SCHEMA[e.kind];
      const p = e.p as unknown as Record<string, unknown>;
      return [ELEMENT_KINDS.indexOf(e.kind), e.id, e.shape, e.look,
        ...trim(specs.map((s) => encodeField(s, p[s.name] ?? s.def)), specs.map((s) => encodeField(s, s.def)))];
    });
  }
  if (l.animals.length) out.a = l.animals.map((a) => trim([ANIMAL_KINDS.indexOf(a.kind), enc10(a.x), enc10(a.y), enc1000(a.a), a.v ?? 0, isPenned(a) === isPenned({ kind: a.kind }) ? 0 : isPenned(a) ? 1 : 2], [0, 0, 0, 0, 0, 0]));
  if (l.dogs.length) out.d = l.dogs.map((d) => [enc10(d.x), enc10(d.y), enc1000(d.a)]);
  if (l.bonuses.length) out.b = l.bonuses.map((b) => b.points.flatMap((q) => [enc10(q.x), enc10(q.y)]));
  return out;
}

export function fromModernCompact(c: unknown): ModernLevel {
  if (!isObj(c) || !finite(c.m) || !Array.isArray(c.h)) throw new LevelError("badLink");
  if (c.m > MODERN_FORMAT_VERSION) throw new ModernLevelError("newerFormat");
  const [name = "", w = 320, h = 480, g1 = 30, g2 = 30, g3 = 30, music = "back1", gen = 1] = c.h as unknown[];
  const arr = (v: unknown, max: number): unknown[][] => {
    if (!Array.isArray(v)) return [];
    if (v.length > max) throw new LevelError("tooLarge");
    return v.filter(Array.isArray);
  };
  const elements = arr(c.e, MODERN_LIMITS.elements).map((a) => {
    const kind = ELEMENT_KINDS[a[0] as number];
    if (!kind) return null;
    const p: Record<string, unknown> = {};
    SCHEMA[kind].forEach((s, i) => (p[s.name] = decodeField(s, a[4 + i])));
    return { kind, id: a[1], shape: a[2], look: a[3], p };
  });
  const raw = {
    v: c.m, gen, name, size: { x: w, y: h }, timeForGold: [g1, g2, g3], music,
    elements: elements.filter((e) => e !== null),
    animals: arr(c.a, MODERN_LIMITS.animals).map(([k = 0, x = 0, y = 0, a = 0, v = 0, pen = 0]) =>
      ({ kind: ANIMAL_KINDS[k as number], x: (x as number) / 10, y: (y as number) / 10, a: (a as number) / 1000, v, ...(pen ? { pen: pen === 1 } : {}) })),
    dogs: arr(c.d, MODERN_LIMITS.dogs).map(([x = 0, y = 0, a = 0]) => ({ x: (x as number) / 10, y: (y as number) / 10, a: (a as number) / 1000 })),
    bonuses: arr(c.b, MODERN_LIMITS.bonuses).map((flat) => {
      const points = [];
      for (let i = 0; i + 1 < flat.length && points.length < 5; i += 2) points.push({ x: (flat[i] as number) / 10, y: (flat[i + 1] as number) / 10 });
      return { points };
    }),
  };
  return sanitizeModernLevel(raw);
}

/** the turn a "one" tool gives with a drag from (0, 0) to (dx, dy): the element's top towards the finger; the cart's front */
export function rotForDrag(kind: ElementKind, dx: number, dy: number): number {
  if (kind === "pond" || kind === "mud") return 0;
  return normAngle(atan2(dy, dx) + (kind === "cart" ? -Math.PI / 2 : Math.PI / 2));
}
