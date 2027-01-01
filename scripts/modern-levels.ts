// The campaign of the modern mode, from its design (modern-design.ts) to
// packages/engine/levels/modern.json.
//
//   node scripts/modern-levels.ts check            the problems of every level
//   node scripts/modern-levels.ts play 1,2,5 [seeds] [difficulties] [limit]
//        a simulated dog (herding.ts) plays them: one line per game, which
//        goes to scripts/modern-times.json with `times <files>`
//   node scripts/modern-levels.ts times a.txt b.txt   reads those lines and sets the times
//   node scripts/modern-levels.ts build            writes modern.json
//
// The gold time comes from the median time of the simulated dog. In 2010 it
// was about two and a half times what the same dog takes in the levels it
// finishes within 40 seconds, and about one and a half in the longer ones,
// where the dog wastes time going back for who was left behind.

import { readFileSync, writeFileSync } from "node:fs";
import { modern, type Catalog, type Difficulty, type LevelPack } from "../packages/engine/src/index.ts";
import { DESIGNS, Field } from "./modern-design.ts";
import { play, type Ways } from "./herding.ts";

const here = (p: string) => new URL(p, import.meta.url);
const classic = JSON.parse(readFileSync(here("../packages/engine/levels/classic.json"), "utf8")) as LevelPack;
const catalog = classic.catalog as Catalog;
const TIMES = here("./modern-times.json");
/** per level: the gold times, and the games of the simulated dog they come from */
type Times = Record<string, { gold: [number, number, number]; played: Record<string, number[]> }>;
const readTimes = (): Times => {
  try {
    return JSON.parse(readFileSync(TIMES, "utf8")) as Times;
  } catch {
    return {};
  }
};

export const idOf = (i: number): string => `m${String(i + 1).padStart(2, "0")}`;

/** the level of a design, flowers included */
export function makeLevel(i: number, times: Times = readTimes()): modern.ModernLevel {
  const d = DESIGNS[i];
  const f = new Field(i + 1);
  d.make(f);
  // what was painted leaves room for the widest animal that goes to the pen
  const widths = [30];
  for (const a of f.animals) if (modern.isPenned(a)) widths.push(modern.passWidthFor(modern.animalRadius(a.kind, catalog)));
  for (const e of f.elements as { p: Record<string, unknown> }[]) if ("gap" in e.p) e.p.gap = Math.max(...widths);
  const raw = {
    v: modern.MODERN_FORMAT_VERSION, gen: modern.GENERATOR_VERSION, id: idOf(i), name: d.en[0], size: { x: d.size[0], y: d.size[1] },
    timeForGold: times[idOf(i)]?.gold ?? [60, 50, 40], music: `back${d.music}`, elements: f.elements, animals: f.animals, dogs: f.dogs, bonuses: f.bonuses,
  };
  const level = modern.sanitizeModernLevel(raw);
  const scene = modern.buildScene(level, catalog);
  const r = modern.rng(modern.subSeed(4000 + i, 1));
  const { x: w, y: h } = level.size;
  const all: { x: number; y: number }[] = [];
  const want = Math.round((w * h) / 15000);
  for (let n = 0; n < want * 12 && all.length < want; n++) {
    const p = { x: Math.round(8 + r() * (w - 16)), y: Math.round(8 + r() * (h - 16)) };
    const size = Math.round((3 + r() * 5) * 10) / 10;
    const F = scene.footprint;
    if (F.capsules.some((c) => !c.link && modern.geom.distToSeg(p.x, p.y, c.x1, c.y1, c.x2, c.y2) < c.r + 16)) continue;
    if (F.goals.some((g) => Math.hypot(p.x - g.x, p.y - g.y) < g.r + 14)) continue;
    if (F.streams.some((s) => s.pts.some((a, k) => k > 0 && modern.geom.distToSeg(p.x, p.y, s.pts[k - 1].x, s.pts[k - 1].y, a.x, a.y) < 42))) continue;
    if (F.zones.some((z) => (z.shape === "circle" ? Math.hypot(p.x - z.x, p.y - z.y) < z.r + 14 : modern.geom.pointInPoly(p, z.outer) || z.outer.some((a) => Math.hypot(p.x - a.x, p.y - a.y) < 16)))) continue;
    if (F.foods.some((g) => Math.hypot(p.x - g.x, p.y - g.y) < 34)) continue;
    if (all.some((o) => Math.hypot(p.x - o.x, p.y - o.y) < 60)) continue;
    all.push(p);
    f.add("flowers", { pts: [p], one: true, r: size });
  }
  return modern.sanitizeModernLevel({ ...raw, elements: f.elements });
}

