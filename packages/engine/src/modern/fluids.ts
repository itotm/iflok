// Ponds and mud: the blobs of all the pond elements of a level that touch
// become one shape, and so do those of the mud (a field with a smooth minimum,
// contoured by marching squares, cells of 3 points). Like the groups of the
// footprint this is derived: in the data the elements stay separate. A patch
// carries its outline (with holes), the inner ring of the mud, the details
// laid out on it from the look seeds of its members (ripples, reeds, lilies,
// mud spots) and the zone polygon the engine tests (at most 24 vertices).
// Deterministic like the rest: Float32Array, sqrt and detmath only.

import type { Point } from "../level.ts";
import { atan2 } from "../detmath.ts";
import { FOOTPRINT_RULES } from "./rules.ts";
import { TAU, bboxPts, chaikin, clamp, dist, polyArea, polyCentroid, polyLen, pointInPoly, rdpClosed } from "./geom.ts";
import { blobRadius, type Blob, type WaterModel } from "./nature.ts";
import { rng, subSeed } from "./random.ts";

export const FUSE = { k: 22, cs: 3, insetMud: 7, maxZoneVerts: 24 } as const;

export interface FluidPatch {
  z: "pond" | "mud";
  /** the outline of the fused shape */
  outer: Point[];
  holes: Point[][];
  /** mud only: the darker inner ring(s), FUSE.insetMud inside the edge */
  inner: Point[][];
  /** ids of the elements whose blobs make it */
  members: number[];
  /** the polygon of the engine (outline simplified to at most FUSE.maxZoneVerts vertices, holes too) */
  zone: { outer: Point[]; holes: Point[][] };
  /** true when every blob of it is a plain circle (2010 copy): the engine then uses the circles */
  exact: boolean;
  c: Point;
  meanR: number;
  det: {
    ripples: Point[][];
    reeds: (Point & { r: number; rot: number })[];
    lilies: (Point & { r: number; a: number })[];
    spots: (Point & { r: number; l: boolean })[];
  };
}

/** polynomial smooth minimum: blobs closer than about k/2 join, the joins get rounded */
function smin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - (h * h * k) / 4;
}

/** closed contours of a grid field at level th (inside where value < th) */
function marchingSquares(F: Float32Array, nx: number, ny: number, x0: number, y0: number, cs: number, th: number): Point[][] {
  const W = nx + 1;
  const V = (i: number, j: number) => F[j * W + i] - th;
  const P = new Map<number, Point>();
  const link = new Map<number, number[]>();
  const ek = (i: number, j: number, v: number) => (j * W + i) * 2 + v; // v 0: edge to the right of node (i, j); 1: below it
  const point = (k: number) => {
    if (P.has(k)) return;
    const n = k >> 1;
    const i = n % W;
    const j = (n - i) / W;
    const v = k & 1;
    const a = V(i, j);
    const b = v ? V(i, j + 1) : V(i + 1, j);
    const t = a / (a - b);
    P.set(k, { x: x0 + (i + (v ? 0 : t)) * cs, y: y0 + (j + (v ? t : 0)) * cs });
  };
  const add = (a: number, b: number) => {
    point(a);
    point(b);
    if (!link.has(a)) link.set(a, []);
    if (!link.has(b)) link.set(b, []);
    link.get(a)!.push(b);
    link.get(b)!.push(a);
  };
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const tl = V(i, j);
      const tr = V(i + 1, j);
      const br = V(i + 1, j + 1);
      const bl = V(i, j + 1);
      const c = (tl < 0 ? 8 : 0) | (tr < 0 ? 4 : 0) | (br < 0 ? 2 : 0) | (bl < 0 ? 1 : 0);
      if (c === 0 || c === 15) continue;
      const T = ek(i, j, 0);
      const B = ek(i, j + 1, 0);
      const L = ek(i, j, 1);
      const R = ek(i + 1, j, 1);
      const mid = (tl + tr + br + bl) / 4 < 0;
      switch (c) {
        case 1: case 14: add(L, B); break;
        case 2: case 13: add(B, R); break;
        case 3: case 12: add(L, R); break;
        case 4: case 11: add(T, R); break;
        case 6: case 9: add(T, B); break;
        case 7: case 8: add(L, T); break;
        case 5: if (mid) { add(L, T); add(B, R); } else { add(T, R); add(L, B); } break;
        case 10: if (mid) { add(T, R); add(L, B); } else { add(L, T); add(B, R); } break;
      }
    }
  }
  const seen = new Set<number>();
  const rings: Point[][] = [];
  for (const k0 of link.keys()) {
    if (seen.has(k0)) continue;
    const ring: Point[] = [];
    let prev = -1;
    let cur: number | undefined = k0;
    while (cur !== undefined && !seen.has(cur)) {
      seen.add(cur);
      ring.push(P.get(cur)!);
      const nb: number[] = link.get(cur)!;
      const nxt: number | undefined = nb[0] !== prev ? nb[0] : nb[1];
      prev = cur;
      cur = nxt;
    }
    if (ring.length >= 6) rings.push(ring);
  }
  return rings;
}

