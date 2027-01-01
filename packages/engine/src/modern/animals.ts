// The animals of the modern levels: the 2010 ones (sheep, black sheep, lamb,
// ram, the three cows and the bull) and the new ones drawn for F5 (hens,
// rooster, chick, duck, geese, pigs, goat, donkey, rabbit, wolf).
//
// modernCatalog() builds an engine Catalog whose `sheep` table is keyed by
// the AnimalKind of the modern format, from the classic catalog: the 2010
// animals keep their entry as it is; the new ones start from the behaviour of
// the sheep (type "1") and change it with a few factors, their character
// (D100), with their own radius, frame and pictures. The wolf has a behaviour
// of its own (D101, world.ts). Every animal has its own passable width (D66):
// passWidthFor(radius).

import type { Catalog, SheepParams, SheepType } from "../level.ts";
import { ANIMAL_KINDS, OBSTACLE_ANIMALS, type AnimalKind, type AnimalStart, type ModernLevel } from "./format.ts";
import { DOG_RADIUS, passWidthFor } from "./rules.ts";

/** an animal of F5: the file prefix of its pictures, its radius and the side of its picture, in points */
interface NewAnimal {
  file: string;
  r: number;
  frame: number;
  name: string;
}

/** from the drawings of the new animals (radius_pt, frame_pt) */
const NEW_ANIMALS: Partial<Record<AnimalKind, NewAnimal>> = {
  "hen-white": { file: "gallina-bianca", r: 7, frame: 32, name: "Gallina bianca" },
  "hen-brown": { file: "gallina-marrone", r: 7, frame: 32, name: "Gallina marrone" },
  rooster: { file: "gallo", r: 7.2, frame: 32, name: "Gallo" },
  chick: { file: "pulcino", r: 4, frame: 32, name: "Pulcino" },
  duck: { file: "anatra", r: 7, frame: 32, name: "Anatra" },
  "goose-white": { file: "oca-bianca", r: 8, frame: 32, name: "Oca bianca" },
  "goose-grey": { file: "oca-grigia", r: 8, frame: 32, name: "Oca grigia" },
  pig: { file: "maiale", r: 13, frame: 64, name: "Maiale" },
  "pig-spotted": { file: "maiale-pezzato", r: 13, frame: 64, name: "Maiale pezzato" },
  goat: { file: "capra", r: 9.5, frame: 32, name: "Capra" },
  donkey: { file: "asino", r: 19, frame: 64, name: "Asino" },
  rabbit: { file: "coniglio", r: 5.5, frame: 32, name: "Coniglio" },
  wolf: { file: "lupo", r: 10, frame: 32, name: "Lupo" },
};

/** the 2010 entry of each 2010 animal in the classic catalog */
const CLASSIC_TYPE: Partial<Record<AnimalKind, string>> = { sheep: "1", blacksheep: "2", lamb: "3", ram: "4", cow: "5", bull: "8" };

/** the three coats of the 2010 cows (AnimalStart.v), as classic types */
export const COW_COATS = ["5", "6", "7"] as const;

/**
 * the character of the new animals (D100): factors on the parameters of the
 * sheep. speed: how fast it runs; flock: how much it keeps close to the
 * others (0: it goes its own way); dog: how much it fears the dog; restless:
 * how much it wanders; food: how greedy it is
 */
const CHARACTER: Partial<Record<AnimalKind, { speed?: number; flock?: number; dog?: number; restless?: number; food?: number }>> = {
  "hen-white": { speed: 0.9, flock: 0.5, dog: 1.2, restless: 1.4 },
  "hen-brown": { speed: 0.9, flock: 0.5, dog: 1.2, restless: 1.4 },
  rooster: { flock: 0.4, dog: 0.8, restless: 1.4 },
  chick: { speed: 0.8, flock: 1.6, dog: 1.2 },
  duck: { speed: 0.9, flock: 1.4 },
  "goose-white": { flock: 1.8, dog: 0.8 },
  "goose-grey": { flock: 1.8, dog: 0.8 },
  pig: { speed: 0.85, flock: 0.5, dog: 0.8, food: 2 },
  "pig-spotted": { speed: 0.85, flock: 0.5, dog: 0.8, food: 2 },
  goat: { speed: 1.1, flock: 0.3, dog: 0.8, food: 1.5 },
  donkey: { speed: 0.85, flock: 0.2, dog: 0.4 },
  rabbit: { speed: 1.25, flock: 0, dog: 1.3, restless: 1.6 },
};

