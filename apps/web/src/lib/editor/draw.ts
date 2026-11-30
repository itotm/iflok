// Drawing a level in the editor and in the previews: the scenery (the 2010
// images or the drawn one), the animals standing still, and over them the
// game elements, which in the game are invisible or only part of a drawing.

import { expandDecorations, type Catalog, type Decoration, type Level, type Point, type Segment } from "@iflok/engine";
import { Images } from "../renderer.ts";
import { drawAbove, drawBelow, STREAM_WIDTH } from "../scenery.ts";
import { animalRadius, refKey, type Ref } from "./model.ts";

export interface ViewOptions {
  showTop: boolean;
  showGeometry: boolean;
  /** screen pixels per level point: lines and handles keep their size on screen */
  zoom: number;
  selected?: Set<string>;
  /** elements with a problem */
  flagged?: Set<string>;
}

const SEL = "#22d3ee";
const C = {
  pen: "rgba(255,70,70,0.95)",
  wall: "rgba(255,150,60,0.95)",
  upper: "rgba(230,110,255,0.95)",
  gate: "rgba(255,230,60,0.95)",
  stream: "rgba(120,220,255,0.95)",
  water: "rgba(120,200,255,0.9)",
  mud: "rgba(230,170,110,0.9)",
  hay: "rgba(255,225,120,0.95)",
  flag: "rgba(255,40,40,0.95)",
};

/** every image a level needs in the editor */
export function editorImages(level: Level, catalog: Catalog): string[] {
  const names = [level.images.background, level.images.top, "bonus1.png"];
  for (const t of Object.values(catalog.sheep)) names.push(t.images.body, t.images.head, t.images.shadow);
  for (const t of Object.values(catalog.dogs)) names.push(t.images.body, t.images.head, t.images.shadow);
  for (const s of level.statics) names.push(catalog.animations[s.animation]?.frames[0] ?? "");
  for (const t of Object.values(catalog.decorations ?? {})) names.push(t.image);
  return names.filter(Boolean);
}

function drawAnimals(c: CanvasRenderingContext2D, level: Level, catalog: Catalog, images: Images, upper: boolean): void {
  const list = [
    ...level.sheep.filter((s) => s.upper === upper).map((s) => ({ p: s, t: catalog.sheep[s.type] })),
    ...level.dogs.filter((d) => d.upper === upper).map((d) => ({ p: d, t: { ...catalog.dogs[d.type], big: false } })),
  ];
  for (const part of ["shadow", "body", "head"] as const) {
    for (const { p, t } of list) {
      if (!t) continue;
      const img = images.get(t.images[part]);
      if (!img) continue;
      const half = t.big ? 32 : 16;
      const off = part === "shadow" ? level.shadowOffset : { x: 0, y: 0 };
      c.save();
      c.translate(p.x + off.x, p.y + off.y);
      c.rotate(-Math.PI / 2); // facing up
      c.drawImage(img, -half, -half, half * 2, half * 2);
      c.restore();
    }
  }
}

function drawStatics(c: CanvasRenderingContext2D, level: Level, catalog: Catalog, images: Images, z: number): void {
  for (const s of level.statics) {
    if (s.z !== z) continue;
    const a = catalog.animations[s.animation];
    const img = a && images.get(a.frames[0]);
    if (img) c.drawImage(img, s.x - a.size.x / 2, s.y - a.size.y / 2, a.size.x, a.size.y);
  }
}

/** the level as the player will see it, without the moving parts of the game */
export function drawScene(c: CanvasRenderingContext2D, level: Level, catalog: Catalog, images: Images, showTop: boolean): void {
  drawBelow(c, level, catalog, images);
  drawStatics(c, level, catalog, images, 0);
  drawAnimals(c, level, catalog, images, false);
  drawStatics(c, level, catalog, images, 1);
  if (showTop) drawAbove(c, level, catalog, images);
  drawAnimals(c, level, catalog, images, true);
  drawStatics(c, level, catalog, images, 2);
}

function seg(c: CanvasRenderingContext2D, s: Segment): void {
  c.beginPath();
  c.moveTo(s.x1, s.y1);
  c.lineTo(s.x2, s.y2);
  c.stroke();
}

function ring(c: CanvasRenderingContext2D, p: Point, r: number): void {
  c.beginPath();
  c.arc(p.x, p.y, Math.max(0.5, r), 0, 2 * Math.PI);
  c.stroke();
}

function arrowHead(c: CanvasRenderingContext2D, s: Segment, size: number): void {
  const a = Math.atan2(s.y2 - s.y1, s.x2 - s.x1);
  const mx = (s.x1 + s.x2) / 2;
  const my = (s.y1 + s.y2) / 2;
  c.beginPath();
  c.moveTo(mx + Math.cos(a) * size, my + Math.sin(a) * size);
  c.lineTo(mx + Math.cos(a + 2.5) * size, my + Math.sin(a + 2.5) * size);
  c.lineTo(mx + Math.cos(a - 2.5) * size, my + Math.sin(a - 2.5) * size);
  c.closePath();
  c.fill();
}

