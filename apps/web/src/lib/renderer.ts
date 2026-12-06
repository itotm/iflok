// Draws a classic level on a 2D canvas, in the same order as GlView.drawView:
// background, decorations, bonuses, lower animals, top image, upper animals,
// pens, then the arrows towards what is off screen, the timer, the map and
// the sheep counter.
// Coordinates are the 320×480 points of the iPhone; the canvas is scaled.

import { DISPLAY, isIntersectionSS, type Actor, type Point, type World } from "@iflok/engine";
import type { Scenery } from "./scenery.ts";

/** an image of the 2010 game, by its original name (sheep_body.png → the Retina WebP) */
export const imageUrl = (name: string): string =>
  name.includes("/") ? `./${name.replace(/\.png$/, "")}.webp` : `./classic/img/${name.replace(/\.png$/, "")}.webp`; // decor/… : the decorations of the editor

/** the images of the game: only the Retina (@2x) versions are published, 2 pixels per point */
export class Images {
  readonly scale = 2;
  private map = new Map<string, HTMLImageElement>();

  async load(names: Iterable<string>): Promise<void> {
    const jobs: Promise<void>[] = [];
    for (const name of new Set(names)) {
      if (!name || this.map.has(name)) continue;
      const img = new Image();
      img.decoding = "async";
      img.src = imageUrl(name);
      this.map.set(name, img);
      jobs.push(img.decode().catch(() => undefined));
    }
    await Promise.all(jobs);
  }

  get(name: string): HTMLImageElement | null {
    const img = this.map.get(name);
    return img && img.complete && img.naturalWidth > 0 ? img : null;
  }
}

/** every image a level needs */
export function levelImages(w: World): string[] {
  const names = [w.level.images.background, w.level.images.top, ...Object.values(w.level.style.images)];
  for (const a of [...w.sheep, ...w.dogs]) names.push(...Object.values(a.images));
  for (const s of w.level.statics) names.push(...w.catalog.animations[s.animation].frames);
  for (const b of w.bonuses) names.push(...w.catalog.animations[b.animation].frames);
  for (const d of w.level.decorations ?? []) names.push(w.catalog.decorations?.[d.type]?.image ?? "");
  return names.filter(Boolean);
}

