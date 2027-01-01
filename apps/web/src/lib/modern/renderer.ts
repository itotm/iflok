// Draws a modern level being played (ModernWorld) on the whole screen: the
// size of what is seen, in points, is world.view (D83). A level smaller than
// the screen stays in the middle, on a darker meadow.
//
// Performance: the scenery does not move, so its two layers (under and over
// the animals) are drawn once into two offscreen canvases as large as the
// level, at the pixels per point of the game canvas (at most 2, see
// play.ts), and every frame only copies the window under the camera, pixel
// for pixel. What moves is drawn on top: the animals (three images each),
// the sails of the mills, the bone, and the 2010 indicators (timer, sheep
// counter, arrows towards what is off screen, map of a large level).

import { isIntersectionSS, modern, type Actor, type Point } from "@iflok/engine";
import type { Images } from "../renderer.ts";
import { ABOVE, BELOW, animated, drawBridgeOver, drawMeadow, drawScenery } from "./draw.ts";
import { drawSprites, spriteOf, type SpriteItem } from "./sprites.ts";

/** at most this many pixels in one cached layer (a 2048×2048 level at 2 px/pt would be 16.7 million) */
const MAX_LAYER_PIXELS = 8_000_000;
const MAX_LAYER_SIDE = 4096;

export class ModernRenderer {
  private c: CanvasRenderingContext2D;
  private images: Images;
  private world: modern.ModernWorld;
  private below: HTMLCanvasElement;
  private above: HTMLCanvasElement;
  /** pixels per point of the cached layers */
  private k = 1;
  private frame = 0;
  private t = 0;
  private sails: boolean;
  private bridges: modern.BridgeModel[];
  /** left and top room for the notch of a phone, in points */
  inset: Point = { x: 0, y: 0 };

  constructor(ctx: CanvasRenderingContext2D, images: Images, world: modern.ModernWorld) {
    this.c = ctx;
    this.images = images;
    this.world = world;
    this.below = document.createElement("canvas");
    this.above = document.createElement("canvas");
    this.sails = animated(world.scene);
    this.bridges = world.scene.models.flatMap((m) => (m.kind === "bridge" ? [m.model] : []));
    this.cache();
  }

  /** draws the two layers of the scenery into their canvases, at the resolution of the game canvas */
  cache(): void {
    const w = this.world.size.x;
    const h = this.world.size.y;
    const want = this.c.getTransform().a || 1;
    const k = Math.max(0.5, Math.min(want, MAX_LAYER_SIDE / w, MAX_LAYER_SIDE / h, Math.sqrt(MAX_LAYER_PIXELS / (w * h))));
    if (k === this.k && this.below.width === Math.ceil(w * k)) return;
    this.k = k;
    for (const [cv, layers] of [[this.below, BELOW], [this.above, ABOVE]] as const) {
      cv.width = Math.ceil(w * k);
      cv.height = Math.ceil(h * k);
      const c = cv.getContext("2d")!;
      c.setTransform(k, 0, 0, k, 0, 0);
      if (cv === this.below) drawMeadow(c, w, h);
      drawScenery(c, this.world.scene, layers, { noSails: true });
    }
  }

  /** advances the animations by one simulation step */
  tick(): void {
    this.frame++;
    this.t += 1 / 30;
  }

  draw(): void {
    const w = this.world;
    const c = this.c;
    this.cache();
    // the camera snapped to the pixels of the canvas: the cached layers are copied pixel for pixel
    const px = c.getTransform().a || 1;
    const off = { x: Math.round(w.offset.x * px) / px, y: Math.round(w.offset.y * px) / px };
    c.save();
    this.drawAround(off);
    // nothing of the level is drawn past its edge (a crown, a shadow) where the view is larger
    c.beginPath();
    c.rect(off.x, off.y, w.size.x, w.size.y);
    c.clip();
    this.copy(this.below, off);
    c.save();
    c.translate(off.x, off.y);
    this.drawRemains();
    this.drawBonuses();
    const items = this.actors();
    const over = this.bridges.filter((b) => items.some((s) => !s.upper && passesUnder(b, s)));
    if (over.length) {
      const under = (s: SpriteItem & { upper: boolean }) => !s.upper && over.some((b) => passesUnder(b, s));
      drawSprites(c, items.filter(under));
      for (const b of over) drawBridgeOver(c, b);
      drawSprites(c, items.filter((s) => !s.upper && !under(s)));
    } else drawSprites(c, items.filter((s) => !s.upper));
    drawSprites(c, items.filter((s) => s.upper));
    c.restore();
    this.copy(this.above, off);
    if (this.sails) {
      c.save();
      c.translate(off.x, off.y);
      drawScenery(c, w.scene, ABOVE, { onlySails: true, t: this.t });
      c.restore();
    }
    c.restore();

    c.save();
    const sheepArrow = this.images.get(w.level.style.images.sheepArrow);
    const penArrow = this.images.get(w.level.style.images.objectiveArrow);
    for (const s of w.sheep) if (!s.movingObstacle && this.offScreen(s.position, s.r)) this.drawArrow(s.position, sheepArrow);
    for (const o of w.objectives) if (this.offScreen(o.position, o.r)) this.drawArrow(o.position, penArrow);
    this.drawTimer();
    this.drawMap();
    this.drawCounter();
    c.restore();
  }

