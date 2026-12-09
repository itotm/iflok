// Sample modern levels for the tests: one element of every kind, and a busy
// level (a painted wood, scattered rocks, walls, a stream with a bridge, ponds
// and a large flock), all with fixed seeds.

import { modern } from "../src/index.ts";

type Kind = modern.ElementKind;

const wave = (x0: number, y0: number, x1: number, y1: number, n: number, amp: number, k = 3): { x: number; y: number }[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const l = Math.sqrt(dx * dx + dy * dy);
    const s = amp * Math.sin(t * Math.PI * k);
    return { x: x0 + dx * t - (dy / l) * s, y: y0 + dy * t + (dx / l) * s };
  });

/** one element of every kind, in a 1024 x 1024 field */
export function allKindsElements(): modern.Element[] {
  const list: [Kind, Record<string, unknown>][] = [
    ["tree", { x: 80, y: 80, r: 28, sp: "broad" }],
    ["tree", { x: 150, y: 80, r: 24, sp: "fir", rot: 0.4 }],
    ["tree", { x: 220, y: 80, r: 30, sp: "bare" }],
    ["wood", { pts: wave(300, 100, 600, 140, 12, 20), w: 110, rmin: 16, rmax: 34, sp: "broad", gap: 30 }],
    ["rock", { x: 700, y: 80, r: 18 }],
    ["rocks", { pts: wave(760, 80, 980, 200, 10, 15), w: 60, rmin: 6, rmax: 22, gap: 30 }],
    ["flowers", { pts: wave(80, 200, 260, 220, 8, 10), w: 60 }],
    ["wall", { pts: wave(60, 300, 400, 330, 40, 12, 2) }],
    ["fence", { pts: [{ x: 450, y: 300 }, { x: 600, y: 300 }, { x: 600, y: 420 }], sharp: true }],
    ["hedge", { pts: wave(650, 300, 950, 380, 30, 25, 1.5) }],
    ["stream", { pts: wave(40, 520, 980, 560, 40, 30, 2), force: 2 }],
    ["bridge", { pts: [{ x: 500, y: 480 }, { x: 500, y: 620 }], w: 44 }],
    ["pond", { x: 150, y: 700, r: 60 }],
    ["pond", { pts: wave(200, 700, 330, 760, 6, 10), w: 90 }],
    ["mud", { x: 420, y: 720, r: 40 }],
    ["hay", { x: 560, y: 700, r: 16, food: 40, solid: true }],
    ["pen", { x: 820, y: 860, r: 90, a: 3.14, o: 54 }],
    ["mill", { x: 640, y: 720, r: 40 }],
    ["barn", { x: 760, y: 700, r: 50, rot: 0.3 }],
    ["well", { x: 900, y: 680, r: 18 }],
    ["trough", { x: 80, y: 860, r: 24, rot: 1 }],
    ["cart", { x: 160, y: 860, r: 26 }],
    ["log", { pts: [{ x: 220, y: 840 }, { x: 300, y: 880 }] }],
    ["hives", { pts: [{ x: 340, y: 860 }, { x: 440, y: 864 }] }],
    ["pumpkins", { pts: wave(460, 860, 560, 880, 4, 6), w: 50 }],
    ["scarecrow", { x: 600, y: 860, r: 20 }],
    ["sign", { x: 660, y: 860, r: 16 }],
    ["washing", { pts: [{ x: 360, y: 940 }, { x: 480, y: 950 }] }],
  ];
  return list.map(([kind, p], i) => ({ id: i + 1, kind, shape: 1000 + i * 7919, look: 5000 + i * 104729, p: modern.cleanParams(kind, p) }) as modern.Element);
}

export function allKindsLevel(): modern.ModernLevel {
  return modern.sanitizeModernLevel({
    v: 1, gen: 1, id: "all-kinds", name: "All kinds", size: { x: 1024, y: 1024 }, timeForGold: [60, 50, 40], music: "back2",
    elements: allKindsElements(),
    animals: [
      ...[0, 1, 2, 3, 4, 5].map((i) => ({ kind: "sheep", x: 120 + i * 25, y: 420, a: 0 })),
      { kind: "cow", x: 300, y: 440, a: 1, v: 1 }, { kind: "pig", x: 360, y: 420, a: 2 }, { kind: "wolf", x: 950, y: 460, a: 3 },
    ],
    dogs: [{ x: 60, y: 460, a: 0 }],
    bonuses: [{ points: [{ x: 100, y: 980 }, { x: 200, y: 980 }, { x: 300, y: 980 }, { x: 400, y: 980 }, { x: 500, y: 980 }] }],
  });
}

/** a busy level: a big painted wood, scattered rocks, walls, a stream with a bridge, ponds, 45 animals */
export function busyLevel(): modern.ModernLevel {
  const el: [Kind, Record<string, unknown>][] = [
    ["wood", { pts: wave(60, 120, 900, 180, 30, 50, 2), w: 140, rmin: 16, rmax: 34, sp: "broad", gap: 30 }],
    ["wood", { pts: wave(80, 820, 500, 900, 20, 30, 1), w: 120, rmin: 14, rmax: 30, sp: "fir", gap: 30 }],
    ["rocks", { pts: wave(600, 930, 980, 980, 20, 15, 2), w: 50, rmin: 6, rmax: 22, gap: 30 }],
    ["rocks", { pts: wave(60, 300, 400, 380, 16, 20, 1), w: 70, rmin: 6, rmax: 18, gap: 30 }],
    ["wall", { pts: wave(450, 300, 980, 330, 50, 15, 3) }],
    ["fence", { pts: [{ x: 60, y: 640 }, { x: 300, y: 640 }, { x: 300, y: 700 }] , sharp: true }],
    ["hedge", { pts: wave(620, 590, 980, 610, 30, 10, 1) }],
    ["stream", { pts: wave(20, 520, 1000, 470, 40, 25, 2), force: 2 }],
    ["bridge", { pts: [{ x: 500, y: 420 }, { x: 500, y: 570 }], w: 44 }],
    ["pond", { x: 180, y: 760, r: 50 }],
    ["mud", { x: 420, y: 650, r: 40 }],
    ["pen", { x: 800, y: 760, r: 120, a: 3.14, o: 64 }],
    ["hay", { x: 600, y: 700, r: 16, food: 50, solid: true }],
  ];
  const animals: Record<string, unknown>[] = [];
  for (let i = 0; i < 40; i++) animals.push({ kind: i % 9 === 0 ? "blacksheep" : "sheep", x: 330 + (i % 10) * 24, y: 590 + Math.floor(i / 10) * 24, a: 0 });
  animals.push({ kind: "cow", x: 450, y: 760, a: 0 }, { kind: "cow", x: 520, y: 760, a: 0, v: 2 }, { kind: "pig", x: 600, y: 640, a: 0 }, { kind: "goat", x: 360, y: 760, a: 0 });
  return modern.sanitizeModernLevel({
    v: 1, gen: 1, id: "busy", name: "Busy", size: { x: 1024, y: 1024 }, timeForGold: [90, 80, 70],
    elements: el.map(([kind, p], i) => ({ id: i + 1, kind, shape: 77 + i * 31337, look: 99 + i * 7, p })),
    animals,
    dogs: [{ x: 60, y: 600, a: 0 }],
    bonuses: [],
  });
}
