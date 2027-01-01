// Drawing of the modern scenery (F5): reads the models built by the engine
// (modern.buildScene) and never generates anything itself, so what is drawn
// is always what the engine plays. The style is the one of the 2010 levels,
// as fixed in the study page of the generated editor: near-black outlines of
// about 1.2 points, flat colours with one side in shade (lower right, also
// when an object turns), shadows shifted by 3 points (up to 9 for the parts
// high above the ground).
//
// An element is drawn in layers, as the mock: fluids first (mud, then water),
// low decorations, shadows, the solid middle, then the animals, then what
// stands above them (crowns, mill sails, roofs, the scarecrow, the
// washing, the cart's shafts) with its own higher shadow. Ponds and mud are
// drawn from the fused patches of the footprint (one shape for the blobs that
// touch); hedges that touch are drawn fused as well (D48), and so are the
// stone walls (D98, walls.ts).

import { modern } from "@iflok/engine";
import { drawWalls, wallShadow, wallsTouch } from "./walls.ts";

type Point = { x: number; y: number };
type Disc = Point & { r?: number };
type Scene = modern.Scene;
type ElementModel = modern.ElementModel;

const TAU = Math.PI * 2;

export const GROUND = "rgb(46,109,54)";
const FENCE = { edge: "#2e1c0e", fill: "#7a4e2a" };
const WATER = { edge: "#0b2a47", fill: "#2a8fdc", deep: "#0e62b2", flow: "rgba(190,230,255,0.55)", ripple: "rgba(225,245,255,0.8)" };
const MUD = { edge: "#b88052", fill: "#5a3615", inner: "#683f18", spot: "#4c2d10", light: "#7a4d22" };
const SHADOW = "rgba(0,0,0,0.3)";
const SH = { x: 3, y: 3 };
const INK = modern.INK;

export const LAYERS = ["mudEdge", "mud", "waterEdge", "water", "deco", "shadow", "mid", "animals", "topShadow", "top"] as const;
export type Layer = (typeof LAYERS)[number];
/** the layers under the animals, and over them */
export const BELOW: readonly Layer[] = LAYERS.slice(0, 7);
export const ABOVE: readonly Layer[] = ["topShadow", "top"];
const FLUID_LAYERS = new Set<Layer>(["mudEdge", "mud", "waterEdge", "water"]);

const hsl = (h: number, s: number, l: number, a?: number): string =>
  a === undefined ? `hsl(${h.toFixed(1)},${s.toFixed(1)}%,${l.toFixed(1)}%)` : `hsla(${h.toFixed(1)},${s.toFixed(1)}%,${l.toFixed(1)}%,${a})`;
const lerpP = (a: Point, b: Point, t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

// ---------------------------------------------------------------- primitives

function poly(c: CanvasRenderingContext2D, pts: Point[], closed = true): void {
  c.beginPath();
  pts.forEach((q, i) => (i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y)));
  if (closed) c.closePath();
}
function circ(c: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  c.beginPath();
  c.arc(x, y, Math.max(0.3, r), 0, TAU);
}
function strokePath(c: CanvasRenderingContext2D, pts: Point[], w: number, col: string, dx = 0, dy = 0): void {
  c.beginPath();
  pts.forEach((q, i) => (i ? c.lineTo(q.x + dx, q.y + dy) : c.moveTo(q.x + dx, q.y + dy)));
  c.lineWidth = w;
  c.strokeStyle = col;
  c.stroke();
}
function fillPoly(c: CanvasRenderingContext2D, pts: Point[], fill: string | null, stroke: string | null = INK, lw = 1.2): void {
  poly(c, pts);
  if (fill) {
    c.fillStyle = fill;
    c.fill();
  }
  if (stroke) {
    c.lineWidth = lw;
    c.strokeStyle = stroke;
    c.lineJoin = "round";
    c.stroke();
  }
}
/** flat fill with one side in shade: the dark colour, then the light one shifted up-left and clipped to the shape */
function shadedPoly(c: CanvasRenderingContext2D, pts: Point[], light: string, dark: string, off: number, lw = 1.2, stroke = INK): void {
  poly(c, pts);
  c.fillStyle = dark;
  c.fill();
  c.save();
  c.clip();
  c.translate(-off, -off);
  poly(c, pts);
  c.fillStyle = light;
  c.fill();
  c.restore();
  if (lw) {
    poly(c, pts);
    c.lineWidth = lw;
    c.strokeStyle = stroke;
    c.lineJoin = "round";
    c.stroke();
  }
}
function shadedCircle(c: CanvasRenderingContext2D, x: number, y: number, r: number, light: string, dark: string, off: number, lw = 1.2): void {
  circ(c, x, y, r);
  c.fillStyle = dark;
  c.fill();
  c.save();
  c.clip();
  circ(c, x - off, y - off, r);
  c.fillStyle = light;
  c.fill();
  c.restore();
  if (lw) {
    circ(c, x, y, r);
    c.lineWidth = lw;
    c.strokeStyle = INK;
    c.stroke();
  }
}
function dropShadow(c: CanvasRenderingContext2D, pts: Point[], k = 1, col = SHADOW): void {
  c.save();
  c.translate(SH.x * k, SH.y * k);
  poly(c, pts);
  c.fillStyle = col;
  c.fill();
  c.restore();
}
function inkLine(c: CanvasRenderingContext2D, pts: Point[], w: number, col: string, ink = INK): void {
  strokePath(c, pts, w + 1.6, ink);
  strokePath(c, pts, w, col);
}
function ringsPath(c: CanvasRenderingContext2D, rings: Point[][]): void {
  c.beginPath();
  for (const r of rings) {
    r.forEach((q, i) => (i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y)));
    c.closePath();
  }
}

// ---------------------------------------------------------------- nature

type Tree = modern.TreeModel;

