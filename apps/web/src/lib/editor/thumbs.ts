// The pictures of the shelf, drawn by the same code as the level
// from one sample element per row (or the animal's picture), with fixed
// seeds so that they never change.

import { modern } from "@iflok/engine";
import { catalog } from "../catalog.ts";
import { BELOW, ABOVE, BONE, GROUND, drawBone, drawScenery } from "../modern/draw.ts";
import { drawSprites, spriteOf } from "../modern/sprites.ts";
import { ROWS } from "./tools.ts";
import { makeElement } from "./tools.ts";

const SAMPLES: Record<string, () => modern.Element> = {
  broad: () => makeElement("tree", { x: 0, y: 0, r: 26, sp: "broad" }, 5),
  fir: () => makeElement("tree", { x: 0, y: 0, r: 26, sp: "fir" }, 5),
  bare: () => makeElement("tree", { x: 0, y: 0, r: 26, sp: "bare" }, 8),
  rock: () => makeElement("rocks", { pts: [{ x: 0, y: 14 }, { x: 42, y: 0 }], w: 34, rmin: 9, rmax: 22, gap: 12 }, 1),
  wall: () => makeElement("wall", { pts: [{ x: 0, y: 50 }, { x: 46, y: 6 }, { x: 96, y: 40 }], sharp: true, w: modern.WALL_WIDTH }, 3),
  fence: () => makeElement("fence", { pts: [{ x: 0, y: 60 }, { x: 30, y: 10 }, { x: 70, y: 50 }, { x: 100, y: 0 }] }, 3),
  hedge: () => makeElement("hedge", { pts: [{ x: 0, y: 50 }, { x: 40, y: 10 }, { x: 90, y: 30 }] }, 3),
  stream: () => makeElement("stream", { pts: [{ x: 0, y: 80 }, { x: 60, y: 60 }, { x: 80, y: 10 }, { x: 140, y: 0 }] }, 3),
  pond: () => makeElement("pond", { x: 0, y: 0, r: 50 }, 4),
  mud: () => makeElement("mud", { x: 0, y: 0, r: 40 }, 4),
  hay: () => makeElement("hay", { x: 0, y: 0, r: 14 }, 2),
  flowers: () => makeElement("flowers", { pts: [{ x: 0, y: 0 }], w: 40 }, 5),
  pen: () => makeElement("pen", { x: 0, y: 0, r: 50, a: 1.571, o: 40 }, 2),
  mill: () => makeElement("mill", { x: 0, y: 0, r: 30 }, 3),
  bridge: () => makeElement("bridge", { pts: [{ x: -26, y: 26 }, { x: 26, y: -26 }], w: 34 }, 2),
  barn: () => makeElement("barn", { x: 0, y: 0, r: 40 }, 1),
  well: () => makeElement("well", { x: 0, y: 0, r: 20 }, 6),
  trough: () => makeElement("trough", { x: 0, y: 0, r: 22 }, 1),
  cart: () => makeElement("cart", { x: 0, y: 0, r: 20 }, 3),
  log: () => makeElement("log", { pts: [{ x: -36, y: 14 }, { x: 36, y: -14 }] }, 5),
  hives: () => makeElement("hives", { pts: [{ x: -26, y: 0 }, { x: 26, y: 0 }], rmin: 10, rmax: 10 }, 2),
  pumpkins: () => makeElement("pumpkins", { pts: [{ x: 0, y: 0 }], one: true, r: 11 }, 3),
  scarecrow: () => makeElement("scarecrow", { x: 0, y: 0, r: 30 }, 1),
  sign: () => makeElement("sign", { x: 0, y: 8, r: 20 }, 8),
  washing: () => makeElement("washing", { pts: [{ x: -44, y: -8 }, { x: 44, y: -8 }] }, 2),
};

const scenes = new Map<string, modern.Scene>();

function sceneOf(row: string): modern.Scene | null {
  const make = SAMPLES[row];
  if (!make) return null;
  let s = scenes.get(row);
  if (!s) {
    const el = { ...make(), id: 1 };
    s = modern.buildScene({ size: { x: 640, y: 480 }, elements: [el], animals: [] } as unknown as modern.ModernLevel, catalog);
    scenes.set(row, s);
  }
  return s;
}

/** half the side of the frame of the cards of the animals, the dog and the bone, in points of the level: the same for all of them, so that a cow is as large beside a hen as in the meadow */
const ANIMAL_FRAME = 31;

/** draws the picture of a shelf row into a canvas of s × s CSS pixels */
export function drawThumb(canvas: HTMLCanvasElement, row: string, s = 36): void {
  const k = Math.min(3, window.devicePixelRatio || 1) * 1;
  canvas.width = canvas.height = Math.round(s * k);
  const c = canvas.getContext("2d")!;
  c.fillStyle = GROUND;
  c.fillRect(0, 0, canvas.width, canvas.height);
  const R = ROWS[row];
  c.scale(k, k);
  c.translate(s / 2, s / 2);
  if (R?.animal || row === "dog") {
    const sp = spriteOf(R?.animal ?? "dog");
    // a small picture (the category, the buttons of the options) is framed on the animal instead, or nothing would be seen
    const r = R?.animal ? modern.animalRadius(R.animal, catalog) : 13;
    const h = s >= 60 ? ANIMAL_FRAME : Math.min((sp.frame / 2) * sp.scale * 0.95, r * 1.9 + 5);
    const f = (s - 4) / (2 * h);
    c.scale(f, f);
    drawSprites(c, [{ x: 0, y: 0, a: -0.5, sprite: sp }]);
    return;
  }
  if (row === "bone") return drawBone(c, 0, 0, s >= 60 ? (BONE * (s - 4)) / (2 * ANIMAL_FRAME) : s * 0.4);
  const scene = sceneOf(row);
  if (!scene) return;
  const b = scene.models[0].model.bbox;
  const bw = b.x1 - b.x0;
  const bh = b.y1 - b.y0;
  const f = Math.min((s - 4) / bw, (s - 4) / bh);
  c.scale(f, f);
  c.translate(-(b.x0 + bw / 2), -(b.y0 + bh / 2));
  drawScenery(c, scene, BELOW);
  drawScenery(c, scene, ABOVE, { t: 0.3 });
}

/**
 * a Svelte attachment: draws a row's picture in the canvas. Svelte runs it
 * again when an argument changes, so the version of the animal pictures, not
 * used here, repaints it when they arrive
 */
export const thumb = (row: string, s: number, _spritesVersion: number) => (canvas: HTMLCanvasElement): void => drawThumb(canvas, row, s);
