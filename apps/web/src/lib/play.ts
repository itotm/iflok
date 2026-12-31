// What the 2010 game and the player of the editor share: the input of one step
// (keyboard, screen or tilt, through the chosen control) and the clock that
// runs the engine at its fixed steps per second, whatever the frame rate of
// the screen.

import { STEPS_PER_SECOND, type ControlType, type Input, type Point, type World } from "@iflok/engine";
import { audio } from "./audio.ts";
import type { Tilt } from "./classic/tilt.ts";

/**
 * Pixels of the game canvas per point. The images of the game are at 2 pixels
 * per point (the Retina iPhone of 2010), so a sharper canvas adds nothing to
 * them and costs a lot: on a phone at 3 device pixels per CSS pixel the canvas
 * would have almost three times the pixels to fill at every frame, all of them
 * resampled. Beyond 2 the browser enlarges the canvas when it composes the page.
 */
export const canvasPixelsPerPoint = (cssScale: number): number => Math.min(2, cssScale * (window.devicePixelRatio || 1));

/**
 * What a modern level shows of itself, in points, on a screen of w × h CSS
 * pixels: all of the screen. The short side is 320 points on a phone, as in
 * 2010, and up to 480 on larger screens, which see more of the level.
 */
export function modernView(w: number, h: number): { view: Point; scale: number } {
  const short = Math.max(1, Math.min(w, h));
  const scale = short / Math.min(480, Math.max(320, short / 1.7));
  return { view: { x: w / scale, y: h / scale }, scale };
}

/** keys that move the dog: arrows and WASD */
export const isMoveKey = (key: string): boolean => key.startsWith("Arrow") || "wasd".includes(key);

/** the input of one step; the keyboard, for a PC, gives the same movement through the chosen control */
export function stepInput(w: World, control: ControlType, keys: ReadonlySet<string>, pointer: Point | null, tilt: Tilt | null): Input {
  const t = tilt?.step();
  const d = w.dogs[0];
  let dx = 0;
  let dy = 0;
  if (keys.has("ArrowLeft") || keys.has("a")) dx -= 1;
  if (keys.has("ArrowRight") || keys.has("d")) dx += 1;
  if (keys.has("ArrowUp") || keys.has("w")) dy -= 1;
  if (keys.has("ArrowDown") || keys.has("s")) dy += 1;
  if ((dx || dy) && d) {
    if (control === "touch") return { pressed: true, screen: { x: d.position.x + w.offset.x + dx * 60, y: d.position.y + w.offset.y + dy * 60 } };
    if (control === "dpad") return { pressed: true, screen: { x: 160 + dx * 75, y: 400 + dy * 75 } };
    return { pressed: true, tilt: { x: dx * 0.5, y: -dy * 0.5 } };
  }
  if (control === "tilt") return { pressed: !!tilt?.active, tilt: t };
  return pointer ? { pressed: true, screen: pointer } : { pressed: false };
}

/** how early a step may run, in milliseconds (StepClock.advance) */
const EARLY = 4;

/** runs the engine in fixed steps, with their sounds */
export class StepClock {
  private last = 0;
  private acc = 0;

  /** at the start and after a pause: the time away does not count */
  reset(): void {
    this.last = performance.now();
    this.acc = 0;
  }

  /**
   * The steps due by `now` (at most a quarter of a second); true when at least
   * one ran. A step may fall due up to 4 ms early: the times of the frames
   * jitter by a millisecond or two, and with an exact comparison a 60, 90 or
   * 120 Hz screen would sometimes show a step for one frame more or less than
   * the others (on a 120 Hz screen, 3 or 5 frames instead of 4), which is seen
   * as stutter. The early part is taken back from the next step, so the game
   * keeps exactly 30 steps per second.
   */
  advance(now: number, w: World, renderer: { tick(): void }, input: () => Input): boolean {
    this.acc += Math.min(250, now - this.last);
    this.last = now;
    const dt = 1000 / STEPS_PER_SECOND;
    let stepped = false;
    while (this.acc >= dt - EARLY && w.outcome === "playing") {
      this.acc -= dt;
      for (const e of w.step(input())) audio.play(e.sound, e.actor >= 0 ? `a${e.actor}` : e.sound);
      renderer.tick();
      stepped = true;
    }
    return stepped;
  }
}
