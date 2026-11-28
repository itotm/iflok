import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { World, DISPLAY, STEPS_PER_SECOND, medalFor, isIntersectionCS, type LevelPack, type Difficulty } from "../src/index.ts";

const pack = JSON.parse(readFileSync(new URL("../levels/classic.json", import.meta.url), "utf8")) as LevelPack;

test("the classic pack has the 40 levels of iFlok 2.0", () => {
  assert.equal(pack.levels.length, 40);
  assert.deepEqual(pack.levels.map((l) => l.number), Array.from({ length: 40 }, (_, i) => i + 1));
});

test("every level builds on every difficulty", () => {
  for (const level of pack.levels) {
    for (const d of [1, 2, 3] as Difficulty[]) {
      const w = new World(level, pack.catalog, d, "touch", 1);
      assert.ok(w.dogs.length >= 1, `level ${level.number}: no dog`);
      assert.ok(w.objectiveNumber >= 1, `level ${level.number}: no sheep to pen`);
      assert.ok(w.timeLimit >= 30);
    }
  }
});

test("same seed, same game", () => {
  const run = (seed: number) => {
    const w = new World(pack.levels[5], pack.catalog, 2, "touch", seed);
    for (let i = 0; i < 300; i++) w.step({ pressed: i % 90 < 45, screen: { x: 160, y: 300 } });
    return w.sheep.map((s) => [s.position.x, s.position.y]);
  };
  assert.deepEqual(run(42), run(42));
  assert.notDeepEqual(run(42), run(43));
});

test("animals stay inside the level and never get NaN", () => {
  for (const level of pack.levels) {
    const w = new World(level, pack.catalog, 2, "touch", 7);
    for (let i = 0; i < 200; i++) w.step({ pressed: true, screen: { x: (i * 7) % DISPLAY.width, y: (i * 13) % DISPLAY.height } });
    for (const a of [...w.sheep, ...w.dogs]) {
      assert.ok(Number.isFinite(a.position.x) && Number.isFinite(a.position.y), `level ${level.number}: NaN`);
      assert.ok(a.position.x >= 0 && a.position.x <= level.size.x && a.position.y >= 0 && a.position.y <= level.size.y, `level ${level.number}: out`);
    }
  }
});

test("time runs out: the level fails", () => {
  const w = new World(pack.levels[4], pack.catalog, 3, "touch", 1); // level 5: nobody herds, nobody wins
  const steps = Math.ceil(w.timeLimit * STEPS_PER_SECOND) + 2;
  for (let i = 0; i < steps && w.outcome === "playing"; i++) w.step({ pressed: false });
  assert.equal(w.outcome, "fail");
});

test("sheep run away from the dog", () => {
  const level = pack.levels[2]; // level 3: open field with a horseshoe pen
  let farther = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const w = new World(level, pack.catalog, 2, "touch", seed);
    const s = w.sheep[0];
    const dog = w.dogs[0];
    // the dog walks straight at the first sheep for one second
    const before = Math.hypot(s.position.x - dog.position.x, s.position.y - dog.position.y);
    for (let i = 0; i < 30; i++) w.step({ pressed: true, screen: { x: s.position.x + w.offset.x, y: s.position.y + w.offset.y } });
    const start = level.sheep[0];
    if (Math.hypot(s.position.x - start.x, s.position.y - start.y) > 20 && before > 0) farther++;
  }
  assert.ok(farther >= 18, `only ${farther}/20 runs moved the sheep`);
});

test("medals follow the thresholds of MedalType.c", () => {
  assert.equal(medalFor(0.9, 2), "gold");
  assert.equal(medalFor(1.2, 2), "silver");
  assert.equal(medalFor(1.5, 2), "bronze");
  assert.equal(medalFor(1.7, 2), null);
  assert.equal(medalFor(1.9, 1), "bronze");
  assert.equal(medalFor(1.3, 3), "bronze");
  assert.equal(medalFor(1.5, 3), null);
});

test("circle against segment", () => {
  const a = { x: 0, y: 0 };
  const b = { x: 100, y: 0 };
  assert.ok(isIntersectionCS({ x: 50, y: 5 }, 10, a, b));
  assert.ok(!isIntersectionCS({ x: 50, y: 15 }, 10, a, b));
  assert.ok(isIntersectionCS({ x: -5, y: 0 }, 10, a, b));
  assert.ok(isIntersectionCS({ x: 0, y: 50 }, 10, { x: 5, y: 0 }, { x: 5, y: 100 }));
});
