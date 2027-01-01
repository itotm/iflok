import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LevelError, modern, type LevelPack } from "../src/index.ts";
import { allKindsElements, allKindsLevel, busyLevel } from "./modern-samples.ts";

const pack = JSON.parse(readFileSync(new URL("../levels/classic.json", import.meta.url), "utf8")) as LevelPack;
const catalog = pack.catalog;

/** FNV-1a over the bytes of the numbers: a fingerprint that moves with the last bit of any of them */
function fingerprint(values: number[]): string {
  const f = new Float64Array(values);
  const bytes = new Uint8Array(f.buffer);
  let h = 0x811c9dc5;
  for (const b of bytes) h = Math.imul(h ^ b, 0x01000193) >>> 0;
  return h.toString(16).padStart(8, "0");
}

const footNumbers = (f: modern.Footprint): number[] => [
  ...f.capsules.flatMap((c) => [c.x1, c.y1, c.x2, c.y2, c.r, c.gap, c.group, c.upper ? 1 : 0]),
  ...f.zones.flatMap((z) => (z.shape === "circle" ? [z.x, z.y, z.r] : [...z.outer.flatMap((p) => [p.x, p.y]), ...z.holes.flat().flatMap((p) => [p.x, p.y])])),
  ...f.streams.flatMap((s) => s.pts.flatMap((p) => [p.x, p.y])),
  ...f.gates.flatMap((g) => [g.x1, g.y1, g.x2, g.y2]),
];

const input = (i: number) => ({ pressed: true, screen: { x: 160 + 120 * Math.sin(i / 23), y: 240 + 160 * Math.cos(i / 37) } });

/** a scene from hand-made footprint pieces: one element per entry of `elements` */
function handScene(elements: modern.RawFoot[][], widths: { min: number; max: number }, kind: modern.ElementKind = "rocks"): modern.Scene {
  const models = elements.map((foot, i) => ({ kind, id: i + 1, model: { foot, bbox: { x0: 0, y0: 0, x1: 0, y1: 0 } } })) as unknown as modern.ElementModel[];
  return { widths: { ...widths, byKind: new Map() }, models, footprint: modern.buildFootprint(models, elements.map(() => 1), widths) };
}

// ---------------------------------------------------------------- format

test("modern levels survive sanitize and the compact form unchanged", async () => {
  for (const level of [allKindsLevel(), busyLevel(), modern.newModernLevel("New"), modern.convertClassicLevel(pack.levels[6], catalog).level]) {
    assert.deepEqual(modern.sanitizeModernLevel(JSON.parse(JSON.stringify(level))), level);
    // a link carries everything but the id (a level opened from a link is a new copy)
    const compact = JSON.parse(JSON.stringify(modern.toModernCompact(level)));
    assert.deepEqual({ ...modern.fromModernCompact(compact), id: level.id }, level);
    assert.deepEqual({ ...(await modern.decodeModernLink(await modern.encodeModernLink(level))), id: level.id }, level);
  }
  const link = await modern.encodeModernLink(allKindsLevel());
  assert.ok(link.length < 4000, `link of ${link.length} characters`);
});

