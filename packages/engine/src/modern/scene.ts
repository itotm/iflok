// A modern level ready to draw and to play: the models of its elements and
// its footprint, derived from the level data (never stored). This is the one
// call the site makes after loading or editing a level:
//
//   const scene = buildScene(level, classicCatalog);
//   scene.models    -> the drawing (one model per element, in level order)
//   scene.footprint -> the engine (new ModernWorld(level, catalog, ..., { scene }))
//
// The passable widths come from the animals of the level (D66); the pens
// take the largest for their entrance (D50, D67), so moving an animal of a
// new kind into the level may change the pens and the closers: rebuild the
// scene after every edit (it is fast: a few milliseconds for a busy level).

import type { Catalog } from "../level.ts";
import type { AnimalKind, ModernLevel } from "./format.ts";
import { generateModels, type ElementModel } from "./generate.ts";
import { buildFootprint, type Footprint } from "./footprint.ts";
import { levelPassWidths } from "./animals.ts";

export interface Scene {
  /** passable width per animal class present, and the smallest and largest (dog included) */
  widths: { min: number; max: number; all?: number[]; byKind: Map<AnimalKind, number> };
  models: ElementModel[];
  footprint: Footprint;
}

export function buildScene(level: ModernLevel, classic: Catalog): Scene {
  const widths = levelPassWidths(level, classic);
  const models = generateModels(level.elements, { passW: widths.max });
  const footprint = buildFootprint(models, level.elements.map((e) => e.look), widths, level.size);
  return { widths, models, footprint };
}
