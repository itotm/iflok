// The little pictures of the palette, drawn by the same code as the level
// from one sample element per row (or the animal's picture), with fixed
// seeds so that they never change.

import { modern } from "@iflok/engine";
import { catalog } from "../catalog.ts";
import { BELOW, ABOVE, GROUND, drawScenery } from "../modern/draw.ts";
import { drawSprites, spriteOf } from "../modern/sprites.ts";
import { ROWS } from "./tools.ts";
import { makeElement } from "./tools.ts";

const SAMPLES: Record<string, () => modern.Element> = {
  broad: () => makeElement("tree", { x: 0, y: 0, r: 26, sp: "broad" }, 5),
  fir: () => makeElement("tree", { x: 0, y: 0, r: 26, sp: "fir" }, 5),
  bare: () => makeElement("tree", { x: 0, y: 0, r: 26, sp: "bare" }, 6),
  rock: () => makeElement("rocks", { pts: [{ x: 0, y: 40 }, { x: 110, y: 0 }], w: 45, rmin: 5, rmax: 22, gap: 30 }, 21),
  wall: () => makeElement("wall", { pts: [{ x: 0, y: 60 }, { x: 30, y: 10 }, { x: 70, y: 50 }, { x: 100, y: 0 }] }, 3),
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
  barn: () => makeElement("barn", { x: 0, y: 0, r: 40 }, 4),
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
    s = modern.buildScene({ elements: [el], animals: [] } as unknown as modern.ModernLevel, catalog);
    scenes.set(row, s);
  }
  return s;
}

/** draws the picture of a palette row into a canvas of s × s CSS pixels */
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
    // framed on the body (radius) rather than the picture, which has room around it: as on the study page
    const r = R?.animal ? modern.animalRadius(R.animal, catalog) : 10;
    const h = Math.min((sp.frame / 2) * sp.scale * 0.8, r * 1.6 + 3);
    const f = (s - 4) / (2 * h);
    c.scale(f, f);
    drawSprites(c, [{ x: 0, y: 0, a: -0.5, sprite: sp }]);
    return;
  }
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

/** the picture of the flock tool: three sheep */
export function drawFlockThumb(canvas: HTMLCanvasElement, s = 36): void {
  const k = Math.min(3, window.devicePixelRatio || 1);
  canvas.width = canvas.height = Math.round(s * k);
  const c = canvas.getContext("2d")!;
  c.fillStyle = GROUND;
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.scale((k * s) / 64, (k * s) / 64);
  const sp = spriteOf("sheep");
  drawSprites(c, [
    { x: 20, y: 24, a: -0.4, sprite: sp },
    { x: 44, y: 22, a: -0.6, sprite: sp },
    { x: 32, y: 44, a: -0.5, sprite: sp },
  ]);
}