test("sanitize refuses or repairs bad data", () => {
  assert.throws(() => modern.sanitizeModernLevel(null), LevelError);
  assert.throws(() => modern.sanitizeModernLevel({ size: { x: 100, y: 100 } }), LevelError);
  assert.throws(() => modern.sanitizeModernLevel({ v: 99, size: { x: 320, y: 480 } }), modern.ModernLevelError);
  assert.throws(() => modern.sanitizeModernLevel({ gen: 99, size: { x: 320, y: 480 } }), modern.ModernLevelError);
  assert.throws(() => modern.sanitizeModernLevel({ size: { x: 320, y: 480 }, elements: new Array(5000).fill({}) }), LevelError);
  const l = modern.sanitizeModernLevel({
    size: { x: 320, y: 480 },
    elements: [
      { id: 3, kind: "rock", shape: -5, look: 1.5, p: { x: Infinity, y: "a", r: 1e9 } },
      { id: 3, kind: "nonsense", p: {} },
      { id: 3, kind: "wall", p: { pts: [{ x: 1, y: 1 }] } }, // one point: not a line
      { id: 3, kind: "tree", p: { x: 10.04, y: 20, r: 20, sp: "palm" } },
    ],
    animals: [{ kind: "sheep", x: 1, y: 2, a: -1 }, { kind: "dragon", x: 0, y: 0 }],
    dogs: [{ x: 5, y: 5 }],
  });
  assert.equal(l.elements.length, 2);
  assert.deepEqual(l.elements.map((e) => e.id), [3, 1]);
  const rock = l.elements[0] as modern.ElementOf<"rock">;
  assert.equal(rock.p.r, 80);
  assert.equal(rock.p.x, 0);
  assert.equal((l.elements[1] as modern.ElementOf<"tree">).p.sp, "broad");
  assert.equal((l.elements[1] as modern.ElementOf<"tree">).p.x, 10);
  assert.equal(l.animals.length, 1);
  assert.ok(l.animals[0].a >= 0 && l.animals[0].a < 2 * Math.PI);
  assert.equal(l.dogs[0].a, 4.712);
});

// ---------------------------------------------------------------- generators and footprint

test("the footprint is deterministic and locked", () => {
  const a = modern.buildScene(allKindsLevel(), catalog);
  const b = modern.buildScene(allKindsLevel(), catalog);
  assert.deepEqual(JSON.stringify(a.models), JSON.stringify(b.models));
  assert.deepEqual(footNumbers(a.footprint), footNumbers(b.footprint));
  const busy = modern.buildScene(busyLevel(), catalog);
  const converted = pack.levels.flatMap((l) => footNumbers(modern.buildScene(modern.convertClassicLevel(l, catalog).level, catalog).footprint));
  // a change here changes the footprint of published levels: it needs a new GENERATOR_VERSION
  assert.equal(fingerprint(footNumbers(a.footprint)), "62d7224a");
  assert.equal(fingerprint(footNumbers(busy.footprint)), "83f6dc2f");
  assert.equal(fingerprint(converted), "5619c58d");
  // the copies saved before D70 have no `thick`: their walls stay lines
  const thin = (l: modern.ModernLevel): modern.ModernLevel => ({ ...l, elements: l.elements.map((e) => ({ ...e, p: { ...e.p, thick: undefined } }) as unknown as modern.Element) });
  const before = pack.levels.flatMap((l) => footNumbers(modern.buildScene(modern.sanitizeModernLevel(thin(modern.convertClassicLevel(l, catalog).level)), catalog).footprint));
  assert.equal(fingerprint(before), "5212984d");
});

test("the look seed changes the look, never the footprint", () => {
  const els = allKindsElements();
  const relook = els.map((e) => ({ ...e, look: e.look + 12345 }));
  const ctx = { passW: 60 };
  const m1 = modern.generateModels(els, ctx);
  const m2 = modern.generateModels(relook, ctx);
  const w = { min: 30, max: 60 };
  assert.deepEqual(footNumbers(modern.buildFootprint(m1, els.map((e) => e.look), w)), footNumbers(modern.buildFootprint(m2, relook.map((e) => e.look), w)));
  assert.notDeepEqual(JSON.stringify(m1), JSON.stringify(m2));
});

