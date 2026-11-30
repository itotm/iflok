import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  World, copyLevel, decodeLevelLink, expandDecorations, encodeLevelLink, fromCompact, newLevel, readPackFile, sanitizeLevel, toCompact,
  unzip, validateLevel, writePackFile, zip, LevelError, type Level, type LevelPack,
} from "../src/index.ts";

const pack = JSON.parse(readFileSync(new URL("../levels/classic.json", import.meta.url), "utf8")) as LevelPack;
const catalog = pack.catalog;
const errors = (l: Level) => validateLevel(l, catalog).filter((i) => i.severity === "error");

test("a new level is valid and playable", () => {
  const l = newLevel("prova");
  assert.deepEqual(validateLevel(l, catalog), []);
  const w = new World(l, catalog, 2, "touch", 1);
  for (let i = 0; i < 60; i++) w.step({ pressed: true, screen: { x: 160, y: 200 } });
  assert.equal(w.outcome, "playing");
});

test("the 40 classic levels pass the checks without errors", () => {
  for (const level of pack.levels) {
    assert.deepEqual(errors(copyLevel(level, "c")), [], `level ${level.number}`);
  }
});

test("the checks find what the plan lists as defects of 2010", () => {
  const codes = (n: number) => validateLevel(pack.levels[n - 1], catalog).map((i) => i.code);
  for (const n of [9, 38, 39, 40]) assert.ok(codes(n).includes("bonusInPen"), `C3, level ${n}`); // defect C3
  assert.ok(codes(10).includes("onEdge")); // defect C4
});

test("errors: no dog, no pen, no sheep, animal in a wall or outside", () => {
  const l = newLevel("x");
  l.dogs = [];
  l.objectives = [];
  l.sheep = [{ x: 160, y: 300, type: "5", upper: false }]; // a cow does not count
  const codes = validateLevel(l, catalog).map((i) => i.code);
  for (const c of ["noDog", "noPen", "noSheep"]) assert.ok(codes.includes(c as never), c);

  const m = newLevel("y");
  m.linearObstacles.push({ x1: 100, y1: 330, x2: 120, y2: 330, type: "1", upper: false, look: "wall" });
  m.sheep.push({ x: 500, y: 100, type: "1", upper: false });
  const found = validateLevel(m, catalog);
  assert.ok(found.some((i) => i.code === "inObstacle" && i.ref?.index === 0));
  assert.ok(found.some((i) => i.code === "outside" && i.ref?.index === 5));
});

test("a sheep closed in by walls cannot reach the pen", () => {
  const l = newLevel("box");
  const box = [[60, 280, 260, 280], [260, 280, 260, 400], [260, 400, 60, 400], [60, 400, 60, 280]];
  for (const [x1, y1, x2, y2] of box) l.linearObstacles.push({ x1, y1, x2, y2, type: "1", upper: false, look: "wall" });
  const found = validateLevel(l, catalog);
  assert.equal(found.filter((i) => i.code === "unreachable").length, 5);
  // the dog is outside the box, it can still reach the pen
  assert.ok(!found.some((i) => i.code === "dogUnreachable"));
  // an opening of 40 points lets them out
  l.linearObstacles[0].x2 = 140;
  l.linearObstacles.push({ x1: 180, y1: 280, x2: 260, y2: 280, type: "1", upper: false, look: "wall" });
  assert.ok(!validateLevel(l, catalog).some((i) => i.code === "unreachable"));
});

test("sanitize keeps only known fields and safe values", () => {
  const raw = {
    name: "x".repeat(500), size: { x: 640, y: 960 }, images: { background: "../../evil.png", top: "l030t.png" },
    timeForGold: [1e9, -4, "a"], sounds: { background: "http://x" }, evil: true,
    sheep: [{ x: Infinity, y: "3", type: "99", upper: "yes", extra: 1 }, "nope"],
    dogs: [{ x: 10, y: 10, type: "1" }],
    statics: [{ x: 1, y: 2, z: 7, animation: "zz" }],
  };
  const l = sanitizeLevel(raw, catalog);
  assert.equal(l.name.length, 60);
  assert.deepEqual(l.images, { background: "", top: "l030t.png" });
  assert.deepEqual(l.timeForGold, [3600, 1, 30]);
  assert.equal(l.sounds.background, "back1");
  assert.deepEqual(l.sheep, [{ x: 0, y: 0, type: "1", upper: false }]);
  assert.deepEqual(l.statics, [{ x: 1, y: 2, z: 0, animation: "1" }]);
  assert.ok(!("evil" in l));
  assert.throws(() => sanitizeLevel({ size: { x: 100, y: 100 } }, catalog), LevelError);
  assert.throws(() => sanitizeLevel({ size: { x: 640, y: 480 }, sheep: new Array(5000).fill({}) }, catalog), LevelError);
});

test("compact form: same level back, values rounded to tenths", () => {
  for (const level of pack.levels) {
    const l = copyLevel(level, `Livello ${level.number}`);
    const back = fromCompact(JSON.parse(JSON.stringify(toCompact(l))), catalog);
    const near = (a: unknown, b: unknown, path: string): void => {
      if (typeof a === "number" && typeof b === "number") assert.ok(Math.abs(a - b) <= 0.05 + 1e-9, `${path}: ${a} ≠ ${b}`);
      else if (Array.isArray(a) && Array.isArray(b)) {
        assert.equal(a.length, b.length, path);
        a.forEach((v, i) => near(v, b[i], `${path}[${i}]`));
      } else if (a && b && typeof a === "object") {
        for (const k of Object.keys(a)) near((a as never)[k], (b as never)[k], `${path}.${k}`);
      } else assert.equal(a, b, path);
    };
    const { id: _a, offset: _b, ...rest } = l;
    near(rest, back, `level ${level.number}`);
  }
});