  /** the meadow goes on, darker, round a level smaller than the view */
  private drawAround(off: Point): void {
    const { view, size } = this.world;
    const c = this.c;
    if (off.x <= 0 && off.y <= 0 && off.x + size.x >= view.x && off.y + size.y >= view.y) return;
    drawMeadow(c, view.x, view.y);
    c.fillStyle = "rgba(6,28,12,0.45)";
    c.fillRect(0, 0, view.x, view.y);
    c.strokeStyle = "rgba(6,28,12,0.6)";
    c.lineWidth = 3;
    c.strokeRect(off.x - 1.5, off.y - 1.5, size.x + 3, size.y + 3);
  }

  /** the part of a cached layer the camera sees */
  private copy(layer: HTMLCanvasElement, off: Point): void {
    const { view, size } = this.world;
    const k = this.k;
    const x = Math.max(0, -off.x);
    const y = Math.max(0, -off.y);
    const w = Math.min(size.x - x, view.x);
    const h = Math.min(size.y - y, view.y);
    this.c.drawImage(layer, x * k, y * k, w * k, h * k, x + off.x, y + off.y, w, h);
  }

  private actors(): (SpriteItem & { upper: boolean })[] {
    const w = this.world;
    const item = (a: Actor, sprite: SpriteItem["sprite"]) => ({ x: a.position.x, y: a.position.y, a: a.orientation, sprite, underwater: a.underwater, upper: a.upper });
    return [
      ...w.sheep.map((s, i) => item(s, spriteOf(w.kinds[i], w.starts[i]?.v))),
      ...w.dogs.map((d) => item(d, spriteOf("dog"))),
    ];
  }

  /** tufts of wool on the grass where the wolf has eaten */
  private drawRemains(): void {
    const c = this.c;
    for (const p of this.world.remains) {
      for (let i = 0; i < 9; i++) {
        const a = i * 2.4 + p.x;
        const d = 3 + i * 1.3;
        c.fillStyle = i % 3 ? "rgba(250,248,240,0.85)" : "rgba(214,208,192,0.85)";
        c.beginPath();
        c.ellipse(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, 3.1 - i * 0.15, 2.1, a, 0, 2 * Math.PI);
        c.fill();
      }
    }
  }

  /** the bone of 2010, with its animation (each frame for 3 steps) */
  private drawBonuses(): void {
    const w = this.world;
    for (const b of w.bonuses) {
      if (!b.active) continue;
      const a = w.catalog.animations[b.animation];
      const img = this.images.get(a.frames[Math.floor(this.frame / 3) % a.frames.length]);
      if (img) this.c.drawImage(img, b.position.x - a.size.x / 2, b.position.y - a.size.y / 2, a.size.x, a.size.y);
    }
  }

  // the indicators of the 2010 game, as renderer.ts draws them

  private offScreen(p: Point, r: number): boolean {
    const { offset: o, view } = this.world;
    return p.x + r < -o.x || p.x - r > -o.x + view.x || p.y + r < -o.y || p.y - r > -o.y + view.y;
  }

  private drawArrow(target: Point, img: HTMLImageElement | null): void {
    if (!img) return;
    const { x: W, y: H } = this.world.view;
    const c0 = { x: W / 2, y: H / 2 };
    const p = { x: target.x + this.world.offset.x, y: target.y + this.world.offset.y };
    const corners = [{ x: 15, y: 15 }, { x: W - 15, y: 15 }, { x: W - 15, y: H - 15 }, { x: 15, y: H - 15 }];
    const hit = { x: 0, y: 0 };
    for (let i = 0; i < 4; i++) {
      if (isIntersectionSS(c0, p, corners[i], corners[(i + 1) % 4], hit)) {
        const c = this.c;
        c.save();
        c.translate(hit.x, hit.y);
        c.rotate(Math.atan2(p.y - c0.y, p.x - c0.x));
        c.drawImage(img, -16, -16, 32, 32);
        c.restore();
        return;
      }
    }
  }

