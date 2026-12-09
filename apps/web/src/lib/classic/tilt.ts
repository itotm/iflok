// Tilt control: the accelerometer of 2010 (UIAccelerometer, 30 updates per
// second through a low-pass filter with a 28 Hz cutoff) rebuilt on the
// devicemotion event. The game wants the acceleration in g along the axes of
// the portrait screen, with the UIKit signs: x grows when the right edge goes
// down, y when the top edge goes down.
//
// Not as in 2010: the neutral position is the one the device is held in when
// the level starts or resumes, not lying flat. A tablet is played propped up
// or held at an angle, and with "flat = still" the dog ran to the lower edge
// and stayed there. Held flat the result is the reading of 2010.

import { STEPS_PER_SECOND, type Point } from "@iflok/engine";

const G = 9.80665;
/** readings averaged for the neutral position (about 0.15 s) */
const NEUTRAL_READINGS = 8;

interface MotionPermission {
  requestPermission?: () => Promise<"granted" | "denied">;
}

/** direction of gravity in g: x and y along the screen, z out of it, UIKit signs (lying face up: 0, 0, -1) */
export interface Gravity {
  x: number;
  y: number;
  z: number;
}

const motionEvent = (): MotionPermission | undefined =>
  typeof window === "undefined" ? undefined : (window as unknown as { DeviceMotionEvent?: MotionPermission }).DeviceMotionEvent;

/** true on devices that can tilt: a motion sensor and a touch screen */
export function tiltAvailable(): boolean {
  return typeof window !== "undefined" && "DeviceMotionEvent" in window && matchMedia("(pointer: coarse)").matches;
}

/**
 * asks for the motion sensors where it is needed (Safari on iPhone and iPad);
 * must be called from a tap. Resolves to false when the user refuses.
 */
export async function requestTilt(): Promise<boolean> {
  const dm = motionEvent();
  if (!dm?.requestPermission) return true;
  try {
    return (await dm.requestPermission()) === "granted";
  } catch {
    return false;
  }
}

/**
 * how far the browser has turned the page from the natural position of the
 * device: 0, 90 (device turned anticlockwise), 180 or 270. window.orientation
 * comes first: on iPhone and iPad screen.orientation.angle has given 90 for
 * the device turned clockwise, the opposite of the other browsers.
 */
export function screenAngle(): number {
  const turned = (window as unknown as { orientation?: number }).orientation;
  const angle = typeof turned === "number" ? turned : (screen.orientation?.angle ?? 0);
  return ((angle % 360) + 360) % 360;
}

/** from the axes of the device to those of the screen as the browser has turned it */
export function toScreen(x: number, y: number, angle: number): Point {
  switch (angle) {
    case 90: return { x: -y, y: x };
    case 180: return { x: -x, y: -y };
    case 270: return { x: y, y: -x };
    default: return { x, y };
  }
}

/** pitch (the top edge comes up towards the player) and roll (the right edge goes down), in radians */
const attitude = (g: Gravity) => ({ pitch: Math.atan2(-g.y, -g.z), roll: Math.asin(Math.max(-1, Math.min(1, g.x))) });

/** the tilt the game sees: how far the device has turned from the neutral position. With the neutral lying flat it is g.x, g.y */
export function relativeTilt(g: Gravity, neutral: Gravity): Point {
  const a = attitude(g);
  const n = attitude(neutral);
  return { x: Math.sin(a.roll - n.roll), y: -Math.sqrt(g.y * g.y + g.z * g.z) * Math.sin(a.pitch - n.pitch) };
}

export class Tilt {
  /** tilt from the neutral position in g, screen axes, UIKit signs */
  private raw: Point = { x: 0, y: 0 };
  /** LowpassFilter of AccelerometerFilter.m */
  private filtered: Point = { x: 0, y: 0 };
  private readonly k: number;
  /**
   * +1: the browser follows the specification (z > 0 lying face up), -1: inverted,
   * as the browsers of iPhone and iPad have been. That is only where it starts:
   * a device held to play faces up, so the sign of z tells
   */
  private sign: 1 | -1;
  /** null while it is being measured */
  private neutral: Gravity | null = null;
  private sum: Gravity = { x: 0, y: 0, z: 0 };
  private count = 0;
  private angle = -1;
  /** like mPressed: true from the first reading on */
  active = false;

  constructor() {
    const dt = 1 / STEPS_PER_SECOND;
    const rc = 1 / 28;
    this.k = dt / (dt + rc);
    // -webkit-touch-callout: only the browsers of iPhone and iPad know it
    this.sign = typeof CSS !== "undefined" && CSS.supports("-webkit-touch-callout", "none") ? -1 : 1;
  }

  /** takes the position the device is held in now as the neutral one: when a level starts, after a pause and from the button on the screen */
  calibrate(): void {
    this.neutral = null;
    this.sum = { x: 0, y: 0, z: 0 };
    this.count = 0;
    this.raw = { x: 0, y: 0 };
    this.filtered = { x: 0, y: 0 };
  }

  private onMotion = (e: DeviceMotionEvent): void => {
    const a = e.accelerationIncludingGravity;
    if (!a || a.x === null || a.y === null) return;
    // a device held to play faces up: the sign of z tells the convention of the browser
    const sign = a.z !== null && Math.abs(a.z) > 4 ? (a.z > 0 ? 1 : -1) : this.sign;
    const angle = screenAngle();
    if (angle !== this.angle || sign !== this.sign) {
      // the screen has turned, or the signs were the other way: the neutral position was measured wrongly
      this.angle = angle;
      this.sign = sign;
      this.calibrate();
    }
    // direction of gravity in UIKit units, along the axes of the screen
    const s = -this.sign / G;
    const p = toScreen(s * a.x, s * a.y, angle);
    const g: Gravity = { x: p.x, y: p.y, z: a.z !== null ? s * a.z : -Math.sqrt(Math.max(0, 1 - p.x * p.x - p.y * p.y)) };
    this.active = true;
    if (!this.neutral) {
      this.sum.x += g.x;
      this.sum.y += g.y;
      this.sum.z += g.z;
      if (++this.count < NEUTRAL_READINGS) return;
      this.neutral = { x: this.sum.x / this.count, y: this.sum.y / this.count, z: this.sum.z / this.count };
    }
    this.raw = relativeTilt(g, this.neutral);
  };

  start(): void {
    this.calibrate();
    window.addEventListener("devicemotion", this.onMotion);
  }

  stop(): void {
    window.removeEventListener("devicemotion", this.onMotion);
  }

  /** one accelerometer update per simulation step, as at 30 Hz on the iPhone */
  step(): Point {
    this.filtered = {
      x: this.raw.x * this.k + this.filtered.x * (1 - this.k),
      y: this.raw.y * this.k + this.filtered.y * (1 - this.k),
    };
    return this.filtered;
  }
}
