// From an element to its model: the generator of its kind, then its turn.
//
// The model is the one thing both the footprint (footprint.ts) and the
// drawing read: the drawing stage renders models as they are and never calls
// a generator itself, so what it draws always matches what the engine plays.
// ModelOf<K> gives the model type of each element kind; every model has `foot`
// (the raw footprint) and `bbox` (the box of its drawing).
//
// Turning: an element is generated unturned (same seeds, same shape) and then
// turned as a whole by rotateModel, around rotCentre(p). Animals, the dog and
// the pen have their own angle (heading, entrance) and are not turned here.

import type { Point } from "../level.ts";
import { cos, sin } from "../detmath.ts";
import type { Element, ElementKind, ParamsOf } from "./format.ts";
import type { ModelBase } from "./foot.ts";
import { bboxPts } from "./geom.ts";
import {
  genFence, genFlowers, genHay, genHedge, genPen, genRock, genRocks, genStream, genTree, genWall, genWater, genWood, wallBox,
  type FenceModel, type FlowersModel, type GenContext, type HayModel, type HedgeModel, type PenModel, type RockModel,
  type RocksModel, type StreamModel, type TreeModel, type WallModel, type WaterModel, type WoodModel,
} from "./nature.ts";
import {
  genBarn, genBridge, genCart, genHives, genLog, genMill, genPumpkins, genScarecrow, genSign, genTrough, genWashing, genWell,
  type BarnModel, type BridgeModel, type CartModel, type HivesModel, type LogModel, type MillModel, type PumpkinsModel,
  type ScarecrowModel, type SignModel, type TroughModel, type WashingModel, type WellModel,
} from "./accessories.ts";

export interface ModelMap {
  tree: TreeModel;
  wood: WoodModel;
  rock: RockModel;
  rocks: RocksModel;
  flowers: FlowersModel;
  wall: WallModel;
  fence: FenceModel;
  hedge: HedgeModel;
  stream: StreamModel;
  pond: WaterModel;
  mud: WaterModel;
  hay: HayModel;
  pen: PenModel;
  mill: MillModel;
  bridge: BridgeModel;
  barn: BarnModel;
  well: WellModel;
  trough: TroughModel;
  cart: CartModel;
  log: LogModel;
  hives: HivesModel;
  pumpkins: PumpkinsModel;
  scarecrow: ScarecrowModel;
  sign: SignModel;
  washing: WashingModel;
}

export type ModelOf<K extends ElementKind> = ModelMap[K];
/** an element's model, tagged with its kind so that the drawing can switch on it */
export type ElementModel = { [K in ElementKind]: { kind: K; id: number; model: ModelMap[K] } }[ElementKind];

type Gen<K extends ElementKind> = (p: ParamsOf[K], shape: number, look: number, ctx: GenContext) => ModelMap[K];

const GENERATORS: { [K in ElementKind]: Gen<K> } = {
  tree: genTree, wood: genWood, rock: genRock, rocks: genRocks, flowers: genFlowers, wall: genWall, fence: genFence, hedge: genHedge,
  stream: genStream, pond: (p, s, l) => genWater(p, s, l, "pond"), mud: (p, s, l) => genWater(p, s, l, "mud"), hay: genHay, pen: genPen,
  mill: genMill, bridge: genBridge, barn: genBarn, well: genWell, trough: genTrough, cart: genCart, log: genLog, hives: genHives,
  pumpkins: genPumpkins, scarecrow: genScarecrow, sign: genSign, washing: genWashing,
};

/** the point an element turns around: its centre, or the middle of its stroke's box */
export function rotCentre(p: { x?: number; y?: number; pts?: Point[] }): Point {
  if (p.pts && p.pts.length) {
    const b = bboxPts(p.pts);
    return { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 };
  }
  return { x: p.x ?? 0, y: p.y ?? 0 };
}

/**
 * turns a generated model in place, by walking it: every object with numeric
 * x, y is a point; x1, y1, x2, y2 a segment; tx, ty a direction; numeric
 * `rot` and `a` are angles (a water blob turns its wobble with `rot`). The
 * keys bbox, col and hs are left alone; bbox is computed again at the end.
 * The models follow this convention (see the generators).
 */
export function rotateModel(m: ModelBase, c: Point, ang: number): void {
  const co = cos(ang);
  const si = sin(ang);
  const seen = new Set<object>();
  const all: Point[] = [];
  const rp = (x: number, y: number): [number, number] => [c.x + (x - c.x) * co - (y - c.y) * si, c.y + (x - c.x) * si + (y - c.y) * co];
  const walk = (o: unknown): void => {
    if (!o || typeof o !== "object" || seen.has(o)) return;
    seen.add(o);
    if (Array.isArray(o)) {
      for (const v of o) walk(v);
      return;
    }
    const r = o as Record<string, unknown>;
    if (typeof r.x === "number" && typeof r.y === "number") {
      [r.x, r.y] = rp(r.x, r.y);
      all.push(r as unknown as Point);
    }
    if (typeof r.x1 === "number" && typeof r.y1 === "number" && typeof r.x2 === "number" && typeof r.y2 === "number") {
      [r.x1, r.y1] = rp(r.x1, r.y1);
      [r.x2, r.y2] = rp(r.x2, r.y2);
      all.push({ x: r.x1 as number, y: r.y1 as number }, { x: r.x2 as number, y: r.y2 as number });
    }
    if (typeof r.tx === "number" && typeof r.ty === "number") {
      const tx = r.tx;
      r.tx = tx * co - r.ty * si;
      r.ty = tx * si + r.ty * co;
    }
    if (typeof r.rot === "number") r.rot += ang;
    if (typeof r.a === "number") r.a += ang;
    for (const k in r) if (k !== "bbox" && k !== "col" && k !== "hs") walk(r[k]);
  };
  walk(m);
  // pieces of a group are drawn top to bottom
  const g = m as unknown as Record<string, unknown>;
  for (const k of ["trees", "rocks", "pumpkins"]) {
    const list = g[k];
    if (Array.isArray(list)) list.sort((a: Point, b: Point) => a.y - b.y);
  }
  if (all.length) m.bbox = bboxPts(all, 3);
}

/** elements turned by their own angle instead of `rot` */
const OWN_ANGLE = new Set<ElementKind>(["pen"]);

/** the model of an element: generated from its seeds, then turned */
export function generateModel<K extends ElementKind>(el: { kind: K; shape: number; look: number; p: ParamsOf[K] }, ctx: GenContext): ModelMap[K] {
  const gen = GENERATORS[el.kind] as Gen<K>;
  const m = gen(el.p, el.shape >>> 0, el.look >>> 0, ctx);
  const rot = (el.p as { rot?: number }).rot;
  if (rot && !OWN_ANGLE.has(el.kind)) rotateModel(m, rotCentre(el.p as { x?: number; y?: number; pts?: Point[] }), rot);
  if (rot && el.kind === "wall") (m as ModelMap["wall"]).bbox = wallBox(m as ModelMap["wall"]);
  return m;
}

/** the models of all the elements of a level, in their order */
export function generateModels(elements: Element[], ctx: GenContext): ElementModel[] {
  return elements.map((el) => ({ kind: el.kind, id: el.id, model: generateModel(el, ctx) }) as ElementModel);
}
