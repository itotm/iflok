// What the editor draws over the level: the footprint ("Mostra ingombro"),
// the checks on the map, the selection with its handles, and the helpers of
// a gesture. Coordinates are level points; z is the zoom (screen pixels per
// point), used to keep lines and handles the same size on the screen.

import { modern, type Point } from "@iflok/engine";
import type { Box, RotHandle, SizeHandle } from "./edit.ts";

const TAU = Math.PI * 2;

function circ(c: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  c.beginPath();
  c.arc(x, y, Math.max(0.3, r), 0, TAU);
}
function path(c: CanvasRenderingContext2D, pts: Point[], closed = false): void {
  c.beginPath();
  pts.forEach((q, i) => (i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y)));
  if (closed) c.closePath();
}

let layers: [HTMLCanvasElement, HTMLCanvasElement] | null = null;

/**
 * the union of the capsules that hold every animal, drawn into two offscreen
 * layers: an outline ring (the shapes grown by the line width, minus the
 * shapes) and a light fill, so overlapping pieces show one outline
 */
function unionOutline(c: CanvasRenderingContext2D, caps: modern.Capsule[], z: number, col: string): void {
  const W = c.canvas.width;
  const H = c.canvas.height;
  const T = c.getTransform();
  const lw = 2 / z;
  layers ??= [document.createElement("canvas"), document.createElement("canvas")];
  const [A, B] = layers.map((cv) => {
    if (cv.width !== W || cv.height !== H) {
      cv.width = W;
      cv.height = H;
    }
    const x = cv.getContext("2d")!;
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.clearRect(0, 0, W, H);
    x.setTransform(T);
    x.lineCap = "round";
    x.lineJoin = "round";
    return x;
  });
  const shapes = (x: CanvasRenderingContext2D, grow: number) => {
    for (const s of caps) {
      const w = 2 * (s.r + grow);
      if (w <= 0) continue;
      x.beginPath();
      x.moveTo(s.x1, s.y1);
      x.lineTo(s.x2 + (s.x1 === s.x2 && s.y1 === s.y2 ? 0.01 : 0), s.y2);
      x.lineWidth = w;
      x.stroke();
    }
  };
  A.strokeStyle = col;
  shapes(A, lw);
  A.globalCompositeOperation = "destination-out";
  A.strokeStyle = "#000";
  shapes(A, 0);
  A.globalCompositeOperation = "source-over";
  B.strokeStyle = col;
  shapes(B, 0);
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalAlpha = 0.2;
  c.drawImage(B.canvas, 0, 0);
  c.globalAlpha = 1;
  c.drawImage(A.canvas, 0, 0);
  c.restore();
}

/** the footprint as the engine sees it */
export function drawFootprint(c: CanvasRenderingContext2D, f: modern.Footprint, z: number): void {
  c.save();
  c.lineCap = "round";
  c.lineJoin = "round";
  for (const zn of f.zones) {
    const deck = zn.kind === "deck";
    const mud = zn.kind === "mud";
    c.setLineDash([6 / z, 4 / z]);
    if (zn.shape === "circle") circ(c, zn.x, zn.y, zn.r);
    else {
      c.beginPath();
      for (const r of [zn.outer, ...zn.holes]) {
        r.forEach((q, i) => (i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y)));
        c.closePath();
      }
    }
    c.fillStyle = deck ? "rgba(255,255,255,0.12)" : mud ? "rgba(240,184,120,0.16)" : "rgba(143,216,255,0.16)";
    c.fill("evenodd");
    c.lineWidth = 1.8 / z;
    c.strokeStyle = deck ? "#ffffff" : mud ? "#f0b878" : "#8fd8ff";
    c.stroke();
  }
  c.setLineDash([]);
  for (const s of f.streams) {
    path(c, s.pts);
    c.lineWidth = 1.6 / z;
    c.strokeStyle = "#8fd8ff";
    c.stroke();
    for (let i = 1; i < s.pts.length; i++) {
      const a = s.pts[i - 1];
      const b = s.pts[i];
      const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const ux = (b.x - a.x) / l;
      const uy = (b.y - a.y) / l;
      c.beginPath();
      c.moveTo(m.x - ux * 7 - uy * 5, m.y - uy * 7 + ux * 5);
      c.lineTo(m.x, m.y);
      c.lineTo(m.x - ux * 7 + uy * 5, m.y - uy * 7 - ux * 5);
      c.lineWidth = 1.8 / z;
      c.stroke();
    }
  }
  const holding = f.capsules.filter((s) => s.gap === 0);
  unionOutline(c, holding.filter((s) => !s.upper), z, "#ffe14a");
  unionOutline(c, holding.filter((s) => s.upper), z, "#ffffff");
  // the closers: they hold only the animals wider than the gap they close
  c.setLineDash([5 / z, 3 / z]);
  for (const s of f.capsules) {
    if (s.gap === 0) continue;
    c.beginPath();
    c.moveTo(s.x1, s.y1);
    c.lineTo(s.x2, s.y2);
    c.strokeStyle = "#ff8a1e";
    c.lineWidth = Math.max(1.8 / z, s.r * 2);
    c.globalAlpha = 0.55;
    c.stroke();
    c.globalAlpha = 1;
  }
  c.setLineDash([]);
  c.fillStyle = "#fff";
  c.strokeStyle = "#1d2a1f";
  c.lineWidth = 1 / z;
  for (const s of holding) {
    if (s.x1 === s.x2 && s.y1 === s.y2) continue;
    for (const [x, y] of [[s.x1, s.y1], [s.x2, s.y2]]) {
      c.beginPath();
      c.rect(x - 2 / z, y - 2 / z, 4 / z, 4 / z);
      c.fill();
      c.stroke();
    }
  }
  // the entrance of a pen too narrow for an animal of the level
  for (const g of f.flags) {
    const m = { x: (g.p.x + g.q.x) / 2, y: (g.p.y + g.q.y) / 2 };
    c.beginPath();
    c.moveTo(g.p.x, g.p.y);
    c.lineTo(g.q.x, g.q.y);
    c.strokeStyle = "#ff3030";
    c.lineWidth = 2.5 / z;
    c.stroke();
    circ(c, m.x, m.y, 9 / z);
    c.lineWidth = 2 / z;
    c.stroke();
  }
  c.restore();
}