test("links: a small level is a few hundred characters, classic ones round-trip", async () => {
  const link = await encodeLevelLink(newLevel("Prova"));
  assert.ok(link.length < 200, `${link.length}`);
  assert.match(link, /^[\w-]+$/);
  assert.equal((await decodeLevelLink(link, catalog)).sheep.length, 5);
  const sizes: number[] = [];
  for (const level of pack.levels) {
    const l = copyLevel(level, "c");
    const text = await encodeLevelLink(l);
    sizes.push(text.length);
    assert.equal((await decodeLevelLink(text, catalog)).sheep.length, l.sheep.length);
  }
  // most of the 2010 levels fit in a QR code (up to about 1400 characters)
  assert.ok(sizes.filter((s) => s <= 1400).length >= 30, sizes.join(" "));
  await assert.rejects(decodeLevelLink("not a link!", catalog), LevelError);
  await assert.rejects(decodeLevelLink("AAAA", catalog), LevelError);
});

test(".iflok files: zip with pack.json, read back; plain JSON too", async () => {
  const levels = [newLevel("uno"), copyLevel(pack.levels[29], "trenta")];
  const file = await writePackFile("mio", levels);
  assert.equal(file[0], 0x50);
  const files = await unzip(file);
  assert.deepEqual([...files.keys()], ["pack.json"]);
  const back = await readPackFile(file, catalog);
  assert.equal(back.name, "mio");
  assert.deepEqual(back.levels.map((l) => l.name), ["uno", "trenta"]);
  assert.equal(back.levels[1].sliders.length, levels[1].sliders.length);
  const json = await readPackFile(new TextEncoder().encode(JSON.stringify(levels[0])), catalog);
  assert.equal(json.levels[0].name, "uno");
  // the classic pack itself can be opened
  const classic = await readPackFile(readFileSync(new URL("../levels/classic.json", import.meta.url)), catalog);
  assert.equal(classic.levels.length, 40);
  // corrupted archive
  const bad = file.slice();
  bad[40] ^= 0xff;
  await assert.rejects(readPackFile(bad, catalog), LevelError);
  await assert.rejects(readPackFile(new TextEncoder().encode("{"), catalog), LevelError);
});

test("zip entries are readable by a standard tool format (stored entries too)", async () => {
  const data = new TextEncoder().encode("ciao ".repeat(100));
  const z = await zip([{ name: "a.txt", data }, { name: "è.txt", data: new Uint8Array() }]);
  const files = await unzip(z);
  assert.equal(new TextDecoder().decode(files.get("a.txt")), "ciao ".repeat(100));
  assert.equal(files.get("è.txt")?.length, 0);
});

test("decorations: effects become invisible elements, turned and scaled; unknown types are dropped", async () => {
  const decorations = JSON.parse(readFileSync(new URL("../levels/decorations.json", import.meta.url), "utf8"));
  const full = { ...catalog, decorations };
  const l = newLevel("d");
  l.decorations.push(
    { type: "rock-1", x: 60, y: 60, angle: 0, scale: 1, solid: true },
    { type: "hay-1", x: 260, y: 60, angle: 0, scale: 2, solid: true },
    { type: "trough-1", x: 160, y: 220, angle: 90, scale: 1, solid: true },
    { type: "bridge-1", x: 160, y: 300, angle: 0, scale: 1, solid: true },
    { type: "tree-1", x: 60, y: 200, angle: 0, scale: 1, solid: true },
    { type: "rock-2", x: 250, y: 400, angle: 0, scale: 1, solid: false },
    { type: "flowers-1", x: 250, y: 300, angle: 15, scale: 0.25, solid: false },
    { type: "flowers-2", x: 200, y: 300, angle: 0, scale: 1.21, solid: false },
  );
  const x = expandDecorations(l, full);
  assert.equal(x.circularObstacles.length, 2); // the rock and the hay
  assert.equal(x.foods.length, 1);
  assert.equal(x.foods[0].r, decorations["hay-1"].effects[1].r * 2);
  assert.equal(x.linearObstacles.filter((o) => !o.upper).length, 4); // the trough
  assert.equal(x.linearObstacles.filter((o) => o.upper).length, 2); // the rails of the bridge
  assert.equal(x.gates.length, 2);
  // the trough turned by 90°: its long side is vertical
  const t = decorations["trough-1"].effects[0];
  const xs = x.linearObstacles.filter((o) => !o.upper).flatMap((o) => [o.x1, o.x2]);
  assert.ok(Math.abs(Math.max(...xs) - Math.min(...xs) - t.h) < 0.2);
  assert.equal(l.circularObstacles.length, 0); // the level itself does not change
  // checks see the effects: the dog inside the rock
  l.dogs[0] = { x: 60, y: 60, type: "1", upper: false };
  assert.ok(validateLevel(l, full).some((i) => i.code === "inObstacle"));
  // links and files keep them, the scale to hundredths
  const back = await decodeLevelLink(await encodeLevelLink(l), full);
  assert.deepEqual(back.decorations, l.decorations);
  assert.equal(sanitizeLevel({ ...l, decorations: [{ type: "nope", x: 1, y: 1 }] }, full).decorations.length, 0);
  assert.equal(sanitizeLevel(l, catalog).decorations.length, 0); // a catalog without decorations
});