/** what is wrong with a level: what the editor says, and a few rules of the campaign */
export function problems(level: modern.ModernLevel): string[] {
  const out = modern.validateModernLevel(level, catalog).map((p) => `${p.severity} ${p.code} ${JSON.stringify(p.ref ?? {})} ${p.at ? `${Math.round(p.at.x)},${Math.round(p.at.y)}` : ""}${p.kind ? ` ${p.kind}` : ""}${p.width ? ` ${p.width.toFixed(1)}` : ""}`);
  // animals one on the other
  level.animals.forEach((a, i) => level.animals.forEach((b, k) => {
    if (k > i && Math.hypot(a.x - b.x, a.y - b.y) < modern.animalRadius(a.kind, catalog) + modern.animalRadius(b.kind, catalog)) out.push(`animals ${i} ${k} overlap`);
  }));
  for (const d of level.dogs) if (level.animals.some((a) => Math.hypot(a.x - d.x, a.y - d.y) < 60)) out.push("the dog starts too near an animal");
  const pens = modern.buildScene(level, catalog).footprint.goals;
  for (const b of level.bonuses) for (const p of b.points) if (pens.some((g) => Math.hypot(p.x - g.x, p.y - g.y) < g.r)) out.push("the bone goes through a pen");
  return out;
}

/** games won by waiting, out of ten: the animals run around by themselves, and a small level can end by chance */
export function idle(level: modern.ModernLevel, seconds: number): number {
  let won = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const w = new modern.ModernWorld(level, catalog, 2, "touch", seed);
    while (w.outcome === "playing" && w.seconds < seconds) w.step({ pressed: false });
    if (w.outcome === "success") won++;
  }
  return won;
}

const median = (v: number[]): number => {
  const s = [...v].sort((a, b) => a - b);
  return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : NaN;
};

/** see the top of the file; in the long games the slope is a little more generous than in 2010 */
const goldFor = (seconds: number): number => 2.5 * Math.min(seconds, 40) + 0.9 * Math.max(0, seconds - 40);

const [cmd, ...args] = process.argv.slice(2);
if (cmd === "check") {
  const only = args[0]?.split(",").map(Number);
  DESIGNS.forEach((d, i) => {
    if (only && !only.includes(i + 1)) return;
    const level = makeLevel(i);
    const scene = modern.buildScene(level, catalog);
    console.log(idOf(i), d.en[0], d.size.join("×"), `${level.animals.length} animals, ${level.elements.length} elements, ${scene.footprint.capsules.length} capsules`, level.size.x * level.size.y < 500_000 ? `won by waiting ${idle(level, 45)}/10` : "");
    for (const p of problems(level)) console.log("   ", p);
  });
} else if (cmd === "play") {
  const list = args[0].split(",").map((n) => Number(n) - 1);
  const seeds = (args[1] ?? "1,2,3").split(",").map(Number);
  const diffs = (args[2] ?? "1,2,3").split(",").map(Number) as Difficulty[];
  for (const i of list) {
    const level = makeLevel(i);
    const scene = modern.buildScene(level, catalog);
    const ways = new Map<string, Ways>();
    for (const d of diffs) for (const seed of seeds) {
      const t = Date.now();
      const r = play(level, catalog, d, seed, { scene, ways, limit: Number(args[3] ?? 240) });
      console.log(idOf(i), d, seed, r.won ? "won" : "no", r.seconds.toFixed(1), `${r.penned}/${r.of}`, `eaten ${r.lost}`, `cpu ${((Date.now() - t) / 1000).toFixed(1)}`, r.won ? "" : r.out.slice(0, 6).join("; "));
    }
  }
} else if (cmd === "times") {
  const times: Times = {};
  for (const line of args.flatMap((p) => readFileSync(p, "utf8").split("\n"))) {
    const m = /^(m\d\d) (\d) (\d+) (won|no) ([\d.]+)/.exec(line);
    if (!m) continue;
    const t = (times[m[1]] ??= { gold: [0, 0, 0], played: { 1: [], 2: [], 3: [] } });
    t.played[m[2]].push(m[4] === "won" ? Number(m[5]) : -Number(m[5]));
  }
  for (const [id, t] of Object.entries(times)) {
    const mid = [1, 2, 3].map((d) => median(t.played[d].map((s) => (s < 0 ? 1000 : s))));
    // the three difficulties together: one game can go well or badly by chance
    const base = median(mid);
    const gold = [1.15, 1, 0.9].map((k) => Math.max(5, Math.round(goldFor(base) * k + 3)));
    t.gold = gold as [number, number, number];
    console.log(id, mid.map((v) => v.toFixed(1)).join(" "), "->", gold.join(" "), Object.values(t.played).flat().filter((s) => s < 0).length || "");
  }
  writeFileSync(TIMES, `${JSON.stringify(times, null, 1).replace(/\n\s+(-?[\d.]+)/g, " $1").replace(/(\d)\n\s+\]/g, "$1 ]")}\n`);
} else if (cmd === "build") {
  const levels = DESIGNS.map((d, i) => ({ id: idOf(i), it: d.it, en: d.en, level: modern.toModernCompact(makeLevel(i)) }));
  const text = `{"format":"iflok-modern-campaign","version":1,"levels":[\n${levels.map((l) => JSON.stringify(l)).join(",\n")}\n]}\n`;
  writeFileSync(here("../packages/engine/levels/modern.json"), text);
  console.log(levels.length, "levels,", Math.round(text.length / 1024), "KB");
}
