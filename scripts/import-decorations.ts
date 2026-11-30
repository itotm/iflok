// Cuts the decorations of the level editor out of the hand-drawn 2010 levels
// (the Retina PNG pictures in progetto/Usate/Resized of iflok-archivio):
// rocks, trees, hay, troughs, flowers, mud, ponds and bridges, as drawn by
// the graphic artists for the 40 levels.
//
// Each decoration is a separate object of one picture: the pixels connected
// to it that differ from the flat ground ("b" pictures) or are not transparent
// ("t" pictures, the layer over the animals). On the ground pictures the
// ground becomes transparent and the shadows (the ground darkened) become
// black with the same transparency, so a decoration casts its shadow on
// anything it is placed over.
//
// Writes apps/web/public/decor/<id>.webp and packages/engine/levels/decorations.json.
//
//   node scripts/import-decorations.ts [path of iflok-archivio]
//
// Needs ImageMagick (magick).

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { DecorEffect, DecorGroup, DecorType } from "../packages/engine/src/level.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const archive = resolve(process.argv[2] ?? process.env.IFLOK_ARCHIVE ?? join(root, "..", "iflok-archivio"));
const pictures = join(archive, "progetto", "Usate", "Resized");
if (!existsSync(pictures)) {
  console.error(`${pictures} not found: pass the path of iflok-archivio`);
  process.exit(1);
}

/** the flat ground of the 2010 levels */
const GROUND = [46, 109, 54];

interface Source {
  id: string;
  it: string;
  en: string;
  group: DecorGroup;
  /** picture of the archive and box of the object in it, in pixels (2 per point) */
  file: string;
  box: [x: number, y: number, w: number, h: number];
  /** effects in points, from the size of the picture in points */
  effects: (w: number, h: number) => DecorEffect[];
}

const rock = (k = 0.4) => (w: number, h: number): DecorEffect[] => [{ kind: "rock", r: Math.round(k * Math.min(w, h)) }];
const box = (kw: number, kh: number) => (w: number, h: number): DecorEffect[] => [{ kind: "box", w: Math.round(kw * w), h: Math.round(kh * h) }];
const none = (): DecorEffect[] => [];
// a hay bale: an obstacle the sheep like (level 13: obstacle 33, food 41, picture 90 points)
const hay = (n: number) => (w: number, h: number): DecorEffect[] =>
  n === 1 ? [{ kind: "rock", r: Math.round(0.37 * w) }, { kind: "food", r: Math.round(0.46 * w) }]
    : [{ kind: "rock", r: Math.round(0.42 * Math.min(w, h)) }, { kind: "food", r: Math.round(0.52 * Math.min(w, h)) }];
const mud = (water: boolean) => (w: number, h: number): DecorEffect[] => [{ kind: "mud", r: Math.round(0.4 * (w + h) / 2), water }];