test("every kind generates, and only the solid ones have capsules", () => {
  const scene = modern.buildScene(allKindsLevel(), catalog);
  const kinds = new Set(scene.footprint.capsules.map((c) => scene.models[c.group].kind));
  for (const k of ["tree", "wood", "rock", "rocks", "wall", "fence", "hedge", "bridge", "hay", "pen", "mill", "barn", "well", "trough", "cart", "log", "hives", "scarecrow", "sign", "washing"]) {
    assert.ok(kinds.has(k as modern.ElementKind), `${k}: no capsule`);
  }
  for (const k of ["flowers", "pond", "mud", "stream", "pumpkins"]) assert.ok(!kinds.has(k as modern.ElementKind), `${k}: capsules`);
  const f = scene.footprint;
  assert.equal(f.streams.length, 1);
  assert.equal(f.gates.length, 2);
  assert.ok(f.zones.some((z) => z.kind === "deck" && z.upper));
  assert.ok(f.zones.some((z) => z.kind === "pond") && f.zones.some((z) => z.kind === "mud"));
  assert.ok(f.capsules.filter((c) => c.upper).length === 2, "the rails of the bridge are upper");
  assert.equal(f.goals.length, 1);
  assert.equal(f.foods.length, 1);
  assert.equal(f.stats.under, 0, "a side shorter than minSeg is left in a line");
  for (let i = 1; i < f.capsules.length; i++) assert.ok(f.capsules[i].group >= f.capsules[i - 1].group, "capsules sorted by element");
});

test("lines: few long sides, close to the stroke", () => {
  const rules = modern.FOOTPRINT_RULES;
  const stroke = Array.from({ length: 200 }, (_, i) => ({ x: 20 + i * 2, y: 200 + 30 * Math.sin(i / 25) + ((i * 7919) % 5) * 0.4 }));
  const out = modern.simplifyLine(stroke, rules);
  assert.ok(out.length < 20, `${out.length} points`);
  for (let i = 1; i < out.length; i++) assert.ok(modern.geom.dist(out[i - 1], out[i]) >= rules.minSeg, "side under minSeg");
  for (const p of stroke) {
    let d = Infinity;
    for (let i = 1; i < out.length; i++) d = Math.min(d, modern.geom.closestOnSeg(p, out[i - 1], out[i]).d);
    assert.ok(d <= rules.maxDev + 1e-9, `deviation ${d}`);
  }
});

test("gaps: welded, fused, closed per animal, or reported between elements", () => {
  const trunk = (x: number) => ({ t: "circle" as const, x, y: 100, r: 6 });
  const w = { min: 30, max: 60 };
  // one gesture, gap 8: welded and fused into one shape
  let s = handScene([[trunk(100), trunk(120)]], w);
  assert.equal(s.footprint.stats.merged, 1);
  assert.equal(s.footprint.capsules.length, 1);
  assert.equal(s.footprint.capsules[0].gap, 0);
  // one gesture, gap 20 (under the smallest width): one shape for everyone
  s = handScene([[trunk(100), trunk(132)]], w);
  assert.equal(s.footprint.stats.merged, 1);
  assert.ok(s.footprint.capsules.every((c) => c.gap === 0));
  // one gesture, gap 40: a closer that only animals wider than 40 feel
  s = handScene([[trunk(100), trunk(152)]], w);
  assert.equal(s.footprint.stats.merged, 0);
  const closers = s.footprint.capsules.filter((c) => c.link);
  assert.equal(closers.length, 1);
  assert.ok(Math.abs(closers[0].gap - 40) < 1e-9);
  // the same with sheep only (max width 30): nothing to close
  s = handScene([[trunk(100), trunk(152)]], { min: 30, max: 30 });
  assert.equal(s.footprint.capsules.filter((c) => c.link).length, 0);
  // two elements, gap 20: reported, not closed
  s = handScene([[trunk(100)], [trunk(132)]], w);
  assert.equal(s.footprint.capsules.length, 2);
  assert.equal(s.footprint.flags.length, 1);
  assert.equal(s.footprint.flags[0].kind, "narrowGap");
  assert.ok(Math.abs(s.footprint.flags[0].d - 20) < 1e-9);
  // three in a row: the outer pair is not a gap of its own (the middle one is in the way)
  s = handScene([[trunk(100), trunk(152), trunk(204)]], w);
  assert.equal(s.footprint.capsules.filter((c) => c.link).length, 2);
});