function drawTrunk(c: CanvasRenderingContext2D, t: Tree): void {
  circ(c, t.x + SH.x, t.y + SH.y, t.trunkR);
  c.fillStyle = SHADOW;
  c.fill();
  circ(c, t.x, t.y, t.trunkR);
  c.fillStyle = "#6b4423";
  c.fill();
  c.lineWidth = 1.2;
  c.strokeStyle = "#2e1c0e";
  c.stroke();
}
function drawBroad(c: CanvasRenderingContext2D, t: modern.BroadTreeModel): void {
  poly(c, t.crown);
  c.fillStyle = t.col.dark;
  c.fill();
  c.save();
  c.clip();
  poly(c, t.inner);
  c.fillStyle = t.col.light;
  c.fill();
  c.fillStyle = t.col.hi;
  for (const h of t.hi) {
    circ(c, h.x, h.y, h.r ?? 1);
    c.fill();
  }
  c.restore();
  poly(c, t.crown);
  c.lineWidth = 1.4;
  c.strokeStyle = t.col.edge;
  c.lineJoin = "round";
  c.stroke();
}
function drawFir(c: CanvasRenderingContext2D, t: modern.FirTreeModel): void {
  for (const l of t.layers) {
    poly(c, l.pts);
    c.fillStyle = l.col;
    c.fill();
    c.lineWidth = 1;
    c.strokeStyle = t.edge;
    c.lineJoin = "miter";
    c.stroke();
  }
  c.lineJoin = "round";
  circ(c, t.top.x, t.top.y, t.top.r ?? 2);
  c.fillStyle = t.top.col;
  c.fill();
}
function drawBare(c: CanvasRenderingContext2D, t: modern.BareTreeModel, dx = 0, dy = 0, shadow = false): void {
  c.lineCap = "round";
  c.strokeStyle = shadow ? "rgba(0,0,0,0.16)" : t.col;
  for (const q of t.segs) {
    c.beginPath();
    c.moveTo(q.x1 + dx, q.y1 + dy);
    c.lineTo(q.x2 + dx, q.y2 + dy);
    c.lineWidth = q.w;
    c.stroke();
  }
  if (!shadow) {
    for (const l of t.leaves) {
      circ(c, l.x, l.y, l.r ?? 1.5);
      c.fillStyle = l.col;
      c.fill();
    }
  }
}
function drawTreePart(c: CanvasRenderingContext2D, t: Tree, layer: Layer): void {
  if (layer === "mid") drawTrunk(c, t);
  else if (layer === "topShadow") {
    if (t.sp === "bare") drawBare(c, t, SH.x * 3, SH.y * 3, true);
    else dropShadow(c, t.crown, 3);
  } else if (layer === "top") {
    if (t.sp === "fir") drawFir(c, t);
    else if (t.sp === "bare") drawBare(c, t);
    else drawBroad(c, t);
  }
}
function drawRock(c: CanvasRenderingContext2D, r: modern.RockModel, layer: Layer): void {
  if (layer === "shadow") dropShadow(c, r.pts);
  else if (layer === "mid") {
    poly(c, r.pts);
    c.fillStyle = r.col.fill;
    c.fill();
    c.save();
    c.clip();
    circ(c, r.shade.x, r.shade.y, r.shade.r ?? r.r);
    c.fillStyle = r.col.shade;
    c.fill();
    c.restore();
    if (r.crack) {
      poly(c, r.crack, false);
      c.lineWidth = 0.9;
      c.strokeStyle = "rgba(40,40,40,0.55)";
      c.stroke();
    }
    poly(c, r.pts);
    c.lineWidth = 1.3;
    c.strokeStyle = r.col.edge;
    c.lineJoin = "round";
    c.stroke();
  }
}
function drawHay(c: CanvasRenderingContext2D, h: modern.HayModel, layer: Layer): void {
  if (layer === "shadow") {
    const x = h.x + SH.x * 1.6;
    const y = h.y + SH.y * 1.6;
    const g = c.createRadialGradient(x, y, h.r * 0.6, x, y, h.r * 1.28);
    g.addColorStop(0, "rgba(0,0,0,0.5)");
    g.addColorStop(0.55, "rgba(0,0,0,0.32)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    circ(c, x, y, h.r * 1.28);
    c.fillStyle = g;
    c.fill();
  } else if (layer === "mid") {
    poly(c, h.pts);
    c.fillStyle = h.col.dark;
    c.fill();
    c.save();
    c.clip();
    poly(c, h.top);
    c.fillStyle = h.col.light;
    c.fill();
    c.restore();
    poly(c, h.pts);
    c.lineWidth = Math.max(0.8, h.r * 0.055);
    c.strokeStyle = "#16100a";
    c.lineJoin = "round";
    c.stroke();
    poly(c, h.knot);
    c.fillStyle = h.col.knot;
    c.fill();
    c.lineWidth = Math.max(0.6, h.r * 0.045);
    c.strokeStyle = "#1c0f06";
    c.stroke();
  }
}
function drawFlowers(c: CanvasRenderingContext2D, m: modern.FlowersModel): void {
  c.lineCap = "round";
  for (const it of m.items) {
    if (it.t === "tuft") {
      c.strokeStyle = it.col;
      c.lineWidth = 1.3;
      for (const b of it.blades) {
        c.beginPath();
        c.moveTo(it.x, it.y);
        c.lineTo(b.x, b.y);
        c.stroke();
      }
    } else {
      c.fillStyle = it.col;
      for (let i = 0; i < it.petals; i++) {
        const a = it.rot + (i / it.petals) * TAU;
        circ(c, it.x + Math.cos(a) * it.r, it.y + Math.sin(a) * it.r, it.r * 0.75);
        c.fill();
      }
      circ(c, it.x, it.y, it.r * 0.55);
      c.fillStyle = "#f2a516";
      c.fill();
    }
  }
}
function hedgeBumps(c: CanvasRenderingContext2D, bumps: modern.HedgeModel["bumps"]): void {
  c.fillStyle = "#0e3516";
  for (const b of bumps) {
    circ(c, b.x, b.y, (b.r ?? 8) + 1.4);
    c.fill();
  }
  for (const b of bumps) {
    circ(c, b.x, b.y, b.r ?? 8);
    c.fillStyle = hsl(b.h, 46, b.l);
    c.fill();
  }
  for (const b of bumps) {
    const r = b.r ?? 8;
    circ(c, b.x - r * 0.3, b.y - r * 0.32, r * 0.42);
    c.fillStyle = hsl(b.h - 6, 40, b.l + 14, 0.6);
    c.fill();
  }
}
function drawPen(c: CanvasRenderingContext2D, m: modern.PenModel, layer: Layer): void {
  if (layer === "mudEdge") {
    circ(c, m.goal.x, m.goal.y, m.goal.r ?? 0);
    c.fillStyle = "rgba(240,225,150,0.13)";
    c.fill();
  } else if (!m.ring.length) {
    // a 2010 pen (its fence is copied as walls): the dashed red ring of the 2010 game shows the goal
    if (layer === "mid") {
      c.save();
      c.setLineDash([6, 6]);
      circ(c, m.goal.x, m.goal.y, m.goal.r ?? 0);
      c.lineWidth = 3;
      c.strokeStyle = "rgba(255,40,30,0.4)";
      c.stroke();
      c.restore();
    }
  } else if (layer === "shadow") strokePath(c, m.ring, 3, SHADOW, SH.x, SH.y);
  else if (layer === "mid") {
    strokePath(c, m.ring, 4.5, FENCE.edge);
    strokePath(c, m.ring, 2.4, FENCE.fill);
    for (const p of m.posts) {
      circ(c, p.x, p.y, p.r ?? 3);
      c.fillStyle = p.col;
      c.fill();
      c.lineWidth = 1.2;
      c.strokeStyle = FENCE.edge;
      c.stroke();
    }
  }
}
function drawStream(c: CanvasRenderingContext2D, m: modern.StreamModel, layer: Layer): void {
  if (layer === "waterEdge") strokePath(c, m.path, m.w + 3, WATER.edge);
  else if (layer === "water") {
    strokePath(c, m.path, m.w, WATER.fill);
    c.lineWidth = 1;
    c.strokeStyle = "rgba(220,240,255,0.45)";
    for (const s of m.sparkles) {
      c.beginPath();
      c.moveTo(s.x, s.y);
      c.lineTo(s.x + s.tx, s.y + s.ty);
      c.stroke();
    }
    c.strokeStyle = WATER.flow;
    c.lineWidth = 1.6;
    for (const v of m.chevrons) {
      c.beginPath();
      c.moveTo(v.x - v.tx * 4 - v.ty * 6, v.y - v.ty * 4 + v.tx * 6);
      c.lineTo(v.x, v.y);
      c.lineTo(v.x - v.tx * 4 + v.ty * 6, v.y - v.ty * 4 - v.tx * 6);
      c.stroke();
    }
    for (const p of m.pebbles) {
      circ(c, p.x, p.y, p.r ?? 1);
      c.fillStyle = p.col;
      c.fill();
    }
  }
}

function drawFluid(c: CanvasRenderingContext2D, P: modern.FluidPatch, layer: Layer): void {
  const rings = [P.outer, ...P.holes];
  if (P.z === "mud") {
    if (layer === "mudEdge") {
      ringsPath(c, rings);
      c.fillStyle = MUD.fill;
      c.fill("evenodd");
      c.lineWidth = 1.6;
      c.strokeStyle = MUD.edge;
      c.stroke();
    } else if (layer === "mud") {
      if (P.inner.length) {
        ringsPath(c, P.inner);
        c.fillStyle = MUD.inner;
        c.fill("evenodd");
      }
      for (const e of P.det.spots) {
        circ(c, e.x, e.y, e.r);
        c.fillStyle = e.l ? MUD.light : MUD.spot;
        c.fill();
      }
    }
  } else if (layer === "waterEdge") {
    ringsPath(c, rings);
    c.lineWidth = 3;
    c.strokeStyle = WATER.edge;
    c.stroke();
  } else if (layer === "water") {
    ringsPath(c, rings);
    const g = c.createRadialGradient(P.c.x, P.c.y, P.meanR * 0.1, P.c.x, P.c.y, P.meanR * 1.15);
    g.addColorStop(0, WATER.deep);
    g.addColorStop(1, WATER.fill);
    c.fillStyle = g;
    c.fill("evenodd");
    c.lineCap = "round";
    c.strokeStyle = WATER.ripple;
    c.lineWidth = 1.3;
    for (const a of P.det.ripples) {
      poly(c, a, false);
      c.stroke();
    }
    for (const e of P.det.lilies) {
      c.beginPath();
      c.moveTo(e.x, e.y);
      c.arc(e.x, e.y, e.r, e.a + 0.45, e.a + TAU - 0.15);
      c.closePath();
      c.fillStyle = "#3f9a3e";
      c.fill();
      c.lineWidth = 0.8;
      c.strokeStyle = "#0f451c";
      c.stroke();
    }
    for (const e of P.det.reeds) {
      c.beginPath();
      for (let i = 0; i < 12; i++) {
        const a = e.rot + (i / 12) * TAU;
        const rr = i % 2 ? e.r * 0.45 : e.r;
        c.lineTo(e.x + Math.cos(a) * rr, e.y + Math.sin(a) * rr);
      }
      c.closePath();
      c.fillStyle = "#2fae4c";
      c.fill();
      c.lineWidth = 0.8;
      c.strokeStyle = "#0d3a17";
      c.stroke();
    }
  }
}

// ---------------------------------------------------------------- accessories

/** the angle of a mill's sails at a time (seconds) */
export const bladeAngle = (m: modern.MillModel, t: number): number => m.blades.phase + t * m.blades.speed;

function drawMill(c: CanvasRenderingContext2D, m: modern.MillModel, layer: Layer, t: number): void {
  if (layer === "shadow") dropShadow(c, m.outline);
  else if (layer === "mid") {
    shadedPoly(c, m.outline, m.baseCol.light, m.baseCol.dark, m.r * 0.22, 1.3);
    c.fillStyle = "rgba(60,40,15,0.45)";
    for (const d of m.dots) {
      circ(c, d.x, d.y, d.r ?? 1);
      c.fill();
    }
    fillPoly(c, m.doorQ, "#4a2a10", INK, 1);
    const R = m.roof;
    dropShadow(c, modern.geom.ringOf(R.c, R.r, 40), 0.6, "rgba(0,0,0,0.25)");
    shadedCircle(c, R.c.x, R.c.y, R.r, R.light, R.dark, R.r * 0.18, 1.3);
    circ(c, R.c.x, R.c.y, R.r * 0.87);
    c.lineWidth = 0.9;
    c.strokeStyle = R.ring;
    c.stroke();
    for (const w of m.windows) {
      fillPoly(c, w.q, "#1ab6e6", INK, 1);
      poly(c, w.q);
      c.save();
      c.clip();
      c.fillStyle = "rgba(0,80,130,0.5)";
      c.fillRect(w.q[0].x - 50, (w.q[0].y + w.q[2].y) / 2, 99, 99);
      c.restore();
      for (const b of w.bars) strokePath(c, b, 1.3, "#6b4a12");
      poly(c, w.q);
      c.lineWidth = 1.6;
      c.strokeStyle = "#6b4a12";
      c.stroke();
      poly(c, w.q);
      c.lineWidth = 0.6;
      c.strokeStyle = INK;
      c.stroke();
    }
  } else if (layer === "topShadow" || layer === "top") drawMillBlades(c, m, layer === "topShadow", t);
}

function drawMillBlades(c: CanvasRenderingContext2D, m: modern.MillModel, shadow: boolean, t: number): void {
  const B = m.blades;
  const list = modern.millBlades(m, bladeAngle(m, t));
  c.save();
  c.lineJoin = "round";
  c.lineCap = "round";
  if (shadow) {
    c.translate(SH.x * 3, SH.y * 3);
    c.fillStyle = "rgba(0,0,0,0.2)";
    for (const b of list) {
      poly(c, b.sail);
      c.fill();
      strokePath(c, b.spar, 3, "rgba(0,0,0,0.2)");
    }
    c.restore();
    return;
  }
  for (const b of list) {
    const s = b.sail;
    const sail = b.torn ? [s[0], lerpP(s[0], s[1], 0.5), lerpP(s[3], s[2], 0.5), s[3]] : s;
    poly(c, sail);
    c.fillStyle = B.canvas;
    c.fill();
    c.save();
    poly(c, sail);
    c.clip();
    c.translate(1.2, 1.2);
    poly(c, sail);
    c.lineWidth = 2;
    c.strokeStyle = "rgba(120,90,40,0.35)";
    c.stroke();
    c.restore();
    for (const q of b.rungs) inkLine(c, q, 1.2, B.frameCol);
    inkLine(c, b.edge, 1.7, B.frameCol);
    inkLine(c, b.inner, 1.4, B.frameCol);
    inkLine(c, b.spar, 2.6, B.frameCol);
  }
  circ(c, B.hub.x, B.hub.y, 3.3);
  c.fillStyle = B.frameCol;
  c.fill();
  c.lineWidth = 1.2;
  c.strokeStyle = INK;
  c.stroke();
  circ(c, B.hub.x, B.hub.y, 1.2);
  c.fillStyle = INK;
  c.fill();
  c.restore();
}

function drawBridge(c: CanvasRenderingContext2D, m: modern.BridgeModel, layer: Layer): void {
  if (layer === "deco") {
    dropShadow(c, m.outline);
    for (const pl of m.deck) {
      fillPoly(c, pl.pts, pl.col, INK, 0.9);
      c.lineWidth = 0.7;
      c.strokeStyle = "rgba(35,18,5,0.55)";
      for (const g of pl.grain) {
        poly(c, g, false);
        c.stroke();
      }
      c.fillStyle = "#24160a";
      for (const n of pl.nails) {
        circ(c, n.x, n.y, 0.55);
        c.fill();
      }
      if (pl.knot) {
        circ(c, pl.knot.x, pl.knot.y, pl.knot.r ?? 1);
        c.lineWidth = 0.6;
        c.stroke();
      }
    }
  } else if (layer === "shadow") {
    for (const r of m.rails) strokePath(c, r, 4.6, SHADOW, SH.x, SH.y);
    c.fillStyle = SHADOW;
    for (const q of m.posts) {
      circ(c, q.x + SH.x, q.y + SH.y, q.r ?? 2);
      c.fill();
    }
  } else if (layer === "mid") {
    for (const r of m.rails) {
      strokePath(c, r, 4.8, INK);
      strokePath(c, r, 3, m.railCol);
      strokePath(c, r, 0.9, "rgba(255,225,180,0.35)", -0.5, -0.6);
    }
    for (const q of m.posts) {
      const r = q.r ?? 2;
      circ(c, q.x, q.y, r);
      c.fillStyle = q.col;
      c.fill();
      c.lineWidth = 1.1;
      c.strokeStyle = INK;
      c.stroke();
      circ(c, q.x - r * 0.3, q.y - r * 0.3, r * 0.35);
      c.fillStyle = "rgba(255,230,190,0.35)";
      c.fill();
    }
  }
}

function drawWell(c: CanvasRenderingContext2D, m: modern.WellModel, layer: Layer): void {
  if (layer === "shadow") dropShadow(c, m.ring, 1.2);
  else if (layer === "mid") {
    circ(c, m.x, m.y, m.r - 0.2);
    c.fillStyle = "#5d564b";
    c.fill();
    for (const s of m.stones) shadedPoly(c, s.pts, s.light, s.dark, (m.r - m.rin) * 0.28, 1.3);
    circ(c, m.x, m.y, m.rin);
    c.fillStyle = m.water.dark;
    c.fill();
    c.save();
    circ(c, m.x, m.y, m.rin);
    c.clip();
    circ(c, m.x + m.rin * 0.22, m.y + m.rin * 0.22, m.rin);
    c.fillStyle = m.water.light;
    c.fill();
    c.restore();
    circ(c, m.x, m.y, m.rin);
    c.lineWidth = 1.5;
    c.strokeStyle = INK;
    c.stroke();
    c.beginPath();
    c.arc(m.x + m.rin * 0.1, m.y + m.rin * 0.1, m.rin * 0.55, Math.PI * 0.05, Math.PI * 0.45);
    c.lineCap = "round";
    c.lineWidth = Math.max(1.2, m.rin * 0.12);
    c.strokeStyle = "rgba(235,250,255,0.8)";
    c.stroke();
    circ(c, m.x, m.y, m.r - 0.2);
    c.lineWidth = 1.7;
    c.strokeStyle = INK;
    c.stroke();
    if (m.beam) for (const q of m.beam.posts) shadedPoly(c, q, m.beam.col.light, m.beam.col.dark, 1, 1.3);
    if (m.bucket) {
      const b = m.bucket;
      const r = b.r ?? 3;
      shadedCircle(c, b.x, b.y, r, "#a87c46", "#6c4a22", r * 0.3, 1.4);
      circ(c, b.x, b.y, r * 0.62);
      c.fillStyle = "#1f5a8a";
      c.fill();
      c.lineWidth = 1;
      c.strokeStyle = INK;
      c.stroke();
    }
  } else if (layer === "topShadow") {
    if (m.beam) dropShadow(c, m.beam.bar, 2, "rgba(0,0,0,0.28)");
  } else if (layer === "top") {
    if (m.beam) shadedPoly(c, m.beam.bar, m.beam.col.light, m.beam.col.dark, 1, 1.4);
  }
}

function drawBarn(c: CanvasRenderingContext2D, m: modern.BarnModel, layer: Layer): void {
  if (layer === "shadow") dropShadow(c, m.walls);
  else if (layer === "mid") {
    fillPoly(c, m.walls, m.wallCol, INK, 1.3);
    const D = m.doors;
    if (D.open) fillPoly(c, D.q, "#20140a", INK, 1);
    else {
      for (const q of D.leaves) {
        fillPoly(c, q, m.wallCol, null);
        poly(c, q);
        c.lineWidth = 1;
        c.strokeStyle = "#f2efe6";
        c.stroke();
        c.beginPath();
        c.moveTo(q[0].x, q[0].y);
        c.lineTo(q[2].x, q[2].y);
        c.moveTo(q[1].x, q[1].y);
        c.lineTo(q[3].x, q[3].y);
        c.lineWidth = 0.8;
        c.stroke();
      }
    }
    if (m.hay) {
      c.lineWidth = 1;
      c.strokeStyle = "#e3c470";
      for (const s of m.hay) {
        poly(c, s, false);
        c.stroke();
      }
    }
  } else if (layer === "topShadow") dropShadow(c, m.roofO, 2);
  else if (layer === "top") {
    const [L, D] = m.roofCol;
    fillPoly(c, m.left, L, null);
    fillPoly(c, m.right, D, null);
    c.lineWidth = m.mat === "thatch" ? 0.7 : 0.8;
    c.strokeStyle = m.mat === "thatch" ? "rgba(90,60,15,0.55)" : "rgba(10,5,0,0.55)";
    for (const l of m.lines) {
      poly(c, l, false);
      c.stroke();
    }
    if (m.patch) fillPoly(c, m.patch, m.mat === "tiles" ? hsl(10, 50, 50) : hsl(30, 30, 38), INK, 0.7);
    poly(c, m.roofO);
    c.lineWidth = 3.2;
    c.strokeStyle = "#f2efe6";
    c.stroke();
    poly(c, m.roofO);
    c.lineWidth = 1.3;
    c.strokeStyle = INK;
    c.stroke();
    strokePath(c, m.ridge, 5, INK);
    strokePath(c, m.ridge, 3, "#f2efe6");
    for (const v of m.vents) fillPoly(c, v, "#e9e6dd", INK, 0.9);
    if (m.cupola) {
      shadedPoly(c, m.cupola.q, "#f4f1e8", "#c8c4ba", 1.5, 1);
      c.lineWidth = 0.7;
      c.strokeStyle = INK;
      for (const x of m.cupola.x) {
        poly(c, x, false);
        c.stroke();
      }
    }
  }
}

function drawCart(c: CanvasRenderingContext2D, m: modern.CartModel, layer: Layer): void {
  if (layer === "shadow") {
    dropShadow(c, m.box, 1.2);
    for (const w of m.wheels) dropShadow(c, w.q, 1.2);
  } else if (layer === "mid") {
    for (const w of m.wheels) shadedPoly(c, w.q, "#5a3a1c", "#2e1c0c", 0.8, 1.4);
    shadedPoly(c, m.box, m.wood.light, m.wood.dark, m.r * 0.16, 1.6);
    shadedPoly(c, m.hay, m.hayCol.light, m.hayCol.dark, m.r * 0.26, 1.6, "#16100a");
    c.lineCap = "round";
    c.lineWidth = Math.max(1.1, m.r * 0.05);
    c.strokeStyle = m.hayCol.straw;
    for (const s of m.straws) {
      poly(c, s, false);
      c.stroke();
    }
  } else if (layer === "topShadow") {
    c.save();
    c.translate(SH.x * 2, SH.y * 2);
    c.lineCap = "round";
    for (const s of m.shafts) strokePath(c, s, 3.4, "rgba(0,0,0,0.25)");
    c.restore();
  } else if (layer === "top") {
    c.lineCap = "round";
    for (const s of m.shafts) inkLine(c, s, 2.6, m.wood.light);
    inkLine(c, m.bar, 2, m.wood.dark);
  }
}

function openLine(c: CanvasRenderingContext2D, pts: Point[], w: number, col: string): void {
  c.lineCap = "round";
  c.lineJoin = "round";
  strokePath(c, pts, w, col);
}

function drawLog(c: CanvasRenderingContext2D, m: modern.LogModel, layer: Layer): void {
  const R = m.R;
  if (layer === "shadow") {
    dropShadow(c, m.outline, 1.2);
    for (const s of m.stubs) dropShadow(c, s.q, 1.2);
  } else if (layer === "mid") {
    const stub = (s: modern.LogModel["stubs"][number]) => {
      fillPoly(c, s.q, m.bark.dark, INK, 1.3);
      fillPoly(c, s.cut, "#dcb777", INK, 1);
    };
    m.stubs.forEach(stub);
    shadedPoly(c, m.outline, m.bark.light, m.bark.dark, R * 0.5, 0);
    for (const k of m.streaks) openLine(c, k, R * 0.17, m.bark.streak);
    for (const k of m.grooves) openLine(c, k, Math.max(0.8, R * 0.1), m.bark.groove);
    for (const q of m.moss) shadedPoly(c, q, "#7d9c45", "#55732c", R * 0.14, 0.8, "#2c3d16");
    fillPoly(c, m.outline, null, INK, 1.5);
    // the cut face: a rim of bark, the pale wood, its rings
    const f = m.face;
    fillPoly(c, f.rim, m.bark.dark, INK, 1.3);
    shadedPoly(c, f.wood, "#edca8c", "#cf9f5c", R * 0.14, 0.7, "#6b4320");
    for (const r of f.rings) fillPoly(c, r, null, "#a87438", Math.max(0.7, R * 0.075));
    if (f.hole) shadedPoly(c, f.hole, "#1a0e06", "#3c2513", R * 0.1, 0.9);
    else openLine(c, f.crack, Math.max(0.7, R * 0.08), "#7d4f22");
    for (const s of m.shrooms) {
      const r = s.r ?? 1;
      shadedCircle(c, s.x, s.y, r, m.shroomCol, "#9a6a35", r * 0.3, 1);
      circ(c, s.x - r * 0.3, s.y - r * 0.3, r * 0.28);
      c.fillStyle = "rgba(255,255,255,0.6)";
      c.fill();
    }
  }
}

function drawScarecrow(c: CanvasRenderingContext2D, m: modern.ScarecrowModel, layer: Layer): void {
  const pr = m.post.r ?? 3;
  const R = m.size;
  const lw = Math.max(1.2, R * 0.045);
  const figure = [...m.straw, ...m.sleeves, m.torso, m.head, m.hat.brim, m.hat.crown];
  if (layer === "shadow") {
    c.fillStyle = SHADOW;
    c.beginPath();
    c.ellipse(m.post.x + SH.x, m.post.y + SH.y * 0.6, pr * 2, pr * 1.3, 0, 0, TAU);
    c.fill();
  } else if (layer === "mid") {
    c.lineCap = "round";
    strokePath(c, [m.post, m.post.top], pr * 1.5 + 2 * lw, INK);
    strokePath(c, [m.post, m.post.top], pr * 1.5, "#7a5028");
  } else if (layer === "topShadow") {
    // one path: the parts overlap and the shadow must not be darker there
    c.save();
    c.translate(SH.x * 2, SH.y * 2);
    c.fillStyle = "rgba(0,0,0,0.26)";
    c.beginPath();
    for (const q of figure) {
      // all turned the same way round, or the holes of the overlaps would show
      let area = 0;
      q.forEach((a, i) => (area += a.x * q[(i + 1) % q.length].y - q[(i + 1) % q.length].x * a.y));
      (area < 0 ? [...q].reverse() : q).forEach((a, i) => (i ? c.lineTo(a.x, a.y) : c.moveTo(a.x, a.y)));
      c.closePath();
    }
    c.fill();
    c.restore();
  } else if (layer === "top") {
    const S = m.strawCol;
    for (const q of m.straw) shadedPoly(c, q, S.light, S.dark, R * 0.05, lw);
    for (const q of m.sleeves) shadedPoly(c, q, m.shirt.light, m.shirt.dark, R * 0.07, lw);
    shadedPoly(c, m.torso, m.shirt.light, m.shirt.dark, R * 0.08, lw);
    fillPoly(c, m.patch.q, m.patch.col, INK, lw * 0.7);
    for (const q of m.patch.seams) openLine(c, q, lw * 0.6, INK);
    for (const q of m.buttons) {
      circ(c, q.x, q.y, q.r ?? 1);
      c.fillStyle = INK;
      c.fill();
    }
    for (const q of m.hair) shadedPoly(c, q, S.light, S.dark, R * 0.04, lw * 0.9);
    shadedPoly(c, m.head, m.sack.light, m.sack.dark, R * 0.07, lw);
    c.fillStyle = INK;
    for (const q of m.eyes) {
      circ(c, q.x, q.y, q.r ?? 1);
      c.fill();
    }
    fillPoly(c, m.nose, "#e07b28", INK, lw * 0.5);
    openLine(c, m.smile, lw * 0.75, INK);
    for (const q of m.stitches) openLine(c, q, lw * 0.6, INK);
    const H = m.hat;
    shadedPoly(c, H.brim, H.light, H.dark, R * 0.04, lw);
    shadedPoly(c, H.crown, H.light, H.dark, R * 0.08, lw);
    fillPoly(c, H.band, H.bandCol, INK, lw * 0.6);
  }
}

function drawSign(c: CanvasRenderingContext2D, m: modern.SignModel, layer: Layer): void {
  if (layer === "shadow") {
    c.fillStyle = SHADOW;
    for (const q of m.posts) {
      circ(c, q.x + SH.x, q.y + SH.y, q.r ?? 2);
      c.fill();
    }
    if (m.brace) strokePath(c, m.brace, 4.8, SHADOW, SH.x, SH.y);
  } else if (layer === "mid") {
    c.lineCap = "round";
    if (m.brace) inkLine(c, m.brace, 3, "#7a5028");
    for (const q of m.posts) {
      inkLine(c, [q, q.top], 3.4, "#7a5028");
      circ(c, q.x, q.y, q.r ?? 2);
      c.fillStyle = "#6b4423";
      c.fill();
      c.lineWidth = 1.3;
      c.strokeStyle = INK;
      c.stroke();
    }
  } else if (layer === "topShadow") dropShadow(c, m.board, 2.6, "rgba(0,0,0,0.28)");
  else if (layer === "top") {
    shadedPoly(c, m.top, m.col.top, m.col.top, 0, 1.4);
    shadedPoly(c, m.face, m.col.light, m.col.dark, m.r * 0.1, 1.7);
    const S = m.symbol;
    const ink = m.col.paint === "#f4ecd8" ? "#3a2410" : "#1a1006";
    if (S.kind === "poly") fillPoly(c, S.pts, m.col.paint, ink, 1.2);
    else if (S.kind === "bang") {
      fillPoly(c, S.pts, m.col.paint, ink, 1.2);
      circ(c, S.dot.x, S.dot.y, S.dot.r ?? 1);
      c.fillStyle = m.col.paint;
      c.fill();
      c.lineWidth = 1.2;
      c.strokeStyle = ink;
      c.stroke();
    } else {
      c.fillStyle = "#f6f2e6";
      c.strokeStyle = INK;
      c.lineWidth = 1.1;
      for (const q of S.puffs) {
        circ(c, q.x, q.y, q.r ?? 2);
        c.stroke();
      }
      for (const q of S.puffs) {
        circ(c, q.x, q.y, q.r ?? 2);
        c.fill();
      }
      circ(c, S.head.x, S.head.y, S.head.r ?? 2);
      c.fillStyle = "#2a2018";
      c.fill();
      c.stroke();
    }
  }
}

function drawHives(c: CanvasRenderingContext2D, m: modern.HivesModel, layer: Layer): void {
  if (layer === "shadow") for (const h of m.hives) dropShadow(c, h.body, 1.2);
  else if (layer === "mid") {
    for (const h of m.hives) {
      fillPoly(c, h.board, "#c9a46a", INK, 1.1);
      shadedPoly(c, h.body, h.light, h.dark, h.s * 0.26, 1.6);
      if (h.lid === "gable") {
        poly(c, h.halfL);
        c.fillStyle = h.lidCol;
        c.fill();
        inkLine(c, h.ridge, 1.6, h.lidCol);
      } else shadedPoly(c, h.inset, h.lidCol, h.light, h.s * 0.12, 1.2);
      fillPoly(c, h.slot, "#1a1208", null);
    }
  }
}

function drawTrough(c: CanvasRenderingContext2D, m: modern.TroughModel, layer: Layer): void {
  if (layer === "shadow") {
    dropShadow(c, m.outer);
    c.fillStyle = SHADOW;
    for (const q of m.posts) {
      circ(c, q.x + SH.x, q.y + SH.y, q.r ?? 2);
      c.fill();
    }
  } else if (layer === "mid") {
    for (const q of m.posts) {
      circ(c, q.x, q.y, q.r ?? 2);
      c.fillStyle = m.frameCol.dark;
      c.fill();
      c.lineWidth = 0.9;
      c.strokeStyle = INK;
      c.stroke();
    }
    shadedPoly(c, m.outer, m.frameCol.light, m.frameCol.dark, m.r * 0.12, 1.3);
    fillPoly(c, m.inner, m.water.fill, INK, 1);
    c.save();
    poly(c, m.inner);
    c.clip();
    c.translate(1.6, 1.6);
    poly(c, m.inner);
    c.lineWidth = 3;
    c.strokeStyle = "rgba(0,60,110,0.35)";
    c.stroke();
    c.restore();
    c.fillStyle = "rgba(235,250,255,0.55)";
    for (const r of m.ripples) {
      poly(c, r);
      c.fill();
    }
    if (m.leaf) {
      c.save();
      c.translate(m.leaf.x, m.leaf.y);
      c.rotate(m.leaf.rot);
      c.beginPath();
      c.ellipse(0, 0, m.leaf.s, m.leaf.s * 0.55, 0, 0, TAU);
      c.fillStyle = "#c98a2c";
      c.fill();
      c.lineWidth = 0.5;
      c.strokeStyle = INK;
      c.stroke();
      c.restore();
    }
    c.lineWidth = 0.7;
    c.strokeStyle = "rgba(20,10,0,0.55)";
    for (const s of m.seams) {
      poly(c, s, false);
      c.stroke();
    }
    if (m.crack) {
      poly(c, m.crack, false);
      c.lineWidth = 0.8;
      c.strokeStyle = INK;
      c.stroke();
    }
  }
}

function drawPumpkins(c: CanvasRenderingContext2D, m: modern.PumpkinsModel, layer: Layer): void {
  if (layer === "deco") {
    for (const v of m.vine) {
      openLine(c, v, 3.4, "#13240a");
      openLine(c, v, 1.9, m.vineCol);
    }
    for (const q of m.pumpkins) {
      for (const l of q.leaves) {
        shadedPoly(c, l.q, q.leafCol, q.leafDark, q.r * 0.12, 1.3, "#0f2a0c");
        for (const v of l.veins) openLine(c, v, Math.max(0.7, q.r * 0.07), "rgba(214,236,160,0.75)");
      }
    }
  } else if (layer === "shadow") for (const q of m.pumpkins) dropShadow(c, q.body, 1);
  else if (layer === "mid") {
    for (const q of m.pumpkins) {
      const lw = Math.max(1.2, q.r * 0.12);
      // the ink round all the lobes, then the lobes, each with its shade and a dark furrow beside it
      c.lineJoin = "round";
      for (const l of q.lobes) {
        poly(c, l);
        c.lineWidth = lw * 2;
        c.strokeStyle = INK;
        c.stroke();
      }
      for (const l of q.lobes) shadedPoly(c, l, q.light, q.dark, q.r * 0.16, Math.max(0.8, q.r * 0.085), q.rib);
      openLine(c, q.glint, q.r * 0.13, q.shine);
      fillPoly(c, q.dimple, q.rib, null);
      openLine(c, q.curl, lw * 0.75 + 1.2, "#13240a");
      openLine(c, q.curl, lw * 0.75, "#7fae3c");
      shadedPoly(c, q.stalk, "#8c9a3c", "#55641f", q.r * 0.1, lw * 0.85, "#1f1a08");
      fillPoly(c, q.stalkCut, "#c9c07a", "#1f1a08", lw * 0.6);
    }
  }
}

function drawWashing(c: CanvasRenderingContext2D, m: modern.WashingModel, layer: Layer): void {
  if (layer === "shadow") {
    c.fillStyle = SHADOW;
    for (const q of m.posts) {
      circ(c, q.x + SH.x, q.y + SH.y, q.r ?? 2);
      c.fill();
    }
  } else if (layer === "mid") {
    for (const q of m.posts) {
      circ(c, q.x, q.y, q.r ?? 2);
      c.fillStyle = "#7a5028";
      c.fill();
      c.lineWidth = 1.4;
      c.strokeStyle = INK;
      c.stroke();
    }
  } else if (layer === "topShadow") {
    c.save();
    c.translate(SH.x * 2.6, SH.y * 2.6);
    c.fillStyle = "rgba(0,0,0,0.25)";
    for (const it of m.items) {
      poly(c, it.pts);
      c.fill();
    }
    strokePath(c, m.line, 1.2, "rgba(0,0,0,0.2)");
    c.restore();
  } else if (layer === "top") {
    strokePath(c, m.line, 1.9, INK);
    strokePath(c, m.line, 0.9, "#ece6d6");
    for (const it of m.items) {
      shadedPoly(c, it.pts, it.col, it.dark, 1.6, 1.4);
      if (it.stripes.length) {
        c.save();
        poly(c, it.pts);
        c.clip();
        c.lineWidth = 2.6;
        c.strokeStyle = it.dark;
        for (const s of it.stripes) {
          poly(c, s, false);
          c.stroke();
        }
        c.restore();
      }
    }
  }
}

// ---------------------------------------------------------------- one element, one layer

/** draws one element's part of a layer; t: seconds, for the mill sails */
export function drawElement(c: CanvasRenderingContext2D, e: ElementModel, layer: Layer, t = 0): void {
  c.lineJoin = "round";
  c.lineCap = "round";
  switch (e.kind) {
    case "tree": drawTreePart(c, e.model, layer); break;
    case "wood": for (const t2 of e.model.trees) drawTreePart(c, t2, layer); break;
    case "rock": drawRock(c, e.model, layer); break;
    case "rocks": for (const r of e.model.rocks) drawRock(c, r, layer); break;
    case "flowers": if (layer === "deco") drawFlowers(c, e.model); break;
    case "wall":
      if (layer === "shadow") wallShadow(c, [e.model], SHADOW, SH.x, SH.y);
      else if (layer === "mid") drawWalls(c, [e.model]);
      break;
    case "fence": {
      const m = e.model;
      if (layer === "shadow") strokePath(c, m.path, 3, SHADOW, SH.x, SH.y);
      else if (layer === "mid") {
        strokePath(c, m.path, 4, FENCE.edge);
        for (const s of m.spans) strokePath(c, s.pts, 2, s.col);
        for (const p of m.posts) {
          circ(c, p.x, p.y, p.r ?? 2);
          c.fillStyle = p.col;
          c.fill();
          c.lineWidth = 1.2;
          c.strokeStyle = FENCE.edge;
          c.stroke();
        }
      }
      break;
    }
    case "hedge":
      if (layer === "shadow") {
        c.fillStyle = SHADOW;
        for (const b of e.model.bumps) {
          circ(c, b.x + SH.x * 1.5, b.y + SH.y * 1.5, b.r ?? 8);
          c.fill();
        }
      } else if (layer === "mid") hedgeBumps(c, e.model.bumps);
      break;
    case "stream": drawStream(c, e.model, layer); break;
    case "pond": case "mud": break; // drawn from the fused patches
    case "hay": drawHay(c, e.model, layer); break;
    case "pen": drawPen(c, e.model, layer); break;
    case "mill": drawMill(c, e.model, layer, t); break;
    case "bridge": drawBridge(c, e.model, layer); break;
    case "barn": drawBarn(c, e.model, layer); break;
    case "well": drawWell(c, e.model, layer); break;
    case "trough": drawTrough(c, e.model, layer); break;
    case "cart": drawCart(c, e.model, layer); break;
    case "log": drawLog(c, e.model, layer); break;
    case "hives": drawHives(c, e.model, layer); break;
    case "pumpkins": drawPumpkins(c, e.model, layer); break;
    case "scarecrow": drawScarecrow(c, e.model, layer); break;
    case "sign": drawSign(c, e.model, layer); break;
    case "washing": drawWashing(c, e.model, layer); break;
  }
}

// ---------------------------------------------------------------- the whole scenery

/** do the drawn bumps of two hedges overlap? */
const hedgesTouch = (a: modern.HedgeModel, b: modern.HedgeModel): boolean =>
  a.bumps.some((p) => b.bumps.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < (p.r ?? 8) + (q.r ?? 8) + 2.8));

