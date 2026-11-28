// Records and unlocked levels of the classic game, per difficulty, as
// SavesDatabase.m kept them on the iPhone.

import type { Difficulty } from "@iflok/engine";
import { load, save } from "./storage.ts";

interface Progress {
  /** highest level that can be played, per difficulty */
  next: Record<Difficulty, number>;
  /** best time in seconds, key "difficulty:level" */
  best: Record<string, number>;
  last: { level: number; difficulty: Difficulty };
}

const fresh = (): Progress => ({ next: { 1: 1, 2: 1, 3: 1 }, best: {}, last: { level: 1, difficulty: 1 } });

export const progress: Progress = load("classic.progress", fresh());

export function bestTime(d: Difficulty, level: number): number | null {
  return progress.best[`${d}:${level}`] ?? null;
}

/** records a win; returns true when it is a new record */
export function recordWin(d: Difficulty, level: number, seconds: number, levelCount: number): boolean {
  const key = `${d}:${level}`;
  const old = progress.best[key];
  const isRecord = old === undefined || seconds < old;
  if (isRecord) progress.best[key] = seconds;
  if (level >= progress.next[d]) progress.next[d] = Math.min(levelCount, level + 1);
  progress.last = { level: Math.min(levelCount, level + 1), difficulty: d };
  save("classic.progress", progress);
  return isRecord;
}

export function rememberLast(level: number, d: Difficulty): void {
  progress.last = { level, difficulty: d };
  save("classic.progress", progress);
}

/** 1'02"35 or 12"35, like the original */
export function formatTime(t: number): string {
  const minutes = Math.floor(t / 60);
  const s = Math.floor(t) % 60;
  const cs = Math.floor(t * 100) % 100;
  const pad = (n: number) => String(n).padStart(2, "0");
  return minutes > 0 ? `${minutes}'${pad(s)}"${pad(cs)}` : `${s}"${pad(cs)}`;
}
