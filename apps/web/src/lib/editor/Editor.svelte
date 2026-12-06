<script lang="ts">
  // The level editor: a canvas with zoom and pan (two fingers on a tablet),
  // grid and snapping, the tools on the left, the properties and the checks
  // on the right. Every change is saved in the browser at once; "Try" plays
  // the level with the same engine as the game.
  import { onMount, untrack } from "svelte";
  import {
    BONUS_DEFAULTS, LIMITS, startOffset, validateLevel,
    type Catalog, type Issue, type Level, type LevelPack, type Point, type WallLook,
  } from "@iflok/engine";
  import { Images } from "../renderer.ts";
  import { EditorDoc, type Clip } from "./doc.svelte.ts";
  import { decorationAt, drawGeometry, drawHandles, drawScene, editorImages } from "./draw.ts";
  import {
    getVertex, hitTest, inRect, isCircleKind, isSegmentKind, makeBridge, refKey, sameRef, segmentEnds, vertexKeys, withWelded,
    type Ref, type Vertex,
  } from "./model.ts";
  import { putLevel, type SavedLevel } from "./store.ts";
  import Palette from "./Palette.svelte";
  import { SHORTCUTS, type Tool } from "./palette.ts";
  import Inspector from "./Inspector.svelte";
  import Player from "./Player.svelte";
  import ShareDialog from "./ShareDialog.svelte";
  import { te } from "./texts.ts";

  let { saved, catalog, classic, onBack, onSaved }: {
    saved: SavedLevel;
    catalog: Catalog;
    classic: LevelPack;
    onBack: () => void;
    /** after every save, also the last one when the editor closes */
    onSaved: (s: SavedLevel) => void;
  } = $props();

  const doc = new EditorDoc(untrack(() => {
    const l = JSON.parse(JSON.stringify(saved.level)) as Level;
    l.decorations ??= []; // levels saved before the decorations
    return l;
  }));

  const POLYLINE: Tool[] = ["wall", "fence", "stream", "gate"];
  const CIRCLE_DEFAULT: Partial<Record<Tool, number>> = { pen: 70, rock: 15, tree: 12, water: 50, mud: 40, hay: 18 };
  const ANIMALS = Object.entries(untrack(() => catalog).sheep).filter(([, t]) => t.params).map(([id]) => id);

  let tool = $state<Tool>("select");
  const DECOR = Object.entries(untrack(() => catalog).decorations ?? {});
  let decorType = $state(DECOR[0]?.[0] ?? "");
  let animalType = $state("1");
  let streamType = $state("2");
  let bridgeWidth = $state(44);
  let grid = $state(10);
  let showTop = $state(true);
  let showGeometry = $state(true);
  let view = $state({ x: 0, y: 0, zoom: 1 });
  let issues = $state<Issue[]>([]);
  let status = $state<"saved" | "saving">("saved");
  let playing = $state(false);
  let sharing = $state(false);

  let canvas: HTMLCanvasElement;
  let box: HTMLDivElement;
  let boxWidth = $state(800);
  let boxHeight = $state(600);
  const images = new Images();
  let clipboard: Clip[] = [];

  // what the pointer is doing
  type Op =
    | { type: "pan"; start: Point; view0: { x: number; y: number } }
    | { type: "move"; origin: Level; vs: Vertex[]; primary: Point; start: Point; skip: Set<string>; started: boolean }
    | { type: "radius"; ref: Ref; started: boolean }
    | { type: "rect"; start: Point; end: Point; add: boolean }
    | { type: "circle"; center: Point; r: number }
    | { type: "bridge"; a: Point; b: Point }
    | { type: "place"; at: Point };
  let op: Op | null = null;
  /** the line being drawn before the last tap, given back if that tap becomes a pinch */
  let draftBefore: Point[] | null = null;
  let draft = $state<Point[]>([]); // the points of a line being drawn
  let cursor: Point | null = null;
  const pointers = new Map<number, Point>();
  let gesture: { dist: number; mid: Point; view0: { x: number; y: number; zoom: number } } | null = null;
  let spaceHeld = false;

  const errors = $derived(issues.filter((i) => i.severity === "error"));
  // the elements with a problem; a whole bone flags its five points
  const flagged = $derived(new Set(issues.flatMap((i) => {
    if (!i.ref) return [];
    const { kind, index, point } = i.ref;
    if (kind === "bonuses" && point === undefined) return [0, 1, 2, 3, 4].map((p) => refKey({ kind, i: index, p }));
    return [refKey({ kind, i: index, p: point })];
  })));
  const single = $derived(doc.selection.length === 1 ? doc.selection[0] : null);

  // ---------------------------------------------------------------- view

  function toLevel(p: Point): Point {
    return { x: (p.x - view.x) / view.zoom, y: (p.y - view.y) / view.zoom };
  }

  function local(e: PointerEvent | WheelEvent | MouseEvent): Point {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function fit() {
    const s = doc.level.size;
    const zoom = Math.max(0.1, Math.min((boxWidth - 40) / s.x, (boxHeight - 40) / s.y, 3));
    view = { zoom, x: (boxWidth - s.x * zoom) / 2, y: (boxHeight - s.y * zoom) / 2 };
  }

  function zoomAt(p: Point, factor: number) {
    const zoom = Math.max(0.1, Math.min(8, view.zoom * factor));
    const k = zoom / view.zoom;
    view = { zoom, x: p.x - (p.x - view.x) * k, y: p.y - (p.y - view.y) * k };
  }

  function centreOn(p: Point) {
    view = { ...view, x: boxWidth / 2 - p.x * view.zoom, y: boxHeight / 2 - p.y * view.zoom };
  }

  // ---------------------------------------------------------------- drawing

  let frame = 0;
  function redraw() {
    if (!frame) frame = requestAnimationFrame(draw);
  }

  function draw() {
    frame = 0;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const w = Math.round(boxWidth * dpr);
    const h = Math.round(boxHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const c = canvas.getContext("2d")!;
    const l = doc.level;
    const z = view.zoom;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.fillStyle = "#1b211b";
    c.fillRect(0, 0, boxWidth, boxHeight);
    c.translate(view.x, view.y);
    c.scale(z, z);
    c.save();
    c.beginPath();
    c.rect(0, 0, l.size.x, l.size.y);
    c.clip();
    drawScene(c, l, catalog, images, showTop);
    if (grid && grid * z >= 6) {
      c.strokeStyle = "rgba(255,255,255,0.08)";
      c.lineWidth = 1 / z;
      c.beginPath();
      for (let x = grid; x < l.size.x; x += grid) {
        c.moveTo(x, 0);
        c.lineTo(x, l.size.y);
      }
      for (let y = grid; y < l.size.y; y += grid) {
        c.moveTo(0, y);
        c.lineTo(l.size.x, y);
      }
      c.stroke();
    }
    c.restore();
    c.strokeStyle = "rgba(255,255,255,0.7)";
    c.lineWidth = 1.5 / z;
    c.strokeRect(0, 0, l.size.x, l.size.y);
    // the screen at the start of the game
    const o = startOffset(l);
    c.setLineDash([8 / z, 6 / z]);
    c.strokeStyle = "rgba(255,255,255,0.45)";
    c.strokeRect(-o.x, -o.y, 320, 480);
    c.setLineDash([]);

    drawGeometry(c, l, catalog, images, { showTop, showGeometry, zoom: z, selected: doc.selectedKeys, flagged });
    drawHandles(c, l, doc.selection, z);

    // what is being drawn
    c.strokeStyle = "#22d3ee";
    c.fillStyle = "rgba(34,211,238,0.15)";
    c.lineWidth = 2 / z;
    if (draft.length) {
      c.beginPath();
      draft.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
      if (cursor) c.lineTo(cursor.x, cursor.y);
      c.stroke();
      for (const p of draft) c.fillRect(p.x - 3 / z, p.y - 3 / z, 6 / z, 6 / z);
    }
    if (op?.type === "circle") {
      c.beginPath();
      c.arc(op.center.x, op.center.y, Math.max(1, op.r), 0, 2 * Math.PI);
      c.fill();
      c.stroke();
    }
    if (op?.type === "bridge") {
      const b = makeBridge(op.a, op.b, bridgeWidth);
      for (const s of [...b.gates, ...b.rails]) {
        c.beginPath();
        c.moveTo(s.x1, s.y1);
        c.lineTo(s.x2, s.y2);
        c.stroke();
      }
    }
    if (op?.type === "rect") {
      c.setLineDash([4 / z, 3 / z]);
      c.fillRect(op.start.x, op.start.y, op.end.x - op.start.x, op.end.y - op.start.y);
      c.strokeRect(op.start.x, op.start.y, op.end.x - op.start.x, op.end.y - op.start.y);
      c.setLineDash([]);
    }
  }

  $effect(() => {
    // everything the drawing depends on
    void [doc.rev, doc.level, doc.selection, view, showTop, showGeometry, grid, boxWidth, boxHeight, flagged, draft];
    redraw();
  });

  // the 2010 images, when the background changes
  let imagesFor: string | null = null;
  $effect(() => {
    const key = doc.level.images.background + doc.level.images.top;
    if (key === imagesFor) return;
    imagesFor = key;
    void images.load(editorImages($state.snapshot(doc.level) as Level, catalog)).then(redraw);
  });

  // ---------------------------------------------------------------- saving and checks

  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  let checkTimer: ReturnType<typeof setTimeout> | undefined;
  function save() {
    clearTimeout(saveTimer);
    const s: SavedLevel = { ...saved, level: $state.snapshot(doc.level) as Level, updated: Date.now() };
    saved = s;
    void putLevel(s).then(() => {
      status = "saved";
      onSaved(s);
    });
  }
  $effect(() => {
    if (doc.rev === 0) return;
    untrack(() => {
      status = "saving";
      clearTimeout(saveTimer);
      saveTimer = setTimeout(save, 500);
    });
  });
  $effect(() => {
    void doc.rev;
    untrack(() => {
      clearTimeout(checkTimer);
      checkTimer = setTimeout(() => (issues = validateLevel($state.snapshot(doc.level) as Level, catalog)), 250);
    });
  });

  // ---------------------------------------------------------------- snapping

  function snap(p: Point, skip?: Set<string>): Point {
    const tol = 10 / view.zoom;
    let best: Point | null = null;
    let bestD = tol;
    for (const q of segmentEnds(doc.level, skip)) {
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d < bestD) {
        best = q;
        bestD = d;
      }
    }
    if (best) return { ...best };
    if (grid) return { x: Math.round(p.x / grid) * grid, y: Math.round(p.y / grid) * grid };
    return { x: Math.round(p.x), y: Math.round(p.y) };
  }

  /** snaps to the grid only (centres of things) */
  function snapGrid(p: Point): Point {
    if (grid) return { x: Math.round(p.x / grid) * grid, y: Math.round(p.y / grid) * grid };
    return { x: Math.round(p.x), y: Math.round(p.y) };
  }

  // ---------------------------------------------------------------- pointer

  function handleAt(p: Point): { vertex?: Vertex; radius?: Ref } | null {
    const tol = 7 / view.zoom;
    for (const r of doc.selection) {
      if (isSegmentKind(r.kind)) {
        const s = doc.level[r.kind][r.i];
        if (!s) continue;
        if (Math.hypot(s.x1 - p.x, s.y1 - p.y) <= tol) return { vertex: { kind: r.kind, i: r.i, end: 1 } };
        if (Math.hypot(s.x2 - p.x, s.y2 - p.y) <= tol) return { vertex: { kind: r.kind, i: r.i, end: 2 } };
      } else if (isCircleKind(r.kind)) {
        const o = doc.level[r.kind][r.i];
        if (o && Math.hypot(o.x + o.r - p.x, o.y - p.y) <= tol) return { radius: r };
      }
    }
    return null;
  }

  /** the element under the pointer; a decoration only where its drawing is */
  function pick(p: Point): Ref | null {
    return hitTest(doc.level, catalog, p, 4 / view.zoom, (i) => decorationAt(doc.level.decorations[i], catalog, images, p));
  }

  /** turns and scales the selected decorations */
  function transformDecorations(dAngle: number, kScale: number) {
    const refs = doc.selection.filter((r) => r.kind === "decorations");
    if (!refs.length) return false;
    doc.change((l) => {
      for (const r of refs) {
        const d = l.decorations[r.i];
        d.angle = (((Math.round(d.angle + dAngle) % 360) + 360) % 360);
        d.scale = Math.round(Math.min(4, Math.max(0.25, d.scale * kScale)) * 100) / 100;
      }
    });
    return true;
  }

  function startMove(vs: Vertex[], p: Point) {
    const origin = JSON.parse(JSON.stringify(doc.level)) as Level;
    op = { type: "move", origin, vs, primary: getVertex(origin, vs[0]), start: p, skip: vertexKeys(vs), started: false };
  }

  function down(e: PointerEvent) {
    canvas.setPointerCapture(e.pointerId);
    const sp = local(e);
    pointers.set(e.pointerId, sp);
    if (pointers.size === 2) {
      // two fingers: zoom and pan, and whatever one finger was doing is undone
      cancelOp();
      if (draftBefore) draft = draftBefore;
      draftBefore = null;
      const [a, b] = [...pointers.values()];
      gesture = { dist: Math.hypot(a.x - b.x, a.y - b.y), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, view0: { ...view } };
      return;
    }
    if (pointers.size > 2) return;
    if (e.button === 1 || e.button === 2 || spaceHeld) {
      op = { type: "pan", start: sp, view0: { x: view.x, y: view.y } };
      e.preventDefault();
      return;
    }
    if (e.button !== 0) return;
    const p = toLevel(sp);
    cursor = p;

    if (POLYLINE.includes(tool)) {
      const q = snap(p);
      const last = draft[draft.length - 1];
      if (last && Math.hypot(last.x - q.x, last.y - q.y) < 3 / view.zoom + 0.5) finishDraft(); // double click
      else if (draft.length >= 3 && Math.hypot(draft[0].x - q.x, draft[0].y - q.y) < 10 / view.zoom) {
        draft = [...draft, { ...draft[0] }];
        finishDraft();
      } else if (tool === "gate" && draft.length === 1) {
        draft = [...draft, q];
        finishDraft();
      } else {
        draftBefore = draft;
        draft = [...draft, q];
      }
      return;
    }

    switch (tool) {
      case "select": {
        const h = handleAt(p);
        if (h?.vertex) {
          startMove(withWelded(doc.level, [h.vertex]), p);
          return;
        }
        if (h?.radius) {
          op = { type: "radius", ref: h.radius, started: false };
          return;
        }
        const hit = pick(p);
        if (hit) {
          const inSel = doc.selection.some((r) => sameRef(r, hit));
          if (e.shiftKey) {
            doc.selection = inSel ? doc.selection.filter((r) => !sameRef(r, hit)) : [...doc.selection, hit];
            return;
          }
          if (!inSel) doc.selection = [hit];
          startMove(doc.movingVertices(doc.selection), p);
          // the grabbed element leads the snapping
          if (op?.type === "move") {
            const lead = doc.movingVertices([hit])[0];
            op.primary = getVertex(op.origin, lead);
          }
        } else {
          op = { type: "rect", start: p, end: p, add: e.shiftKey };
          if (!e.shiftKey) doc.selection = [];
        }
        return;
      }
      case "pen": case "rock": case "tree": case "water": case "mud": case "hay":
        op = { type: "circle", center: snapGrid(p), r: 0 };
        return;
      case "bridge": {
        const a = snapGrid(p);
        op = { type: "bridge", a, b: a };
        return;
      }
      case "bone": case "animal": case "dog": case "windmill": case "decor":
        // on release: a second finger turns the tap into a pinch
        op = { type: "place", at: snapGrid(p) };
        return;
    }
  }

  /** puts the element of the tool at a point */
  function place(q: Point) {
    switch (tool) {
      case "bone": {
        const s = doc.level.size;
        const points = [0, 1, 2, 3, 4].map((k) => ({
          x: Math.round(Math.min(s.x - 15, Math.max(15, q.x + Math.cos((k * 2 * Math.PI) / 5 - Math.PI / 2) * 60))),
          y: Math.round(Math.min(s.y - 15, Math.max(15, q.y + Math.sin((k * 2 * Math.PI) / 5 - Math.PI / 2) * 60))),
        }));
        const ref = doc.add("bonuses", { upper: false, type: BONUS_DEFAULTS.type, showProbability: BONUS_DEFAULTS.showProbability, animation: BONUS_DEFAULTS.animation, points });
        doc.selection = [{ ...ref, p: 0 }];
        return;
      }
      case "animal":
        doc.selection = [doc.add("sheep", { x: q.x, y: q.y, type: animalType, upper: false })];
        return;
      case "dog":
        doc.selection = [doc.add("dogs", { x: q.x, y: q.y, type: "1", upper: false })];
        return;
      case "windmill":
        doc.selection = [doc.add("statics", { x: q.x, y: q.y, z: 1, animation: "1" })];
        return;
      case "decor": {
        const t = catalog.decorations?.[decorType];
        if (t) doc.selection = [doc.add("decorations", { type: decorType, x: q.x, y: q.y, angle: 0, scale: 1, solid: t.effects.length > 0 })];
        return;
      }
    }
  }

  function move(e: PointerEvent) {
    const sp = local(e);
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, sp);
    if (gesture && pointers.size >= 2) {
      const [a, b] = [...pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const g = gesture;
      const zoom = Math.max(0.1, Math.min(8, g.view0.zoom * (dist / Math.max(1, g.dist))));
      const k = zoom / g.view0.zoom;
      view = { zoom, x: mid.x - (g.mid.x - g.view0.x) * k, y: mid.y - (g.mid.y - g.view0.y) * k };
      return;
    }
    const p = toLevel(sp);
    cursor = POLYLINE.includes(tool) && draft.length ? snap(p) : p;
    if (draft.length) redraw();
    if (!op) {
      updateCursor(p);
      return;
    }
    switch (op.type) {
      case "pan":
        view = { ...view, x: op.view0.x + sp.x - op.start.x, y: op.view0.y + sp.y - op.start.y };
        break;
      case "move": {
        const dx = p.x - op.start.x;
        const dy = p.y - op.start.y;
        if (!op.started) {
          if (Math.hypot(dx, dy) * view.zoom < 3) return;
          op.started = true;
          doc.checkpoint();
        }
        const target = snap({ x: op.primary.x + dx, y: op.primary.y + dy }, op.skip);
        doc.moveFrom(op.origin, op.vs, target.x - op.primary.x, target.y - op.primary.y);
        break;
      }
      case "radius": {
        const o = doc.level[op.ref.kind as "muds"][op.ref.i];
        if (!op.started) {
          op.started = true;
          doc.checkpoint();
        }
        o.r = Math.max(2, Math.round(Math.hypot(p.x - o.x, p.y - o.y)));
        doc.touched();
        break;
      }
      case "rect":
        op.end = p;
        redraw();
        break;
      case "circle":
        op.r = Math.round(Math.hypot(p.x - op.center.x, p.y - op.center.y));
        redraw();
        break;
      case "bridge":
        op.b = snapGrid(p);
        redraw();
        break;
    }
  }

  function up(e: PointerEvent) {
    pointers.delete(e.pointerId);
    draftBefore = null;
    if (gesture) {
      if (pointers.size === 0) gesture = null;
      return;
    }
    if (!op) return;
    const o = op;
    op = null;
    switch (o.type) {
      case "place":
        if (e.type !== "pointercancel") place(o.at);
        break;
      case "rect": {
        const found = inRect(doc.level, o.start, o.end);
        if (Math.hypot(o.end.x - o.start.x, o.end.y - o.start.y) * view.zoom > 3) {
          const keys = new Set(doc.selection.map(refKey));
          doc.selection = o.add ? [...doc.selection, ...found.filter((r) => !keys.has(refKey(r)))] : found;
        }
        break;
      }
      case "circle": {
        const r = o.r * view.zoom < 6 ? CIRCLE_DEFAULT[tool]! : Math.max(3, o.r);
        const { x, y } = o.center;
        let ref: Ref;
        if (tool === "pen") ref = doc.add("objectives", { x, y, r });
        else if (tool === "rock" || tool === "tree") ref = doc.add("circularObstacles", { x, y, r, type: "1", upper: false, look: tool });
        else if (tool === "water" || tool === "mud") ref = doc.add("muds", { x, y, r, type: "1", upper: false, underwater: tool === "water" });
        else ref = doc.add("foods", { x, y, r, type: "1", upper: false });
        doc.selection = [ref];
        break;
      }
      case "bridge": {
        if (Math.hypot(o.b.x - o.a.x, o.b.y - o.a.y) < 16) break;
        const b = makeBridge(o.a, o.b, bridgeWidth);
        doc.change((l) => {
          for (const g of b.gates) l.gates.push(g);
          for (const r of b.rails) l.linearObstacles.push({ ...r, type: "1", upper: true, look: "fence" });
        });
        const n = doc.level.linearObstacles.length;
        const g = doc.level.gates.length;
        doc.selection = [{ kind: "gates", i: g - 2 }, { kind: "gates", i: g - 1 }, { kind: "linearObstacles", i: n - 2 }, { kind: "linearObstacles", i: n - 1 }];
        break;
      }
    }
    redraw();
  }

  function cancelOp() {
    if (op?.type === "move" && op.started) doc.undo();
    if (op?.type === "radius" && op.started) doc.undo();
    op = null;
    redraw();
  }

  function finishDraft() {
    const pts = draft;
    draft = [];
    if (pts.length < 2) return;
    const segs = pts.slice(1).map((q, k) => ({ x1: pts[k].x, y1: pts[k].y, x2: q.x, y2: q.y })).filter((s) => s.x1 !== s.x2 || s.y1 !== s.y2);
    if (!segs.length) return;
    const kind = tool === "stream" ? "sliders" : tool === "gate" ? "gates" : "linearObstacles";
    const before = doc.level[kind].length;
    doc.change((l) => {
      for (const s of segs) {
        if (tool === "stream") l.sliders.push({ ...s, type: streamType, upper: false, underwater: true });
        else if (tool === "gate") l.gates.push(s);
        else l.linearObstacles.push({ ...s, type: "1", upper: false, look: tool as WallLook });
      }
    });
    doc.selection = segs.map((_, k) => ({ kind, i: before + k }));
  }

  function wheel(e: WheelEvent) {
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
    if (e.shiftKey) view = { ...view, x: view.x - (e.deltaY + e.deltaX) * unit };
    else zoomAt(local(e), Math.exp(-e.deltaY * unit * 0.0015));
  }

  let cursorStyle = $state("default");
  function updateCursor(p: Point) {
    if (spaceHeld) cursorStyle = "grab";
    else if (tool !== "select") cursorStyle = "crosshair";
    else if (handleAt(p)) cursorStyle = "pointer";
    else cursorStyle = pick(p) ? "move" : "default";
  }

  // ---------------------------------------------------------------- keyboard

  function setTool(t: Tool) {
    if (draft.length) finishDraft();
    tool = t;
  }

  function keydown(e: KeyboardEvent) {
    if (playing || sharing) return;
    const target = e.target as HTMLElement;
    if (target.closest("input, textarea, select, [contenteditable]")) return;
    const ctrl = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (ctrl && k === "z") {
      e.preventDefault();
      if (e.shiftKey) doc.redo();
      else doc.undo();
    } else if (ctrl && k === "y") {
      e.preventDefault();
      doc.redo();
    } else if (ctrl && k === "c") {
      clipboard = doc.copy(doc.selection);
    } else if (ctrl && k === "x") {
      clipboard = doc.copy(doc.selection);
      doc.remove(doc.selection);
    } else if (ctrl && k === "v") {
      e.preventDefault();
      doc.paste(clipboard, 20, 20);
      clipboard = doc.copy(doc.selection);
    } else if (ctrl && k === "d") {
      e.preventDefault();
      duplicate();
    } else if (ctrl && k === "a") {
      e.preventDefault();
      doc.selection = inRect(doc.level, { x: -1e5, y: -1e5 }, { x: 1e5, y: 1e5 });
    } else if (ctrl) {
      return;
    } else if (e.key === "Escape") {
      if (draft.length) finishDraft();
      else if (op) cancelOp();
      else doc.selection = [];
    } else if (e.key === "Enter") {
      if (draft.length) finishDraft();
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      doc.remove(doc.selection);
    } else if (e.key.startsWith("Arrow")) {
      e.preventDefault();
      const d = e.shiftKey ? 10 : 1;
      doc.nudge(k === "arrowleft" ? -d : k === "arrowright" ? d : 0, k === "arrowup" ? -d : k === "arrowdown" ? d : 0);
    } else if (e.key === " ") {
      e.preventDefault();
      spaceHeld = true;
      cursorStyle = "grab";
    } else if ((e.key === "[" || e.key === "]") && transformDecorations(e.key === "[" ? -15 : 15, 1)) {
      e.preventDefault();
    } else if ((e.key === "-" || e.key === "+" || e.key === "=") && transformDecorations(0, e.key === "-" ? 1 / 1.1 : 1.1)) {
      e.preventDefault();
    } else if (e.key === "0") {
      fit();
    } else if (/^[1-5]$/.test(e.key) && ANIMALS.includes(e.key)) {
      animalType = e.key;
      setTool("animal");
    } else {
      const t = (Object.keys(SHORTCUTS) as Tool[]).find((x) => SHORTCUTS[x] === k);
      if (t) setTool(t);
    }
  }

  function keyup(e: KeyboardEvent) {
    if (e.key === " ") {
      spaceHeld = false;
      cursorStyle = "default";
    }
  }

  function duplicate() {
    doc.paste(doc.copy(doc.selection), 20, 20);
  }

  function showIssue(refs: Ref[]) {
    const found = refs.filter((r) => doc.exists(r));
    if (!found.length) return;
    doc.selection = found;
    tool = "select";
    centreOn(getVertex(doc.level, doc.movingVertices([found[0]])[0]));
  }

  onMount(() => {
    fit();
    const ro = new ResizeObserver(() => redraw());
    ro.observe(box);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(frame);
      if (status === "saving") save();
      clearTimeout(checkTimer);
    };
  });