type Part = "shadow" | "body" | "head";

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private images: Images;
  private frame = 0;
  /** rotation of the dashed pen ring, one degree per frame as in the original */
  private ringRotation = 0;

  /** the scenery of a level of format 2, drawn once (scenery.ts): it takes the place of the level images */
  private scenery: Scenery | null;

  constructor(ctx: CanvasRenderingContext2D, images: Images, scenery: Scenery | null = null) {
    this.ctx = ctx;
    this.images = images;
    this.scenery = scenery;
  }

  /** advances the animations by one simulation step */
  tick(): void {
    this.frame++;
    this.ringRotation = (this.ringRotation + 1) % 360;
  }

  draw(w: World): void {
    const c = this.ctx;
    // the camera snapped to the pixels of the canvas: the level images are then
    // copied pixel for pixel (at 2 pixels per point, their resolution), which is
    // sharper and much cheaper than resampling them at every frame
    const k = c.getTransform().a || 1;
    const offset = { x: Math.round(w.offset.x * k) / k, y: Math.round(w.offset.y * k) / k };
    c.save();
    c.fillStyle = "rgb(46,110,54)";
    c.fillRect(-2, -2, DISPLAY.width + 4, DISPLAY.height + 4); // the canvas overscans the screen (Game.svelte)

    this.drawLevelImage(offset, w.level.images.background, this.scenery?.below);
    c.save();
    c.translate(offset.x, offset.y);
    this.drawStatics(w, 0);
    this.drawBonuses(w);
    this.drawActors(w, false);
    this.drawStatics(w, 1);
    c.restore();
    this.drawLevelImage(offset, w.level.images.top, this.scenery?.above);
    c.save();
    c.translate(offset.x, offset.y);
    this.drawActors(w, true);
    this.drawStatics(w, 2);
    for (const o of w.objectives) this.drawPen(o.position, o.r);
    c.restore();

    const sheepArrow = this.images.get(w.level.style.images.sheepArrow);
    const penArrow = this.images.get(w.level.style.images.objectiveArrow);
    for (const s of w.sheep) if (!s.movingObstacle && this.offScreen(w, s.position, s.r)) this.drawArrow(w, s.position, sheepArrow);
    for (const o of w.objectives) if (this.offScreen(w, o.position, o.r)) this.drawArrow(w, o.position, penArrow);

    this.drawTimer(w);
    this.drawMap(w);
    this.drawCounter(w);
    c.restore();
  }

  /** a level image (power-of-two texture, the level in its top-left corner) seen through the camera */
  private drawLevelImage(offset: Point, name: string, drawn?: HTMLCanvasElement): void {
    const img = this.scenery ? drawn : this.images.get(name);
    if (!img) return;
    const k = this.scenery ? this.scenery.scale : this.images.scale;
    this.ctx.drawImage(img, -offset.x * k, -offset.y * k, DISPLAY.width * k, DISPLAY.height * k, 0, 0, DISPLAY.width, DISPLAY.height);
  }

  private drawStatics(w: World, z: number): void {
    for (const s of w.level.statics) {
      if (s.z !== z) continue;
      const a = w.catalog.animations[s.animation];
      this.drawFrame(a.frames, s, a.size);
    }
  }

  private drawBonuses(w: World): void {
    for (const b of w.bonuses) {
      if (!b.active) continue;
      const a = w.catalog.animations[b.animation];
      this.drawFrame(a.frames, b.position, a.size);
    }
  }

  /** as StaticObject.getNextFrameId: each frame of an animation stays for 3 cycles */
  private drawFrame(frames: string[], p: Point, size: Point): void {
    const img = this.images.get(frames[Math.floor(this.frame / 3) % frames.length]);
    if (img) this.ctx.drawImage(img, p.x - size.x / 2, p.y - size.y / 2, size.x, size.y);
  }

  private drawActors(w: World, upper: boolean): void {
    const actors: Actor[] = [...w.sheep, ...w.dogs];
    for (const a of actors) if (!a.underwater) this.drawActor(w, a, "shadow", upper);
    for (const a of actors) this.drawActor(w, a, "body", upper);
    for (const a of actors) this.drawActor(w, a, "head", upper);
  }

  private drawActor(w: World, a: Actor, part: Part, upper: boolean): void {
    if (a.upper !== upper) return;
    const name = part === "shadow" ? a.images.shadow : part === "head" ? a.images.head : a.underwater ? a.images.bodyUnderwater : a.images.body;
    const img = this.images.get(name);
    if (!img) return;
    const half = a.big ? 32 : 16;
    const c = this.ctx;
    c.save();
    c.translate(a.position.x + (part === "shadow" ? w.level.shadowOffset.x : 0), a.position.y + (part === "shadow" ? w.level.shadowOffset.y : 0));
    c.rotate(a.orientation);
    c.drawImage(img, -half, -half, half * 2, half * 2);
    c.restore();
  }

  /** dashed red ring: 18 segments of 10°, turning slowly (one dashed stroke instead of 18) */
  private drawPen(p: Point, r: number): void {
    const c = this.ctx;
    const dash = (r * Math.PI) / 18;
    c.save();
    c.translate(p.x, p.y);
    c.rotate((this.ringRotation * Math.PI) / 180);
    c.strokeStyle = "rgba(255,0,0,0.3)";
    c.lineWidth = 6;
    c.setLineDash([dash, dash]);
    c.beginPath();
    c.arc(0, 0, r, 0, 2 * Math.PI);
    c.stroke();
    c.restore();
  }

  private offScreen(w: World, p: Point, r: number): boolean {
    return p.x + r < -w.offset.x || p.x - r > -w.offset.x + DISPLAY.width || p.y + r < -w.offset.y || p.y - r > -w.offset.y + DISPLAY.height;
  }

  /** arrow on the screen edge, pointing to something off screen */
  private drawArrow(w: World, target: Point, img: HTMLImageElement | null): void {
    if (!img) return;
    const W = DISPLAY.width;
    const H = DISPLAY.height;
    const c0 = { x: W / 2, y: H / 2 };
    const p = { x: target.x + w.offset.x, y: target.y + w.offset.y };
    const nw = { x: 15, y: 15 };
    const ne = { x: W - 15, y: 15 };
    const se = { x: W - 15, y: H - 15 };
    const sw = { x: 15, y: H - 15 };
    const hit = { x: 0, y: 0 };
    if (isIntersectionSS(c0, p, nw, ne, hit) || isIntersectionSS(c0, p, ne, se, hit)
      || isIntersectionSS(c0, p, se, sw, hit) || isIntersectionSS(c0, p, sw, nw, hit)) {
      const c = this.ctx;
      c.save();
      c.translate(hit.x, hit.y);
      c.rotate(Math.atan2(p.y - c0.y, p.x - c0.x));
      c.drawImage(img, -16, -16, 32, 32);
      c.restore();
    }
  }

  private drawTimer(w: World): void {
    const t = w.level.style.timer;
    const c = this.ctx;
    const x = t.x;
    const y = DISPLAY.height - t.y;
    const left = w.timeLeft;
    const fraction = Math.max(0, left / w.timeLimit);
    c.save();
    // DrawArc: a band from r - w to r + w, from the top going anticlockwise
    c.strokeStyle = left < 10 ? "rgba(255,0,0,0.7)" : "rgba(0,0,255,0.7)";
    c.lineWidth = t.totalWidth * 2;
    c.beginPath();
    c.arc(x, y, t.totalR, -Math.PI / 2, -Math.PI / 2 - fraction * 2 * Math.PI, true);
    c.stroke();
    const img = this.images.get(w.level.style.images.timer);
    if (img) c.drawImage(img, x - 32, y - 32, 64, 64);
    c.restore();
  }

  /**
   * sheep in the pen, over the timer: the labelObjective of MainWindow.xib, a
   * 26×23 label at (18, 438), Helvetica Bold 17 shrunk to fit (minimum 10),
   * left aligned, white at 75% with a half-black shadow offset by (1, 1)
   */
  private drawCounter(w: World): void {
    const c = this.ctx;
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
    c.fillText(text, 18 + 1, 438 + 23 / 2 + 1, 26);
    c.fillStyle = "rgba(255,255,255,0.75)";
    c.fillText(text, 18, 438 + 23 / 2, 26);
    c.restore();
  }

  /** small map of the level, when it is larger than the screen */
  private drawMap(w: World): void {
    const W = DISPLAY.width;
    const H = DISPLAY.height;
    if (w.size.x <= W && w.size.y <= H) return;
    const c = this.ctx;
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
