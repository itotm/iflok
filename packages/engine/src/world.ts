// The simulation of a level: port of Level.m, Sheep.m, Dog.m and Bonus.m and
// of the game loop in GlView.m. One call to step() is one frame of the
// original (1/30 s); times are counted in steps instead of wall-clock time.

import type { Catalog, Difficulty, DogType, Level, Point, SheepParams, SheepType } from "./level.ts";
import { Rng } from "./rng.ts";
import { atan2, log, pow, powLog, sc, sincos } from "./detmath.ts";
import {
  angleNormalize, atan2P, isIntersectionCC, isIntersectionCS, isIntersectionSS, linearShape, modulusV,
  pseudoGaussian, randomDirection, randomize, sat, satMin, satMinDelta, satThreshold, segmentField,
  sign, simpleDistance, square, squareModulus, type LinearShape,
} from "./math.ts";

export const STEPS_PER_SECOND = 30;
/** the iPhone screen of 2010, in points */
export const DISPLAY = { width: 320, height: 480 } as const;

const DOG_SATURATION = 4;
const H_MARGIN = 100;
const V_MARGIN = 100;
const OFFSET_SPEED = 8;
const DPAD_MULTIPLIER = 5;

export type ControlType = "touch" | "dpad" | "tilt";

/** what the player does during one step */
export interface Input {
  pressed: boolean;
  /** touch: finger position on the 320×480 screen; dpad: position on the screen too */
  screen?: Point;
  /** tilt: filtered acceleration, as the original low-pass filter output */
  tilt?: Point;
}

export interface SoundEvent {
  sound: string;
  /** actor that plays it: one sound at a time per actor; -1 = level sounds */
  actor: number;
}

interface Field {
  multiplier: number;
  exponent: number;
  effectDistance: number;
  squareEffectDistance: number;
}

class LinearItem {
  shape: LinearShape;
  upper: boolean;
  constructor(x1: number, y1: number, x2: number, y2: number, upper: boolean) {
    this.shape = linearShape(x1, y1, x2, y2);
    this.upper = upper;
  }
}

class Obstacle extends LinearItem {
  field: Field;
  constructor(x1: number, y1: number, x2: number, y2: number, upper: boolean, field: Field) {
    super(x1, y1, x2, y2, upper);
    this.field = field;
  }
}

interface CircleItem {
  position: Point;
  r: number;
  squareR: number;
  upper: boolean;
}

class Slider extends LinearItem {
  slideX: number;
  slideY: number;
  effectDistance: number;
  squareInfluenceDistance: number;
  underwater: boolean;
  constructor(x1: number, y1: number, x2: number, y2: number, upper: boolean, strength: number, effectDistance: number, underwater: boolean) {
    super(x1, y1, x2, y2, upper);
    sincos(this.shape.alpha);
    this.slideX = strength * sc.cos;
    this.slideY = strength * sc.sin;
    this.effectDistance = effectDistance;
    const length = Math.sqrt(square(x2 - x1) + square(y2 - y1));
    const influence = length / 2 + effectDistance + 50;
    this.squareInfluenceDistance = influence * influence;
    this.underwater = underwater;
  }
}

export class Actor {
  index: number;
  position: Point;
  r: number;
  squareR: number;
  upper: boolean;
  orientation: number;
  proposedPosition: Point;
  proposedOrientation = 0;
  proposedUpper: boolean;
  positionRejected = false;
  underwater = false;
  inSlider = false;
  big: boolean;
  images: { body: string; bodyUnderwater: string; head: string; shadow: string };
  sounds: string[];
  playSoundProbability: number;

  constructor(index: number, x: number, y: number, r: number, upper: boolean, big: boolean,
    images: Actor["images"], sounds: string[], playSoundProbability: number, rng: Rng) {
    this.index = index;
    this.position = { x, y };
    this.r = r;
    this.squareR = r * r;
    this.upper = upper;
    this.big = big;
    this.images = images;
    this.sounds = sounds;
    this.playSoundProbability = playSoundProbability;
    this.proposedPosition = { x, y };
    this.proposedUpper = upper;
    this.orientation = randomDirection(rng, 1, 2 * Math.PI);
  }