test("lines: sharp corners filled, pockets closed, pen entrances never closed", () => {
  const w = { min: 30, max: 30 };
  // a corner of about 30 degrees
  let s = handScene([[{ t: "line", pts: [{ x: 0, y: 100 }, { x: 200, y: 100 }, { x: 30, y: 2 }], rad: 2 }]], w, "fence");
  assert.equal(s.footprint.stats.corners, 1);
  // a U with an opening of 20 and a depth of 80
  s = handScene([[{ t: "line", pts: [{ x: 100, y: 100 }, { x: 100, y: 180 }, { x: 124, y: 180 }, { x: 124, y: 100 }], rad: 2 }]], w, "fence");
  const pocket = s.footprint.capsules.filter((c) => c.link);
  assert.equal(pocket.length, 1);
  assert.ok(pocket[0].gap > 19 && pocket[0].gap < 21);
  // the same shape as a pen: reported only
  s = handScene([[{ t: "line", pts: [{ x: 100, y: 100 }, { x: 100, y: 180 }, { x: 124, y: 180 }, { x: 124, y: 100 }], rad: 2, pen: true }]], w, "pen");
  assert.equal(s.footprint.capsules.filter((c) => c.link).length, 0);
  assert.equal(s.footprint.flags[0]?.kind, "penNarrow");
});

test("a nearly straight row of hives is one capsule; ponds and mud have none", () => {
  const ctx = { passW: 30 };
  const hives = modern.generateModel({ kind: "hives", shape: 3, look: 4, p: modern.cleanParams("hives", { pts: [{ x: 100, y: 100 }, { x: 230, y: 100 }] }) }, ctx);
  assert.equal(hives.foot.length, 1);
  assert.equal(hives.foot[0].t, "capsule");
  for (const kind of ["pond", "mud"] as const) {
    const m = modern.generateModel({ kind, shape: 5, look: 6, p: modern.cleanParams(kind, { x: 200, y: 200, r: 50 }) }, ctx);
    assert.equal(m.foot.length, 0);
  }
});

test("the pen entrance is never narrower than the passable width", () => {
  for (const passW of [30, 40, 60]) {
    const pen = modern.generateModel({ kind: "pen", shape: 1, look: 2, p: modern.cleanParams("pen", { x: 200, y: 200, r: 90, a: 0, o: 10 }) }, { passW });
    assert.ok(pen.gate >= passW, `gate ${pen.gate} under ${passW}`);
  }
});

// ---------------------------------------------------------------- engine

test("the grid gives exactly the results of walking every capsule", () => {
  const levels = [busyLevel(), allKindsLevel(), ...[12, 25, 30, 39].map((i) => modern.convertClassicLevel(pack.levels[i], catalog).level)];
  for (const level of levels) {
    const scene = modern.buildScene(level, catalog);
    const a = new modern.ModernWorld(level, catalog, 2, "touch", 11, { scene });
    const b = new modern.ModernWorld(level, catalog, 2, "touch", 11, { scene, grid: false });
    for (let i = 0; i < 400; i++) {
      a.step(input(i));
      b.step(input(i));
    }
    const pos = (w: modern.ModernWorld) => [...w.sheep, ...w.dogs].flatMap((s) => [s.position.x, s.position.y, s.orientation]);
    assert.deepEqual(pos(a), pos(b), level.name);
  }
});

test("converted levels play: no NaN, and no animal ever inside a capsule it feels", () => {
  for (const l of pack.levels) {
    const { level } = modern.convertClassicLevel(l, catalog);
    const scene = modern.buildScene(level, catalog);
    const w = new modern.ModernWorld(level, catalog, 2, "touch", 7, { scene });
    const caps = scene.footprint.capsules;
    for (let i = 0; i < 450; i++) {
      w.step(input(i));
      for (const a of [...w.sheep, ...w.dogs]) {
        assert.ok(Number.isFinite(a.position.x) && Number.isFinite(a.position.y), `level ${l.number}: NaN`);
        const pw = w.passWidth(a);
        for (const c of caps) {
          if (c.upper !== a.upper || c.gap >= pw) continue;
          const d = modern.geom.distToSeg(a.position.x, a.position.y, c.x1, c.y1, c.x2, c.y2);
          assert.ok(d >= c.r + a.r - 1e-9, `level ${l.number}, step ${i}: an animal inside a capsule`);
        }
      }
    }
  }
});

