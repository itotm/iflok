// Deterministic sin, cos, atan2, log, exp and pow.
//
// The ECMAScript standard leaves the accuracy of Math.sin, Math.cos and
// Math.atan2 to the implementation, so V8 (Chrome, Node), JavaScriptCore
// (Safari) and SpiderMonkey (Firefox) may disagree in the last bit. Over
// thousands of simulation steps such a difference grows until the flock
// takes another path, which would break replays and anything that compares
// two runs of the same game. These functions use only + - * / and
// comparisons, which IEEE 754 makes identical everywhere.
//
// sin, cos, atan2, log and exp are a port of the FreeBSD msun / fdlibm
// routines (the ones V8 itself uses), so on V8 they return the same values as
// Math.* bit for bit:
//
//   Copyright (C) 1993 by Sun Microsystems, Inc. All rights reserved.
//   Developed at SunSoft, a Sun Microsystems, Inc. business.
//   Permission to use, copy, modify, and distribute this software is freely
//   granted, provided that this notice is preserved.
//
// Difference from fdlibm: arguments of sin and cos beyond 2^19·π/2 (about
// 823 550) use the medium-range reduction instead of Payne-Hanek, so they
// lose precision there, but stay deterministic. The game never gets close.
//
// pow (and the ** operator) has the same problem: pow() multiplies for
// integer exponents and uses exp(n·log x) for fractional ones.
//
// Speed (V8): sin, cos, atan2 and log cost about 1.5-2.5 times Math.*, exp
// and integer pow about the same. The simulation uses sincos() (one argument
// reduction for both values) and powLog() (one logarithm for two exponents),
// and runs about 20% slower than with Math.*: some 15 µs per step of a
// classic level, against the 33 ms available.

// views on one double, to read its high 32 bits (sign, exponent, top of the mantissa)
const f64 = new Float64Array(1);
const u32 = new Uint32Array(f64.buffer);
const HI = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1 ? 1 : 0;

function highWord(x: number): number {
  f64[0] = x;
  return u32[HI]! | 0;
}

/** x with its high word replaced and the low word set to 0 */
function fromHighWord(hi: number): number {
  u32[HI] = hi >>> 0;
  u32[1 - HI] = 0;
  return f64[0]!;
}

// ---- sin and cos ----------------------------------------------------------

const S1 = -1.66666666666666324348e-1;
const S2 = 8.33333333332248946124e-3;
const S3 = -1.98412698298579493134e-4;
const S4 = 2.75573137070700676789e-6;
const S5 = -2.50507602534068634195e-8;
const S6 = 1.58969099521155010221e-10;

/** sin on [-π/4, π/4]; y is the tail of x, iy = 0 when y is 0 */
function kernelSin(x: number, y: number, iy: number): number {
  const z = x * x;
  const v = z * x;
  const r = S2 + z * (S3 + z * (S4 + z * (S5 + z * S6)));
  if (iy === 0) return x + v * (S1 + z * r);
  return x - ((z * (0.5 * y - v * r) - y) - v * S1);
}

const C1 = 4.16666666666666019037e-2;
const C2 = -1.38888888888741095749e-3;
const C3 = 2.48015872894767294178e-5;
const C4 = -2.75573143513906633035e-7;
const C5 = 2.08757232129817482790e-9;
const C6 = -1.13596475577881948265e-11;

/** cos on [-π/4, π/4]; y is the tail of x */
function kernelCos(x: number, y: number): number {
  const ix = highWord(x) & 0x7fffffff;
  if (ix < 0x3e400000) return 1; // |x| < 2^-27
  const z = x * x;
  const r = z * (C1 + z * (C2 + z * (C3 + z * (C4 + z * (C5 + z * C6)))));
  if (ix < 0x3fd33333) return 1 - (0.5 * z - (z * r - x * y)); // |x| < 0.3
  const qx = ix > 0x3fe90000 ? 0.28125 : fromHighWord(ix - 0x00200000); // x/4
  const hz = 0.5 * z - qx;
  const a = 1 - qx;
  return a - (hz - (z * r - x * y));
}