  reject(): void {
    this.positionRejected = true;
  }

  pickSound(rng: Rng): string {
    const v = rng.next();
    return v < 0.333333 ? this.sounds[0] : v < 0.666666 ? this.sounds[1] : this.sounds[2];
  }
}

export class Sheep extends Actor {
  p: SheepParams;
  movingObstacle: boolean;
  playSoundNearDogProbability: number;
  soundNearDogSquareDistance: number;
  squareFarFlockEffectDistance: number;
  lastPosition: Point;
  beforeLastPosition: Point;
  directionDelta = 0;
  lastDirectionDelta = 0;
  minimumDogSquareDistance = Infinity;
  inObjective = false;

  constructor(index: number, x: number, y: number, upper: boolean, t: SheepType, params: SheepParams, rng: Rng) {
    super(index, x, y, t.r, upper, t.big, t.images, t.sounds, t.playSoundProbability, rng);
    // every animal gets its own variation (±10%) of every parameter
    const p = {} as SheepParams;
    for (const k of Object.keys(params) as (keyof SheepParams)[]) p[k] = randomize(rng, params[k]);
    this.p = p;
    this.movingObstacle = t.movingObstacle;
    this.playSoundNearDogProbability = randomize(rng, t.playSoundNearDogProbability);
    this.soundNearDogSquareDistance = square(randomize(rng, t.soundNearDogDistance));
    this.squareFarFlockEffectDistance = square(p.farFlockEffectDistance);
    this.lastPosition = { x, y };
    this.beforeLastPosition = { x, y };
  }
}

export class Dog extends Actor {
  t: DogType;
  squareEffectDistance: number;
  soundNearSheepSquareDistance: number;
  minimumSheepSquareDistance = Infinity;

  constructor(index: number, x: number, y: number, upper: boolean, t: DogType, rng: Rng) {
    super(index, x, y, t.r, upper, false, t.images, t.sounds, t.playSoundProbability, rng);
    this.t = t;
    this.squareEffectDistance = square(t.effectDistance);
    this.soundNearSheepSquareDistance = square(t.soundNearSheepDistance);
  }
}

export class Bonus {
  upper: boolean;
  showProbability: number;
  animation: string;
  points: Point[];
  position: Point = { x: -100, y: -100 };
  active = false;
  used = false;
  activeSince = 0;
  constructor(b: Level["bonuses"][number]) {
    this.upper = b.upper;
    this.showProbability = b.showProbability;
    this.animation = b.animation;
    this.points = b.points;
  }
}

export type Outcome = "playing" | "success" | "fail";

export class World {
  readonly level: Level;
  readonly catalog: Catalog;
  readonly difficulty: Difficulty;
  readonly control: ControlType;
  readonly rng: Rng;

  sheep: Sheep[] = [];
  dogs: Dog[] = [];
  bonuses: Bonus[] = [];
  protected linear: Obstacle[] = [];
  protected circular: (CircleItem & { field: Field })[] = [];
  protected foods: (CircleItem & { field: Field })[] = [];
  protected muds: (CircleItem & { speedMultiplier: number; underwater: boolean })[] = [];
  protected sliders: Slider[] = [];
  protected gates: LinearItem[] = [];
  objectives: (CircleItem & { multiplier: number })[] = [];

  size: Point;
  offset: Point;
  timeLimit: number;
  timeForGold: number;
  objectiveNumber = 0;
  sheepInObjective = 0;
  objectivesReached = false;
  steps = 0;
  outcome: Outcome = "playing";

  protected border: { exponent: number; multiplier: number; effectDistance: number };
  /** the modern version looks at the pens before the time: arriving on the last step wins */
  protected pensFirst = false;
  protected inMud = false;
  protected near = { p2: false };
  protected field = { weight: 0, angle: 0 };

