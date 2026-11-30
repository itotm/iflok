// The palette of the editor: what can be put on a level, in groups of things
// that belong together (rocks with rocks, water with bridges), whether the
// game draws it at any size or it is a picture from the 2010 levels. Every
// entry has a small picture drawn with the same code as the level.

import { newLevel, type Catalog, type DecorEffect, type Level } from "@iflok/engine";
import { Images } from "../renderer.ts";
import { STREAM_WIDTH } from "../scenery.ts";
import { drawScene } from "./draw.ts";
import { makeBridge } from "./model.ts";

export type Tool =
  | "select" | "pen" | "wall" | "fence" | "rock" | "tree" | "water" | "mud" | "stream" | "bridge"
  | "hay" | "bone" | "animal" | "dog" | "windmill" | "gate" | "decor";

/** the letter of each tool; 1-5 choose the animal */
export const SHORTCUTS: Partial<Record<Tool, string>> = {
  select: "v", pen: "p", wall: "w", fence: "f", rock: "r", tree: "t", water: "a", mud: "m", stream: "s",
  bridge: "b", gate: "g", hay: "h", bone: "o", animal: "n", dog: "d", decor: "e", windmill: "x",
};

export interface PaletteItem {
  /** unique: the tool, or tool:variant for animals and decorations */
  id: string;
  tool: Tool;
  /** the animal type or the decoration type */
  variant?: string;
}

export interface PaletteSection {
  id: "animals" | "goal" | "walls" | "rocks" | "trees" | "water" | "mud" | "food" | "flowers";
  items: PaletteItem[];
}

export const itemId = (tool: Tool, variant?: string): string => (variant === undefined ? tool : `${tool}:${variant}`);

export function paletteSections(catalog: Catalog): PaletteSection[] {
  const drawn = (...tools: Tool[]) => tools.map((tool) => ({ id: tool, tool }));
  const decor = (...groups: string[]) =>
    Object.entries(catalog.decorations ?? {})
      .filter(([, t]) => groups.includes(t.group))
      .sort(([, a], [, b]) => groups.indexOf(a.group) - groups.indexOf(b.group))
      .map(([id]) => ({ id: itemId("decor", id), tool: "decor" as const, variant: id }));
  const animals = Object.entries(catalog.sheep).filter(([, t]) => t.params).map(([id]) => ({ id: itemId("animal", id), tool: "animal" as const, variant: id }));
  return [
    { id: "animals", items: [...drawn("dog"), ...animals] },
    { id: "goal", items: drawn("pen", "bone") },
    { id: "walls", items: drawn("wall", "fence") },
    { id: "rocks", items: [...drawn("rock"), ...decor("rock")] },
    { id: "trees", items: [...drawn("tree"), ...decor("tree")] },
    { id: "water", items: [...drawn("water", "stream", "bridge", "gate"), ...decor("pond", "bridge")] },
    { id: "mud", items: [...drawn("mud"), ...decor("mud")] },
    { id: "food", items: [...drawn("hay"), ...decor("hay", "trough")] },
    { id: "flowers", items: [...decor("flowers"), ...drawn("windmill")] },
  ];
}

/** what a decoration does in the game, as text keys */
export function effectKeys(effects: DecorEffect[]): ("fxBlock" | "fxFood" | "fxMud" | "fxWater" | "fxBridge")[] {
  const out = new Set<"fxBlock" | "fxFood" | "fxMud" | "fxWater" | "fxBridge">();
  for (const e of effects) {
    if (e.kind === "rock" || e.kind === "box") out.add("fxBlock");
    else if (e.kind === "food") out.add("fxFood");
    else if (e.kind === "mud") out.add(e.water ? "fxWater" : "fxMud");
    else out.add("fxBridge");
  }
  return [...out];
}

// ---------------------------------------------------------------- pictures

const TILE = 128; // pixels: twice the size on screen

/** every image the pictures of the palette need */
export function paletteImages(catalog: Catalog): string[] {
  const names = ["bonus1.png"];
  for (const t of Object.values(catalog.sheep)) names.push(t.images.body, t.images.head, t.images.shadow);
  for (const t of Object.values(catalog.dogs)) names.push(t.images.body, t.images.head, t.images.shadow);
  names.push(catalog.animations["1"]?.frames[0] ?? "");
  for (const t of Object.values(catalog.decorations ?? {})) names.push(t.image);
  return names.filter(Boolean);
}

/** an empty level of the given size, drawn by the elements */
function blank(size: number): Level {
  const l = newLevel("");
  l.size = { x: size, y: size };
  l.sheep = [];
  l.dogs = [];
  l.objectives = [];
  l.decorations = [];
  return l;
}

