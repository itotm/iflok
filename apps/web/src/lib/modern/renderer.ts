// Draws a modern level being played (ModernWorld) on the 320×480 screen of
// the 2010 game, with its camera.
//
// Performance: the scenery does not move, so its two layers (under and over
// the animals) are drawn once into two offscreen canvases as large as the
// level, at the pixels per point of the game canvas (at most 2, see
// play.ts), and every frame only copies the window under the camera, pixel
// for pixel. What moves is drawn on top: the animals (three images each),
// the sails of the mills, the bone, and the 2010 indicators (timer, sheep
// counter, arrows towards what is off screen, map of a large level).

import { DISPLAY, isIntersectionSS, modern, type Actor, type Point } from "@iflok/engine";
import type { Images } from "../renderer.ts";
import { ABOVE, BELOW, animated, drawMeadow, drawScenery } from "./draw.ts";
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

  constructor(ctx: CanvasRenderingContext2D, images: Images, world: modern.ModernWorld) {
    this.c = ctx;
    this.images = images;
    this.world = world;
    this.below = document.createElement("canvas");
    this.above = document.createElement("canvas");
    this.sails = animated(world.scene);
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
    c.fillStyle = "#1f4d26";
    c.fillRect(-2, -2, DISPLAY.width + 4, DISPLAY.height + 4);
    this.copy(this.below, off);
    c.save();
    c.translate(off.x, off.y);
    this.drawBonuses();
    const items = this.actors();
    drawSprites(c, items.filter((s) => !s.upper));
    drawSprites(c, items.filter((s) => s.upper));
    c.restore();
    this.copy(this.above, off);
    if (this.sails) {
      c.save();
      c.translate(off.x, off.y);
      drawScenery(c, w.scene, ABOVE, { onlySails: true, t: this.t });
      c.restore();
    }

    const sheepArrow = this.images.get(w.level.style.images.sheepArrow);
    const penArrow = this.images.get(w.level.style.images.objectiveArrow);
    for (const s of w.sheep) if (!s.movingObstacle && this.offScreen(s.position, s.r)) this.drawArrow(s.position, sheepArrow);
    for (const o of w.objectives) if (this.offScreen(o.position, o.r)) this.drawArrow(o.position, penArrow);
    this.drawTimer();
    this.drawMap();
    this.drawCounter();
    c.restore();
  }

  /** the window of a cached layer under the camera */
  private copy(layer: HTMLCanvasElement, off: Point): void {
    const k = this.k;
    this.c.drawImage(layer, -off.x * k, -off.y * k, DISPLAY.width * k, DISPLAY.height * k, 0, 0, DISPLAY.width, DISPLAY.height);
  }

  private actors(): (SpriteItem & { upper: boolean })[] {
    const w = this.world;
    const item = (a: Actor, sprite: SpriteItem["sprite"]) => ({ x: a.position.x, y: a.position.y, a: a.orientation, sprite, underwater: a.underwater, upper: a.upper });
    return [
      ...w.sheep.map((s, i) => item(s, spriteOf(w.kinds[i], w.modern.animals[i]?.v))),
      ...w.dogs.map((d) => item(d, spriteOf("dog"))),
    ];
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
    const o = this.world.offset;
    return p.x + r < -o.x || p.x - r > -o.x + DISPLAY.width || p.y + r < -o.y || p.y - r > -o.y + DISPLAY.height;
  }

  private drawArrow(target: Point, img: HTMLImageElement | null): void {
    if (!img) return;
    const W = DISPLAY.width;
    const H = DISPLAY.height;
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

  private drawTimer(): void {
    const w = this.world;
    const t = w.level.style.timer;
    const c = this.c;
    const x = t.x;
    const y = DISPLAY.height - t.y;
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
    c.textAlign = "left";
    c.textBaseline = "middle";
    c.fillStyle = "rgba(0,0,0,0.5)";
    c.fillText(text, 19, 450.5, 26);
    c.fillStyle = "rgba(255,255,255,0.75)";
    c.fillText(text, 18, 449.5, 26);
    c.restore();
  }

  private drawMap(): void {
    const w = this.world;
    const W = DISPLAY.width;
    const H = DISPLAY.height;
    if (w.size.x <= W && w.size.y <= H) return;
    const c = this.c;
    const x = W - w.size.x / 10 - 5;
    const y = 5;
    c.save();
    c.fillStyle = "rgba(0,0,0,0.3)";
    c.fillRect(x, y, w.size.x / 10, w.size.y / 10);
    c.strokeStyle = "rgba(255,0,0,0.7)";
    c.lineWidth = 1;
    c.strokeRect(x - w.offset.x / 10, y - w.offset.y / 10, W / 10, H / 10);
    const dot = (p: Point, color: string, size: number) => {
      c.fillStyle = color;
      c.fillRect(x + p.x / 10 - size / 2, y + p.y / 10 - size / 2, size, size);
    };
    for (const s of w.sheep) if (!s.movingObstacle) dot(s.position, "rgba(255,255,255,0.6)", 1.5);
    for (const d of w.dogs) dot(d.position, "rgba(77,26,26,0.6)", 3);
    for (const b of w.bonuses) if (b.active) dot(b.position, "rgba(255,255,0,0.6)", 3);
    c.strokeStyle = "rgba(255,0,0,0.6)";
    for (const o of w.objectives) {
      c.beginPath();
      c.arc(x + o.position.x / 10, y + o.position.y / 10, o.r / 10, 0, 2 * Math.PI);
      c.stroke();
    }
    c.restore();
  }
}