/** animals that swim: a pond does not slow them down (D100) */
export const SWIMMERS: ReadonlySet<AnimalKind> = new Set<AnimalKind>(["duck", "goose-white", "goose-grey"]);
/** animals at home in the mud, which does not slow them down (D100) */
export const MUD_LOVERS: ReadonlySet<AnimalKind> = new Set<AnimalKind>(["pig", "pig-spotted"]);

/** too big for the wolf, which leaves them alone (D101) */
const BIG_ANIMALS: ReadonlySet<AnimalKind> = new Set<AnimalKind>(["cow", "bull", "donkey", "wolf"]);
/** does the wolf go after this animal? */
export const isPrey = (k: AnimalKind): boolean => !BIG_ANIMALS.has(k);

function withCharacter(p: SheepParams, kind: AnimalKind): SheepParams {
  const c = CHARACTER[kind];
  if (!c) return p;
  return {
    ...p,
    modulusSaturation: p.modulusSaturation * (c.speed ?? 1),
    farFlockCoefficient: p.farFlockCoefficient * (c.flock ?? 1),
    dogMultiplier: p.dogMultiplier * (c.dog ?? 1),
    randomMultiplier: p.randomMultiplier * (c.restless ?? 1),
    foodMultiplier: p.foodMultiplier * (c.food ?? 1),
  };
}

/** the sheep of every kind: what a new animal of the editor has to be to go into the pen by itself (D99) */
export const SHEEP_FAMILY: ReadonlySet<AnimalKind> = new Set<AnimalKind>(["sheep", "blacksheep", "lamb", "ram"]);

/** radius of an animal kind, from the classic catalog for the 2010 ones */
export function animalRadius(kind: AnimalKind, classic: Catalog): number {
  const n = NEW_ANIMALS[kind];
  if (n) return n.r;
  return classic.sheep[CLASSIC_TYPE[kind] ?? "1"]?.r ?? 10;
}

/** the passable width of each animal class of a level, the dog included */
export function levelPassWidths(level: Pick<ModernLevel, "animals">, classic: Catalog): { min: number; max: number; all: number[]; byKind: Map<AnimalKind, number> } {
  const byKind = new Map<AnimalKind, number>();
  let min = passWidthFor(DOG_RADIUS);
  let max = min;
  for (const a of level.animals) {
    if (byKind.has(a.kind)) continue;
    const w = passWidthFor(animalRadius(a.kind, classic));
    byKind.set(a.kind, w);
    if (w < min) min = w;
    if (w > max) max = w;
  }
  return { min, max, all: [...new Set([passWidthFor(DOG_RADIUS), ...byKind.values()])].sort((a, b) => a - b), byKind };
}

/**
 * the engine catalog of the modern levels: the classic one with `sheep`
 * keyed by AnimalKind (and, for the cows, `cow:1` and `cow:2` for the other
 * two coats)
 */
export function modernCatalog(classic: Catalog): Catalog {
  const base = classic.sheep["1"];
  const cow = classic.sheep["5"];
  const sheep: Record<string, SheepType> = {};
  for (const kind of ANIMAL_KINDS) {
    const n = NEW_ANIMALS[kind];
    if (n) {
      sheep[kind] = {
        ...base,
        name: n.name,
        r: n.r,
        big: n.frame > 32,
        params: base.params && (base.params.map((p) => withCharacter(p, kind)) as NonNullable<SheepType["params"]>),
        movingObstacle: OBSTACLE_ANIMALS.has(kind),
        images: { body: `${n.file}_body.png`, bodyUnderwater: `${n.file}_body.png`, head: `${n.file}_head.png`, shadow: `${n.file}_shadow.png` },
        sounds: ["", "", ""],
        playSoundProbability: 0,
        playSoundNearDogProbability: 0,
      };
      continue;
    }
    const t = classic.sheep[CLASSIC_TYPE[kind] ?? "1"];
    // the bull and the other cows had no behaviour in 2010: they move as the first cow
    sheep[kind] = { ...t, params: t.params ?? cow.params };
  }
  COW_COATS.forEach((type, v) => {
    if (v > 0) sheep[`cow:${v}`] = { ...classic.sheep[type], params: cow.params };
  });
  return { ...classic, sheep };
}

/** the catalog key of an animal at the start (the coat of a cow) */
export const animalType = (a: AnimalStart): string => (a.kind === "cow" && a.v ? `cow:${a.v}` : a.kind);
