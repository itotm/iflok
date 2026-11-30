import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FrameCollector, base45Decode, base45Encode, copyLevel, encodeFrames, newLevel, LevelError, type LevelPack } from "../src/index.ts";

const pack = JSON.parse(readFileSync(new URL("../levels/classic.json", import.meta.url), "utf8")) as LevelPack;
const catalog = pack.catalog;

test("base45 as RFC 9285", () => {
  const enc = (s: string) => base45Encode(new TextEncoder().encode(s));
  assert.equal(enc("AB"), "BB8");
  assert.equal(enc("Hello!!"), "%69 VD92EX0");
  assert.equal(enc("base-45"), "UJCLQE7W581");
  assert.equal(new TextDecoder().decode(base45Decode("QED8WEX0")), "ietf!");
  for (let n = 0; n < 40; n++) {
    const bytes = Uint8Array.from({ length: n }, (_, i) => (i * 97 + n) & 0xff);
    assert.deepEqual(base45Decode(base45Encode(bytes)), bytes);
  }
  assert.throws(() => base45Decode("GGW"), LevelError); // 65535 < value
  assert.throws(() => base45Decode("ab"), LevelError);
});

test("frames: alphanumeric only, any order, repeated, the level back", async () => {
  const level = copyLevel(pack.levels[38], "Livello 39"); // the largest classic level
  const frames = await encodeFrames([level]);
  assert.ok(frames.length >= 5 && frames.length <= 12, `${frames.length}`);
  for (const f of frames) {
    assert.match(f, /^[0-9A-Z $%*+\-./:]+$/);
    assert.ok(f.length <= 395, `${f.length}`); // QR version 10, correction L, alphanumeric
  }
  const c = new FrameCollector();
  const order = [...frames.keys()].reverse();
  for (const i of order.slice(0, -1)) assert.ok(c.add(frames[i]));
  assert.ok(c.add(frames[order[1]])); // a frame seen twice
  assert.equal(c.complete, false);
  assert.ok(!c.add("https://example.org/#l/abc"));
  assert.ok(c.add(frames[order.at(-1)!]));
  assert.equal(c.complete, true);
  const [back] = await c.levels(catalog);
  assert.equal(back.name, "Livello 39");
  assert.equal(back.sliders.length, level.sliders.length);
});

test("frames: several levels; a new sending starts over; damage is found", async () => {
  const levels = [newLevel("uno"), newLevel("due"), copyLevel(pack.levels[5], "sei")];
  const frames = await encodeFrames(levels, 60);
  const c = new FrameCollector();
  const other = await encodeFrames([newLevel("altro")], 60);
  c.add(other[0]);
  for (const f of frames) c.add(f);
  assert.equal(c.progress.count, frames.length);
  assert.deepEqual((await c.levels(catalog)).map((l) => l.name), ["uno", "due", "sei"]);
  // a frame with other data under the same header
  const bad = new FrameCollector();
  frames.forEach((f, i) => bad.add(i === 0 ? f.slice(0, -3) + (f.endsWith("000") ? "100" : "000") : f));
  await assert.rejects(bad.levels(catalog), LevelError);
  // the damaged sending starts over: the next loop, read well, gives the levels
  assert.equal(bad.complete, false);
  for (const f of frames) bad.add(f);
  assert.deepEqual((await bad.levels(catalog)).map((l) => l.name), ["uno", "due", "sei"]);
});
