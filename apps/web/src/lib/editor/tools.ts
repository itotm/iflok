// The tools of the editor (D43, D46, D49, D59, D63, D67), as fixed on the
// study page of the generated editor: one palette with groups; for most kinds
// two tools side by side, "one" (a tap puts one of a random size in the
// chosen range; press and drag gives the size and the turn, its top towards
// the finger) and "many" (a drag paints many along the stroke). Walls,
// fences, hedges and streams have "straight" and "freehand" instead, are
// made only by dragging (a tap does nothing), lengthen when a drag starts on
// a free end and close into a loop when it ends on their start.
//
// gestureResult() turns a gesture (the points of a press, drag and release)
// into what it makes: an element, animals, the dog or a bone. It is called at every
// move for the live preview and once more on release.

import { modern, type Point } from "@iflok/engine";
import { load, save } from "../storage.ts";
import type { EditorTextKey } from "./texts.ts";

type Element = modern.Element;
type ElementKind = modern.ElementKind;
type AnimalKind = modern.AnimalKind;
const { dist, clamp, polyLen, rotPt, closestOnSeg } = modern.geom;

export type Mode = "select" | "one" | "many" | "line" | "span" | "pen" | "animal" | "flock" | "dog" | "bone";
export type Variant = "one" | "many" | "straight" | "free";

export interface Row {
  id: string;
  name: EditorTextKey;
  kind?: ElementKind;
  sp?: modern.TreeSpecies;
  animal?: AnimalKind;
  /** limits of the size (radius) and the range a tap draws from */
  abs?: [number, number];
  def?: [number, number];
  /** bridge, wall: width min, max, default */
  width?: [number, number, number];
  /** pen: entrance min, max, default */
  gate?: [number, number, number];
  tools: string[];
  fx: EditorTextKey;
}

export interface Tool {
  id: string;
  row: string;
  mode: Mode;
  variant?: Variant;
  /** default brush width of a painting tool */
  brush?: number;
  /** spans: length limits and the range of a tap */
  len?: [number, number];
  def?: [number, number];
}