  /** the timer is in the top left corner: the thumbs are at the bottom of a phone held sideways */
  private timerAt(): Point {
    const t = this.world.level.style.timer;
    return { x: t.x + this.inset.x, y: t.y + this.inset.y };
  }

  private drawTimer(): void {
    const w = this.world;
    const t = w.level.style.timer;
    const c = this.c;
    const { x, y } = this.timerAt();
    const left = w.timeLeft;
    const fraction = Math.max(0, left / w.timeLimit);
    c.save();
    c.strokeStyle = left < 10 ? "rgba(255,0,0,0.7)" : "rgba(0,0,255,0.7)";
    c.lineWidth = t.totalWidth * 2;
    c.beginPath();
    c.arc(x, y, t.totalR, -Math.PI / 2, -Math.PI / 2 - fraction * 2 * Math.PI, true);
    c.stroke();
    const img = this.images.get(w.level.style.images.timer);
    if (img) c.drawImage(img, x - 32, y - 32, 64, 64);
    c.restore();
  }

  private drawCounter(): void {
    const w = this.world;
    const c = this.c;
    const text = `${w.sheepInObjective}/${w.objectiveNumber}`;
    const family = "Helvetica, Arial, 'Liberation Sans', sans-serif";
    let size = 17;
    c.save();
    c.font = `bold ${size}px ${family}`;
    const width = c.measureText(text).width;
    if (width > 26) {
      size = Math.max(10, (17 * 26) / width);
      c.font = `bold ${size}px ${family}`;
    }
    const t = this.timerAt();
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillStyle = "rgba(0,0,0,0.5)";
    c.fillText(text, t.x + 1, t.y + 1, 26);
    c.fillStyle = "rgba(255,255,255,0.75)";
    c.fillText(text, t.x, t.y, 26);
    c.restore();
  }

  private drawMap(): void {
    const w = this.world;
    const { x: W, y: H } = this.world.view;
    if (w.size.x <= W && w.size.y <= H) return;
    const c = this.c;
    // a tenth, as in 2010, but no more than a third of the screen for the very large levels
    const k = Math.min(0.1, (H * 0.34) / w.size.y, (W * 0.34) / w.size.x);
    const x = W - w.size.x * k - 8 - this.inset.x;
    const y = 8 + this.inset.y;
    c.save();
    c.fillStyle = "rgba(0,0,0,0.3)";
    c.fillRect(x, y, w.size.x * k, w.size.y * k);
    c.strokeStyle = "rgba(255,0,0,0.7)";
    c.lineWidth = 1;
    const vx = Math.max(0, -w.offset.x);
    const vy = Math.max(0, -w.offset.y);
    c.strokeRect(x + vx * k, y + vy * k, Math.min(W, w.size.x) * k, Math.min(H, w.size.y) * k);
    const dot = (p: Point, color: string, size: number) => {
      c.fillStyle = color;
      c.fillRect(x + p.x * k - size / 2, y + p.y * k - size / 2, size, size);
    };
    for (const s of w.sheep) if (!s.movingObstacle) dot(s.position, "rgba(255,255,255,0.6)", 1.5);
    w.sheep.forEach((s, i) => w.kinds[i] === "wolf" && dot(s.position, "rgba(255,40,20,0.9)", 3));
    for (const d of w.dogs) dot(d.position, "rgba(77,26,26,0.6)", 3);
    for (const b of w.bonuses) if (b.active) dot(b.position, "rgba(255,255,0,0.6)", 3);
    c.strokeStyle = "rgba(255,0,0,0.6)";
    for (const o of w.objectives) {
      c.beginPath();
      c.arc(x + o.position.x * k, y + o.position.y * k, o.r * k, 0, 2 * Math.PI);
      c.stroke();
    }
    c.restore();
  }
}

/**
 * is an animal on the ground passing under this bridge? Seen along the
 * bridge it is between the two ends; one that is about to step on from an
 * end is not (it must stay over the first planks)
 */
function passesUnder(b: modern.BridgeModel, p: Point): boolean {
  const [a, e, , d] = b.outline;
  const lx = e.x - a.x;
  const ly = e.y - a.y;
  const wx = d.x - a.x;
  const wy = d.y - a.y;
  const l2 = lx * lx + ly * ly;
  const w2 = wx * wx + wy * wy;
  if (!l2 || !w2) return false;
  const u = ((p.x - a.x) * lx + (p.y - a.y) * ly) / l2;
  const v = ((p.x - a.x) * wx + (p.y - a.y) * wy) / Math.sqrt(w2);
  return u > 0 && u < 1 && v > -32 && v < Math.sqrt(w2) + 32;
}
