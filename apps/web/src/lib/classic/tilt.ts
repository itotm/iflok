// Tilt control: the accelerometer of 2010 (UIAccelerometer, 30 updates per
// second through a low-pass filter with a 28 Hz cutoff) rebuilt on the
// devicemotion event. The game wants the acceleration in g along the axes of
// the portrait screen, with the UIKit signs: x grows when the right edge goes
// down, y when the top edge goes down.

import { STEPS_PER_SECOND, type Point } from "@iflok/engine";

const G = 9.80665;

interface MotionPermission {
  requestPermission?: () => Promise<"granted" | "denied">;
}

/** true on devices that can tilt: a motion sensor and a touch screen */
export function tiltAvailable(): boolean {
  return typeof window !== "undefined" && "DeviceMotionEvent" in window && matchMedia("(pointer: coarse)").matches;
}

/**
 * asks for the motion sensors where it is needed (Safari on iPhone and iPad);
 * must be called from a tap. Resolves to false when the user refuses.
 */
export async function requestTilt(): Promise<boolean> {
  const dm = (window as unknown as { DeviceMotionEvent?: MotionPermission }).DeviceMotionEvent;
  if (!dm?.requestPermission) return true;
  try {
    return (await dm.requestPermission()) === "granted";
  } catch {
    return false;
  }
}

export class Tilt {
  /** raw reading in g, screen axes, UIKit signs */
  private raw: Point = { x: 0, y: 0 };
  /** LowpassFilter of AccelerometerFilter.m */
  private filtered: Point = { x: 0, y: 0 };
  private readonly k: number;
  /** +1: the browser follows the specification (z > 0 lying face up), -1: inverted */
  private sign = 1;
  /** like mPressed: true from the first reading on */
  active = false;

  constructor() {
    const dt = 1 / STEPS_PER_SECOND;
    const rc = 1 / 28;
    this.k = dt / (dt + rc);
  }

  private onMotion = (e: DeviceMotionEvent): void => {
    const a = e.accelerationIncludingGravity;
    if (!a || a.x === null || a.y === null) return;
    const z = a.z ?? 0;
    // a device held to play faces up: the sign of z tells the convention of the browser
    if (z > 4) this.sign = 1;
    else if (z < -4) this.sign = -1;
    // device axes in UIKit units: gravity direction, in g
    const dx = (-this.sign * a.x) / G;
    const dy = (-this.sign * a.y) / G;
    // to the axes of the screen, when the browser has rotated it
    const angle = screen.orientation?.angle ?? (window as unknown as { orientation?: number }).orientation ?? 0;
    switch (((angle % 360) + 360) % 360) {
      case 90: this.raw = { x: -dy, y: dx }; break;
      case 180: this.raw = { x: -dx, y: -dy }; break;
      case 270: this.raw = { x: dy, y: -dx }; break;
      default: this.raw = { x: dx, y: dy };
    }
    this.active = true;
  };

  start(): void {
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