const INV_PIO2 = 6.36619772367581382433e-1;
const PIO2_1 = 1.57079632673412561417; // first 33 bits of π/2
const PIO2_1T = 6.07710050650619224932e-11; // π/2 − PIO2_1
const PIO2_2 = 6.07710050630396597660e-11; // next 33 bits
const PIO2_2T = 2.02226624879595063154e-21;
const PIO2_3 = 2.02226624871116645580e-21; // next 33 bits
const PIO2_3T = 8.47842766036889956997e-32;

// high words of n·π/2 for n = 1..32: arguments right on them need the precise reduction
const NPIO2_HW = Array.from({ length: 32 }, (_, i) => highWord(((i + 1) * Math.PI) / 2) & 0x7fffffff);

// result of the reduction: x = n·π/2 + y0 + y1
let y0 = 0;
let y1 = 0;

/** reduces x to [-π/4, π/4]; returns n, leaves the remainder in y0 + y1 */
function remPio2(x: number): number {
  const hx = highWord(x);
  const ix = hx & 0x7fffffff;
  if (ix <= 0x3fe921fb) {
    y0 = x;
    y1 = 0;
    return 0;
  }
  if (ix < 0x4002d97c) {
    // |x| < 3π/4: n = ±1
    if (hx > 0) {
      let z = x - PIO2_1;
      if (ix !== 0x3ff921fb) {
        y0 = z - PIO2_1T;
        y1 = (z - y0) - PIO2_1T;
      } else {
        z -= PIO2_2;
        y0 = z - PIO2_2T;
        y1 = (z - y0) - PIO2_2T;
      }
      return 1;
    }
    let z = x + PIO2_1;
    if (ix !== 0x3ff921fb) {
      y0 = z + PIO2_1T;
      y1 = (z - y0) + PIO2_1T;
    } else {
      z += PIO2_2;
      y0 = z + PIO2_2T;
      y1 = (z - y0) + PIO2_2T;
    }
    return -1;
  }
  const t0 = Math.abs(x);
  const n = Math.floor(t0 * INV_PIO2 + 0.5); // fdlibm truncates t·2/π + ½ to an integer
  const fn = n;
  let r = t0 - fn * PIO2_1;
  let w = fn * PIO2_1T; // first round: 85 bits
  if (n < 32 && ix !== NPIO2_HW[n - 1]) {
    y0 = r - w; // no cancellation possible
  } else {
    const j = ix >> 20;
    y0 = r - w;
    let i = j - ((highWord(y0) >> 20) & 0x7ff);
    if (i > 16) {
      // second round: 118 bits
      let t = r;
      w = fn * PIO2_2;
      r = t - w;
      w = fn * PIO2_2T - ((t - r) - w);
      y0 = r - w;
      i = j - ((highWord(y0) >> 20) & 0x7ff);
      if (i > 49) {
        // third round: 151 bits
        t = r;
        w = fn * PIO2_3;
        r = t - w;
        w = fn * PIO2_3T - ((t - r) - w);
        y0 = r - w;
      }
    }
  }
  y1 = (r - y0) - w;
  if (hx < 0) {
    y0 = -y0;
    y1 = -y1;
    return -n;
  }
  return n;
}

export function sin(x: number): number {
  const ix = highWord(x) & 0x7fffffff;
  if (ix < 0x3e400000) return x; // |x| < 2^-27, keeps the sign of -0
  if (ix <= 0x3fe921fb) return kernelSin(x, 0, 0);
  if (ix >= 0x7ff00000) return NaN; // Infinity or NaN
  const n = remPio2(x);
  switch (n & 3) {
    case 0:
      return kernelSin(y0, y1, 1);
    case 1:
      return kernelCos(y0, y1);
    case 2:
      return -kernelSin(y0, y1, 1);
    default:
      return -kernelCos(y0, y1);
  }
}

export function cos(x: number): number {
  const ix = highWord(x) & 0x7fffffff;
  if (ix <= 0x3fe921fb) return kernelCos(x, 0);
  if (ix >= 0x7ff00000) return NaN;
  const n = remPio2(x);
  switch (n & 3) {
    case 0:
      return kernelCos(y0, y1);
    case 1:
      return -kernelSin(y0, y1, 1);
    case 2:
      return -kernelCos(y0, y1);
    default:
      return kernelSin(y0, y1, 1);
  }
}

