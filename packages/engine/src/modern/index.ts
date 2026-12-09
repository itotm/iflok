// The modern mode (F5): generated scenery, capsule footprint, ModernWorld.
// Exported by the engine as the namespace `modern`:
//
//   import { modern } from "@iflok/engine";
//   const level = modern.sanitizeModernLevel(json);
//   const scene = modern.buildScene(level, classicCatalog);   // models + footprint
//   draw(scene.models, scene.footprint.patches);              // the drawing stage
//   const world = new modern.ModernWorld(level, classicCatalog, difficulty, control, seed, { scene });
//
// Files: format.ts (level data, sanitize, compact form), generate.ts with
// nature.ts and accessories.ts (element -> model), fluids.ts (fused ponds
// and mud), footprint.ts (models -> capsules, zones, streams), animals.ts
// (catalog of the modern animals), scene.ts, world.ts, convert.ts (2010 and
// F4 levels -> modern), validate.ts.

export * from "./format.ts";
export * from "./rules.ts";
export * from "./foot.ts";
export * from "./nature.ts";
export * from "./accessories.ts";
export * from "./generate.ts";
export * from "./fluids.ts";
export * from "./footprint.ts";
export * from "./animals.ts";
export * from "./scene.ts";
export * from "./world.ts";
export * from "./convert.ts";
export * from "./validate.ts";
export * from "./link.ts";
export { rng, subSeed, type Rnd } from "./random.ts";
export * as geom from "./geom.ts";