test("a wood with 40-point gaps lets a sheep through and stops a cow, without wedging it", () => {
  const trunks = Array.from({ length: 8 }, (_, i) => ({ t: "circle" as const, x: 10 + i * 50, y: 240, r: 5 }));
  const scene = handScene([trunks], { min: 30, max: 60 }, "wood");
  assert.equal(scene.footprint.capsules.filter((c) => c.link && Math.abs(c.gap - 40) < 1e-9).length, 7);
  for (const kind of ["sheep", "cow"] as const) {
    const level = {
      ...modern.newModernLevel("wood"), elements: [],
      animals: [{ kind, x: 160, y: 150, a: 1.57 }, { kind: "sheep" as const, x: 20, y: 20, a: 0 }],
      dogs: [{ x: 160, y: 60, a: 1.57 }],
    };
    const w = new modern.ModernWorld(level, catalog, 2, "touch", 3, { scene });
    const a = w.sheep[0];
    let lowest = 0;
    for (let i = 0; i < 900; i++) {
      // the dog keeps just behind the animal and drives it down
      w.step({ pressed: true, screen: { x: a.position.x + w.offset.x, y: a.position.y - 30 + w.offset.y } });
      lowest = Math.max(lowest, a.position.y);
    }
    if (kind === "sheep") assert.ok(lowest > 300, `the sheep did not pass (${lowest})`);
    else assert.ok(lowest < 240 - 5 - a.r + 0.5, `the cow got into the wood (${lowest})`);
  }
});

test("the new animals are in the catalog; the wolf stands still", () => {
  const cat = modern.modernCatalog(catalog);
  for (const k of modern.ANIMAL_KINDS) {
    assert.ok(cat.sheep[k]?.params, `${k}: no behaviour`);
    assert.ok(cat.sheep[k].r > 0);
  }
  assert.equal(cat.sheep.ram.r, 12);
  assert.equal(cat.sheep.ram.big, false);
  assert.equal(cat.sheep.donkey.big, true);
  assert.equal(cat.sheep["hen-white"].images.body, "gallina-bianca_body.png");
  assert.equal(cat.sheep["cow:2"].images.body, "cow3_body.png");
  assert.equal(modern.passWidthFor(cat.sheep.cow.r), 60);
  assert.equal(modern.passWidthFor(cat.sheep.sheep.r), 30);
  const level = { ...modern.newModernLevel("wolf"), animals: [...modern.newModernLevel("x").animals, { kind: "wolf" as const, x: 250, y: 250, a: 1 }] };
  const w = new modern.ModernWorld(level, catalog, 2, "touch", 1);
  assert.equal(w.sheep[0].orientation, level.animals[0].a, "animals start with their heading");
  const wolf = w.sheep[w.kinds.indexOf("wolf")];
  for (let i = 0; i < 200; i++) w.step(input(i));
  assert.deepEqual(wolf.position, { x: 250, y: 250 });
  assert.equal(w.objectiveNumber, 5, "the wolf need not be penned");
});

// ---------------------------------------------------------------- conversion and checks