const ROW_LIST: Row[] = [
  { id: "select", name: "r_select", tools: ["select"], fx: "fx_deco" },
  { id: "broad", name: "r_broad", kind: "tree", sp: "broad", abs: [14, 70], def: [18, 34], tools: ["broad", "broadMany"], fx: "fx_tree" },
  { id: "fir", name: "r_fir", kind: "tree", sp: "fir", abs: [14, 70], def: [16, 30], tools: ["fir", "firMany"], fx: "fx_tree" },
  { id: "bare", name: "r_bare", kind: "tree", sp: "bare", abs: [14, 70], def: [18, 34], tools: ["bare", "bareMany"], fx: "fx_bare" },
  { id: "rock", name: "r_rock", kind: "rock", abs: [5, 60], def: [5, 22], tools: ["rock", "rocks"], fx: "fx_rock" },
  { id: "wall", name: "r_wall", kind: "wall", width: [8, 36, modern.WALL_WIDTH], tools: ["wall", "wallFree"], fx: "fx_line" },
  { id: "fence", name: "r_fence", kind: "fence", tools: ["fence", "fenceFree"], fx: "fx_line" },
  { id: "hedge", name: "r_hedge", kind: "hedge", tools: ["hedge", "hedgeFree"], fx: "fx_line" },
  { id: "stream", name: "r_stream", kind: "stream", tools: ["stream", "streamFree"], fx: "fx_stream" },
  { id: "pond", name: "r_pond", kind: "pond", abs: [24, 240], def: [50, 110], tools: ["pond", "ponds"], fx: "fx_slow" },
  { id: "mud", name: "r_mud", kind: "mud", abs: [18, 200], def: [30, 70], tools: ["mud", "muds"], fx: "fx_slow" },
  { id: "hay", name: "r_hay", kind: "hay", abs: [8, 40], def: [12, 18], tools: ["hay"], fx: "fx_deco" },
  { id: "flowers", name: "r_flowers", kind: "flowers", abs: [3, 16], def: [4, 8], tools: ["flowers"], fx: "fx_deco" },
  { id: "mill", name: "r_mill", kind: "mill", abs: [20, 80], def: [24, 32], tools: ["mill"], fx: "fx_round" },
  { id: "bridge", name: "r_bridge", kind: "bridge", width: [28, 70, 44], tools: ["bridge"], fx: "fx_bridge" },
  { id: "barn", name: "r_barn", kind: "barn", abs: [28, 80], def: [36, 50], tools: ["barn"], fx: "fx_round" },
  { id: "well", name: "r_well", kind: "well", abs: [12, 32], def: [17, 22], tools: ["well"], fx: "fx_round" },
  { id: "trough", name: "r_trough", kind: "trough", abs: [16, 36], def: [18, 26], tools: ["trough"], fx: "fx_round" },
  { id: "cart", name: "r_cart", kind: "cart", abs: [18, 36], def: [22, 28], tools: ["cart"], fx: "fx_round" },
  { id: "log", name: "r_log", kind: "log", tools: ["log"], fx: "fx_line" },
  { id: "hives", name: "r_hives", kind: "hives", abs: [7, 12], def: [9, 11], tools: ["hives"], fx: "fx_line" },
  { id: "pumpkins", name: "r_pumpkins", kind: "pumpkins", abs: [6, 14], def: [8, 12], tools: ["pumpkins"], fx: "fx_deco" },
  { id: "scarecrow", name: "r_scarecrow", kind: "scarecrow", abs: [20, 40], def: [28, 34], tools: ["scarecrow"], fx: "fx_round" },
  { id: "sign", name: "r_sign", kind: "sign", abs: [14, 34], def: [20, 26], tools: ["sign"], fx: "fx_round" },
  { id: "washing", name: "r_washing", kind: "washing", tools: ["washing"], fx: "fx_round" },
  { id: "pen", name: "r_pen", kind: "pen", abs: [40, 180], gate: [20, 100, modern.PEN_GATE], tools: ["pen"], fx: "fx_pen" },
  { id: "dog", name: "r_dog", tools: ["dog"], fx: "fx_dog" },
  { id: "bone", name: "r_bone", tools: ["bone"], fx: "fx_bone" },
  ...modern.ANIMAL_KINDS.map((k): Row => ({
    id: k, name: `an_${k}` as EditorTextKey, animal: k, tools: k === "sheep" ? ["a:sheep", "flock"] : [`a:${k}`],
    fx: modern.STILL_ANIMALS.has(k) ? "fx_still" : modern.OBSTACLE_ANIMALS.has(k) ? "fx_obstacle" : "fx_animal",
  })),
];
export const ROWS: Record<string, Row> = Object.fromEntries(ROW_LIST.map((r) => [r.id, r]));

const one = (id: string, row: string): Tool => ({ id, row, mode: "one", variant: "one" });
const many = (id: string, row: string, brush?: number): Tool => ({ id, row, mode: "many", variant: "many", brush });
const line = (id: string, row: string, variant: Variant): Tool => ({ id, row, mode: "line", variant });
const TOOL_LIST: Tool[] = [
  { id: "select", row: "select", mode: "select" },
  one("broad", "broad"), many("broadMany", "broad", 110), one("fir", "fir"), many("firMany", "fir", 110), one("bare", "bare"), many("bareMany", "bare", 110),
  one("rock", "rock"), many("rocks", "rock", 50),
  ...["wall", "fence", "hedge", "stream"].flatMap((k) => [line(k, k, "straight"), line(`${k}Free`, k, "free")]),
  one("pond", "pond"), many("ponds", "pond", 90), one("mud", "mud"), many("muds", "mud", 60),
  one("hay", "hay"), many("flowers", "flowers", 60),
  one("mill", "mill"), { id: "bridge", row: "bridge", mode: "span", len: [30, 220], def: [70, 90] },
  one("barn", "barn"), one("well", "well"), one("trough", "trough"), one("cart", "cart"),
  { id: "log", row: "log", mode: "span", len: [30, 160], def: [50, 90] }, many("hives", "hives"), many("pumpkins", "pumpkins", 50),
  one("scarecrow", "scarecrow"), one("sign", "sign"), { id: "washing", row: "washing", mode: "span", len: [60, 200], def: [80, 120] },
  { id: "pen", row: "pen", mode: "pen" },
  { id: "dog", row: "dog", mode: "dog" },
  { id: "bone", row: "bone", mode: "bone" },
  ...modern.ANIMAL_KINDS.map((k): Tool => ({ id: `a:${k}`, row: k, mode: "animal", variant: "one" })),
  { id: "flock", row: "sheep", mode: "flock", variant: "many" },
];
export const TOOLS: Record<string, Tool> = Object.fromEntries(TOOL_LIST.map((t) => [t.id, t]));