const SOURCES: Source[] = [
  { id: "rock-1", it: "Masso", en: "Rock", group: "rock", file: "l012b", box: [489, 401, 96, 94], effects: rock(0.42) },
  { id: "rock-2", it: "Masso grande", en: "Large rock", group: "rock", file: "l013b", box: [673, 386, 126, 132], effects: rock(0.42) },
  { id: "rock-3", it: "Masso e sasso", en: "Rock and stone", group: "rock", file: "l039b", box: [221, 649, 166, 186], effects: rock(0.4) },
  { id: "rocks-2a", it: "Due massi", en: "Two rocks", group: "rock", file: "l006b", box: [470, 669, 121, 146], effects: rock() },
  { id: "rocks-2b", it: "Due massi distesi", en: "Two rocks, lying", group: "rock", file: "l004", box: [410, 555, 145, 118], effects: rock() },
  { id: "rocks-2c", it: "Due sassi", en: "Two stones", group: "rock", file: "l023b", box: [603, 1616, 203, 129], effects: box(0.85, 0.6) },
  { id: "rocks-3", it: "Tre massi", en: "Three rocks", group: "rock", file: "l030b", box: [1003, 294, 209, 191], effects: rock(0.42) },
  { id: "rocks-4", it: "Mucchio di sassi", en: "Heap of stones", group: "rock", file: "l005", box: [62, 461, 139, 136], effects: rock(0.42) },
  { id: "rocks-5", it: "Sassi", en: "Stones", group: "rock", file: "l005", box: [146, 663, 151, 194], effects: box(0.8, 0.85) },
  { id: "rocks-6", it: "Gruppo di massi", en: "Group of rocks", group: "rock", file: "l026b", box: [734, 995, 235, 304], effects: box(0.85, 0.85) },
  { id: "rocks-7", it: "Grande gruppo di massi", en: "Large group of rocks", group: "rock", file: "l031b", box: [1418, 403, 207, 238], effects: box(0.85, 0.85) },
  { id: "rocks-row", it: "Fila di sassi", en: "Row of stones", group: "rock", file: "l039b", box: [371, 377, 420, 187], effects: box(0.92, 0.5) },
  { id: "tree-1", it: "Albero", en: "Tree", group: "tree", file: "l009t", box: [27, 396, 266, 259], effects: none },
  { id: "tree-2", it: "Albero grande", en: "Large tree", group: "tree", file: "l020t", box: [349, 1582, 338, 331], effects: none },
  { id: "tree-3", it: "Albero tondo", en: "Round tree", group: "tree", file: "l030t", box: [787, 33, 293, 294], effects: none },
  { id: "tree-4", it: "Alberello", en: "Small tree", group: "tree", file: "l036t", box: [897, 1530, 265, 261], effects: none },
  { id: "trees-2", it: "Due alberi", en: "Two trees", group: "tree", file: "l021t", box: [253, 287, 469, 293], effects: none },
  { id: "trees-3", it: "Siepe di tre alberi", en: "Hedge of three trees", group: "tree", file: "l036t", box: [777, 829, 654, 315], effects: none },
  { id: "trees-group", it: "Gruppo di alberi", en: "Group of trees", group: "tree", file: "l017t", box: [476, 23, 476, 441], effects: none },
  { id: "trees-ring", it: "Cerchio di alberi", en: "Ring of trees", group: "tree", file: "l025t", box: [418, 832, 826, 815], effects: none },
  { id: "wood", it: "Bosco", en: "Wood", group: "tree", file: "l038t", box: [341, 361, 1322, 1121], effects: none },
  { id: "hay-1", it: "Balla di fieno", en: "Hay bale", group: "hay", file: "l013b", box: [293, 525, 180, 183], effects: hay(1) },
  { id: "hay-3", it: "Tre balle di fieno", en: "Three hay bales", group: "hay", file: "l024b", box: [165, 1282, 349, 328], effects: hay(3) },
  { id: "trough-1", it: "Abbeveratoio", en: "Trough", group: "trough", file: "l014b", box: [671, 1457, 180, 114], effects: box(0.85, 0.7) },
  { id: "trough-2", it: "Abbeveratoio lungo", en: "Long trough", group: "trough", file: "l036b", box: [1368, 18, 181, 115], effects: box(0.85, 0.7) },
  { id: "flowers-1", it: "Fiori", en: "Flowers", group: "flowers", file: "l014b", box: [615, 464, 209, 199], effects: none },
  { id: "flowers-2", it: "Prato fiorito", en: "Flower meadow", group: "flowers", file: "l022b", box: [1242, 1529, 209, 214], effects: none },
  { id: "flowers-3", it: "Grande prato fiorito", en: "Large flower meadow", group: "flowers", file: "l038b", box: [1275, 65, 405, 423], effects: none },
  { id: "flowers-4", it: "Aiuola", en: "Flower bed", group: "flowers", file: "l017b", box: [118, 869, 374, 284], effects: none },
  { id: "mud-1", it: "Pozza di fango", en: "Mud puddle", group: "mud", file: "l026b", box: [434, 520, 238, 200], effects: mud(false) },
  { id: "mud-2", it: "Fango", en: "Mud", group: "mud", file: "l026b", box: [417, 989, 247, 200], effects: mud(false) },
  { id: "mud-3", it: "Pantano", en: "Bog", group: "mud", file: "l027b", box: [768, 247, 219, 218], effects: mud(false) },
  { id: "mud-4", it: "Fango lungo", en: "Long mud", group: "mud", file: "l037b", box: [355, 493, 210, 169], effects: mud(false) },
  { id: "mud-5", it: "Fanghiglia", en: "Slush", group: "mud", file: "l039b", box: [1434, 556, 247, 214], effects: mud(false) },
  { id: "pond-lilies", it: "Laghetto con le ninfee", en: "Pond with water lilies", group: "pond", file: "l037b", box: [786, 372, 493, 538], effects: mud(true) },
  { id: "pond-1", it: "Stagno", en: "Pond", group: "pond", file: "l035b", box: [109, 870, 552, 404], effects: mud(true) },
  { id: "pond-2", it: "Stagno con i sassi", en: "Pond with stones", group: "pond", file: "l038b", box: [774, 30, 527, 391], effects: mud(true) },
  { id: "pond-3", it: "Lago", en: "Lake", group: "pond", file: "l030b", box: [83, 218, 698, 515], effects: mud(true) },
  { id: "bridge-1", it: "Ponte", en: "Bridge", group: "bridge", file: "l034t", box: [912, 1385, 148, 123], effects: (w, h) => [{ kind: "bridge", w: Math.round(w - 4), h: Math.round(h * 0.78) }] },
  { id: "bridge-2", it: "Ponte storto", en: "Slanted bridge", group: "bridge", file: "l031t", box: [1391, 1595, 168, 153], effects: (w, h) => [{ kind: "bridge", w: Math.round(w * 0.8), h: Math.round(h * 0.6) }] },
];

