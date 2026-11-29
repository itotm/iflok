// Helpers to rebuild the UIKit screens of MainWindow.xib: every frame is in
// the 320×480 points of the iPhone, inside a stage scaled to the window.

import { cubicInOut } from "svelte/easing";

/** UIView animations of the original: 0.5 s (MENU_DURATION), ease in and out */
export const MENU = { duration: 500, easing: cubicInOut };

/** fonts of the xib; American Typewriter exists on iPhone, iPad and Mac, elsewhere a typewriter-like fallback */
export const TYPEWRITER = `"American Typewriter", "Courier New", Courier, "Nimbus Mono PS", "Liberation Mono", monospace`;
export const HELVETICA = `Helvetica, Arial, "Liberation Sans", sans-serif`;

let measure: CanvasRenderingContext2D | null = null;

/** UILabel with adjustsFontSizeToFitWidth: the size that makes `text` fit `width`, not below `min` */
export function fitSize(text: string, family: string, weight: string, size: number, min: number, width: number): number {
  measure ??= document.createElement("canvas").getContext("2d");
  if (!measure) return size;
  measure.font = `${weight} ${size}px ${family}`;
  const w = measure.measureText(text).width;
  return w > width ? Math.max(min, (size * width) / w) : size;
}

/**
 * style of an image shown at its natural size, centred in a frame
 * (UIViewContentModeCenter, and buttons whose image is smaller than the button)
 */
export function centred(frame: [number, number, number, number], size: [number, number]): string {
  const [x, y, w, h] = frame;
  const [iw, ih] = size;
  return `left:${x + (w - iw) / 2}px;top:${y + (h - ih) / 2}px;width:${iw}px;height:${ih}px`;
}

/** style of a frame {{x, y}, {w, h}} */
export function frame(x: number, y: number, w: number, h: number): string {
  return `left:${x}px;top:${y}px;width:${w}px;height:${h}px`;
}

/** natural sizes in points of the small images of the menus */
export const SIZE = {
  locked: [38, 53], tick: [30, 26], medal: [38, 52], newrecord: [100, 100], pause: [44, 43], restart: [43, 42],
  audio: [43, 43], control: [43, 43], social: [57, 57],
} satisfies Record<string, [number, number]>;