export interface Group {
  id: string;
  name: EditorTextKey;
  /** the row whose picture stands for the category */
  icon: string;
  rows: string[];
}
/** the categories of the shelf (D95); hedges and rocks are in two, where one looks for them */
export const GROUPS: Group[] = [
  { id: "game", name: "g_game", icon: "pen", rows: ["pen", "dog", "bone"] },
  { id: "animals", name: "g_animals", icon: "sheep", rows: [...modern.ANIMAL_KINDS] },
  { id: "nature", name: "g_nature", icon: "broad", rows: ["broad", "fir", "bare", "hedge", "rock", "flowers"] },
  { id: "water", name: "g_water", icon: "pond", rows: ["stream", "pond", "mud", "bridge"] },
  { id: "walls", name: "g_walls", icon: "fence", rows: ["wall", "fence", "hedge", "rock"] },
  { id: "farm", name: "g_farm", icon: "barn", rows: ["barn", "mill", "well", "trough", "cart", "hay", "log", "hives", "pumpkins", "scarecrow", "sign", "washing"] },
];

/** the one line shown in the options of a tool; hintKey is the whole explanation */
export const shortHintKey = (t: Tool): EditorTextKey => `s_${t.mode}` as EditorTextKey;

export function hintKey(t: Tool): EditorTextKey {
  if (t.id === "bridge") return "h_bridge";
  const R = ROWS[t.row];
  if (t.mode === "one" && (R.kind === "pond" || R.kind === "mud")) return "h_oneBlob";
  return `h_${t.mode}` as EditorTextKey;
}

// ---------------------------------------------------------------- remembered settings

/** per row: the size range, the last half used, the width (bridge, wall), the pen entrance, whether the animal goes into the pen; per tool: the brush width */
export interface RowState {
  range: [number, number] | null;
  last: string;
  w?: number;
  o?: number;
  pen?: boolean;
}
/** every animal can be one the dog has to bring into the pen, but the wolf (D99) */
export function canBePenned(k: AnimalKind): boolean {
  return k !== "wolf";
}
const saved = load<{ rows?: Record<string, Partial<RowState>>; brush?: Record<string, number> }>("editor.tools", {});
export const rowState: Record<string, RowState> = {};
export const brushState: Record<string, number> = {};
for (const r of ROW_LIST) {
  const s: RowState = { range: r.def ? [...r.def] : null, last: r.tools[0] };
  if (r.width) s.w = r.width[2];
  if (r.gate) s.o = r.gate[2];
  if (r.animal && canBePenned(r.animal)) s.pen = modern.SHEEP_FAMILY.has(r.animal);
  const old = saved.rows?.[r.id];
  if (old) {
    if (s.range && Array.isArray(old.range) && r.abs) s.range = [clamp(old.range[0], r.abs[0], r.abs[1]), clamp(old.range[1], r.abs[0], r.abs[1])];
    if (old.last && r.tools.includes(old.last)) s.last = old.last;
    if (typeof old.w === "number" && r.width) s.w = clamp(old.w, r.width[0], r.width[1]);
    if (typeof old.pen === "boolean" && s.pen !== undefined) s.pen = old.pen;
    if (typeof old.o === "number" && r.gate) s.o = clamp(old.o, r.gate[0], r.gate[1]);
  }
  rowState[r.id] = s;
}
for (const t of TOOL_LIST) if (t.brush) brushState[t.id] = clamp(saved.brush?.[t.id] ?? t.brush, 20, 240);
export const saveTools = (): void => save("editor.tools", { rows: rowState, brush: brushState });

export const usesBrush = (t: string): boolean => brushState[t] !== undefined;

// ---------------------------------------------------------------- building elements

/** a random 32-bit seed (shapes and looks of new elements need not be reproducible) */
export const randomSeed = (): number => (Math.random() * 4294967296) >>> 0;

/** an element of a kind from loose parameters: complete and rounded as the format keeps them */
export function makeElement<K extends ElementKind>(kind: K, raw: Record<string, unknown>, shape: number, look = modern.subSeed(shape, 99)): Element {
  return { id: 0, kind, shape: shape >>> 0, look: look >>> 0, p: modern.cleanParams(kind, raw) } as Element;
}