/**
 * a small mark on the animals that do not do what their kind does (D99): a
 * gate on a cow or a hen to bring into the pen, the same gate crossed out on
 * a sheep that may stay out
 */
export function drawPenMarks(c: CanvasRenderingContext2D, animals: modern.AnimalStart[], r: (a: modern.AnimalStart) => number, z: number): void {
  const k = 1 / z;
  for (const a of animals) {
    const pen = modern.isPenned(a);
    if (pen === modern.SHEEP_FAMILY.has(a.kind)) continue;
    const d = r(a) * 0.75;
    c.save();
    c.translate(a.x + d, a.y - d);
    c.scale(k, k);
    circ(c, 0, 0, 8);
    c.fillStyle = pen ? "#2e6e36" : "#6b6b66";
    c.fill();
    c.lineWidth = 1.5;
    c.strokeStyle = "#fff";
    c.stroke();
    c.beginPath();
    for (const x of [-3, 0, 3]) {
      c.moveTo(x, -4);
      c.lineTo(x, 4);
    }
    c.moveTo(-4.5, -1);
    c.lineTo(4.5, -1);
    if (!pen) {
      c.moveTo(-5.5, 5.5);
      c.lineTo(5.5, -5.5);
    }
    c.stroke();
    c.restore();
  }
}

/** a mark on the map for each check that has a place: red for errors, orange for warnings */
export function drawIssues(c: CanvasRenderingContext2D, issues: modern.ModernIssue[], z: number): void {
  for (const i of issues) {
    if (!i.at) continue;
    const r = 13 / z;
    circ(c, i.at.x, i.at.y, r);
    c.lineWidth = 3 / z;
    c.strokeStyle = i.severity === "error" ? "#ff2a2a" : "#ffa31a";
    c.stroke();
    c.fillStyle = c.strokeStyle;
    c.font = `bold ${14 / z}px system-ui, sans-serif`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.lineWidth = 3 / z;
    c.strokeStyle = "rgba(0,0,0,0.7)";
    c.strokeText("!", i.at.x + r * 1.15, i.at.y - r * 1.15);
    c.fillText("!", i.at.x + r * 1.15, i.at.y - r * 1.15);
  }
  c.textAlign = "start";
  c.textBaseline = "alphabetic";
}

