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

export interface Level {
  id: string;
  number: number;
  name: string;
  size: Point;
  /** starting camera offset */
  offset: Point;
  images: { background: string; top: string };
  sounds: { background: string };
  /** reference time for the gold medal, per difficulty (index 0 = easy) */
  timeForGold: [number, number, number];
  shadowOffset: Point;
  rain: { enabled: boolean; density: number };
  style: LevelStyle;
  sheep: (Point & { type: string; upper: boolean })[];
  dogs: (Point & { type: string; upper: boolean })[];
  linearObstacles: (Segment & { type: string; upper: boolean })[];
  circularObstacles: (Point & { r: number; type: string; upper: boolean })[];
  dangers: (Segment & { type: string; upper: boolean })[];
  foods: (Point & { r: number; type: string; upper: boolean })[];
  muds: (Point & { r: number; type: string; upper: boolean; underwater: boolean })[];
  objectives: (Point & { r: number })[];
  sliders: (Segment & { type: string; upper: boolean; underwater: boolean })[];
  /** bridges: crossing one switches between the lower and the upper layer */
  gates: Segment[];
  statics: (Point & { z: 0 | 1 | 2; animation: string })[];
  bonuses: { upper: boolean; type: number; showProbability: number; animation: string; points: Point[] }[];
}

export interface LevelPack {
  format: "iflok-levels";
  version: 1;
  name: string;
  catalog: Catalog;
  levels: Level[];
}