/** result of sincos(), reused to avoid allocating */
export const sc = { sin: 0, cos: 0 };

/**
 * sin(x) and cos(x) together, in `sc`: one argument reduction instead of two.
 * Same values as sin() and cos().
 */
export function sincos(x: number): void {
  const ix = highWord(x) & 0x7fffffff;
  if (ix <= 0x3fe921fb) {
    sc.sin = ix < 0x3e400000 ? x : kernelSin(x, 0, 0);
    sc.cos = kernelCos(x, 0);
    return;
  }
  if (ix >= 0x7ff00000) {
    sc.sin = sc.cos = NaN;
    return;
  }
  const n = remPio2(x);
  const s = kernelSin(y0, y1, 1);
  const c = kernelCos(y0, y1);
  switch (n & 3) {
    case 0:
      sc.sin = s;
      sc.cos = c;
      break;
    case 1:
      sc.sin = c;
      sc.cos = -s;
      break;
    case 2:
      sc.sin = -s;
      sc.cos = -c;
      break;
    default:
      sc.sin = -c;
      sc.cos = s;
  }
}

// ---- atan and atan2 -------------------------------------------------------

const ATAN_HI = [4.63647609000806093515e-1, 7.85398163397448278999e-1, 9.82793723247329054082e-1, 1.57079632679489655800];
const ATAN_LO = [2.26987774529616870924e-17, 3.06161699786838301793e-17, 1.39033110312309984516e-17, 6.12323399573676603587e-17];
const AT0 = 3.33333333333329318027e-1;
const AT1 = -1.99999999998764832476e-1;
const AT2 = 1.42857142725034663711e-1;
const AT3 = -1.11111104054623557880e-1;
const AT4 = 9.09088713343650656196e-2;
const AT5 = -7.69187620504482999495e-2;
const AT6 = 6.66107313738753120669e-2;
const AT7 = -5.83357013379057348645e-2;
const AT8 = 4.97687799461593236017e-2;
const AT9 = -3.65315727442169155270e-2;
const AT10 = 1.62858201153657823623e-2;

function atan(x: number): number {
  const hx = highWord(x);
  const ix = hx & 0x7fffffff;
  if (ix >= 0x44100000) {
    // |x| >= 2^66, or NaN
    if (x !== x) return x;
    return hx > 0 ? ATAN_HI[3]! + ATAN_LO[3]! : -ATAN_HI[3]! - ATAN_LO[3]!;
  }
  let id: number;
  if (ix < 0x3fdc0000) {
    // |x| < 0.4375
    if (ix < 0x3e400000) return x; // |x| < 2^-27
    id = -1;
  } else {
    x = Math.abs(x);
    if (ix < 0x3ff30000) {
      if (ix < 0x3fe60000) {
        id = 0; // 7/16 <= |x| < 11/16
        x = (2 * x - 1) / (2 + x);
      } else {
        id = 1; // 11/16 <= |x| < 19/16
        x = (x - 1) / (x + 1);
      }
    } else if (ix < 0x40038000) {
      id = 2; // |x| < 2.4375
      x = (x - 1.5) / (1 + 1.5 * x);
    } else {
      id = 3; // 2.4375 <= |x| < 2^66
      x = -1 / x;
    }
  }
  const z = x * x;
  const w = z * z;
  const s1 = z * (AT0 + w * (AT2 + w * (AT4 + w * (AT6 + w * (AT8 + w * AT10)))));
  const s2 = w * (AT1 + w * (AT3 + w * (AT5 + w * (AT7 + w * AT9))));
  if (id < 0) return x - x * (s1 + s2);
  const r = ATAN_HI[id]! - ((x * (s1 + s2) - ATAN_LO[id]!) - x);
  return hx < 0 ? -r : r;
}

const PI_O_4 = 7.8539816339744827900e-1;
const PI_O_2 = 1.5707963267948965580;
const PI = 3.1415926535897931160;
const PI_LO = 1.2246467991473531772e-16;