export interface FluidSource {
  id: number;
  look: number;
  model: WaterModel;
}

/** the fused patches of all the ponds and all the mud of a level */
export function fluidPatches(sources: FluidSource[]): FluidPatch[] {
  const out: FluidPatch[] = [];
  const K = FUSE.k;
  const cs = FUSE.cs;
  for (const z of ["mud", "pond"] as const) {
    const blobs: { b: Blob; src: FluidSource }[] = [];
    for (const src of sources) if (src.model.kind === z) for (const b of src.model.blobs) blobs.push({ b, src });
    if (!blobs.length) continue;
    const par = blobs.map((_, i) => i);
    const find = (i: number): number => (par[i] === i ? i : (par[i] = find(par[i])));
    for (let i = 0; i < blobs.length; i++) {
      for (let j = i + 1; j < blobs.length; j++) {
        const A = blobs[i].b;
        const B = blobs[j].b;
        if (dist(A, B) < A.r + B.r + K) par[find(i)] = find(j);
      }
    }
    const groups = new Map<number, typeof blobs>();
    blobs.forEach((bl, i) => {
      const r = find(i);
      if (!groups.has(r)) groups.set(r, []);
      groups.get(r)!.push(bl);
    });
    for (const g of groups.values()) {
      const bb = bboxPts(g.map((x) => ({ x: x.b.x, y: x.b.y, r: x.b.r })), K / 2 + cs * 2);
      const x0 = bb.x0;
      const y0 = bb.y0;
      const nx = Math.ceil((bb.x1 - bb.x0) / cs);
      const ny = Math.ceil((bb.y1 - bb.y0) / cs);
      const F = new Float32Array((nx + 1) * (ny + 1));
      for (let j = 0; j <= ny; j++) {
        for (let i = 0; i <= nx; i++) {
          const x = x0 + i * cs;
          const y = y0 + j * cs;
          let v = 1e9;
          for (const { b } of g) {
            const dx = x - b.x;
            const dy = y - b.y;
            const d = Math.sqrt(dx * dx + dy * dy);
            if (d - b.r > v + K) continue;
            v = smin(v, d - (b.hs.length ? blobRadius(b, atan2(dy, dx)) : b.r), K);
          }
          F[j * (nx + 1) + i] = v;
        }
      }
      const sample = (q: Point) => {
        const i = clamp(Math.round((q.x - x0) / cs), 0, nx);
        const j = clamp(Math.round((q.y - y0) / cs), 0, ny);
        return F[j * (nx + 1) + i];
      };
      const rings = marchingSquares(F, nx, ny, x0, y0, cs, 0).map((r) => chaikin(r, 1, true));
      const inner = z === "mud" ? marchingSquares(F, nx, ny, x0, y0, cs, -FUSE.insetMud).map((r) => chaikin(r, 1, true)) : [];
      const depth = (r: Point[]) => rings.reduce((n, o) => n + (o !== r && pointInPoly(r[0], o) ? 1 : 0), 0);
      for (const outer of rings.filter((r) => depth(r) % 2 === 0)) {
        const holes = rings.filter((r) => r !== outer && depth(r) % 2 === 1 && pointInPoly(r[0], outer));
        const inside = g.filter((x) => pointInPoly(x.b, outer));
        const memberSrc = [...new Set((inside.length ? inside : [g[0]]).map((x) => x.src))];
        const exact = (inside.length ? inside : [g[0]]).every((x) => x.b.exact);
        out.push(fluidPatch(z, outer, holes, inner.filter((r) => pointInPoly(r[0], outer)), memberSrc, exact, sample));
      }
    }
  }
  return out;
}

