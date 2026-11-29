// Records, unlocked levels and options of the classic game, as SavesDatabase.m
// kept them on the iPhone. The defaults are those of savesv2.db, the database
// the app shipped with: normal difficulty, levels 1-21 playable on every
// difficulty (NextLevelDiff = 21, the first level to earn is 22), touch
// control. The audio setting is kept by audio.ts.

import type { ControlType, Difficulty } from "@iflok/engine";
import { load, save } from "./storage.ts";

interface Progress {
  /** highest level that can be played, per difficulty (NextLevelDiff1-3) */
  next: Record<Difficulty, number>;
  /** best time in seconds, key "difficulty:level" (Min(Time) of the Records table) */
  best: Record<string, number>;
  /** LastLevel and LastDiff */
  last: { level: number; difficulty: Difficulty };
  control: ControlType;
}

const SHIPPED_NEXT_LEVEL = 21;
const fresh = (): Progress => ({
  next: { 1: SHIPPED_NEXT_LEVEL, 2: SHIPPED_NEXT_LEVEL, 3: SHIPPED_NEXT_LEVEL },
  best: {},
  last: { level: 1, difficulty: 2 },
  control: "touch",
});

function loadProgress(): Progress {
  const p = { ...fresh(), ...load<Partial<Progress>>("classic.progress", {}) };
  // saves of the first prototype started from level 1
  for (const d of [1, 2, 3] as Difficulty[]) p.next[d] = Math.max(p.next[d] ?? 1, SHIPPED_NEXT_LEVEL);
  return p;
}

export const progress: Progress = loadProgress();

const store = () => save("classic.progress", progress);

export function bestTime(d: Difficulty, level: number): number | null {
  return progress.best[`${d}:${level}`] ?? null;
}

/**
 * records a win as GlView.showSuccessView did; returns true when it is a new
 * record. As in 2010 the first win of a level is never a record: the old
 * record was read as Min(Time) of no rows, that is 0 (defect B5).
 */
export function recordWin(d: Difficulty, level: number, seconds: number, levelCount: number): boolean {
  const key = `${d}:${level}`;
  const old = progress.best[key];
  const isRecord = old !== undefined && seconds < old;
  if (old === undefined || seconds < old) progress.best[key] = seconds;
  progress.last = { level: level < levelCount ? level + 1 : level, difficulty: progress.last.difficulty };
  if (level >= progress.next[d]) progress.next[d] = level + 1;
  store();
  return isRecord;
}

export function rememberLast(level: number, d: Difficulty): void {
  progress.last = { level, difficulty: d };
  store();
}

export function setControlSetting(c: ControlType): void {
  progress.control = c;
  store();
}

/** 1'02"35, or " 9"35" with the seconds padded by a space, as the original %2d */
export function formatTime(t: number): string {
  const minutes = Math.floor(t / 60);
  const s = Math.floor(t) % 60;
  const cs = Math.floor(t * 100) % 100;
  const pad = (n: number) => String(n).padStart(2, "0");
  return minutes > 0 ? `${minutes}'${pad(s)}"${pad(cs)}` : `${String(s).padStart(2, " ")}"${pad(cs)}`;
}