export function atan2(y: number, x: number): number {
  if (x !== x || y !== y) return NaN;
  if (x === 1) return atan(y);
  const hx = highWord(x);
  const ix = hx & 0x7fffffff;
  const hy = highWord(y);
  const iy = hy & 0x7fffffff;
  let m = ((hy >>> 31) & 1) | ((hx >>> 30) & 2); // 2·sign(x) + sign(y)
  if (y === 0) {
    // y = ±0
    if (m < 2) return y;
    return m === 2 ? PI : -PI;
  }
  if (x === 0) return hy < 0 ? -PI_O_2 : PI_O_2; // x = ±0
  if (ix === 0x7ff00000) {
    // x = ±Infinity
    if (iy === 0x7ff00000) return [PI_O_4, -PI_O_4, 3 * PI_O_4, -3 * PI_O_4][m]!;
    return [0, -0, PI, -PI][m]!;
  }
  if (iy === 0x7ff00000) return hy < 0 ? -PI_O_2 : PI_O_2; // y = ±Infinity
  const k = (iy - ix) >> 20;
  let z: number;
  if (k > 60) {
    // |y/x| > 2^60
    z = PI_O_2 + 0.5 * PI_LO;
    m &= 1;
  } else if (hx < 0 && k < -60) {
    z = 0; // 0 > |y|/x > -2^-60
  } else {
    z = atan(Math.abs(y / x));
  }
  switch (m) {
    case 0:
      return z;
    case 1:
      return -z;
    case 2:
      return PI - (z - PI_LO);
    default:
      return (z - PI_LO) - PI;
  }
}

// ---- log and exp (for pow with a fractional exponent) ----------------------

const LN2_HI = 6.93147180369123816490e-1;
const LN2_LO = 1.90821492927058770002e-10;
const TWO54 = 1.80143985094819840000e16;
const LG1 = 6.666666666666735130e-1;
const LG2 = 3.999999999940941908e-1;
const LG3 = 2.857142874366239149e-1;
const LG4 = 2.222219843214978396e-1;
const LG5 = 1.818357216161805012e-1;
const LG6 = 1.531383769920937332e-1;
const LG7 = 1.479819860511658591e-1;

const TWO_M1022 = 2 ** -1022;

export function log(x: number): number {
  let k = 0;
  if (!(x >= TWO_M1022)) {
    // x < 2^-1022, or NaN
    if (x === 0) return -Infinity; // log(±0)
    if (!(x > 0)) return NaN; // log(negative), log(NaN)
    k -= 54;
    x *= TWO54; // subnormal: scale up
  }
  if (x === Infinity) return x;
  f64[0] = x;
  let hx = u32[HI]! | 0;
  k += (hx >> 20) - 1023;
  hx &= 0x000fffff;
  let i = (hx + 0x95f64) & 0x100000;
  u32[HI] = hx | (i ^ 0x3ff00000); // normalize x or x/2 (low word kept)
  x = f64[0]!;
  k += i >> 20;
  const f = x - 1;
  if ((0x000fffff & (2 + hx)) < 3) {
    // -2^-20 <= f < 2^-20
    if (f === 0) return k === 0 ? 0 : k * LN2_HI + k * LN2_LO;
    const R = f * f * (0.5 - 0.33333333333333333 * f);
    return k === 0 ? f - R : k * LN2_HI - ((R - k * LN2_LO) - f);
  }
  const s = f / (2 + f);
  const dk = k;
  const z = s * s;
  i = hx - 0x6147a;
  const w = z * z;
  const j = 0x6b851 - hx;
  const t1 = w * (LG2 + w * (LG4 + w * LG6));
  const t2 = z * (LG1 + w * (LG3 + w * (LG5 + w * LG7)));
  i |= j;
  const R = t2 + t1;
  if (i > 0) {
    const hfsq = 0.5 * f * f;
    return k === 0 ? f - (hfsq - s * (hfsq + R)) : dk * LN2_HI - ((hfsq - (s * (hfsq + R) + dk * LN2_LO)) - f);
  }
  return k === 0 ? f - s * (f - R) : dk * LN2_HI - ((s * (f - R) - dk * LN2_LO) - f);
}