/** the game elements, outlined, with the selection and its handles */
export function drawGeometry(c: CanvasRenderingContext2D, level: Level, catalog: Catalog, images: Images, o: ViewOptions): void {
  const px = 1 / o.zoom;
  const sel = (r: Ref) => o.selected?.has(refKey(r)) ?? false;
  const bad = (r: Ref) => o.flagged?.has(refKey(r)) ?? false;
  const style = (r: Ref, color: string, width: number) => {
    c.strokeStyle = sel(r) ? SEL : bad(r) ? C.flag : color;
    c.fillStyle = c.strokeStyle;
    c.lineWidth = (sel(r) ? width + 1.5 : width) * px;
  };
  c.save();
  c.lineCap = "round";
  if (o.showGeometry) {
    c.setLineDash([6 * px, 4 * px]);
    level.muds.forEach((m, i) => {
      style({ kind: "muds", i }, m.underwater ? C.water : C.mud, 1.5);
      ring(c, m, m.r);
    });
    c.setLineDash([]);
    level.sliders.forEach((s, i) => {
      const r = { kind: "sliders" as const, i };
      style(r, s.upper ? C.upper : C.stream, 2);
      seg(c, s);
      arrowHead(c, s, 7 * px + 4);
      if (sel(r)) {
        c.globalAlpha = 0.35;
        c.lineWidth = STREAM_WIDTH;
        seg(c, s);
        c.globalAlpha = 1;
      }
    });
    level.foods.forEach((f, i) => {
      style({ kind: "foods", i }, C.hay, 1.5);
      ring(c, f, f.r);
    });
    level.circularObstacles.forEach((r, i) => {
      style({ kind: "circularObstacles", i }, r.upper ? C.upper : C.wall, 1.5);
      ring(c, r, r.r);
    });
    level.linearObstacles.forEach((s, i) => {
      style({ kind: "linearObstacles", i }, s.upper ? C.upper : C.wall, 2);
      seg(c, s);
    });
    c.setLineDash([5 * px, 3 * px]);
    level.gates.forEach((g, i) => {
      style({ kind: "gates", i }, C.gate, 3);
      seg(c, g);
    });
    c.setLineDash([10 * px, 6 * px]);
    level.objectives.forEach((p, i) => {
      style({ kind: "objectives", i }, C.pen, 2.5);
      ring(c, p, p.r);
      c.globalAlpha = 0.08;
      c.fill();
      c.globalAlpha = 1;
    });
    c.setLineDash([]);
    // what the decorations do in the game, in white
    const x = expandDecorations(level, catalog);
    if (x !== level) {
      c.strokeStyle = "rgba(255,255,255,0.75)";
      c.lineWidth = 1.5 * px;
      c.setLineDash([4 * px, 3 * px]);
      for (const o of x.circularObstacles.slice(level.circularObstacles.length)) ring(c, o, o.r);
      for (const o of x.foods.slice(level.foods.length)) ring(c, o, o.r);
      for (const o of x.muds.slice(level.muds.length)) ring(c, o, o.r);
      for (const s of x.linearObstacles.slice(level.linearObstacles.length)) seg(c, s);
      c.strokeStyle = C.gate;
      for (const g of x.gates.slice(level.gates.length)) seg(c, g);
      c.setLineDash([]);
    }
  } else {
    // only the selection
    const lists = [["muds", level.muds], ["foods", level.foods], ["circularObstacles", level.circularObstacles], ["objectives", level.objectives]] as const;
    for (const [kind, items] of lists) items.forEach((m, i) => sel({ kind, i }) && (style({ kind, i }, SEL, 2), ring(c, m, m.r)));
    for (const kind of ["sliders", "linearObstacles", "gates"] as const) level[kind].forEach((s, i) => sel({ kind, i }) && (style({ kind, i }, SEL, 2), seg(c, s)));
  }

  // bones: always visible, they are not in the scenery
  const bone = images.get("bonus1.png");
  level.bonuses.forEach((b, i) => {
    b.points.forEach((p, k) => {
      const r = { kind: "bonuses" as const, i, p: k };
      if (bone) {
        c.globalAlpha = 0.85;
        c.drawImage(bone, p.x - 12, p.y - 12, 24, 24);
        c.globalAlpha = 1;
      }
      style(r, b.upper ? C.upper : "rgba(255,255,255,0.9)", 1.5);
      ring(c, p, 13);
      c.font = `bold ${11 * px}px system-ui, sans-serif`;
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillStyle = "#fff";
      c.fillText(String.fromCharCode(65 + (i % 26)) + (k + 1), p.x, p.y - 13 - 7 * px);
    });
  });

  // animals and decorations: a ring when selected or flagged
  for (const kind of ["sheep", "dogs"] as const) {
    level[kind].forEach((a, i) => {
      const r = { kind, i };
      if (!sel(r) && !bad(r)) return;
      style(r, C.flag, 2);
      ring(c, a, animalRadius(level, catalog, kind, i) + 3 * px + 1);
    });
  }
  (level.decorations ?? []).forEach((d, i) => {
    const r = { kind: "decorations" as const, i };
    if (!sel(r)) return;
    const t = catalog.decorations?.[d.type];
    if (!t) return;
    c.save();
    c.translate(d.x, d.y);
    c.rotate((d.angle * Math.PI) / 180);
    c.scale(d.scale, d.scale);
    c.strokeStyle = SEL;
    c.lineWidth = (2 * px) / d.scale;
    c.setLineDash([(6 * px) / d.scale, (4 * px) / d.scale]);
    c.strokeRect(-t.size.x / 2, -t.size.y / 2, t.size.x, t.size.y);
    c.restore();
  });
  level.statics.forEach((s, i) => {
    const r = { kind: "statics" as const, i };
    if (!sel(r)) return;
    style(r, SEL, 2);
    c.strokeRect(s.x - 40, s.y - 40, 80, 80);
  });
  c.restore();
}