/**
 * hedges that touch are drawn as one shape, like mud and ponds: all their
 * outlines first, then all their leaves, where the first of them comes in the
 * drawing order; stone walls as well. Their footprints stay their own. Maps
 * the index of each grouped element to the indices of its group.
 */
function touchGroups(models: ElementModel[], out: Map<number, number[]>, kind: "hedge" | "wall"): void {
  const H: number[] = [];
  models.forEach((m, i) => m.kind === kind && H.push(i));
  const par = H.map((_, i) => i);
  const find = (i: number): number => (par[i] === i ? i : (par[i] = find(par[i])));
  for (let i = 0; i < H.length; i++) {
    for (let j = i + 1; j < H.length; j++) {
      const a = models[H[i]];
      const b = models[H[j]];
      const p = a.model.bbox;
      const q = b.model.bbox;
      if (p.x0 > q.x1 || q.x0 > p.x1 || p.y0 > q.y1 || q.y0 > p.y1) continue;
      if (a.kind === "wall" && b.kind === "wall" ? wallsTouch(a.model, b.model) : a.kind === "hedge" && b.kind === "hedge" && hedgesTouch(a.model, b.model)) par[find(i)] = find(j);
    }
  }
  const groups = new Map<number, number[]>();
  H.forEach((idx, i) => {
    const r = find(i);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r)!.push(idx);
  });
  for (const g of groups.values()) if (g.length > 1) for (const i of g) out.set(i, g);
}

