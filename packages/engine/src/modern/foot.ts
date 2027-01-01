// The raw footprint of a generated model: what its skeleton asks of the
// engine, before the rules of footprint.ts (simplification, welding, fusion)
// turn it into capsules. Every model carries a `foot` list of these and a
// bounding box of its drawing.

import type { Point } from "../level.ts";
import type { Box } from "./geom.ts";

export type RawFoot =
  /** a round obstacle (a trunk, a round rock, a post); exact: kept as it is, no welding into it */
  | { t: "circle"; x: number; y: number; r: number; exact?: boolean }
  /** a closed convex polygon, solid inside (a rock, the walls of a barn, a trough) */
  | { t: "poly"; pts: Point[] }
  /**
   * a segment with a radius. open: the rails of a bridge, never closed to each
   * other; upper: on the upper layer (the deck of a bridge, as in 2010)
   */
  | { t: "capsule"; a: Point; b: Point; r: number; open?: boolean; upper?: boolean; exact?: boolean }
  /** a wall, fence or hedge (or the fence of a pen): a polyline with a radius, simplified by the rules; corners: what its square corners add to it */
  | { t: "line"; pts: Point[]; rad: number; pen?: boolean; exact?: boolean; corners?: { a: Point; b: Point; r: number }[] }
  /** the deck of a bridge: a zone of the upper layer (no current, no mud) */
  | { t: "deck"; pts: Point[] }
  /** crossing this segment switches between the ground and the upper layer (the ends of a bridge, 2010 "gates") */
  | { t: "gate"; a: Point; b: Point }
  /** a stream's course: the current of the 2010 sliders along it, force 1-3 */
  | { t: "stream"; pts: Point[]; w: number; force: number; exact?: boolean }
  /** food: pulls the herd (2010 food field) */
  | { t: "food"; x: number; y: number; r: number }
  /** the goal circle of a pen */
  | { t: "goal"; x: number; y: number; r: number };

/** what every model has */
export interface ModelBase {
  /** what the engine needs from it (empty for decorations) */
  foot: RawFoot[];
  /** the box of its drawing, with a margin: for selection and culling */
  bbox: Box;
}
