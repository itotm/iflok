// Records and unlocked levels of the modern campaign. Two things differ from
// the 2010 game, whose defects stay in progress.ts: the first win of a level
// is a record (B5), and a win opens the next level on the easier difficulties
// too (B6).

import type { Difficulty } from "@iflok/engine";
import { load, save } from "../storage.ts";

/** the levels open from the start, as in 2010 about half of them */
export const OPEN_LEVELS = 20;

export interface ModernRecord {
  time: number;
  /** the best medal: not always the one of the best time (the wolf takes the gold away) */
  medal: string | null;
}

interface ModernProgress {
  /** the last level that can be played, per difficulty */
  next: Record<Difficulty, number>;
  /** key "difficulty:level id" */
  best: Record<string, ModernRecord>;
  difficulty: Difficulty;
}

const RANK: Record<string, number> = { bronze: 1, silver: 2, gold: 3 };
const rank = (m: string | null): number => (m ? (RANK[m] ?? 0) : 0);

function read(): ModernProgress {
  const p = load<Partial<ModernProgress>>("modern.progress", {});
  const next = (d: Difficulty) => Math.max(OPEN_LEVELS, Number(p.next?.[d]) || 0);
  return { next: { 1: next(1), 2: next(2), 3: next(3) }, best: p.best ?? {}, difficulty: p.difficulty ?? 2 };
}

const state = read();
const store = () => save("modern.progress", state);

export const isOpen = (d: Difficulty, number: number): boolean => number <= state.next[d];
export const recordOf = (d: Difficulty, id: string): ModernRecord | null => state.best[`${d}:${id}`] ?? null;
export const lastDifficulty = (): Difficulty => state.difficulty;

/** keeps a win; true when the time is a record */
export function recordModernWin(d: Difficulty, id: string, number: number, time: number, medal: string | null): boolean {
  const key = `${d}:${id}`;
  const old = state.best[key];
  const record = !old || time < old.time;
  state.best[key] = { time: record ? time : old.time, medal: old && rank(old.medal) > rank(medal) ? old.medal : medal };
  state.difficulty = d;
  for (const e of [1, 2, 3] as Difficulty[]) if (e <= d) state.next[e] = Math.max(state.next[e], number + 1);
  store();
  return record;
}