const groupCache = new WeakMap<Scene, Map<number, number[]>>();

export interface DrawOptions {
  /** seconds, for the mill sails */
  t?: number;
  /** leave out the mill sails (drawn every frame over a cached layer) */
  noSails?: boolean;
  /** only the mill sails */
  onlySails?: boolean;
}

/** the layers of the whole scenery, in order (no animals: the caller draws them between BELOW and ABOVE) */
export function drawScenery(c: CanvasRenderingContext2D, scene: Scene, layers: readonly Layer[], o: DrawOptions = {}): void {
  let groups = groupCache.get(scene);
  if (!groups) {
    groups = new Map();
    touchGroups(scene.models, groups, "hedge");
    touchGroups(scene.models, groups, "wall");
    groupCache.set(scene, groups);
  }
  const t = o.t ?? 0;
  for (const layer of layers) {
    if (layer === "animals") continue;
    if (!o.onlySails && FLUID_LAYERS.has(layer)) for (const P of scene.footprint.patches) drawFluid(c, P, layer);
    scene.models.forEach((e, i) => {
      if (o.onlySails) {
        if (e.kind === "mill" && (layer === "top" || layer === "topShadow")) drawMill(c, e.model, layer, t);
        return;
      }
      if (o.noSails && e.kind === "mill" && (layer === "top" || layer === "topShadow")) return;
      const g = layer === "mid" || (layer === "shadow" && e.kind === "wall") ? groups.get(i) : undefined;
      if (g) {
        if (g[0] !== i) return;
        if (e.kind === "hedge") hedgeBumps(c, g.flatMap((k) => (scene.models[k].model as modern.HedgeModel).bumps));
        else {
          const walls = g.map((k) => scene.models[k].model as modern.WallModel);
          if (layer === "shadow") wallShadow(c, walls, SHADOW, SH.x, SH.y);
          else drawWalls(c, walls);
        }
        return;
      }
      drawElement(c, e, layer, t);
    });
  }
  c.lineCap = "butt";
}