test("the 40 classic levels convert 1:1", () => {
  for (const l of pack.levels) {
    const { level, report } = modern.convertClassicLevel(l, catalog);
    assert.deepEqual(modern.sanitizeModernLevel(JSON.parse(JSON.stringify(level))), level, `level ${l.number}: not clean`);
    for (const n of report.notes.filter((n) => n.kind === "dropped")) {
      assert.equal(n.what, "segment of zero length", `level ${l.number}: dropped ${n.what}`);
    }
    const mills = level.elements.filter((e) => e.kind === "mill").map((e) => e.p);
    assert.deepEqual(mills, l.number === 40 ? [{ x: 445, y: 216, r: 70.1, rot: 0, exact: true }] : [], `level ${l.number}: windmills`);
    const scene = modern.buildScene(level, catalog);
    const f = scene.footprint;
    // every segment and circle of 2010 is one capsule, with the same points (to the tenth)
    const lower = l.linearObstacles.filter((o) => Math.hypot(o.x2 - o.x1, o.y2 - o.y1) >= 0.5);
    assert.equal(f.capsules.length, lower.length + l.circularObstacles.length, `level ${l.number}`);
    assert.equal(f.capsules.filter((c) => c.link).length, 0, `level ${l.number}: closers in a 2010 copy`);
    const key = (x1: number, y1: number, x2: number, y2: number) => {
      const a = `${x1.toFixed(1)},${y1.toFixed(1)}`;
      const b = `${x2.toFixed(1)},${y2.toFixed(1)}`;
      return a < b ? `${a} ${b}` : `${b} ${a}`;
    };
    const have = new Set(f.capsules.filter((c) => c.x1 !== c.x2 || c.y1 !== c.y2).map((c) => key(c.x1, c.y1, c.x2, c.y2)));
    for (const o of lower) {
      if (o.upper) continue;
      assert.ok(have.has(key(o.x1, o.y1, o.x2, o.y2)), `level ${l.number}: segment ${o.x1},${o.y1} ${o.x2},${o.y2} lost`);
    }
    // the walls are as thick as they are drawn (D70), and nobody starts inside one
    for (const c of f.capsules) if (scene.models[c.group].kind === "wall") assert.equal(c.r, modern.HALF_W.wall);
    const issues = modern.validateModernLevel(level, catalog, scene);
    assert.deepEqual(issues.filter((i) => i.severity === "error" || /nreachable/.test(i.code)), [], `level ${l.number}`);
    level.animals.forEach((a, i) => {
      const moved = Math.hypot(a.x - l.sheep[i].x, a.y - l.sheep[i].y);
      assert.ok(moved < (l.number === 7 ? 4 : 0.1), `level ${l.number}: animal ${i} moved by ${moved}`);
    });
    assert.equal(f.goals.length, l.objectives.length);
    assert.equal(f.foods.length, l.foods.length);
    assert.equal(level.animals.length, l.sheep.length);
    assert.equal(f.streams.reduce((s, st) => s + st.pts.length - 1, 0), l.sliders.length, `level ${l.number}: sliders`);
    assert.equal(f.gates.length, l.gates.length);
  }
});

test("levels of the F4 editor convert, decorations included", () => {
  const decorations = JSON.parse(readFileSync(new URL("../levels/decorations.json", import.meta.url), "utf8"));
  const cat = { ...catalog, decorations: decorations.decorations ?? decorations };
  const base = structuredClone(pack.levels[2]);
  base.decorations = Object.keys(cat.decorations).map((type, i) => ({ type, x: 100 + (i % 8) * 100, y: 100 + Math.floor(i / 8) * 120, angle: 0, scale: 0.6, solid: i % 5 !== 0 }));
  base.size = { x: 1024, y: 1024 };
  base.circularObstacles.push({ x: 900, y: 900, r: 14, type: "1", upper: false, look: "tree" });
  const { level, report } = modern.convertClassicLevel(base, cat);
  assert.ok(level.elements.some((e) => e.kind === "tree"));
  assert.ok(level.elements.some((e) => e.kind === "bridge"));
  assert.ok(level.elements.some((e) => e.kind === "trough"));
  assert.ok(level.elements.some((e) => e.kind === "flowers"));
  assert.ok(report.notes.length > 0);
  const w = new modern.ModernWorld(level, catalog, 2, "touch", 1);
  for (let i = 0; i < 100; i++) w.step(input(i));
});

