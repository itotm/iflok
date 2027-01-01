// The 40 levels of the modern campaign (levels/modern.json): clean, and frozen.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { modern, type Catalog, type LevelPack } from "../src/index.ts";

const read = (name: string) => JSON.parse(readFileSync(new URL(`../levels/${name}.json`, import.meta.url), "utf8"));
const catalog = (read("classic") as LevelPack).catalog as Catalog;
const pack = read("modern") as { levels: { id: string; it: [string, string]; en: [string, string]; level: unknown }[] };
const levels = pack.levels.map((l) => modern.fromModernCompact(l.level));
const scenes = levels.map((l) => modern.buildScene(l, catalog));

test("40 levels, with a name and a line in both languages, and nothing to report", () => {
  assert.equal(levels.length, 40);
  pack.levels.forEach((l, i) => {
    assert.equal(l.id, `m${String(i + 1).padStart(2, "0")}`);
    for (const t of [...l.it, ...l.en]) assert.ok(t.trim().length > 2);
    assert.deepEqual(modern.validateModernLevel(levels[i], catalog, scenes[i]), [], `level ${i + 1}`);
    assert.deepEqual(modern.toModernCompact(levels[i]), l.level, `level ${i + 1} changes when it is read`);
    for (const a of levels[i].elements) assert.ok(a.id > 0);
  });
});

test("the campaign shows every element and every animal", () => {
  const elements = new Set(levels.flatMap((l) => l.elements.map((e) => e.kind)));
  for (const k of modern.ELEMENT_KINDS) assert.ok(elements.has(k), `no ${k}`);
  const animals = new Set(levels.flatMap((l) => l.animals.map((a) => a.kind)));
  for (const k of modern.ANIMAL_KINDS) assert.ok(animals.has(k), `no ${k}`);
});

test("waiting does not win (C1)", () => {
  // the small levels: in the others the flock is far from the pen. The animals run around by
  // themselves, so once in a while a game can end by chance
  let won = 0;
  for (let i = 0; i < 12; i++) {
    for (const seed of [1, 2, 3, 4, 5]) {
      const w = new modern.ModernWorld(levels[i], catalog, 2, "touch", seed, { scene: scenes[i] });
      while (w.outcome === "playing" && w.seconds < 45) w.step({ pressed: false });
      if (w.outcome === "success") won++;
    }
  }
  assert.ok(won <= 2, `${won} games out of 60`);
});

test("an animal in a corner between two rocks comes out", () => {
  // level 39: pushing into that corner it slid on the spot for the whole game
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const w = new modern.ModernWorld(levels[38], catalog, 2, "touch", seed, { scene: scenes[38] });
    const s = w.sheep.find((_, i) => w.kinds[i] === "sheep")!;
    s.position = { x: 935, y: 1124 };
    let far = 0;
    while (w.seconds < 5) {
      w.step({ pressed: false });
      far = Math.max(far, Math.hypot(s.position.x - 935, s.position.y - 1124));
    }
    assert.ok(far > 25, `seed ${seed}: ${far.toFixed(1)}`);
  }
});

test("a stream that leaves the field does not hold the animals against the edge", () => {
  // levels 31 and 37: who was carried there stayed for the whole game
  for (const n of [31, 37]) {
    const level = levels[n - 1];
    for (const stream of scenes[n - 1].footprint.streams) {
      const end = stream.pts[stream.pts.length - 1];
      const inside = (v: number, max: number) => Math.max(12, Math.min(max - 12, v));
      for (const seed of [1, 2, 3]) {
        const w = new modern.ModernWorld(level, catalog, 2, "touch", seed, { scene: scenes[n - 1] });
        const s = w.sheep.find((_, i) => w.kinds[i] === "sheep")!;
        s.position = { x: inside(end.x, level.size.x), y: inside(end.y, level.size.y) };
        w.dogs[0].position = { x: s.position.x - 50, y: s.position.y };
        let out = false;
        while (w.seconds < 15 && !out) {
          w.step({ pressed: false });
          out = !s.inSlider && Math.min(s.position.x, s.position.y, level.size.x - s.position.x, level.size.y - s.position.y) > 25;
        }
        assert.ok(out, `level ${n}, stream to ${end.x},${end.y}, seed ${seed}`);
      }
    }
  }
});

test("the footprint of the published levels never changes", () => {
  let h = 2166136261;
  for (const s of scenes) {
    const f = s.footprint;
    const numbers = [
      ...f.capsules.flatMap((c) => [c.x1, c.y1, c.x2, c.y2, c.r, c.gap, c.group, Number(c.upper)]),
      ...f.goals.flatMap((g) => [g.x, g.y, g.r]),
      ...f.streams.flatMap((t) => [t.strength, t.effectDistance, ...t.pts.flatMap((p) => [p.x, p.y])]),
      ...f.zones.flatMap((z) => (z.shape === "circle" ? [z.x, z.y, z.r] : z.outer.flatMap((p) => [p.x, p.y]))),
    ];
    for (const c of JSON.stringify(numbers)) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  }
  // when this fails the generators have changed: the records of the players were made on other
  // footprints. A change needs a new GENERATOR_VERSION, with the old one kept for these levels
  assert.equal(h.toString(16), "e7829bfe");
});