  constructor(level: Level, catalog: Catalog, difficulty: Difficulty, control: ControlType, seed: number) {
    this.level = level;
    this.catalog = catalog;
    this.difficulty = difficulty;
    this.control = control;
    this.rng = new Rng(seed);
    this.size = { ...level.size };
    this.offset = { ...level.offset };
    const gold = level.timeForGold[difficulty - 1];
    this.timeForGold = gold;
    this.timeLimit = difficulty === 1 ? satMin(60, gold * 4) : difficulty === 2 ? satMin(45, gold * 3) : satMin(30, gold * 2);
    this.border = {
      exponent: level.style.borderExponent,
      multiplier: level.style.borderMultiplier,
      effectDistance: level.style.borderEffectDistance,
    };

    const field = (f: { multiplier: number; exponent: number; effectDistance: number }): Field =>
      ({ ...f, squareEffectDistance: square(f.effectDistance) });
    const circle = (x: number, y: number, r: number, upper: boolean): CircleItem =>
      ({ position: { x, y }, r, squareR: r * r, upper });

    // same order as Level.initialize: animals sorted by type, as the SQL query did
    let index = 0;
    const sheepSorted = [...level.sheep].sort((a, b) => Number(a.type) - Number(b.type));
    for (const s of sheepSorted) {
      const t = catalog.sheep[s.type];
      if (!t?.params) continue; // the query joined SheepParameter: types without parameters were skipped
      const sheep = new Sheep(index++, s.x, s.y, s.upper, t, t.params[difficulty - 1], this.rng);
      this.sheep.push(sheep);
      if (!sheep.movingObstacle) this.objectiveNumber++;
    }
    for (const d of level.dogs) this.dogs.push(new Dog(index++, d.x, d.y, d.upper, catalog.dogs[d.type], this.rng));
    for (const o of level.linearObstacles) this.linear.push(new Obstacle(o.x1, o.y1, o.x2, o.y2, o.upper, field(catalog.obstacles[o.type])));
    for (const o of level.circularObstacles) this.circular.push({ ...circle(o.x, o.y, o.r, o.upper), field: field(catalog.obstacles[o.type]) });
    for (const f of level.foods) this.foods.push({ ...circle(f.x, f.y, f.r, f.upper), field: field(catalog.foods[f.type]) });
    for (const m of level.muds) this.muds.push({ ...circle(m.x, m.y, m.r, m.upper), speedMultiplier: catalog.muds[m.type].speedMultiplier, underwater: m.underwater });
    const objectiveMultiplier = catalog.objectiveMultiplier[difficulty - 1];
    for (const o of level.objectives) this.objectives.push({ ...circle(o.x, o.y, o.r, false), multiplier: objectiveMultiplier });
    for (const s of level.sliders) {
      const t = catalog.sliders[s.type];
      this.sliders.push(new Slider(s.x1, s.y1, s.x2, s.y2, s.upper, t.strength, t.effectDistance, s.underwater));
    }
    for (const g of level.gates) this.gates.push(new LinearItem(g.x1, g.y1, g.x2, g.y2, false));
    for (const b of level.bonuses) this.bonuses.push(new Bonus(b));
  }

  get seconds(): number {
    return this.steps / STEPS_PER_SECOND;
  }

  get timeLeft(): number {
    return Math.max(0, this.timeLimit - this.seconds);
  }