test("the checks of a modern level", () => {
  const codes = (l: modern.ModernLevel, scene?: modern.Scene) => modern.validateModernLevel(l, catalog, scene).map((i) => i.code);
  assert.deepEqual(codes(modern.newModernLevel("ok")).filter((c) => c !== "penSmall"), []);
  const empty = { ...modern.newModernLevel("empty"), elements: [], animals: [], dogs: [] };
  assert.ok(codes(empty).includes("noDog") && codes(empty).includes("noPen") && codes(empty).includes("noSheep"));
  // trunks 40 apart across the field, a pen under them: sheep and pigs (width 40) pass, a donkey (50) does not, a cow need not
  const trunks = Array.from({ length: 8 }, (_, i) => ({ t: "circle" as const, x: 10 + i * 50, y: 240, r: 5 }));
  const scene = handScene([trunks, [{ t: "goal", x: 160, y: 400, r: 60 }]], { min: 30, max: 60 }, "wood");
  const level = {
    ...modern.newModernLevel("classes"), elements: [],
    animals: [{ kind: "sheep" as const, x: 100, y: 100, a: 0 }, { kind: "pig" as const, x: 200, y: 100, a: 0 }, { kind: "donkey" as const, x: 260, y: 100, a: 0 }, { kind: "cow" as const, x: 60, y: 160, a: 0 }],
    dogs: [{ x: 160, y: 50, a: 0 }],
  };
  const issues = modern.validateModernLevel(level, catalog, scene);
  const unreachable = issues.filter((i) => i.code === "unreachable");
  assert.deepEqual(unreachable.map((i) => i.kind), ["donkey"]);
  assert.ok(!issues.some((i) => i.code === "dogUnreachable"));
});

// ---------------------------------------------------------------- the defects of 2010 corrected (section 10 of the plan)

const field = (o: Partial<modern.ModernLevel>): modern.ModernLevel => ({
  ...modern.newModernLevel("defects"), size: { x: 1200, y: 1200 }, timeForGold: [900, 900, 900], elements: [], animals: [], dogs: [], bonuses: [], ...o,
});
const element = (id: number, kind: modern.ElementKind, p: Record<string, unknown>) => ({ id, kind, shape: 5, look: 5, p: modern.cleanParams(kind, p) }) as modern.Element;
const finger = (w: modern.ModernWorld, x: number, y: number) => ({ pressed: true, screen: { x: x + w.offset.x, y: y + w.offset.y } });
const rest = { pressed: false };

test("A1: animals stay in the pen when left alone, and a dog inside drives them out", () => {
  const spots = [[-20, -20], [20, -20], [0, 10], [-25, 15], [25, 15]];
  for (const d of [1, 2, 3] as const) {
    let stay = 0;
    let out = 0;
    for (let seed = 1; seed <= 4; seed++) {
      for (const inside of [true, false]) {
        const level = field({
          elements: [element(1, "pen", { x: 600, y: 600, r: 80, a: 1.571, o: 54 })],
          animals: [...spots.map(([x, y]) => ({ kind: "sheep" as const, x: 600 + x, y: 600 + y, a: 0 })), { kind: "sheep", x: 100, y: 1100, a: 0 }],
          dogs: [inside ? { x: 600, y: 550, a: 0 } : { x: 100, y: 100, a: 0 }],
        });
        const w = new modern.ModernWorld(level, catalog, d, "touch", seed);
        for (let i = 0; i < 300; i++) w.step(inside ? finger(w, 600 + 45 * Math.cos(i / 12 - 1.57), 580 + 45 * Math.sin(i / 12 - 1.57)) : rest);
        const n = w.sheep.slice(0, 5).filter((s) => s.inObjective).length;
        if (inside) out += 5 - n;
        else stay += n;
      }
    }
    assert.ok(stay >= 16, `difficulty ${d}: only ${stay} of 20 stay`);
    assert.ok(out >= 14, `difficulty ${d}: only ${out} of 20 go out`);
  }
});

