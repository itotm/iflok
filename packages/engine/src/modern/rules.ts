// The rules of the footprint (PIANO F5, "regole dell'ingombro"), measured on
// the engine in the study of the generated scenery. They belong to generator
// version 1: changing a value changes the footprint of every saved level, so
// a change needs a new GENERATOR_VERSION (format.ts) with the old values kept.

import { sin } from "../detmath.ts";

export const FOOTPRINT_RULES = {
  /** shortest side of a footprint polyline (points): shorter sides join their neighbours when the deviation allows */
  minSeg: 20,
  /** tolerance of the Ramer–Douglas–Peucker simplification of a stroke */
  rdpEps: 3,
  /** a short side joins its neighbour only if the new line stays this close to the stroke */
  maxDev: 5,
  /** gaps up to this are always closed (welded) */
  weldGap: 12,
  /** concave corners sharper than this (degrees) get a filling segment (under 30° a sheep stays stuck) */
  cornerMin: 45,
  /** a group of pieces becomes one shape only if it is not bigger than this times the area they already block */
  maxInflate: 1.5,
  /** the one shape of a fused group is drawn in by this (points), at most a quarter of the smallest piece's radius */
  inset: 3,
} as const;

/** constants of the generators: the skeletons are made to meet the rules when they are generated */
export const GENC = { minSeg: 20, smallR: 16, band: 3 } as const;

/** capsule radius of the lines: half their drawn width */
export const HALF_W = { wall: 5.3, fence: 2, hedge: 10 } as const;

/** width of a stream's current in the engine (twice the 24.5 of the 2010 sliders) */
export const STREAM_W = 49;
/** effect distance of a stream (the 2010 sliders) */
export const STREAM_EFFECT = 24.5;
/** strength of the current, per force 1, 2, 3 (the slider types of 2010) */
export const STREAM_STRENGTH = [4, 8, 12] as const;

/** the pen: radius of the two gate posts and the entrance it gets by default */
export const PEN_POST = 4.4;
export const PEN_GATE = 54;

/** the radius of the dog, which is in every level: its passable width always counts */
export const DOG_RADIUS = 10;

/**
 * the passable width of an animal of radius r (D66): its diameter + 6,
 * rounded up to 10 points. Sheep, lamb and dog: 30; a cow (24.6): 60; the
 * donkey (19): 50; a hen, a rabbit or a chick: 20. A gap narrower than this
 * is a trap for the animal: it gets in and does not get through
 */
export const passWidthFor = (r: number): number => Math.ceil((2 * r + 6) / 10) * 10;

/** the widest entrance a pen of radius r can have between its two gate posts */
export const penGateMax = (r: number): number => Math.floor(2 * r * sin(1.2) - 2 * PEN_POST);
