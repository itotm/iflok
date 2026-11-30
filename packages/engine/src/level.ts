// Level format. A level file holds the catalog of types (animals, dog,
// obstacles…) and the levels that use them. The classic levels of 2010 are
// converted from the original SQLite database by scripts/import-classic.ts and
// keep its values unchanged: positions in points of the 320×480 iPhone screen,
// one simulation step every 1/30 s.

export type Difficulty = 1 | 2 | 3; // easy, normal, hard

export interface Point {
  x: number;
  y: number;
}

/** Behaviour of a herd animal for one difficulty (SheepParameter table). */
export interface SheepParams {
  randomMultiplier: number;
  modulusVariance: number;
  modulusSaturation: number;
  modulusThreshold: number;
  speedMultiplier: number;
  inertiaMultiplier: number;
  orientationVariance: number;
  orientationSaturation: number;
  orientationThreshold: number;
  orientationSpeedMultiplier: number;
  dogMultiplier: number;
  flockWeight: number;
  flockMultiplier: number;
  nearFlockCoefficient: number;
  nearFlockExponent: number;
  nearFlockEffectDistance: number;
  farFlockCoefficient: number;
  farFlockExponent: number;
  farFlockEffectDistance: number;
  wolfMultiplier: number;
  dangerMultiplier: number;
  foodMultiplier: number;
  obstacleMultiplier: number;
}

export interface ActorImages {
  body: string;
  bodyUnderwater: string;
  head: string;
  shadow: string;
}

export interface SheepType {
  name: string;
  r: number;
  big: boolean; // drawn 64×64 instead of 32×32
  /** cows and bulls: they move like sheep but do not have to reach the pen */
  movingObstacle: boolean;
  images: ActorImages;
  sounds: string[]; // up to three, "" when missing
  playSoundProbability: number;
  playSoundNearDogProbability: number;
  soundNearDogDistance: number;
  /** behaviour per difficulty, index 0 = easy */
  params: [SheepParams, SheepParams, SheepParams] | null;
}

export interface DogType {
  name: string;
  r: number;
  multiplier: number;
  exponent: number;
  linearSpeed: number;
  angularSpeed: number;
  effectDistance: number;
  images: ActorImages;
  sounds: string[];
  playSoundProbability: number;
  playSoundNearSheepProbability: number;
  soundNearSheepDistance: number;
}

/** Repulsion field: weight = multiplier / distance^exponent within effectDistance. */
export interface FieldType {
  multiplier: number;
  exponent: number;
  effectDistance: number;
}

export interface SliderType {
  strength: number;
  effectDistance: number;
}

export interface Animation {
  size: Point;
  frames: string[];
}

/**
 * what a decoration does in the game, in points relative to the centre of
 * its picture (before it is turned and scaled): an obstacle (a circle or a
 * box of four walls), food, mud or water, or a bridge (a gate at each end
 * of the box along x, a rail of the upper layer along each long side)
 */
export type DecorEffect =
  | { kind: "rock"; r: number; x?: number; y?: number }
  | { kind: "box"; w: number; h: number }
  | { kind: "food"; r: number }
  | { kind: "mud"; r: number; water?: boolean }
  | { kind: "bridge"; w: number; h: number };

export type DecorGroup = "rock" | "tree" | "hay" | "trough" | "flowers" | "mud" | "pond" | "bridge";

/** a picture cut from the 2010 levels, to place freely in a level of the editor */
export interface DecorType {
  name: { it: string; en: string };
  group: DecorGroup;
  image: string;
  /** in points */
  size: Point;
  /** under the animals, or over them (tree crowns, bridges) */
  layer: "below" | "above";
  effects: DecorEffect[];
}

/** a decoration placed in a level (format 2) */
export interface Decoration {
  type: string;
  x: number;
  y: number;
  /** degrees, clockwise */
  angle: number;
  scale: number;
  /** false: only a picture, without its effects */
  solid: boolean;
}

export interface Catalog {
  sheep: Record<string, SheepType>;
  dogs: Record<string, DogType>;
  obstacles: Record<string, FieldType>;
  foods: Record<string, FieldType>;
  dangers: Record<string, FieldType>;
  muds: Record<string, { speedMultiplier: number }>;
  sliders: Record<string, SliderType>;
  /** pull towards the centre of the pen, per difficulty (index 0 = easy) */
  objectiveMultiplier: [number, number, number];
  animations: Record<string, Animation>;
  /** the decorations of the editor (decorations.json), added to the classic catalog by the site */
  decorations?: Record<string, DecorType>;
}

export interface LevelStyle {
  borderExponent: number;
  borderMultiplier: number;
  borderEffectDistance: number;
  images: { timer: string; sheepArrow: string; objectiveArrow: string };
  sounds: { timer: string };
  timer: { x: number; y: number; totalR: number; totalWidth: number; objectiveR: number; objectiveWidth: number };
}

export interface Segment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** a wall of stones, a wooden fence, or nothing visible (the obstacle is drawn by something else) */
export type WallLook = "wall" | "fence" | "none";
/** a rock, a tree (the dog and the sheep pass under its crown), or nothing visible */
export type RockLook = "rock" | "tree" | "none";

export interface Level {
  id: string;
  number: number;
  name: string;
  size: Point;
  /** starting camera offset */
  offset: Point;
  /** the hand-drawn images of a classic level; "" in a level whose scenery is drawn from its elements */
  images: { background: string; top: string };
  sounds: { background: string };
  /** reference time for the gold medal, per difficulty (index 0 = easy) */
  timeForGold: [number, number, number];
  shadowOffset: Point;
  rain: { enabled: boolean; density: number };
  style: LevelStyle;
  sheep: (Point & { type: string; upper: boolean })[];
  dogs: (Point & { type: string; upper: boolean })[];
  /** `look`: how a level without a drawn background shows it (format 2; the classic levels have none) */
  linearObstacles: (Segment & { type: string; upper: boolean; look?: WallLook })[];
  circularObstacles: (Point & { r: number; type: string; upper: boolean; look?: RockLook })[];
  dangers: (Segment & { type: string; upper: boolean })[];
  foods: (Point & { r: number; type: string; upper: boolean })[];
  muds: (Point & { r: number; type: string; upper: boolean; underwater: boolean })[];
  objectives: (Point & { r: number })[];
  sliders: (Segment & { type: string; upper: boolean; underwater: boolean })[];
  /** bridges: crossing one switches between the lower and the upper layer */
  gates: Segment[];
  statics: (Point & { z: 0 | 1 | 2; animation: string })[];
  bonuses: { upper: boolean; type: number; showProbability: number; animation: string; points: Point[] }[];
  /** format 2 only; the classic levels have none */
  decorations: Decoration[];
}

export interface LevelPack {
  format: "iflok-levels";
  version: 1;
  name: string;
  catalog: Catalog;
  levels: Level[];
}