/** the zone polygon (for the engine) and the details laid out on the fused shape (look seeds of its elements) */
function fluidPatch(
  z: "pond" | "mud", outer: Point[], holes: Point[][], inner: Point[][], members: FluidSource[], exact: boolean, sample: (q: Point) => number,
): FluidPatch {
  let eps: number = FOOTPRINT_RULES.rdpEps;
  let q = rdpClosed(outer, eps);
  while (q.length > FUSE.maxZoneVerts && eps < 400) {
    eps *= 1.25;
    q = rdpClosed(outer, eps);
  }
  const zone = { outer: q, holes: holes.map((h) => rdpClosed(h, Math.max(eps, 4))) };
  let seed = 0x9e3779b9;
  for (const e of [...members].sort((a, b) => a.id - b.id)) seed = subSeed(seed ^ e.look, 3);
  const rnd = rng(seed >>> 0);
  const c = polyCentroid(outer);
  const area = polyArea(outer);
  let meanR = 0;
  for (const p of outer) meanR += dist(c, p);
  meanR /= outer.length;
  const n = outer.length;
  const inward = (i: number, d: number): Point => {
    const a = outer[(i - 1 + n) % n];
    const b = outer[(i + 1) % n];
    const l = dist(a, b) || 1;
    let nx = -(b.y - a.y) / l;
    let ny = (b.x - a.x) / l;
    const p = outer[i];
    if (sample({ x: p.x + nx * 3, y: p.y + ny * 3 }) > 0) {
      nx = -nx;
      ny = -ny;
    }
    return { x: p.x + nx * d, y: p.y + ny * d };
  };
  const det: FluidPatch["det"] = { ripples: [], reeds: [], lilies: [], spots: [] };
  if (z === "pond") {
    const per = polyLen([...outer, outer[0]]);
    const nr = clamp(Math.round(per / 120), 2, 10);
    const step = Math.floor(n / nr);
    for (let k = 0; k < nr; k++) {
      const i0 = (k * step + Math.floor(rnd() * step * 0.6)) % n;
      const span = Math.round(12 + rnd() * 12);
      for (const d of [6, 9.5]) {
        const arc: Point[] = [];
        for (let i = i0; i < i0 + span; i++) {
          const p = inward(i % n, d);
          if (sample(p) > -4) break;
          arc.push(p);
        }
        if (arc.length >= 3) det.ripples.push(arc);
      }
    }
    const nc = 1 + Math.floor(rnd() * Math.min(4, 1 + per / 250));
    for (let k = 0; k < nc; k++) {
      const i0 = Math.floor(rnd() * n);
      const m = 1 + Math.floor(rnd() * 3);
      for (let j = 0; j < m; j++) {
        const p = outer[(i0 + j * 3) % n];
        det.reeds.push({ x: p.x + (rnd() - 0.5) * 3, y: p.y + (rnd() - 0.5) * 3, r: 4 + rnd() * 2.5, rot: rnd() * TAU });
      }
    }
    const nl = Math.floor(rnd() * Math.min(5, 1 + area / 9000));
    for (let k = 0, t = 0; k < nl && t < 60; t++) {
      const p = { x: c.x + (rnd() - 0.5) * meanR * 1.6, y: c.y + (rnd() - 0.5) * meanR * 1.6 };
      if (sample(p) < -14) {
        det.lilies.push({ x: p.x, y: p.y, r: 4 + rnd() * 3.5, a: rnd() * TAU });
        k++;
      }
    }
  } else {
    const ns = clamp(Math.round(area / 1500), 3, 18);
    for (let k = 0, t = 0; k < ns && t < 200; t++) {
      const p = { x: c.x + (rnd() - 0.5) * meanR * 2.2, y: c.y + (rnd() - 0.5) * meanR * 2.2 };
      const v = sample(p);
      if (v < -FUSE.insetMud - 3) {
        det.spots.push({ x: p.x, y: p.y, r: Math.max(2, Math.min(-v - FUSE.insetMud, meanR * (0.05 + rnd() * 0.08))), l: rnd() < 0.4 });
        k++;
      }
    }
  }
  return { z, outer, holes, inner, members: members.map((m) => m.id), zone, exact, c, meanR, det };
}