const randIn = ([a, b]: [number, number], seed: number): number => Math.round(a + (b - a) * modern.rng(modern.subSeed(seed, 7))());

/** points of a stroke at least minD apart, in tenths (the last one always kept) */
export function thin(pts: Point[], minD: number): Point[] {
  const r = (p: Point) => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 });
  const out = [r(pts[0])];
  for (let i = 1; i < pts.length; i++) if (dist(pts[i], out[out.length - 1]) >= minD || i === pts.length - 1) out.push(r(pts[i]));
  return out;
}

/** the element a "one" tool makes at a point with a radius (rot: from the drag) */
function singleEl(tool: Tool, at: Point, r: number, seed: number, rot = 0): Element {
  const R = ROWS[tool.row];
  const kind = R.kind!;
  if (kind === "tree") return makeElement("tree", { ...at, r, sp: R.sp, rot }, seed);
  if (kind === "flowers") return makeElement("flowers", { pts: [at], w: brushState[tool.id] ?? 60, one: true, r }, seed);
  if (kind === "hives" || kind === "pumpkins") return makeElement(kind, { pts: [at], one: true, r, rot }, seed);
  return makeElement(kind, { ...at, r, rot }, seed);
}

// ---------------------------------------------------------------- lines

const LINE_KINDS: ElementKind[] = ["wall", "fence", "hedge", "stream"];
export const isLineKind = (k: ElementKind): boolean => LINE_KINDS.includes(k);
export const nextLineKind = (k: ElementKind): ElementKind => LINE_KINDS[(LINE_KINDS.indexOf(k) + 1) % LINE_KINDS.length];

/** the points of a stroke where they are drawn (turned with the element) */
export function worldPts(el: Element): Point[] {
  const p = el.p as { pts: Point[]; rot?: number };
  if (!p.rot) return p.pts.map((q) => ({ x: q.x, y: q.y }));
  const c = modern.rotCentre(p);
  return p.pts.map((q) => rotPt(q, c, p.rot!));
}
const isLoop = (P: Point[]): boolean => P.length > 2 && dist(P[0], P[P.length - 1]) < 0.5;
const strokeOf = (el: Element): Point[] | null => {
  const pts = (el.p as { pts?: Point[] }).pts;
  return isLineKind(el.kind) && pts && pts.length >= 2 && !isLoop(pts) ? pts : null;
};
function lineEnds(el: Element): [Point, Point] {
  const P = worldPts(el);
  return [P[0], P[P.length - 1]];
}

export interface GestureContext {
  elements: Element[];
  scene: modern.Scene;
  /** size of the level: the points of a bone stay inside it */
  size: Point;
  /** snapping distance, in points (from the zoom) */
  snap: number;
}

/** a drag that starts on a free end of a line of the same kind lengthens that line */
function lineToExtend(q: Point, kind: ElementKind, ctx: GestureContext): { el: Element; atStart: boolean } | null {
  let best: { el: Element; atStart: boolean } | null = null;
  let bd = ctx.snap;
  for (const el of ctx.elements) {
    if (el.kind !== kind || !strokeOf(el)) continue;
    const [a, b] = lineEnds(el);
    const da = dist(q, a);
    const db = dist(q, b);
    if (da < bd) {
      bd = da;
      best = { el, atStart: true };
    }
    if (db < bd) {
      bd = db;
      best = { el, atStart: false };
    }
  }
  return best;
}