</script>

<svelte:window onkeydown={keydown} onkeyup={keyup} onblur={() => (spaceHeld = false)} />

<div class="flex h-[calc(100dvh-3.5rem)] flex-col bg-paper"> <!-- under the 3.5 rem bar of App.svelte -->
  <!-- top bar -->
  <div class="flex flex-wrap items-center gap-2 border-b border-grass/30 px-2 py-1.5 text-sm">
    <button class="rounded px-2 py-1 font-bold text-grass hover:bg-grass/10" onclick={onBack}>← {te("back")}</button>
    <input class="w-48 rounded border border-grass/40 bg-white px-2 py-1 font-bold" value={doc.level.name} aria-label={te("name")}
      onchange={(e) => { const v = e.currentTarget.value.slice(0, LIMITS.nameLength); doc.change((l) => { l.name = v; }); }} />
    <span class="mx-1 h-5 w-px bg-grass/30"></span>
    <button class="rounded px-2 py-1 hover:bg-grass/10 disabled:opacity-30" disabled={!doc.canUndo} onclick={() => doc.undo()} title="{te('undo')} (Ctrl+Z)">↶ {te("undo")}</button>
    <button class="rounded px-2 py-1 hover:bg-grass/10 disabled:opacity-30" disabled={!doc.canRedo} onclick={() => doc.redo()} title="{te('redo')} (Ctrl+Y)">↷ {te("redo")}</button>
    <span class="mx-1 h-5 w-px bg-grass/30"></span>
    <label class="flex items-center gap-1">{te("grid")}
      <select class="rounded border border-grass/40 bg-white px-1" bind:value={grid}>
        <option value={0}>{te("gridOff")}</option>
        {#each [5, 10, 20, 40] as g (g)}<option value={g}>{g}</option>{/each}
      </select></label>
    <button class="rounded px-2 py-1 hover:bg-grass/10" onclick={() => zoomAt({ x: boxWidth / 2, y: boxHeight / 2 }, 1 / 1.25)} title={te("zoomOut")}>−</button>
    <button class="w-14 rounded px-1 py-1 tabular-nums hover:bg-grass/10" onclick={fit} title="{te('zoomFit')} (0)">{Math.round(view.zoom * 100)}%</button>
    <button class="rounded px-2 py-1 hover:bg-grass/10" onclick={() => zoomAt({ x: boxWidth / 2, y: boxHeight / 2 }, 1.25)} title={te("zoomIn")}>+</button>
    <label class="flex items-center gap-1"><input type="checkbox" bind:checked={showGeometry} /> {te("viewGeometry")}</label>
    <label class="flex items-center gap-1"><input type="checkbox" bind:checked={showTop} /> {te("viewTop")}</label>
    <span class="ml-auto text-xs text-ink/60" role="status">{status === "saved" ? te("saved") : te("saving")}</span>
    <button class="rounded-lg border-2 border-grass px-3 py-1 font-bold text-grass" onclick={() => (sharing = true)}>{te("share")}</button>
    <button class="rounded-lg bg-grass px-3 py-1 font-bold text-white disabled:opacity-40" disabled={errors.length > 0}
      title={errors.length ? te("cannotPlay") : ""} onclick={() => (playing = true)}>▶ {te("test")}</button>
  </div>

  <div class="flex min-h-0 flex-1">
    <!-- what can be put on the level -->
    <Palette {catalog} {tool} {decorType} {animalType} bind:streamType bind:bridgeWidth drafting={draft.length > 0} onFinishDraft={finishDraft}
      onPick={(t, v) => { if (t === "decor" && v) decorType = v; if (t === "animal" && v) animalType = v; setTool(t); }} />

    <!-- canvas -->
    <div class="relative min-w-0 flex-1 overflow-hidden" bind:this={box} bind:clientWidth={boxWidth} bind:clientHeight={boxHeight}>
      <canvas bind:this={canvas} class="absolute inset-0 h-full w-full touch-none select-none" style="cursor: {cursorStyle}"
        onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up} onwheel={wheel}
        oncontextmenu={(e) => e.preventDefault()} onpointerleave={() => { cursor = null; if (draft.length) redraw(); }}></canvas>
      <p class="pointer-events-none absolute inset-x-2 bottom-1 truncate text-[11px] text-white/60">{te("shortcuts")}</p>
    </div>

    <!-- properties and checks -->
    <Inspector {doc} {catalog} {classic} {issues} onFit={fit} onDuplicate={duplicate} onTransform={transformDecorations} onShowIssue={showIssue} />
  </div>
</div>

{#if playing}
  <Player level={$state.snapshot(doc.level) as Level} {catalog} test onClose={() => (playing = false)} onGold={(d, t) => doc.setGold(d, t)} />
{/if}
{#if sharing}
  <ShareDialog levels={[$state.snapshot(doc.level) as Level]} title={doc.level.name} onClose={() => (sharing = false)} />
{/if}
