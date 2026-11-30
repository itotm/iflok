// What the 2010 game and the player of the editor share: the input of one step
// (keyboard, screen or tilt, through the chosen control) and the clock that
// runs the engine at its fixed steps per second, whatever the frame rate of
// the screen.

import { STEPS_PER_SECOND, type ControlType, type Input, type Point, type World } from "@iflok/engine";
import { audio } from "./audio.ts";
import type { Tilt } from "./classic/tilt.ts";
import type { Renderer } from "./renderer.ts";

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

/** runs the engine in fixed steps, with their sounds */
export class StepClock {
  private last = 0;
  private acc = 0;

  /** at the start and after a pause: the time away does not count */
  reset(): void {
    this.last = performance.now();
    this.acc = 0;
  }

  /** the steps due by `now` (at most a quarter of a second); true when at least one ran */
  advance(now: number, w: World, renderer: Renderer, input: () => Input): boolean {
    this.acc += Math.min(250, now - this.last);
    this.last = now;
    const dt = 1000 / STEPS_PER_SECOND;
    let stepped = false;
    while (this.acc >= dt && w.outcome === "playing") {
      this.acc -= dt;
      for (const e of w.step(input())) audio.play(e.sound, e.actor >= 0 ? `a${e.actor}` : e.sound);
      renderer.tick();
      stepped = true;
    }
    return stepped;
  }
}
