// The animals of the modern levels are pictures, not code (D35): the 2010
// artwork in three parts (shadow, body, head), re-exported at a higher
// resolution, and the new animals drawn in the same style. They are published
// as WebP at 4 pixels per point (a 32-point frame is 128 pixels, a 64-point
// frame 256): sharp on a tablet at 2 pixels per point zoomed in a little, and
// small enough for the offline cache (about 210 KB for all of them).
//
// They are composed as the 2010 renderer does (renderer.ts, drawActor): all
// the shadows, then all the bodies, then all the heads, each frame centred on
// the animal and turned to its heading.

import { modern } from "@iflok/engine";

type AnimalKind = modern.AnimalKind;

/** the picture of an animal: file prefix, side of its frame in points, drawing scale */
export interface Sprite {
  file: string;
  frame: number;
  /** the lamb is drawn at 0.8 of the sheep frame (D45) */
  scale: number;
}

const BIG = new Set<AnimalKind>(["cow", "bull", "pig", "pig-spotted", "donkey"]);

/** the sprite of an animal; v is the coat of a cow (0, 1, 2: the three cows of 2010) */
export function spriteOf(kind: AnimalKind | "dog", v = 0): Sprite {
  const file = kind === "cow" && v ? `cow${v + 1}` : kind;
  return { file, frame: kind !== "dog" && BIG.has(kind) ? 64 : 32, scale: kind === "lamb" ? 0.8 : 1 };
}

const PARTS = ["shadow", "body", "head"] as const;
export type Part = (typeof PARTS)[number];

const url = (file: string, part: Part): string => `./modern/animals/${file}_${part}.webp`;

/** every file prefix, for loading them all at once */
export function allSprites(): string[] {
  return ["dog", "cow2", "cow3", ...modern.ANIMAL_KINDS];
}

/** the pictures, loaded once for the whole site; `ready` resolves when all of them are decoded (or failed) */
class SpriteImages {
  private map = new Map<string, HTMLImageElement>();
  private loading: Promise<void> | null = null;
  /** called whenever a picture arrives, to redraw */
  onload: (() => void) | null = null;

  load(): Promise<void> {
    this.loading ??= Promise.all(allSprites().flatMap((file) => PARTS.map((part) => {
      const img = new Image();
      img.decoding = "async";
      img.src = url(file, part);
      this.map.set(`${file}_${part}`, img);
      return img.decode().then(() => this.onload?.(), () => undefined);
    }))).then(() => undefined);
    return this.loading;
  }

  get(file: string, part: Part): HTMLImageElement | null {
    const img = this.map.get(`${file}_${part}`);
    return img && img.complete && img.naturalWidth > 0 ? img : null;
  }
}

export const sprites = new SpriteImages();

/** an animal to draw */
export interface SpriteItem {
  x: number;
  y: number;
  /** heading, radians */
  a: number;
  sprite: Sprite;
  /** in the water: no shadow */
  underwater?: boolean;
}

/** the shadow offset of all the 2010 levels */
export const SHADOW_OFFSET = { x: 3, y: 3 };

/** draws animals as the 2010 game: shadows, then bodies, then heads */
export function drawSprites(c: CanvasRenderingContext2D, list: SpriteItem[]): void {
  for (const part of PARTS) {
    for (const s of list) {
      if (part === "shadow" && s.underwater) continue;
      const img = sprites.get(s.sprite.file, part);
      if (!img) continue;
      const half = (s.sprite.frame / 2) * s.sprite.scale;
      c.save();
      c.translate(s.x + (part === "shadow" ? SHADOW_OFFSET.x : 0), s.y + (part === "shadow" ? SHADOW_OFFSET.y : 0));
      c.rotate(s.a);
      c.drawImage(img, -half, -half, half * 2, half * 2);
      c.restore();
    }
  }
}

/** the animals and dogs of a level at their start */
export function levelSprites(level: Pick<modern.ModernLevel, "animals" | "dogs">): SpriteItem[] {
  return [
    ...level.animals.map((a) => ({ x: a.x, y: a.y, a: a.a, sprite: spriteOf(a.kind, a.v) })),
    ...level.dogs.map((d) => ({ x: d.x, y: d.y, a: d.a, sprite: spriteOf("dog") })),
  ];
}