/** a bridge alone, over the animals that pass under it (D89) */
export function drawBridgeOver(c: CanvasRenderingContext2D, m: modern.BridgeModel): void {
  for (const layer of ["deco", "shadow", "mid"] as const) drawBridge(c, m, layer);
  c.lineCap = "butt";
}

/** does the scenery move (mill sails)? */
export const animated = (scene: Scene): boolean => scene.models.some((m) => m.kind === "mill");

// ---------------------------------------------------------------- the meadow

let grassTile: HTMLCanvasElement | null = null;

/** short strokes of light and dark on the green, a 256-point tile (the mock's grass) */
function grassCanvas(): HTMLCanvasElement {
  if (grassTile) return grassTile;
  const g = document.createElement("canvas");
  g.width = g.height = 256;
  const c = g.getContext("2d")!;
  let a = 46;
  const rnd = (): number => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = 0; i < 260; i++) {
    const x = rnd() * 256;
    const y = rnd() * 256;
    const l = 2 + rnd() * 3;
    c.strokeStyle = rnd() < 0.5 ? "rgba(0,0,0,0.07)" : "rgba(255,255,255,0.05)";
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + (rnd() - 0.5) * 2, y - l);
    c.stroke();
  }
  grassTile = g;
  return g;
}

const patterns = new WeakMap<CanvasRenderingContext2D, CanvasPattern>();