/** a free end of a line of the same kind near q, else q */
function snapEnd(q: Point, kind: ElementKind, ctx: GestureContext, snaps: Point[], skipId?: number): Point {
  let best: Point | null = null;
  let bd = ctx.snap;
  for (const el of ctx.elements) {
    if (el.kind !== kind || el.id === skipId || !strokeOf(el)) continue;
    for (const e of lineEnds(el)) {
      const d = dist(q, e);
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
  }
  if (!best) return q;
  snaps.push(best);
  return { x: best.x, y: best.y };
}

/** the stream under a point (for a bridge placed with a tap): the closest point of its course and the direction there */
function streamAcross(q: Point, ctx: GestureContext): { x: number; y: number; tx: number; ty: number; w: number } | null {
  let best: { d: number; x: number; y: number; tx: number; ty: number; w: number } | null = null;
  for (const m of ctx.scene.models) {
    if (m.kind !== "stream") continue;
    const P = m.model.path;
    for (let i = 1; i < P.length; i++) {
      const k = closestOnSeg(q, P[i - 1], P[i]);
      if (k.d < m.model.w / 2 + 4 && (!best || k.d < best.d)) {
        const l = dist(P[i - 1], P[i]) || 1;
        best = { d: k.d, x: k.x, y: k.y, tx: (P[i].x - P[i - 1].x) / l, ty: (P[i].y - P[i - 1].y) / l, w: m.model.w };
      }
    }
  }
  return best;
}

// ---------------------------------------------------------------- gestures

export interface Gesture {
  tool: string;
  w0: Point;
  cur: Point;
  pts: Point[];
  moved: boolean;
  seed: number;
  /** Shift on a PC: a straight piece also with the freehand tool */
  shift: boolean;
  /** the line a drag lengthens, found once at the start */
  ext?: { el: Element; atStart: boolean } | null;
}

export type GestureResult = { label: string; snaps: Point[] } & (
  | { t: "none" }
  | { t: "el"; el: Element; replaces?: number }
  | { t: "animals"; animals: modern.AnimalStart[] }
  | { t: "dog"; dog: modern.DogStart }
  | { t: "bone"; bone: modern.BonusSpec }
);

/** a light snap of an angle to multiples of 15° */
export const snap15 = (v: number): number => {
  const deg = ((((v * 180) / Math.PI) % 360) + 360) % 360;
  const near = Math.round(deg / 15) * 15;
  return Math.abs(deg - near) < 3 ? (near * Math.PI) / 180 : v;
};
export const degOf = (v: number): number => Math.round(((((v * 180) / Math.PI) % 360) + 360) % 360) % 360;
const MIN_LINE = 20;
/** distance of the four outer points of a bone from the middle one: limits, and the one of a tap */
const BONE_SPREAD: [number, number] = [30, 600];
const BONE_TAP = 80;
/** how far from the edge of the level a point of a bone is kept when placed */
const BONE_MARGIN = 16;

/** the label pieces are counted with: the model of the element alone */
const modelOf = (el: Element, passW: number) => modern.generateModel(el, { passW });

/** text keys are resolved by the caller: labels come back as [key, value] pairs joined by the caller's te() */
export type Label = (key: EditorTextKey, ...args: (string | number)[]) => string;

export function gestureResult(g: Gesture, ctx: GestureContext, L: Label): GestureResult {
  const t = TOOLS[g.tool];
  const R = ROWS[t.row];
  const cur = g.cur;
  const d = dist(g.w0, cur);
  const at = { x: Math.round(g.w0.x), y: Math.round(g.w0.y) };
  const passW = ctx.scene.widths.max;
  const none = (label = ""): GestureResult => ({ t: "none", label, snaps: [] });
  const el = (e: Element, label = "", extra: { replaces?: number; snaps?: Point[] } = {}): GestureResult => ({ t: "el", el: e, label, snaps: extra.snaps ?? [], replaces: extra.replaces });
  const sizeLabel = (r: number, lim: [number, number]) => `r ${r}` + (d < lim[0] ? ` (${L("l_min")})` : d > lim[1] ? ` (${L("l_max")})` : "");
  switch (t.mode) {
    case "one":
    case "many": {
      const range = rowState[t.row].range ?? [10, 10];
      if (!g.moved) return el(singleEl(t, at, randIn(range, g.seed), g.seed));
      if (t.mode === "one") {
        const r = Math.round(clamp(d, R.abs![0], R.abs![1]));
        const turns = R.kind !== "pond" && R.kind !== "mud";
        const rot = turns ? modern.normAngle(snap15(modern.rotForDrag(R.kind!, cur.x - g.w0.x, cur.y - g.w0.y))) : 0;
        return el(singleEl(t, at, r, g.seed, rot), sizeLabel(r, R.abs!) + (turns ? ` · ${degOf(rot)}°` : ""));
      }
      const pts = thin(g.pts, 4);
      const [lo, hi] = range;
      const w = brushState[t.id];
      switch (R.kind) {
        case "tree": {
          const e = makeElement("wood", { pts, w, rmin: lo, rmax: hi, sp: R.sp, gap: passW }, g.seed);
          return el(e, L("l_trees", (modelOf(e, passW) as modern.WoodModel).trees.length));
        }
        case "rock": {
          const e = makeElement("rocks", { pts, w, gap: passW, rmin: lo, rmax: hi }, g.seed);
          return el(e, L("l_rocks", (modelOf(e, passW) as modern.RocksModel).rocks.length));
        }
        case "flowers": return el(makeElement("flowers", { pts, w, rmin: lo, rmax: hi }, g.seed));
        case "hives": {
          const e = makeElement("hives", { pts, rmin: lo, rmax: hi }, g.seed);
          return el(e, L("l_hives", (modelOf(e, passW) as modern.HivesModel).hives.length));
        }
        case "pumpkins": {
          const e = makeElement("pumpkins", { pts, w, rmin: lo, rmax: hi }, g.seed);
          return el(e, L("l_pumpkins", (modelOf(e, passW) as modern.PumpkinsModel).pumpkins.length));
        }
        default: {
          const e = makeElement(R.kind!, { pts, w }, g.seed);
          return el(e, L("l_patches", (modelOf(e, passW) as modern.WaterModel).blobs.length));
        }
      }
    }
    case "line": {
      if (!g.moved) return none();
      const kind = R.kind!;
      const snaps: Point[] = [];
      const straight = t.variant === "straight" || g.shift;
      if (straight ? d < MIN_LINE : polyLen(g.pts) < MIN_LINE) return none(L("l_tooShort"));
      const pts = straight ? [{ ...g.w0 }, { ...cur }] : thin(g.pts, 4);
      const last = pts.length - 1;
      if (g.ext === undefined) g.ext = lineToExtend(g.w0, kind, ctx);
      if (g.ext) {
        const old = g.ext.el;
        const base = worldPts(old);
        if (g.ext.atStart) base.reverse(); // the base runs to the end the drag started from
        pts[0] = { ...base[base.length - 1] };
        snaps.push(pts[0]);
        let closed = false;
        if (dist(pts[last], base[0]) < ctx.snap) {
          pts[last] = { ...base[0] };
          snaps.push(base[0]);
          closed = true;
        } else pts[last] = snapEnd(pts[last], kind, ctx, snaps, old.id);
        const all = thin([...base, ...pts.slice(1)], 1);
        const op = old.p as modern.StreamParams & modern.LineParams;
        const e = { ...makeElement(kind, { pts: all, sharp: op.sharp, exact: op.exact, thick: op.thick, force: op.force, w: (op as modern.WallParams).w }, old.shape, old.look), id: old.id };
        return el(e, `${L(closed ? "l_closed" : "l_extended")} · ${Math.round(polyLen(all))} pt`, { replaces: old.id, snaps });
      }
      pts[0] = snapEnd(pts[0], kind, ctx, snaps);
      let closed = false;
      if (!straight && pts.length > 4 && dist(pts[last], pts[0]) < ctx.snap) {
        pts[last] = { ...pts[0] };
        snaps.push(pts[0]);
        closed = true;
      } else pts[last] = snapEnd(pts[last], kind, ctx, snaps);
      const w = rowState[t.row].w;
      const e = makeElement(kind, straight ? { pts: thin(pts, 1), sharp: true, w } : { pts, w }, g.seed);
      const label = (straight ? `${Math.round(dist(pts[0], pts[last]))} pt` : closed ? L("l_closed") : "") + (snaps.length && !closed ? ` · ${L("l_snapped")}` : "");
      return el(e, label, { snaps });
    }
    case "span": {
      const kind = R.kind!;
      const extra = kind === "bridge" ? { w: rowState.bridge.w ?? 44 } : {};
      if (!g.moved) {
        const st = kind === "bridge" ? streamAcross(g.w0, ctx) : null;
        if (st) {
          const h = st.w / 2 + 14;
          const nx = -st.ty;
          const ny = st.tx;
          return el(makeElement(kind, { pts: [{ x: Math.round(st.x - nx * h), y: Math.round(st.y - ny * h) }, { x: Math.round(st.x + nx * h), y: Math.round(st.y + ny * h) }], ...extra }, g.seed));
        }
        const h = randIn(t.def!, g.seed) / 2;
        return el(makeElement(kind, { pts: [{ x: at.x - h, y: at.y }, { x: at.x + h, y: at.y }], ...extra }, g.seed));
      }
      const len = clamp(d, t.len![0], t.len![1]);
      const ux = (cur.x - g.w0.x) / (d || 1);
      const uy = (cur.y - g.w0.y) / (d || 1);
      const b = { x: Math.round(g.w0.x + ux * len), y: Math.round(g.w0.y + uy * len) };
      return el(makeElement(kind, { pts: [at, b], ...extra }, g.seed), `${Math.round(len)} pt` + (d < t.len![0] ? ` (${L("l_min")})` : d > t.len![1] ? ` (${L("l_max")})` : ""));
    }
    case "pen": {
      const o = rowState.pen.o ?? modern.PEN_GATE;
      if (!g.moved) return el(makeElement("pen", { ...at, r: 80, a: Math.PI / 2, o }, g.seed));
      const r = Math.round(clamp(d, R.abs![0], R.abs![1]));
      const a = Math.atan2(cur.y - g.w0.y, cur.x - g.w0.x);
      const e = makeElement("pen", { ...at, r, a, o }, g.seed);
      return el(e, `${sizeLabel(r, R.abs!)} · ${L("l_gate", modern.penGate(e.p as modern.PenParams, passW))}`);
    }
    case "flock": {
      if (!g.moved) return { t: "animals", animals: [{ kind: "sheep", ...at, a: modern.normAngle(Math.random() * Math.PI * 2), pen: rowState.sheep.pen }], label: "", snaps: [] };
      const r = Math.round(clamp(d, 18, 220));
      const sheep = modern.flockPositions(at.x, at.y, r, g.seed).map((s) => ({
        kind: "sheep" as const, x: Math.round(s.x * 10) / 10, y: Math.round(s.y * 10) / 10, a: modern.normAngle(s.a), pen: rowState.sheep.pen,
      }));
      return { t: "animals", animals: sheep, label: L("l_sheep", sheep.length), snaps: [] };
    }
    case "animal": {
      const kind = R.animal!;
      const a = g.moved ? modern.normAngle(snap15(Math.atan2(cur.y - g.w0.y, cur.x - g.w0.x))) : modern.normAngle(4.712);
      const animal: modern.AnimalStart = { kind, ...at, a, pen: rowState[t.row].pen ?? false };
      if (kind === "cow") animal.v = g.seed % 3;
      return { t: "animals", animals: [animal], label: g.moved ? `${degOf(a)}°` : "", snaps: [] };
    }
    case "dog": {
      const a = g.moved ? modern.normAngle(snap15(Math.atan2(cur.y - g.w0.y, cur.x - g.w0.x))) : modern.normAngle(4.712);
      return { t: "dog", dog: { ...at, a }, label: g.moved ? `${degOf(a)}°` : "", snaps: [] };
    }
    case "bone": {
      // one point in the middle and four around it, the first towards the finger
      const r = g.moved ? clamp(d, BONE_SPREAD[0], BONE_SPREAD[1]) : BONE_TAP;
      const a = g.moved ? Math.atan2(cur.y - g.w0.y, cur.x - g.w0.x) : Math.PI / 4;
      const inside = (x: number, y: number): Point => ({
        x: Math.round(clamp(x, BONE_MARGIN, ctx.size.x - BONE_MARGIN)), y: Math.round(clamp(y, BONE_MARGIN, ctx.size.y - BONE_MARGIN)),
      });
      const points = [inside(at.x, at.y), ...[0, 1, 2, 3].map((i) => inside(at.x + r * Math.cos(a + (i * Math.PI) / 2), at.y + r * Math.sin(a + (i * Math.PI) / 2)))];
      return { t: "bone", bone: { points }, label: g.moved ? `${Math.round(r)} pt` : "", snaps: [] };
    }
  }
  return none();
}

/** a gesture result that would add nothing (a wood with no tree, rocks with no rock…) */
export function emptyResult(r: GestureResult, passW: number): boolean {
  if (r.t !== "el") return r.t === "none";
  const m = modelOf(r.el, passW) as unknown as Record<string, unknown[] | undefined>;
  return ["trees", "rocks", "hives", "pumpkins", "blobs"].some((k) => Array.isArray(m[k]) && m[k]!.length === 0);
}

/** the kinds of the "one" tool rows, for thumbnails */
export const isAnimalRow = (row: string): boolean => !!ROWS[row]?.animal || row === "dog";