  /** one frame: moves everything, then checks time and pens. Returns the sounds to play. */
  step(input: Input): SoundEvent[] {
    const sounds: SoundEvent[] = [];
    if (this.outcome !== "playing") return sounds;
    this.steps++;

    this.stepBonuses(sounds);
    for (const dog of this.dogs) {
      let dx = 0;
      let dy = 0;
      if (this.control === "touch" && input.screen) {
        dx = input.screen.x - this.offset.x - dog.position.x;
        dy = input.screen.y - this.offset.y - dog.position.y;
      } else if (this.control === "dpad" && input.screen) {
        dx = (input.screen.x - 160) / DPAD_MULTIPLIER;
        dy = input.screen.y > 240 ? (input.screen.y - 400) / DPAD_MULTIPLIER : (input.screen.y - 80) / DPAD_MULTIPLIER;
      } else if (this.control === "tilt" && input.tilt) {
        dx = 40 * input.tilt.x;
        dy = -40 * input.tilt.y;
      }
      this.updateDog(dog, input.pressed, dx, dy);
    }
    for (const sheep of this.sheep) this.updateSheep(sheep);
    this.verifyCollisions(sounds);
    this.updateOffset();
    this.verifyObjectives();

    // GlView.doCycle: time first, then the pens
    if (this.pensFirst && this.objectivesReached) {
      this.outcome = "success";
      return sounds;
    }
    if (this.timeLeft < 10) sounds.push({ sound: this.level.style.sounds.timer, actor: -1 });
    if (this.timeLeft <= 0) {
      this.outcome = "fail";
      return sounds;
    }
    if (this.objectivesReached) {
      this.outcome = "success";
      return sounds;
    }

    for (const s of this.sheep) {
      if (this.rng.next() < s.playSoundProbability
        || (s.minimumDogSquareDistance < s.soundNearDogSquareDistance && this.rng.next() < s.playSoundNearDogProbability)) {
        sounds.push({ sound: s.pickSound(this.rng), actor: s.index });
      }
    }
    for (const d of this.dogs) {
      if (this.rng.next() < d.playSoundProbability
        || (d.minimumSheepSquareDistance < d.soundNearSheepSquareDistance && this.rng.next() < d.t.playSoundNearSheepProbability)) {
        sounds.push({ sound: d.pickSound(this.rng), actor: d.index });
      }
    }
    return sounds;
  }

  private stepBonuses(sounds: SoundEvent[]): void {
    for (const b of this.bonuses) {
      if (b.used) continue;
      if (!b.active) {
        if (this.seconds > 30 && this.rng.next() <= b.showProbability) {
          b.active = true;
          b.activeSince = this.steps;
          const v = this.rng.next();
          const i = v <= 0.2 ? 0 : v <= 0.4 ? 1 : v <= 0.6 ? 2 : v <= 0.8 ? 3 : 4;
          b.position = { ...b.points[i] };
          sounds.push({ sound: "bonus1", actor: -1 });
        }
      } else if ((this.steps - b.activeSince) / STEPS_PER_SECOND > 15) {
        b.active = false;
        b.used = true;
        sounds.push({ sound: "bonus1", actor: -1 });
      }
    }
  }

  gateIntersection(p1: Point, p2: Point): boolean {
    for (const g of this.gates) if (isIntersectionSS(g.shape.p1, g.shape.p2, p1, p2)) return true;
    return false;
  }