/** the little scene that shows an entry, with its size in level points */
function scene(item: PaletteItem, catalog: Catalog): Level {
  const wall = (look: "wall" | "fence") => {
    const l = blank(90);
    const p = [{ x: 10, y: 72 }, { x: 38, y: 24 }, { x: 80, y: 56 }];
    l.linearObstacles = [0, 1].map((k) => ({ x1: p[k].x, y1: p[k].y, x2: p[k + 1].x, y2: p[k + 1].y, type: "1", upper: false, look }));
    return l;
  };
  const bridge = () => {
    const l = blank(100);
    l.sliders = [{ x1: 50, y1: -10, x2: 50, y2: 110, type: "2", upper: false, underwater: true }];
    const b = makeBridge({ x: 50 - STREAM_WIDTH / 2 - 12, y: 50 }, { x: 50 + STREAM_WIDTH / 2 + 12, y: 50 }, 34);
    l.gates = b.gates;
    l.linearObstacles = b.rails.map((r) => ({ ...r, type: "1", upper: true, look: "fence" as const }));
    return l;
  };
  switch (item.tool) {
    case "dog": {
      const l = blank(40);
      l.dogs = [{ x: 20, y: 20, type: "1", upper: false }];
      return l;
    }
    case "animal": {
      const big = catalog.sheep[item.variant!]?.big;
      const l = blank(big ? 72 : 40);
      l.sheep = [{ x: l.size.x / 2, y: l.size.y / 2, type: item.variant!, upper: false }];
      return l;
    }
    case "pen": {
      const l = blank(90);
      l.objectives = [{ x: 45, y: 45, r: 36 }];
      l.sheep = [{ x: 38, y: 50, type: "1", upper: false }, { x: 54, y: 40, type: "1", upper: false }];
      return l;
    }
    case "wall":
    case "fence":
      return wall(item.tool);
    case "rock": {
      const l = blank(70);
      l.circularObstacles = [{ x: 35, y: 35, r: 24, type: "1", upper: false, look: "rock" }];
      return l;
    }
    case "tree": {
      const l = blank(80);
      l.circularObstacles = [{ x: 40, y: 40, r: 18, type: "1", upper: false, look: "tree" }];
      return l;
    }
    case "water": {
      const l = blank(90);
      l.muds = [{ x: 40, y: 48, r: 30, type: "1", upper: false, underwater: true }, { x: 60, y: 36, r: 22, type: "1", upper: false, underwater: true }];
      return l;
    }
    case "mud": {
      const l = blank(90);
      l.muds = [{ x: 45, y: 45, r: 32, type: "1", upper: false, underwater: false }];
      return l;
    }
    case "stream": {
      const l = blank(90);
      l.sliders = [{ x1: -5, y1: 95, x2: 95, y2: -5, type: "2", upper: false, underwater: true }];
      return l;
    }
    case "bridge":
    case "gate":
      return bridge();
    case "hay": {
      const l = blank(70);
      l.foods = [{ x: 35, y: 35, r: 24, type: "1", upper: false }];
      return l;
    }
    case "windmill": {
      const a = catalog.animations["1"];
      const l = blank(Math.max(a?.size.x ?? 80, a?.size.y ?? 80) + 6);
      l.statics = [{ x: l.size.x / 2, y: l.size.y / 2, z: 1, animation: "1" }];
      return l;
    }
    case "decor": {
      const t = catalog.decorations?.[item.variant!];
      const l = blank(Math.max(t?.size.x ?? 60, t?.size.y ?? 60) * 1.04);
      l.decorations = [{ type: item.variant!, x: l.size.x / 2, y: l.size.y / 2, angle: 0, scale: 1, solid: true }];
      return l;
    }
    default:
      return blank(40);
  }
}

/** the pictures of the entries, as data URLs */
export async function paletteTiles(sections: PaletteSection[], catalog: Catalog): Promise<Record<string, string>> {
  const images = new Images();
  await images.load(paletteImages(catalog));
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = TILE;
  const c = canvas.getContext("2d");
  const out: Record<string, string> = {};
  if (!c) return out;
  for (const s of sections) {
    for (const item of s.items) {
      const l = scene(item, catalog);
      const k = TILE / l.size.x;
      c.setTransform(k, 0, 0, k, 0, 0);
      c.clearRect(0, 0, l.size.x, l.size.y);
      if (item.tool === "bone") {
        drawScene(c, l, catalog, images, true);
        const bone = images.get("bonus1.png");
        if (bone) c.drawImage(bone, 4, 4, 32, 32);
      } else drawScene(c, l, catalog, images, true);
      c.lineCap = "round";
      if (item.tool === "pen") {
        c.strokeStyle = "rgba(255,70,70,0.95)";
        c.lineWidth = 3;
        c.setLineDash([8, 5]);
        for (const p of l.objectives) {
          c.beginPath();
          c.arc(p.x, p.y, p.r, 0, 2 * Math.PI);
          c.stroke();
        }
        c.setLineDash([]);
      } else if (item.tool === "gate") {
        c.strokeStyle = "rgba(255,230,60,0.95)";
        c.lineWidth = 4;
        c.setLineDash([6, 4]);
        for (const g of l.gates) {
          c.beginPath();
          c.moveTo(g.x1, g.y1);
          c.lineTo(g.x2, g.y2);
          c.stroke();
        }
        c.setLineDash([]);
      }
      out[item.id] = canvas.toDataURL("image/png");
    }
  }
  return out;
}