test("A2: an animal alone does not walk in circles", () => {
  let turns = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const w = new modern.ModernWorld(field({ animals: [{ kind: "sheep", x: 600, y: 600, a: 0 }], dogs: [{ x: 50, y: 50, a: 0 }] }), catalog, 2, "touch", seed);
    let sum = 0;
    for (let i = 0; i < 900; i++) {
      const before = w.sheep[0].orientation;
      w.step(rest);
      const d = w.sheep[0].orientation - before;
      sum += Math.atan2(Math.sin(d), Math.cos(d));
    }
    turns += Math.abs(sum) / (2 * Math.PI) / 20;
  }
  assert.ok(turns < 1.2, `${turns} turns in 30 s`);
});

test("A4: a sheep and a cow side by side move apart", () => {
  const w = new modern.ModernWorld(field({ animals: [{ kind: "cow", x: 600, y: 600, a: 0 }, { kind: "sheep", x: 640, y: 600, a: 3.14 }], dogs: [{ x: 50, y: 50, a: 0 }] }), catalog, 2, "touch", 3);
  const gap = () => Math.hypot(w.sheep[0].position.x - w.sheep[1].position.x, w.sheep[0].position.y - w.sheep[1].position.y) - w.sheep[0].r - w.sheep[1].r;
  for (let i = 0; i < 90; i++) w.step(rest);
  assert.ok(gap() > 10, `still ${gap()} apart`);
});

test("A5: a dog left still next to a wall stays there", () => {
  const w = new modern.ModernWorld(field({
    elements: [element(1, "wall", { pts: [{ x: 300, y: 600 }, { x: 900, y: 600 }], sharp: true })],
    animals: [{ kind: "sheep", x: 100, y: 1100, a: 0 }], dogs: [{ x: 600, y: 579, a: 0 }],
  }), catalog, 2, "touch", 1);
  for (let i = 0; i < 60; i++) w.step(rest);
  assert.deepEqual(w.dogs[0].position, { x: 600, y: 579 });
});

test("B4 and B7: the dog takes the bone by touching it, and the last step can win", () => {
  const w = new modern.ModernWorld(field({
    elements: [element(1, "pen", { x: 600, y: 600, r: 80, a: 1.571, o: 54 })],
    animals: [{ kind: "sheep", x: 600, y: 600, a: 0 }, { kind: "sheep", x: 900, y: 900, a: 0 }],
    dogs: [{ x: 100, y: 100, a: 0 }], bonuses: [{ points: Array.from({ length: 5 }, () => ({ x: 125, y: 100 })) }],
  }), catalog, 2, "touch", 1);
  const limit = w.timeLimit;
  Object.assign(w.bonuses[0], { active: true, position: { x: 125, y: 100 } });
  w.step(rest);
  assert.equal(w.timeLimit, limit + 60);
  w.sheep[1].position = { x: 600, y: 570 };
  w.timeLimit = w.seconds + 1 / 30;
  w.step(rest);
  assert.equal(w.outcome, "success");
});

test("the view changes only the camera, which never shows past the edge", () => {
  const level = busyLevel();
  const scene = modern.buildScene(level, catalog);
  const small = new modern.ModernWorld(level, catalog, 2, "touch", 5, { scene });
  const wide = new modern.ModernWorld(level, catalog, 2, "touch", 5, { scene, view: { x: 700, y: 330 } });
  for (let i = 0; i < 300; i++) {
    const p = { x: level.size.x * (0.5 + 0.45 * Math.sin(i / 40)), y: level.size.y * (0.5 + 0.45 * Math.cos(i / 55)) };
    for (const w of [small, wide]) {
      w.step(finger(w, p.x, p.y));
      for (const k of ["x", "y"] as const) {
        if (w.size[k] <= w.view[k]) assert.equal(w.offset[k], (w.view[k] - w.size[k]) / 2);
        else assert.ok(w.offset[k] <= 0 && w.offset[k] >= w.view[k] - w.size[k]);
      }
    }
  }
  const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6);
  small.sheep.forEach((s, i) => { near(s.position.x, wide.sheep[i].position.x); near(s.position.y, wide.sheep[i].position.y); });
});
