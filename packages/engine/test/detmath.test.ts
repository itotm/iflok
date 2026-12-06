import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { World, detmath, type Difficulty, type LevelPack } from "../src/index.ts";

const { sin, cos, sincos, sc, atan2, log, exp, pow, powLog } = detmath;

// small deterministic generator for the samples
function sampler(seed: number): () => number {
  let s = seed | 0;
  return () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) | 0), (s >>> 0) / 2 ** 32);
}

// V8 implements Math.sin, cos, atan2, log and exp with the same fdlibm code:
// on Node the results must match bit for bit (on other engines they may not,
// which is the reason for detmath)
test("sin, cos, atan2, log and exp match V8's Math.* bit for bit", () => {
  const rnd = sampler(1);
  for (let i = 0; i < 200_000; i++) {
    const x = (rnd() * 2 - 1) * [1, 10, 1000, 1e5][i & 3]!;
    const y = (rnd() * 2 - 1) * [1, 1e-3, 100, 1e6][(i >> 2) & 3]!;
    assert.equal(sin(x), Math.sin(x), `sin(${x})`);
    assert.equal(cos(x), Math.cos(x), `cos(${x})`);
    assert.equal(atan2(y, x), Math.atan2(y, x), `atan2(${y}, ${x})`);
    const p = Math.abs(x) + 1e-9;
    assert.equal(log(p), Math.log(p), `log(${p})`);
    const e = y / 2000;
    assert.equal(exp(e), Math.exp(e), `exp(${e})`);
  }
  const special = [0, -0, 1, -1, Math.PI / 2, Math.PI, -Math.PI, 1e-30, Infinity, -Infinity, NaN];
  for (const x of special) {
    assert.ok(Object.is(sin(x), Math.sin(x)) && Object.is(cos(x), Math.cos(x)), `sin/cos(${x})`);
    for (const y of special) assert.ok(Object.is(atan2(y, x), Math.atan2(y, x)), `atan2(${y}, ${x})`);
  }
});

test("pow: integer exponents multiply, fractional ones stay within 1e-14 of Math.pow", () => {
  assert.equal(pow(3, 0), 1);
  assert.equal(pow(3, 2), 9);
  assert.equal(pow(1.1, 3), 1.1 * 1.1 * 1.1);
  assert.equal(pow(2, -2), 0.25);
  assert.equal(pow(0, 2.5), 0);
  assert.equal(pow(0, -2.5), Infinity);
  assert.ok(Number.isNaN(pow(-2, 0.5)));
  const rnd = sampler(2);
  for (let i = 0; i < 100_000; i++) {
    const x = 0.01 + rnd() * 1000;
    const n = 1.8 + rnd() * 2.6; // the classic exponents 2..4, varied ±10%
    assert.ok(Math.abs(pow(x, n) / Math.pow(x, n) - 1) < 1e-14, `pow(${x}, ${n})`);
  }
});

test("sincos and powLog give the same values as sin, cos and pow", () => {
  const rnd = sampler(3);
  for (let i = 0; i < 100_000; i++) {
    const x = (rnd() * 2 - 1) * [0.5, 4, 100, 1e4][i & 3]!;
    sincos(x);
    assert.ok(Object.is(sc.sin, sin(x)) && Object.is(sc.cos, cos(x)), `sincos(${x})`);
    const d = 0.01 + rnd() * 500;
    const n = i % 5 === 0 ? 2 : 1.8 + rnd() * 2.6;
    assert.equal(powLog(d, log(d), n), pow(d, n), `powLog(${d}, ${n})`);
  }
  for (const x of [0, -0, 1e-30, Infinity, NaN]) {
    sincos(x);
    assert.ok(Object.is(sc.sin, sin(x)) && Object.is(sc.cos, cos(x)), `sincos(${x})`);
  }
});

// Fingerprint of the classic simulation: 40 levels × 3 difficulties × 600
// steps with scripted input, hashed bit by bit. The classic mode is locked, so
// this number must not change; it was also checked to be the same on
// JavaScriptCore (Bun), where Math.* gives different results, and inside
// Firefox (SpiderMonkey) and Chromium (V8) on 6/12/2026. If a change to
// the engine is meant to alter the classic behaviour, update it consciously.
const CLASSIC_FINGERPRINT = 467418198;

test("the classic simulation gives the same fingerprint", () => {
  const pack = JSON.parse(readFileSync(new URL("../levels/classic.json", import.meta.url), "utf8")) as LevelPack;
  const f = new Float64Array(1);
  const u = new Uint32Array(f.buffer);
  let h = 0;
  const mix = (v: number) => {
    f[0] = v;
    h = (Math.imul(h ^ u[0]!, 0x9e3779b1) ^ u[1]!) | 0;
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) | 0;
  };
  for (const level of pack.levels) {
    for (const d of [1, 2, 3] as Difficulty[]) {
      const w = new World(level, pack.catalog, d, "touch", level.number * 10 + d);
      for (let i = 0; i < 600 && w.outcome === "playing"; i++) {
        w.step({ pressed: i % 120 < 80, screen: { x: 160 + 120 * Math.sign((((i / 40) | 0) % 2) - 0.5), y: 120 + ((i * 3) % 240) } });
      }
      for (const a of [...w.sheep, ...w.dogs]) {
        mix(a.position.x);
        mix(a.position.y);
      }
    }
  }
  assert.equal(h, CLASSIC_FINGERPRINT);
});