/** small squares on the points that can be dragged */
export function drawHandles(c: CanvasRenderingContext2D, level: Level, selection: Ref[], zoom: number): void {
  const h = 4.5 / zoom;
  c.save();
  c.fillStyle = "#fff";
  c.strokeStyle = "#0e7490";
  c.lineWidth = 1.5 / zoom;
  const box = (p: Point) => {
    c.fillRect(p.x - h, p.y - h, 2 * h, 2 * h);
    c.strokeRect(p.x - h, p.y - h, 2 * h, 2 * h);
  };
  for (const r of selection) {
    if (r.kind === "linearObstacles" || r.kind === "sliders" || r.kind === "gates") {
      const s = level[r.kind][r.i];
      if (!s) continue;
      box({ x: s.x1, y: s.y1 });
      box({ x: s.x2, y: s.y2 });
    } else if (r.kind === "circularObstacles" || r.kind === "foods" || r.kind === "muds" || r.kind === "objectives") {
      const o = level[r.kind][r.i];
      if (!o) continue;
      c.beginPath();
      c.arc(o.x + o.r, o.y, h * 1.2, 0, 2 * Math.PI);
      c.fill();
      c.stroke();
    }
  }
  c.restore();
}

/** a small picture of a level, for the list */
export async function drawPreview(canvas: HTMLCanvasElement, level: Level, catalog: Catalog): Promise<void> {
  const images = new Images();
  await images.load(editorImages(level, catalog));
  const c = canvas.getContext("2d");
  if (!c) return;
  const k = Math.min(canvas.width / level.size.x, canvas.height / level.size.y);
  c.clearRect(0, 0, canvas.width, canvas.height);
  c.save();
  c.translate((canvas.width - level.size.x * k) / 2, (canvas.height - level.size.y * k) / 2);
  c.scale(k, k);
  drawScene(c, level, catalog, images, true);
  c.lineWidth = 3 / k;
  c.strokeStyle = C.pen;
  for (const p of level.objectives) ring(c, p, p.r);
  c.restore();
}

// ---------------------------------------------------------------- picking decorations by their drawing

const alpha = new Map<string, ImageData | null>();

/** true where the picture of a decoration is not transparent */
export function decorationAt(d: Decoration, catalog: Catalog, images: Images, p: Point): boolean {
  const t = catalog.decorations?.[d.type];
  if (!t) return false;
  // into the frame of the picture
  const a = (-d.angle * Math.PI) / 180;
  const dx = (p.x - d.x) / d.scale;
  const dy = (p.y - d.y) / d.scale;
  const lx = dx * Math.cos(a) - dy * Math.sin(a) + t.size.x / 2;
  const ly = dx * Math.sin(a) + dy * Math.cos(a) + t.size.y / 2;
  if (lx < 0 || ly < 0 || lx >= t.size.x || ly >= t.size.y) return false;
  if (!alpha.has(t.image)) {
    const img = images.get(t.image);
    if (!img) return true;
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const c = canvas.getContext("2d", { willReadFrequently: true });
    if (!c) return true;
    c.drawImage(img, 0, 0);
    alpha.set(t.image, c.getImageData(0, 0, canvas.width, canvas.height));
  }
  const data = alpha.get(t.image);
  if (!data) return true;
  const ix = Math.floor((lx / t.size.x) * data.width);
  const iy = Math.floor((ly / t.size.y) * data.height);
  return data.data[(iy * data.width + ix) * 4 + 3] > 100; // shadows do not count
}
