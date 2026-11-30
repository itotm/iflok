// The level being edited: its state, the selection, undo and redo, and the
// changes the tools make. Undo keeps whole copies of the level: a level is a
// few kilobytes, two hundred steps are nothing.

import { LIMITS, type Difficulty, type Kind, type Level } from "@iflok/engine";
import { getVertex, isSegmentKind, refKey, setVertex, verticesOf, withWelded, type Ref, type Vertex } from "./model.ts";

const HISTORY = 200;

export interface Clip {
  kind: Kind;
  item: unknown;
}

export class EditorDoc {
  level = $state() as Level;
  selection = $state<Ref[]>([]);
  /** grows at every change: saving, checks and drawing follow it */
  rev = $state(0);
  canUndo = $state(false);
  canRedo = $state(false);
  private undoStack: string[] = [];
  private redoStack: string[] = [];

  constructor(level: Level) {
    this.level = level;
  }

  get selectedKeys(): Set<string> {
    return new Set(this.selection.map(refKey));
  }

  /** remembers the level as it is, before a change */
  checkpoint(): void {
    this.undoStack.push(JSON.stringify(this.level));
    if (this.undoStack.length > HISTORY) this.undoStack.shift();
    this.redoStack = [];
    this.canUndo = true;
    this.canRedo = false;
  }

  /** a checkpoint, the change, and the notice */
  change(f: (l: Level) => void): void {
    this.checkpoint();
    f(this.level);
    this.rev++;
  }

  /** the gold time of a difficulty, in whole seconds within the limits */
  setGold(d: Difficulty, seconds: number): void {
    const v = Math.round(Math.min(LIMITS.maxGold, Math.max(1, seconds)));
    this.change((l) => {
      l.timeForGold[d - 1] = v;
    });
  }

  /** after changes made without a new checkpoint (a drag) */
  touched(): void {
    this.rev++;
  }

  undo(): void {
    const prev = this.undoStack.pop();
    if (prev === undefined) return;
    this.redoStack.push(JSON.stringify(this.level));
    this.level = JSON.parse(prev);
    this.afterHistory();
  }

  redo(): void {
    const next = this.redoStack.pop();
    if (next === undefined) return;
    this.undoStack.push(JSON.stringify(this.level));
    this.level = JSON.parse(next);
    this.afterHistory();
  }

  private afterHistory(): void {
    this.selection = this.selection.filter((r) => this.exists(r));
    this.canUndo = this.undoStack.length > 0;
    this.canRedo = this.redoStack.length > 0;
    this.rev++;
  }

  exists(r: Ref): boolean {
    const item = (this.level[r.kind] as unknown[])[r.i];
    if (!item) return false;
    return r.p === undefined || r.p < (item as { points: unknown[] }).points.length;
  }

  /** adds an element (with a checkpoint) and returns its reference */
  add<K extends Kind>(kind: K, item: Level[K][number]): Ref {
    this.checkpoint();
    (this.level[kind] as Level[K][number][]).push(item);
    this.rev++;
    return { kind, i: this.level[kind].length - 1 };
  }

  /** deletes elements; a point of a bone deletes the whole bone */
  remove(refs: Ref[]): void {
    if (!refs.length) return;
    this.checkpoint();
    const byKind = new Map<Kind, Set<number>>();
    for (const r of refs) byKind.set(r.kind, (byKind.get(r.kind) ?? new Set()).add(r.i));
    for (const [kind, set] of byKind) {
      const list = this.level[kind] as unknown[];
      for (const i of [...set].sort((a, b) => b - a)) list.splice(i, 1);
    }
    this.selection = [];
    this.rev++;
  }

  /** copies of the selected elements (whole bones) */
  copy(refs: Ref[]): Clip[] {
    const seen = new Set<string>();
    const out: Clip[] = [];
    for (const r of refs) {
      const k = `${r.kind}:${r.i}`;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({ kind: r.kind, item: JSON.parse(JSON.stringify((this.level[r.kind] as unknown[])[r.i])) });
    }
    return out;
  }

  /** adds copies, moved by (dx, dy), and selects them */
  paste(clips: Clip[], dx: number, dy: number): void {
    if (!clips.length) return;
    this.checkpoint();
    const added: Ref[] = [];
    for (const c of clips) {
      const item = JSON.parse(JSON.stringify(c.item));
      const list = this.level[c.kind] as unknown[];
      list.push(item);
      const ref = { kind: c.kind, i: list.length - 1 };
      for (const v of verticesOf(this.level, ref)) {
        const p = getVertex(this.level, v);
        setVertex(this.level, v, { x: p.x + dx, y: p.y + dy });
      }
      added.push(ref);
    }
    this.selection = added;
    this.rev++;
  }

  /** the points a move of these elements drags along */
  movingVertices(refs: Ref[]): Vertex[] {
    const vs = refs.flatMap((r) => verticesOf(this.level, r));
    return withWelded(this.level, vs);
  }

  /** moves points from where they were in `origin` (a copy of the level when the drag started) */
  moveFrom(origin: Level, vs: Vertex[], dx: number, dy: number): void {
    for (const v of vs) {
      const p = getVertex(origin, v);
      setVertex(this.level, v, { x: Math.round(p.x + dx), y: Math.round(p.y + dy) });
    }
    this.rev++;
  }

  nudge(dx: number, dy: number): void {
    if (!this.selection.length) return;
    this.checkpoint();
    const origin = JSON.parse(JSON.stringify(this.level)) as Level;
    this.moveFrom(origin, this.movingVertices(this.selection), dx, dy);
  }

  /** the selected segments of a kind, for the panel */
  isSegment(r: Ref): boolean {
    return isSegmentKind(r.kind);
  }
}