  protected updateDog(dog: Dog, pressed: boolean, deltaX: number, deltaY: number): void {
    dog.minimumSheepSquareDistance = Infinity;
    dog.positionRejected = false;
    dog.underwater = false;
    if (!pressed) {
      deltaX = 0;
      deltaY = 0;
    }
    const f = this.field;
    for (const o of this.linear) {
      if (dog.upper !== o.upper) continue;
      segmentField(dog.position, dog.r, o.shape, o.field.multiplier, o.field.exponent, o.field.effectDistance, o.field.squareEffectDistance, f);
      if (f.weight > 0) {
        sincos(f.angle);
        deltaX += sat(-DOG_SATURATION, DOG_SATURATION, f.weight * sc.cos);
        deltaY += sat(-DOG_SATURATION, DOG_SATURATION, f.weight * sc.sin);
      }
    }
    for (const o of this.circular) {
      if (dog.upper !== o.upper) continue;
      const sq = squareModulus(o.position, dog.position);
      if (sq <= o.field.squareEffectDistance) {
        const distance = satMinDelta(Math.sqrt(sq) - dog.r - o.r);
        const direction = atan2P(o.position, dog.position);
        const weight = o.field.multiplier / pow(distance, o.field.exponent);
        sincos(direction);
        deltaX += sat(-DOG_SATURATION, DOG_SATURATION, weight * sc.cos);
        deltaY += sat(-DOG_SATURATION, DOG_SATURATION, weight * sc.sin);
      }
    }
    let slideX = 0;
    let slideY = 0;
    dog.inSlider = false;
    for (const s of this.sliders) {
      if (dog.upper === s.upper && squareModulus(s.shape.middle, dog.position) <= s.squareInfluenceDistance) {
        const d = simpleDistance(dog.position, s.shape, this.near);
        if (d + dog.r <= s.effectDistance) {
          slideX = s.slideX;
          slideY = s.slideY;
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
    if (this.gateIntersection(dog.position, dog.proposedPosition)) dog.proposedUpper = !dog.upper;
  }

  /** the random part of a movement, centred on 0 (almost: see defect A2 in the plan) */
  protected noise(sigma: number): number {
    return pseudoGaussian(this.rng, sigma);
  }

  /** square of the distance a dog takes a bone from; 2010 added 25 to the squared radius (defect B4) */
  protected bonusSquareReach(dog: Dog): number {
    return dog.squareR + 25;
  }

  /** speed multiplier of the mud the actor stands in (1 = none); also sets `underwater` and `inMud` */
  protected mud(a: Actor): number {
    let inMud = false;
    let multiplier = 1;
    this.inMud = false;
    for (const m of this.muds) {
      if (a.upper !== m.upper) continue;
      const sq = squareModulus(a.position, m.position);
      if (sq < m.squareR) {
        if (!inMud) {
          multiplier = m.speedMultiplier;
          inMud = true;
        }
        if (!a.underwater && m.underwater && Math.sqrt(sq) + a.r < m.r) a.underwater = true;
      }
    }
    this.inMud = inMud;
    return inMud ? multiplier : 1;
  }

  protected updateSheep(s: Sheep): void {
    const p = s.p;
    const rng = this.rng;
    s.positionRejected = false;
    s.underwater = false;

    const modulusRandom = pseudoGaussian(rng, p.modulusVariance) * p.randomMultiplier;
    const directionRandom = s.orientation + randomDirection(rng, p.orientationVariance, p.orientationSaturation);
    sincos(directionRandom);
    let deltaX = modulusRandom * sc.cos
      + (s.position.x - s.lastPosition.x) * p.speedMultiplier
      + (s.position.x - s.beforeLastPosition.x) * p.inertiaMultiplier;
    let deltaY = modulusRandom * sc.sin
      + (s.position.y - s.lastPosition.y) * p.speedMultiplier
      + (s.position.y - s.beforeLastPosition.y) * p.inertiaMultiplier;

    s.minimumDogSquareDistance = Infinity;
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
      if (o === s) continue;
      const sq = squareModulus(o.position, s.position);
      if (sq <= o.squareFarFlockEffectDistance && (s.upper === o.upper || this.gateIntersection(o.position, s.position))) {
        const distance = satMinDelta(Math.sqrt(sq) - s.r - o.r);
        const direction = atan2P(o.position, s.position);
        const logDistance = log(distance); // shared by the two exponents (distance >= DELTA > 0)
        const weight = p.flockMultiplier * o.p.flockWeight
          * (p.nearFlockCoefficient / powLog(distance, logDistance, p.nearFlockExponent)
            + p.farFlockCoefficient / powLog(distance, logDistance, p.farFlockExponent));
        sincos(direction);
        deltaX += weight * sc.cos;
        deltaY += weight * sc.sin;
      }
    }

    const f = this.field;
    for (const o of this.linear) {
      if (s.upper !== o.upper) continue;
      segmentField(s.position, s.r, o.shape, o.field.multiplier, o.field.exponent, o.field.effectDistance, o.field.squareEffectDistance, f);
      if (f.weight > 0) {
        sincos(f.angle);
        deltaX += p.obstacleMultiplier * f.weight * sc.cos;
        deltaY += p.obstacleMultiplier * f.weight * sc.sin;
      }
    }
    for (const o of this.circular) {
      if (s.upper !== o.upper) continue;
      const sq = squareModulus(o.position, s.position);
      if (sq <= o.field.squareEffectDistance) {
        const distance = satMinDelta(Math.sqrt(sq) - s.r - o.r);
        const direction = atan2P(o.position, s.position);
        const weight = o.field.multiplier / pow(distance, o.field.exponent);
        sincos(direction);
        deltaX += p.obstacleMultiplier * weight * sc.cos;
        deltaY += p.obstacleMultiplier * weight * sc.sin;
      }
    }
    for (const o of this.foods) {
      if (s.upper !== o.upper) continue;
      const sq = squareModulus(o.position, s.position);
      if (sq <= o.field.squareEffectDistance) {
        const direction = atan2P(o.position, s.position);
        const weight = o.field.multiplier * satMin(0, 1 / pow((Math.sqrt(sq) - s.r - o.r), o.field.exponent));
        sincos(direction);
        deltaX += p.foodMultiplier * weight * sc.cos;
        deltaY += p.foodMultiplier * weight * sc.sin;
      }
    }
    if (!s.movingObstacle) {
      // inside a pen, near its edge: pulled back towards the centre
      for (const o of this.objectives) {
        const sq = squareModulus(o.position, s.position);
        if (sq <= o.squareR && Math.sqrt(sq) >= o.r - 3 * s.r) {
          const direction = atan2P(o.position, s.position);
          sincos(direction);
          deltaX += o.multiplier * sc.cos;
          deltaY += o.multiplier * sc.sin;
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
          slideX = sl.slideX;
          slideY = sl.slideY;
          s.inSlider = true;
          if (sl.underwater) s.underwater = true;
          break;
        } else if (this.near.p2 && d <= sl.effectDistance + 50) {
          // near the end of a stream: pushed away from its mouth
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

    let mod = satThreshold(p.modulusThreshold, p.modulusSaturation, modulusV(deltaX, deltaY));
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
    if (this.gateIntersection(s.position, s.proposedPosition)) s.proposedUpper = !s.upper;
  }

  protected commitSheep(s: Sheep): void {
    s.beforeLastPosition = s.lastPosition;
    s.lastPosition = s.position;
    if (s.positionRejected) {
      const p = s.p;
      s.directionDelta = s.proposedOrientation - s.orientation
        + this.noise(p.orientationVariance) * p.orientationSaturation
        + s.lastDirectionDelta * p.orientationSpeedMultiplier;
      s.orientation += sign(s.directionDelta) * satThreshold(p.orientationThreshold, p.orientationSaturation, Math.abs(s.directionDelta));
      s.proposedPosition = s.position;
      s.proposedUpper = s.upper;
    } else {
      s.position = s.proposedPosition;
      s.orientation = s.proposedOrientation;
      s.upper = s.proposedUpper;
    }
    s.lastDirectionDelta = s.directionDelta;
    s.inObjective = this.objectives.some((o) => squareModulus(s.position, o.position) <= o.squareR);
  }

  protected commitDog(dog: Dog, sounds: SoundEvent[]): void {
    if (dog.positionRejected) {
      dog.proposedPosition = dog.position;
      dog.proposedUpper = dog.upper;
    } else {
      dog.position = dog.proposedPosition;
      dog.upper = dog.proposedUpper;
    }
    for (const b of this.bonuses) {
      if (b.active && dog.upper === b.upper && squareModulus(dog.position, b.position) <= this.bonusSquareReach(dog)) {
        b.active = false;
        b.used = true;
        this.timeLimit += 60;
        sounds.push({ sound: "bonus1off", actor: -1 });
      }
    }
  }

  protected verifyCollisions(sounds: SoundEvent[]): void {
    for (const s of this.sheep) {
      for (const o of this.linear) {
        if (s.proposedUpper === o.upper && isIntersectionCS(s.proposedPosition, s.r, o.shape.p1, o.shape.p2)) {
          s.reject();
          break;
        }
      }
      if (s.positionRejected) continue;
      for (const o of this.circular) {
        if (s.proposedUpper === o.upper && isIntersectionCC(s.proposedPosition, s.r, o.position, o.r)) {
          s.reject();
          break;
        }
      }
    }
    for (const d of this.dogs) {
      for (const o of this.linear) {
        if (d.proposedUpper === o.upper && isIntersectionCS(d.proposedPosition, d.r, o.shape.p1, o.shape.p2)) {
          d.reject();
          break;
        }
      }
      if (d.positionRejected) {
        this.commitDog(d, sounds);
        continue;
      }
      for (const o of this.circular) {
        if (d.proposedUpper === o.upper && isIntersectionCC(d.proposedPosition, d.r, o.position, o.r)) {
          d.reject();
          break;
        }
      }
    }
    for (const s of this.sheep) {
      if (s.positionRejected) {
        this.commitSheep(s);
        continue;
      }
      for (const d of this.dogs) {
        if (isIntersectionCC(s.proposedPosition, s.r, d.position, d.r)
          && (s.proposedUpper === d.upper || this.gateIntersection(s.proposedPosition, d.position))) {
          s.reject();
          break;
        }
      }
      if (s.positionRejected) {
        this.commitSheep(s);
        continue;
      }
      for (const o of this.sheep) {
        if (o !== s && isIntersectionCC(s.proposedPosition, s.r, o.position, o.r)
          && (s.proposedUpper === o.upper || this.gateIntersection(s.proposedPosition, o.position))) {
          s.reject();
          break;
        }
      }
      this.commitSheep(s);
    }
    for (const d of this.dogs) {
      if (d.positionRejected) {
        this.commitDog(d, sounds);
        continue;
      }
      for (const o of this.dogs) {
        if (o !== d && isIntersectionCC(d.proposedPosition, d.r, o.position, o.r)
          && (d.proposedUpper === o.upper || this.gateIntersection(d.proposedPosition, o.position))) {
          d.reject();
          break;
        }
      }
      if (d.positionRejected) {
        this.commitDog(d, sounds);
        continue;
      }
      for (const s of this.sheep) {
        if (isIntersectionCC(d.proposedPosition, d.r, s.position, s.r)
          && (d.proposedUpper === s.upper || this.gateIntersection(d.proposedPosition, s.position))) {
          d.reject();
          break;
        }
      }
      this.commitDog(d, sounds);
    }
  }

  /** camera that follows the dog, with margins and a maximum speed (Level.updateOffset) */
  protected updateOffset(): void {
    if (this.dogs.length === 0) return;
    const w = DISPLAY.width;
    const h = DISPLAY.height;
    let x = 0;
    let y = 0;
    for (const d of this.dogs) {
      x += d.position.x;
      y += d.position.y;
    }
    x /= this.dogs.length;
    y /= this.dogs.length;
    const last = { ...this.offset };
    const o = this.offset;
    if (x < H_MARGIN) o.x = 0;
    else if (x < H_MARGIN - o.x) o.x = H_MARGIN - x;
    if (x > this.size.x - H_MARGIN) o.x = w - this.size.x;
    else if (x > w - H_MARGIN - o.x) o.x = w - H_MARGIN - x;
    if (y < V_MARGIN) o.y = 0;
    else if (y < V_MARGIN - o.y) o.y = V_MARGIN - y;
    if (y > this.size.y - V_MARGIN) o.y = h - this.size.y;
    else if (y > h - V_MARGIN - o.y) o.y = h - V_MARGIN - y;
    o.x = sat(last.x - OFFSET_SPEED, last.x + OFFSET_SPEED, o.x);
    o.y = sat(last.y - OFFSET_SPEED, last.y + OFFSET_SPEED, o.y);
  }

  private verifyObjectives(): void {
    this.objectivesReached = true;
    this.sheepInObjective = 0;
    for (const s of this.sheep) {
      if (s.movingObstacle) continue;
      if (s.inObjective) this.sheepInObjective++;
      else this.objectivesReached = false;
    }
  }
}