const outDir = join(root, "apps", "web", "public", "decor");
mkdirSync(outDir, { recursive: true });
const catalog: Record<string, DecorType> = {};
const PAD = 6;

for (const s of SOURCES) {
  const top = s.file.endsWith("t");
  const [bx, by, bw, bh] = s.box;
  const W = bw + 2 * PAD;
  const H = bh + 2 * PAD;
  const raw = execFileSync("magick", [join(pictures, `${s.file}@2x.png`), "-crop", `${W}x${H}+${bx - PAD}+${by - PAD}`, "+repage",
    "-background", "none", "-extent", `${W}x${H}`, "-depth", "8", "rgba:-"], { maxBuffer: 1 << 26 });
  // the pixels of the object: the largest connected region inside the box
  const on = (i: number) => (top ? raw[i * 4 + 3] > 8
    : Math.abs(raw[i * 4] - GROUND[0]) + Math.abs(raw[i * 4 + 1] - GROUND[1]) + Math.abs(raw[i * 4 + 2] - GROUND[2]) > 12) && raw[i * 4 + 3] > 0;
  const label = new Int32Array(W * H).fill(-1);
  let best = -1;
  let bestArea = 0;
  for (let start = 0, n = 0; start < W * H; start++) {
    if (label[start] >= 0 || !on(start)) continue;
    const stack = [start];
    label[start] = n;
    let area = 0;
    while (stack.length) {
      const c = stack.pop()!;
      area++;
      const x = c % W;
      const y = (c - x) / W;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const k = ny * W + nx;
        if (label[k] < 0 && on(k)) {
          label[k] = n;
          stack.push(k);
        }
      }
    }
    if (area > bestArea) {
      best = n;
      bestArea = area;
    }
    n++;
  }
  const out = Buffer.alloc(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    if (label[i] !== best) continue;
    const [r, g, b, a] = [raw[i * 4], raw[i * 4 + 1], raw[i * 4 + 2], raw[i * 4 + 3]];
    if (!top) {
      // a shadow is the ground darkened: the same ratio on the three channels
      const k = [r / GROUND[0], g / GROUND[1], b / GROUND[2]];
      const mean = (k[0] + k[1] + k[2]) / 3;
      if (Math.max(...k) - Math.min(...k) < 0.06 && mean < 0.98) {
        out[i * 4 + 3] = Math.round((1 - mean) * 255);
        continue;
      }
    }
    out.set([r, g, b, a], i * 4);
  }
  const file = join(outDir, `${s.id}.webp`);
  execFileSync("magick", ["-size", `${W}x${H}`, "-depth", "8", "rgba:-", "-trim", "+repage",
    "-quality", "88", "-define", "webp:alpha-quality=100", "-define", "webp:method=6", file], { input: out });
  const [w, h] = execFileSync("magick", ["identify", "-format", "%w %h", file]).toString().split(" ").map(Number);
  const size = { x: w / 2, y: h / 2 };
  catalog[s.id] = {
    name: { it: s.it, en: s.en },
    group: s.group,
    image: `decor/${s.id}.png`,
    size,
    layer: top ? "above" : "below",
    effects: s.effects(size.x, size.y),
  };
  console.log(`${s.id}: ${size.x}×${size.y} points`);
}

const json = join(root, "packages", "engine", "levels", "decorations.json");
writeFileSync(json, JSON.stringify(catalog, null, 1) + "\n");
console.log(`${SOURCES.length} decorations -> ${json}`);