const O_THRESHOLD = 7.09782712893383973096e2;
const U_THRESHOLD = -7.45133219101941108420e2;
const INV_LN2 = 1.44269504088896338700;
const P1 = 1.66666666666666019037e-1;
const P2 = -2.77777777770155933842e-3;
const P3 = 6.61375632143793436117e-5;
const P4 = -1.65339022054652515390e-6;
const P5 = 4.13813679705723846039e-8;
const TWOM1000 = 9.33263618503218878990e-302; // 2^-1000

const EXP_BIG = fromHighWord(0x40862e42); // |x| >= 709.78...
const EXP_HALF_LN2 = fromHighWord(0x3fd62e43); // |x| > ln2/2
const EXP_1_5_LN2 = fromHighWord(0x3ff0a2b2); // |x| < 1.5·ln2
const TWO_M28 = 2 ** -28;
// 2^k for k = -1021..1023
const POW2 = new Float64Array(2045);
for (let k = -1021; k <= 1023; k++) POW2[k + 1021] = fromHighWord(0x3ff00000 + (k << 20));

export function exp(x: number): number {
  const ax = Math.abs(x);
  const neg = x < 0;
  let hi = 0;
  let lo = 0;
  let k = 0;
  if (!(ax < EXP_BIG)) {
    if (x !== x) return x; // NaN
    if (ax === Infinity) return neg ? 0 : x;
    if (x > O_THRESHOLD) return Infinity;
    if (x < U_THRESHOLD) return 0;
  }
  if (ax >= EXP_HALF_LN2) {
    if (ax < EXP_1_5_LN2) {
      hi = neg ? x + LN2_HI : x - LN2_HI;
      lo = neg ? -LN2_LO : LN2_LO;
      k = neg ? -1 : 1;
    } else {
      k = Math.trunc(INV_LN2 * x + (neg ? -0.5 : 0.5));
      hi = x - k * LN2_HI; // exact here
      lo = k * LN2_LO;
    }
    x = hi - lo;
  } else if (ax < TWO_M28) {
    return 1 + x;
  }
  const t = x * x;
  const c = x - t * (P1 + t * (P2 + t * (P3 + t * (P4 + t * P5))));
  if (k === 0) return 1 - ((x * c) / (c - 2) - x);
  const y = 1 - ((lo - (x * c) / (2 - c)) - hi);
  if (k >= -1021) return k === 1024 ? y * 2 * 2 ** 1023 : y * POW2[k + 1021]!;
  return y * fromHighWord(0x3ff00000 + ((k + 1000) << 20)) * TWOM1000;
}

// ---- pow ------------------------------------------------------------------

/**
 * x^n. Integer exponents (the squares, and the force laws of the modern
 * levels) are computed by multiplying, exactly as x·x·…; fractional ones (the
 * classic exponents, varied ±10% for each animal) as exp(n·log x), within a
 * few units in the last place of Math.pow, but the same on every engine.
 */
export function pow(x: number, n: number): number {
  if (!Number.isInteger(n)) {
    if (x > 0) return x === Infinity ? (n > 0 ? Infinity : 0) : exp(n * log(x));
    if (x === 0) return n > 0 ? 0 : Infinity;
    return NaN; // negative base, fractional exponent (or NaN)
  }
  return powInt(x, n);
}

/**
 * pow(x, n) when log(x) is already known (x > 0, finite): the same value as
 * pow(), without computing the logarithm again for each exponent.
 */
export function powLog(x: number, logX: number, n: number): number {
  return Number.isInteger(n) ? powInt(x, n) : exp(n * logX);
}

function powInt(x: number, n: number): number {
  switch (n) {
    case 0:
      return 1;
    case 1:
      return x;
    case 2:
      return x * x;
    case 3:
      return x * x * x;
    case 4: {
      const x2 = x * x;
      return x2 * x2;
    }
  }
  let e = Math.abs(n);
  let base = x;
  let result = 1;
  while (e > 0) {
    if (e & 1) result *= base;
    base *= base;
    e = Math.floor(e / 2);
  }
  return n < 0 ? 1 / result : result;
}