/** the dashed box of the selection, its size, turning and entrance handles (a bone has none) */
export function drawSelection(c: CanvasRenderingContext2D, box: Box, z: number, size: SizeHandle | null, rot: RotHandle | null, gate: Point | null, turning: boolean): void {
  c.save();
  c.setLineDash([5 / z, 4 / z]);
  c.lineWidth = 1.3 / z;
  c.strokeStyle = "#fff";
  c.strokeRect(box.x0 - 4, box.y0 - 4, box.x1 - box.x0 + 8, box.y1 - box.y0 + 8);
  c.setLineDash([]);
  if (size) {
    if (size.type === "radius") {
      c.beginPath();
      c.moveTo(size.cx, size.cy);
      c.lineTo(size.x, size.y);
      c.strokeStyle = "rgba(255,255,255,0.7)";
      c.lineWidth = 1 / z;
      c.stroke();
    }
    circ(c, size.x, size.y, 10 / z);
    c.fillStyle = "#fff";
    c.fill();
    c.lineWidth = 2 / z;
    c.strokeStyle = "#1d2a1f";
    c.stroke();
    circ(c, size.x, size.y, 3 / z);
    c.fillStyle = "#1d2a1f";
    c.fill();
  }
  if (gate) {
    const k = 10 / z;
    c.beginPath();
    c.moveTo(gate.x, gate.y - k);
    c.lineTo(gate.x + k, gate.y);
    c.lineTo(gate.x, gate.y + k);
    c.lineTo(gate.x - k, gate.y);
    c.closePath();
    c.fillStyle = "#fff";
    c.fill();
    c.lineWidth = 2 / z;
    c.strokeStyle = "#1d2a1f";
    c.stroke();
  }
  if (!rot) {
    c.restore();
    return;
  }
  // the turning handle: a stalk from the box, a round knob with a turning arrow
  c.beginPath();
  c.moveTo(rot.sx, rot.sy);
  c.lineTo(rot.x, rot.y);
  c.strokeStyle = "rgba(255,255,255,0.85)";
  c.lineWidth = 1.5 / z;
  c.stroke();
  circ(c, rot.x, rot.y, 11 / z);
  c.fillStyle = "#bfe3ff";
  c.fill();
  c.lineWidth = 2 / z;
  c.strokeStyle = "#1d2a1f";
  c.stroke();
  c.beginPath();
  c.arc(rot.x, rot.y, 5.5 / z, rot.phi + 0.6, rot.phi + 0.6 + 4.6);
  c.lineWidth = 1.6 / z;
  c.stroke();
  const ea = rot.phi + 0.6 + 4.6;
  const ex = rot.x + (Math.cos(ea) * 5.5) / z;
  const ey = rot.y + (Math.sin(ea) * 5.5) / z;
  const tx = -Math.sin(ea);
  const ty = Math.cos(ea);
  c.beginPath();
  c.moveTo(ex + (tx * 3.2 - Math.cos(ea) * 2.4) / z, ey + (ty * 3.2 - Math.sin(ea) * 2.4) / z);
  c.lineTo(ex, ey);
  c.lineTo(ex + (tx * 3.2 + Math.cos(ea) * 2.4) / z, ey + (ty * 3.2 + Math.sin(ea) * 2.4) / z);
  c.stroke();
  if (turning) {
    c.beginPath();
    c.moveTo(rot.c.x, rot.c.y);
    c.lineTo(rot.x, rot.y);
    c.setLineDash([4 / z, 4 / z]);
    c.strokeStyle = "rgba(255,255,255,0.8)";
    c.lineWidth = 1.2 / z;
    c.stroke();
    c.setLineDash([]);
    circ(c, rot.c.x, rot.c.y, 3 / z);
    c.fillStyle = "#fff";
    c.fill();
  }
  c.restore();
}

/** the dashed guide of a drag that sets a size and a direction */
export function drawGuide(c: CanvasRenderingContext2D, a: Point, b: Point, z: number): void {
  c.save();
  c.beginPath();
  c.moveTo(a.x, a.y);
  c.lineTo(b.x, b.y);
  c.setLineDash([4 / z, 4 / z]);
  c.strokeStyle = "rgba(255,255,255,0.8)";
  c.lineWidth = 1.2 / z;
  c.stroke();
  c.setLineDash([]);
  circ(c, a.x, a.y, 2.5 / z);
  c.fillStyle = "#fff";
  c.fill();
  c.restore();
}

/** the ends a line snaps to, lit */
export function drawSnaps(c: CanvasRenderingContext2D, snaps: Point[], z: number): void {
  for (const q of snaps) {
    circ(c, q.x, q.y, 11 / z);
    c.fillStyle = "rgba(255,225,74,0.5)";
    c.fill();
    c.lineWidth = 2.5 / z;
    c.strokeStyle = "#fff";
    c.stroke();
  }
}

/** the circle of a painting brush */
export function drawBrush(c: CanvasRenderingContext2D, q: Point, w: number, z: number): void {
  c.save();
  circ(c, q.x, q.y, w / 2);
  c.setLineDash([4 / z, 4 / z]);
  c.strokeStyle = "rgba(255,255,255,0.6)";
  c.lineWidth = 1 / z;
  c.stroke();
  c.restore();
}

/** a label in screen pixels (call with an identity-scaled transform) */
export function tag(c: CanvasRenderingContext2D, text: string, x: number, y: number): void {
  c.font = "12px system-ui, sans-serif";
  const w = c.measureText(text).width + 12;
  c.fillStyle = "rgba(20,30,22,0.85)";
  c.beginPath();
  c.roundRect(x, y - 14, w, 20, 5);
  c.fill();
  c.fillStyle = "#fff";
  c.fillText(text, x + 6, y);
}