/** the green meadow of a level of size w × h, at the origin */
export function drawMeadow(c: CanvasRenderingContext2D, w: number, h: number): void {
  c.fillStyle = GROUND;
  c.fillRect(0, 0, w, h);
  let p = patterns.get(c);
  if (!p) {
    p = c.createPattern(grassCanvas(), "repeat")!;
    patterns.set(c, p);
  }
  c.fillStyle = p;
  c.fillRect(0, 0, w, h);
}

/** half the length of a bone in the meadow, in points of the level */
export const BONE = 10;

/** a small bone centred on a point, 2 × s long */
export function drawBone(c: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  const knobs: [number, number][] = [[-0.7, -0.26], [-0.7, 0.26], [0.7, -0.26], [0.7, 0.26]];
  c.save();
  c.translate(x, y);
  c.rotate(-0.6);
  c.scale(s, s);
  // the ink first, a little larger, then the bone: one outline round the five pieces
  for (const [grow, col] of [[0.11, INK], [0, "#fff6dc"]] as const) {
    c.fillStyle = col;
    c.fillRect(-0.7, -0.2 - grow, 1.4, 0.4 + 2 * grow);
    for (const [kx, ky] of knobs) {
      circ(c, kx, ky, 0.3 + grow);
      c.fill();
    }
  }
  c.restore();
}

/** the five points of a bone (bonus) for the editor, joined by a thin dashed line to the first; never too small to see when zoomed out */
export function drawBonePoints(c: CanvasRenderingContext2D, pts: Point[], z: number): void {
  c.save();
  c.setLineDash([3 / z, 5 / z]);
  c.lineWidth = 1.2 / z;
  c.strokeStyle = "rgba(255,246,220,0.7)";
  c.beginPath();
  for (const q of pts.slice(1)) {
    c.moveTo(pts[0].x, pts[0].y);
    c.lineTo(q.x, q.y);
  }
  c.stroke();
  c.restore();
  for (const q of pts) drawBone(c, q.x, q.y, Math.max(BONE, 9 / z));
}

export type { Disc };
