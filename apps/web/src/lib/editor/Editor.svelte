<script lang="ts">
  // The editor of the modern levels (F5): the palette on the left, the level
  // in the middle, the options of the tool, the level and the checks on the
  // right. On narrower screens the two sides are drawers over the level.
  // Everything works by touch, without a keyboard (D44): the actions on the
  // selection are buttons next to it; the keyboard is only a shortcut on a PC.
  //
  // The level is immutable: every change makes a new level object (edit.ts),
  // the undo history is a list of levels, and the scene (models and footprint,
  // modern.buildScene) is built again after each change. The scenery is drawn
  // once into two cached canvases (under and over the animals) and copied at
  // every frame; a gesture draws what it is making, or the element it moves,
  // over the cache of the rest.
  import { onMount } from "svelte";
  import { modern, type Catalog, type LevelPack, type Point } from "@iflok/engine";
  import { ABOVE, BELOW, animated, drawBonePoints, drawMeadow, drawScenery } from "../modern/draw.ts";
  import { drawSprites, levelSprites, spriteOf, sprites } from "../modern/sprites.ts";
  import { load, save } from "../storage.ts";
  import Palette from "./Palette.svelte";
  import Player from "./Player.svelte";
  import { putLevel, type SavedLevel } from "./store.ts";
  import {
    ROWS, TOOLS, brushState, emptyResult, gestureResult, hintKey, isLineKind, nextLineKind, randomSeed, rowState, saveTools, usesBrush,
    degOf, type Gesture,
  } from "./tools.ts";
  import {
    boxOf, duplicate, elIndex, exists, gateHandle, nextId, pick, remove, resize, resizeGate, rotHandle, rotValue, rotate,
    sizeHandle, translate, updateElement, type Box, type RotHandle, type Sel, type SizeHandle,
  } from "./edit.ts";
  import { drawBrush, drawFootprint, drawGuide, drawIssues, drawSelection, drawSnaps, tag } from "./overlay.ts";
  import { animalName, issueText, kindName, te, type EditorTextKey } from "./texts.ts";

  type Level = modern.ModernLevel;
  type Scene = modern.Scene;
  type Element = modern.Element;
  const { clamp, dist } = modern.geom;

  let { saved, catalog, classic, onBack, onSaved }: {
    saved: SavedLevel;
    catalog: Catalog;
    classic: LevelPack;
    onBack: () => void;
    onSaved: (s: SavedLevel) => void;
  } = $props();

  // ---------------------------------------------------------------- state

  interface Snapshot {
    level: Level;
    sel: Sel | null;
  }
  // svelte-ignore state_referenced_locally
  let level = $state.raw<Level>(saved.level);
  let sel = $state.raw<Sel | null>(null);
  let tool = $state("select");
  let undoStack = $state.raw<Snapshot[]>([]);
  let redoStack = $state.raw<Snapshot[]>([]);
  let issues = $state.raw<modern.ModernIssue[]>([]);
  let showFp = $state(load<boolean>("editor.footprint", false));
  let paletteOpen = $state(false);
  let panelOpen = $state(false);
  // the palette stays on the left from 1024 pixels (an iPad held sideways), the panel on the right from 1280;
  // below, each is a drawer over the level
  let wideL = $state(true);
  let wideR = $state(true);
  let testing = $state(false);
  let toastText = $state("");
  let saving = $state(false);
  let spritesVersion = $state(0);
  let hintHidden = $state(false);
  let hintFull = $state(false);
  const HISTORY = 200;

  // the scene of the level, built again only when the elements or the kinds of animals change
  let sceneMemo: { elements: Element[]; kinds: string; scene: Scene } | null = null;
  function sceneOf(l: Level): Scene {
    const kinds = [...new Set(l.animals.map((a) => a.kind))].sort().join();
    if (sceneMemo && sceneMemo.elements === l.elements && sceneMemo.kinds === kinds) return sceneMemo.scene;
    const scene = modern.buildScene(l, catalog);
    sceneMemo = { elements: l.elements, kinds, scene };
    return scene;
  }
  const scene = $derived(sceneOf(level));
  const passW = $derived(scene.widths.max);
  const errors = $derived(issues.filter((i) => i.severity === "error"));

  // ---------------------------------------------------------------- changes, history, saving

  function apply(next: Level, nextSel: Sel | null = sel) {
    undoStack = [...undoStack.slice(1 - HISTORY), { level, sel }];
    redoStack = [];
    level = next;
    sel = exists(next, nextSel) ? nextSel : null;
    changed();
  }

  function changed() {
    scheduleSave();
    scheduleCheck();
    requestRender();
  }

  function undo() {
    if (!undoStack.length || gesture) return;
    const s = undoStack[undoStack.length - 1];
    undoStack = undoStack.slice(0, -1);
    redoStack = [...redoStack, { level, sel }];
    level = s.level;
    sel = exists(s.level, s.sel) ? s.sel : null;
    changed();
  }

  function redo() {
    if (!redoStack.length || gesture) return;
    const s = redoStack[redoStack.length - 1];
    redoStack = redoStack.slice(0, -1);
    undoStack = [...undoStack, { level, sel }];
    level = s.level;
    sel = exists(s.level, s.sel) ? s.sel : null;
    changed();
  }

  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  function scheduleSave() {
    saving = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 400);
  }
  async function flush() {
    clearTimeout(saveTimer);
    saveTimer = undefined;
    const s: SavedLevel = { ...saved, level, updated: Date.now() };
    await putLevel(s);
    onSaved(s);
    saving = false;
  }

  let checkTimer: ReturnType<typeof setTimeout> | undefined;
  function scheduleCheck() {
    clearTimeout(checkTimer);
    checkTimer = setTimeout(() => {
      issues = modern.validateModernLevel(level, catalog, sceneOf(level));
      requestRender();
    }, 250);
  }

  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  function toast(text: string) {
    toastText = text;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toastText = ""), 2600);
  }

  function setTool(t: string) {
    if (!TOOLS[t]) return;
    tool = t;
    hintHidden = false;
    if (t !== "select") sel = null;
    if (!wideL) paletteOpen = false;
    requestRender();
  }

  // ---------------------------------------------------------------- view

  let canvas = $state<HTMLCanvasElement>();
  let wrap = $state<HTMLDivElement>();
  let bar = $state<HTMLDivElement>();
  let ctx: CanvasRenderingContext2D | null = null;
  const view = { z: 1, ox: 0, oy: 0 };
  let dpr = 1;
  let cw = 0;
  let ch = 0;
  let fitted = false;

  const toWorld = (s: Point): Point => ({ x: (s.x - view.ox) / view.z, y: (s.y - view.oy) / view.z });
  const toScreen = (w: Point): Point => ({ x: w.x * view.z + view.ox, y: w.y * view.z + view.oy });
  const inView = (w: Point): boolean => {
    const s = toScreen(w);
    return s.x >= 12 && s.y >= 12 && s.x <= cw - 12 && s.y <= ch - 12;
  };

  function resizeCanvas() {
    if (!canvas || !wrap) return;
    dpr = Math.min(3, window.devicePixelRatio || 1);
    cw = wrap.clientWidth;
    ch = wrap.clientHeight;
    canvas.width = Math.max(1, Math.round(cw * dpr));
    canvas.height = Math.max(1, Math.round(ch * dpr));
    if (!fitted && cw > 0 && ch > 0) {
      fit();
      fitted = true;
    }
    requestRender();
  }

  function fit() {
    const z = Math.min(cw / (level.size.x + 40), ch / (level.size.y + 40));
    view.z = clamp(z, 0.05, 8);
    view.ox = (cw - level.size.x * view.z) / 2;
    view.oy = (ch - level.size.y * view.z) / 2;
    requestRender();
  }

  function zoomAt(s: Point, f: number) {
    const w = toWorld(s);
    view.z = clamp(view.z * f, 0.05, 8);
    view.ox = s.x - w.x * view.z;
    view.oy = s.y - w.y * view.z;
    requestRender();
  }

  /** brings a point of the level to the middle of the view */
  function centreOn(w: Point) {
    view.ox = cw / 2 - w.x * view.z;
    view.oy = ch / 2 - w.y * view.z;
    requestRender();
  }

  // ---------------------------------------------------------------- the cached scenery

  /** at most this many pixels in each cached layer (two of them) */
  const CACHE_PIXELS = 6_000_000;
  interface Cache {
    scene: Scene;
    w: number;
    h: number;
    k: number;
    below: HTMLCanvasElement;
    above: HTMLCanvasElement;
  }
  let cache: Cache | null = null;
  let recache: ReturnType<typeof setTimeout> | undefined;

  const cacheK = (): number => {
    const W = level.size.x;
    const H = level.size.y;
    return Math.min(dpr * view.z, 4096 / W, 4096 / H, Math.sqrt(CACHE_PIXELS / (W * H)));
  };

  function buildCache(sc: Scene, k: number): Cache {
    const W = level.size.x;
    const H = level.size.y;
    const below = cache?.below ?? document.createElement("canvas");
    const above = cache?.above ?? document.createElement("canvas");
    for (const cv of [below, above]) {
      cv.width = Math.ceil(W * k);
      cv.height = Math.ceil(H * k);
      const c = cv.getContext("2d")!;
      c.setTransform(k, 0, 0, k, 0, 0);
      if (cv === below) {
        drawMeadow(c, W, H);
        drawScenery(c, sc, BELOW, { noSails: true });
      } else drawScenery(c, sc, ABOVE, { noSails: true });
    }
    return { scene: sc, w: W, h: H, k, below, above };
  }

  /** the cache of a scene at the zoom of now, or null when it would be too coarse (a large level seen up close) */
  function cacheFor(sc: Scene): Cache | null {
    const want = dpr * view.z;
    const k = cacheK();
    if (k < want * 0.7) return null;
    if (cache && cache.scene === sc && cache.w === level.size.x && cache.h === level.size.y) {
      if (cache.k >= k * 0.85 && cache.k <= k * 1.6) return cache;
      // the zoom changed: the old cache, scaled, until the zoom rests
      clearTimeout(recache);
      recache = setTimeout(() => {
        if (cache && cache.scene === sc) cache = buildCache(sc, cacheK());
        requestRender();
      }, 160);
      return cache;
    }
    cache = buildCache(sc, k);
    return cache;
  }

  // ---------------------------------------------------------------- drawing

  let rq = 0;
  let animT = 0;
  let animLast = 0;
  let animTimer: ReturnType<typeof setTimeout> | undefined;
  let hover: Point | null = null;

  function requestRender() {
    if (!rq) rq = requestAnimationFrame(() => {
      rq = 0;
      render();
    });
  }

  /** the level with one element left out (the one a gesture moves or lengthens), its scene kept for the gesture */
  function sceneWithout(id: number): Scene {
    return modern.buildScene({ ...level, elements: level.elements.filter((e) => e.id !== id) }, catalog);
  }
  /** one element alone, with the passable widths of the level */
  const sceneOfOne = (el: Element): Scene => modern.buildScene({ ...level, elements: [el] }, catalog);

  function render() {
    if (!ctx || !canvas) return;
    const c = ctx;
    const z = view.z;
    const now = performance.now();
    // the sails turn slowly in the editor
    if (animLast) animT += Math.min(0.1, (now - animLast) / 1000) * 0.2;
    animLast = now;
    const W = level.size.x;
    const H = level.size.y;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = "#1b3320";
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.setTransform(dpr * z, 0, 0, dpr * z, dpr * view.ox, dpr * view.oy);
    c.imageSmoothingEnabled = true;
    c.imageSmoothingQuality = "high";

    // what is drawn: a base scene (cached) and, during a gesture, one scene drawn on top
    let base = scene;
    let extra: Scene | null = null;
    let label = "";
    let snaps: Point[] = [];
    let animals = levelSprites(level);
    const g = gesture;
    if (g?.mode === "draw" && !g.cancelled) {
      const r = gestureResult(g.g, gestureContext(), te);
      label = r.label;
      snaps = r.snaps;
      if (r.t === "el") {
        if (r.replaces !== undefined) {
          g.base ??= sceneWithout(r.replaces);
          base = g.base;
        }
        extra = sceneOfOne(r.el);
      } else if (r.t === "animals") animals = [...animals, ...r.animals.map((a) => ({ x: a.x, y: a.y, a: a.a, sprite: spriteOf(a.kind, a.v) }))];
      else if (r.t === "dog") animals = [...animals.filter((s) => s.sprite.file !== "dog"), { x: r.dog.x, y: r.dog.y, a: r.dog.a, sprite: spriteOf("dog") }];
    } else if (g && g.mode !== "draw" && g.moved && g.sel?.t === "el" && g.mode !== "none") {
      const i = elIndex(level, g.sel.id);
      if (i >= 0) {
        g.base ??= sceneWithout(g.sel.id);
        base = g.base;
        extra = sceneOfOne(level.elements[i]);
      }
    }

    c.save();
    c.beginPath();
    c.rect(0, 0, W, H);
    c.clip();
    const cc = cacheFor(base);
    if (cc) {
      c.drawImage(cc.below, 0, 0, cc.below.width / cc.k, cc.below.height / cc.k);
    } else {
      drawMeadow(c, W, H);
      drawScenery(c, base, BELOW, { noSails: true });
    }
    if (extra) drawScenery(c, extra, BELOW, { t: animT });
    for (const b of level.bonuses) drawBonePoints(c, b.points, z);
    drawSprites(c, animals);
    if (cc) c.drawImage(cc.above, 0, 0, cc.above.width / cc.k, cc.above.height / cc.k);
    else drawScenery(c, base, ABOVE, { noSails: true });
    drawScenery(c, base, ABOVE, { onlySails: true, t: animT });
    if (extra) drawScenery(c, extra, ABOVE, { t: animT });
    if (showFp) {
      drawFootprint(c, (g && g.mode !== "draw" ? sceneOf(level) : base).footprint, z);
      if (extra && g?.mode === "draw") drawFootprint(c, extra.footprint, z);
    }
    c.restore();

    // the edge of the level
    c.lineWidth = 1 / z;
    c.strokeStyle = "rgba(255,255,255,0.35)";
    c.strokeRect(0, 0, W, H);

    if (!g || g.mode === "none") drawIssues(c, issues, z);

    // the selection and its handles
    let box: Box | null = null;
    let size: SizeHandle | null = null;
    let rot: RotHandle | null = null;
    if (sel && tool === "select" && exists(level, sel)) {
      const sc = sceneOf(level);
      box = boxOf(level, sc, catalog, sel);
      size = sizeHandle(level, sel);
      rot = rotHandle(level, box, sel, z, inView);
      const gate = gateHandle(level, sc, sel, z);
      const turning = g?.mode === "rotate" && g.moved;
      drawSelection(c, box, z, size, rot, gate, turning);
      if (turning) label = `${degOf(rotValue(level, sel))}°`;
      if (g?.mode === "gate" && g.moved && sel.t === "el") {
        const m = sc.models[elIndex(level, sel.id)];
        if (m?.kind === "pen") label = te("l_gate", m.model.gate);
      }
    }

    // the helpers of a gesture
    if (g?.mode === "draw" && !g.cancelled) {
      const tm = TOOLS[g.g.tool].mode;
      if (g.g.moved && (tm === "one" || tm === "pen" || tm === "flock" || tm === "span" || tm === "animal" || tm === "dog")) drawGuide(c, g.g.w0, g.g.cur, z);
      if (usesBrush(g.g.tool) && g.g.moved) drawBrush(c, g.g.cur, brushState[g.g.tool], z);
      drawSnaps(c, snaps, z);
    } else if (hover && !g && usesBrush(tool)) drawBrush(c, hover, brushState[tool], z);

    // labels, in screen pixels
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (label && g) {
      const q = toScreen(g.mode === "draw" ? g.g.cur : g.cur);
      tag(c, label, Math.min(q.x + 16, cw - 120), Math.max(q.y - 16, 20));
    }
    positionBar(box, size, rot);

    if ((animated(base) || (extra && animated(extra))) && !animTimer) animTimer = setTimeout(() => {
      animTimer = undefined;
      requestRender();
    }, 66);
  }

  /** keeps the action bar next to the selection, inside the view and off the element */
  function positionBar(box: Box | null, size: SizeHandle | null, rot: RotHandle | null) {
    if (!bar) return;
    const g = gesture;
    const moving = g && g.mode !== "draw" && g.mode !== "none" && g.moved;
    if (!box || moving) {
      bar.style.visibility = "hidden";
      return;
    }
    bar.style.visibility = "visible";
    const z = view.z;
    const pad = 6;
    const gap = 10;
    let L = box.x0 * z + view.ox - pad;
    let T = box.y0 * z + view.oy - pad;
    let R = box.x1 * z + view.ox + pad;
    let B = box.y1 * z + view.oy + pad;
    for (const q of [size, rot]) {
      if (!q) continue;
      const s = toScreen(q);
      L = Math.min(L, s.x - 14);
      R = Math.max(R, s.x + 14);
      T = Math.min(T, s.y - 14);
      B = Math.max(B, s.y + 14);
    }
    const w = bar.offsetWidth;
    const h = bar.offsetHeight;
    let x = clamp((L + R) / 2 - w / 2, 4, Math.max(4, cw - w - 4));
    let y: number;
    if (T - gap - h >= 4 && T - gap - h <= ch - h - 4) y = T - gap - h;
    else if (B + gap + h <= ch - 4 && B + gap >= 4) y = B + gap;
    else if (R + gap + w <= cw - 4) {
      x = R + gap;
      y = clamp((T + B) / 2 - h / 2, 4, ch - h - 4);
    } else if (L - gap - w >= 4) {
      x = L - gap - w;
      y = clamp((T + B) / 2 - h / 2, 4, ch - h - 4);
    } else y = 4;
    bar.style.left = `${Math.round(x)}px`;
    bar.style.top = `${Math.round(y)}px`;
  }

  // redraw when what is drawn changes
  $effect(() => {
    void level;
    void sel;
    void tool;
    void showFp;
    void issues;
    void spritesVersion;
    requestRender();
  });

  // ---------------------------------------------------------------- gestures

  const HANDLE_HIT = 24;
  const DRAG_PX = { mouse: 6, touch: 12 };

  interface Active {
    mode: "draw" | "move" | "resize" | "rotate" | "gate" | "none";
    id: number;
    s0: Point;
    w0: Point;
    cur: Point;
    thr: number;
    moved: boolean;
    cancelled?: boolean;
    /** draw: the tool's gesture */
    g: Gesture;
    /** move, resize, rotate, gate: the level before, the selection, the scene without the element */
    before: Level;
    sel: Sel | null;
    base?: Scene;
    h0?: SizeHandle;
    c?: Point;
    v0?: number;
    ang0?: number;
  }
  let gesture: Active | null = null;
  let pan: { id: number; sx: number; sy: number; ox: number; oy: number } | null = null;
  let pinch: { d0: number; z0: number; w: Point } | null = null;
  let ignoreId: number | null = null;
  let spaceDown = false;
  const pointers = new Map<number, Point>();

  const gestureContext = () => ({ elements: level.elements, scene: sceneOf(level), snap: Math.max(6, 18 / view.z) });

  const screenPt = (e: PointerEvent | WheelEvent): Point => {
    const r = canvas!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  function startGesture(e: PointerEvent, s: Point) {
    const w = toWorld(s);
    const t = TOOLS[tool];
    const thr = e.pointerType === "touch" || e.pointerType === "pen" ? DRAG_PX.touch : DRAG_PX.mouse;
    const common = { id: e.pointerId, s0: s, w0: w, cur: w, thr, moved: false, before: level, g: null as unknown as Gesture };
    if (t.mode === "hand") {
      pan = { id: e.pointerId, sx: s.x, sy: s.y, ox: view.ox, oy: view.oy };
      return;
    }
    if (t.mode === "select") {
      if (sel && exists(level, sel)) {
        const sc = sceneOf(level);
        const box = boxOf(level, sc, catalog, sel);
        const h = sizeHandle(level, sel);
        const rh = rotHandle(level, box, sel, view.z, inView);
        const gh = gateHandle(level, sc, sel, view.z);
        const far = (q: Point | null) => (q ? Math.hypot((q.x - w.x) * view.z, (q.y - w.y) * view.z) : Infinity);
        const dh = far(h);
        const dr = far(rh);
        const dg = far(gh);
        if (dg < HANDLE_HIT && dg <= dh && dg <= dr) {
          gesture = { ...common, mode: "gate", sel };
          return;
        }
        if (dr < HANDLE_HIT && dr <= dh) {
          gesture = { ...common, mode: "rotate", sel, c: rh.c, v0: rh.v, ang0: Math.atan2(w.y - rh.c.y, w.x - rh.c.x), thr: 2 };
          return;
        }
        if (h && dh < HANDLE_HIT) {
          gesture = { ...common, mode: "resize", sel, h0: h };
          return;
        }
      }
      const hit = pick(level, sceneOf(level), catalog, w);
      sel = hit;
      gesture = { ...common, mode: hit ? "move" : "none", sel: hit };
      requestRender();
      return;
    }
    gesture = { ...common, mode: "draw", sel: null, g: { tool, w0: w, cur: w, pts: [w], moved: false, seed: randomSeed(), shift: e.shiftKey } };
    requestRender();
  }

  function moveGesture(s: Point, e: PointerEvent) {
    const g = gesture!;
    const w = toWorld(s);
    if (!g.moved && Math.hypot(s.x - g.s0.x, s.y - g.s0.y) > g.thr) g.moved = true;
    g.cur = w;
    if (g.mode === "draw") {
      const d = g.g;
      d.shift = e.shiftKey;
      d.cur = w;
      d.moved = g.moved;
      if (dist(w, d.pts[d.pts.length - 1]) > 2.5 / view.z) d.pts.push(w);
    } else if (g.moved && !g.cancelled && g.sel) {
      if (g.mode === "move") level = translate(g.before, g.sel, w.x - g.w0.x, w.y - g.w0.y);
      else if (g.mode === "resize") level = resize(g.before, g.sel, g.h0!, w);
      else if (g.mode === "gate") level = resizeGate(g.before, g.sel, w, passW);
      else if (g.mode === "rotate") {
        let v = g.v0! + Math.atan2(w.y - g.c!.y, w.x - g.c!.x) - g.ang0!;
        const deg = ((((v * 180) / Math.PI) % 360) + 360) % 360;
        const near = Math.round(deg / 15) * 15;
        if (Math.abs(deg - near) < 3) v = (near * Math.PI) / 180;
        level = rotate(g.before, g.sel, v);
      }
    }
    requestRender();
  }

  function endGesture(cancel: boolean) {
    const g = gesture;
    gesture = null;
    if (!g) return;
    if (cancel || g.cancelled) {
      if (g.mode !== "draw" && g.mode !== "none") level = g.before;
      requestRender();
      return;
    }
    if (g.mode === "none") {
      requestRender();
      return;
    }
    if (g.mode !== "draw") {
      if (g.moved) {
        undoStack = [...undoStack.slice(1 - HISTORY), { level: g.before, sel: g.sel }];
        redoStack = [];
        changed();
      } else requestRender();
      return;
    }
    const t = TOOLS[g.g.tool];
    if (!g.moved && t.mode === "line") {
      requestRender();
      return;
    }
    const r = gestureResult(g.g, gestureContext(), te);
    if (emptyResult(r, passW)) {
      requestRender();
      return;
    }
    if (r.t === "el") {
      if (r.replaces !== undefined) apply({ ...level, elements: level.elements.map((e) => (e.id === r.replaces ? { ...r.el, id: e.id } : e)) }, null);
      else apply({ ...level, elements: [...level.elements, { ...r.el, id: nextId(level) }] }, null);
    } else if (r.t === "animals") apply({ ...level, animals: [...level.animals, ...r.animals] }, null);
    else if (r.t === "dog") apply({ ...level, dogs: [r.dog] }, null);
  }

  function pointerDown(e: PointerEvent) {
    canvas!.setPointerCapture(e.pointerId);
    const s = screenPt(e);
    pointers.set(e.pointerId, s);
    if (pointers.size === 2) {
      // two fingers: whatever the first one started is cancelled, then pan and zoom
      if (gesture) endGesture(true);
      const [a, b] = [...pointers.values()];
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      pinch = { d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, z0: view.z, w: toWorld(mid) };
      pan = null;
      return;
    }
    if (pointers.size > 2) return;
    if (e.button === 1 || (e.button === 0 && spaceDown)) {
      pan = { id: e.pointerId, sx: s.x, sy: s.y, ox: view.ox, oy: view.oy };
      e.preventDefault();
      return;
    }
    if (e.button !== 0) return;
    startGesture(e, s);
  }

  function pointerMove(e: PointerEvent) {
    const s = screenPt(e);
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, s);
    if (pinch && pointers.size >= 2) {
      const [a, b] = [...pointers.values()];
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      view.z = clamp(pinch.z0 * (Math.hypot(a.x - b.x, a.y - b.y) / pinch.d0), 0.05, 8);
      view.ox = mid.x - pinch.w.x * view.z;
      view.oy = mid.y - pinch.w.y * view.z;
      requestRender();
      return;
    }
    if (pan && pan.id === e.pointerId) {
      view.ox = pan.ox + s.x - pan.sx;
      view.oy = pan.oy + s.y - pan.sy;
      requestRender();
      return;
    }
    if (e.pointerId === ignoreId) return;
    if (e.pointerType === "mouse") hover = toWorld(s);
    if (gesture && gesture.id === e.pointerId) moveGesture(s, e);
    else if (e.pointerType === "mouse" && usesBrush(tool)) requestRender();
    updateCursor(s);
  }

  function pointerEnd(e: PointerEvent) {
    pointers.delete(e.pointerId);
    if (pinch) {
      if (pointers.size < 2) {
        pinch = null;
        ignoreId = pointers.size ? [...pointers.keys()][0] : null;
      }
      return;
    }
    if (e.pointerId === ignoreId) {
      ignoreId = null;
      return;
    }
    if (pan && pan.id === e.pointerId) {
      pan = null;
      return;
    }
    if (gesture && gesture.id === e.pointerId) endGesture(e.type === "pointercancel");
  }

  function wheel(e: WheelEvent) {
    e.preventDefault();
    zoomAt(screenPt(e), Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015)));
  }

  function updateCursor(s: Point) {
    if (!canvas) return;
    let cur = "crosshair";
    if (spaceDown || pan) cur = pan ? "grabbing" : "grab";
    else if (tool === "hand") cur = "grab";
    else if (tool === "select") {
      const w = toWorld(s);
      cur = pick(level, sceneOf(level), catalog, w) ? "move" : "default";
    }
    canvas.style.cursor = cur;
  }

  // ---------------------------------------------------------------- the selection

  const selEl = $derived(sel?.t === "el" ? (level.elements[elIndex(level, sel.id)] ?? null) : null);
  const selName = $derived.by(() => {
    if (!sel || !exists(level, sel)) return "";
    if (sel.t === "dog") return kindName("dog");
    if (sel.t === "animal") return animalName(level.animals[sel.i].kind);
    const e = selEl!;
    if (e.kind === "tree" || e.kind === "wood") return `${kindName(e.kind)} (${te(`r_${e.p.sp}` as EditorTextKey).toLowerCase()})`;
    return kindName(e.kind);
  });

  function action(a: "look" | "shape" | "dup" | "del" | "kind" | "flip" | "coat") {
    const s = sel;
    if (!s || !exists(level, s)) return;
    if (a === "del") return apply(remove(level, s), null);
    if (a === "dup") {
      const d = duplicate(level, s);
      apply(d.level, d.sel);
      return toast(te("dupDone"));
    }
    if (a === "coat" && s.t === "animal") {
      return apply({ ...level, animals: level.animals.map((x, i) => (i === s.i ? { ...x, v: ((x.v ?? 0) + 1) % 3 } : x)) });
    }
    if (s.t !== "el") return;
    if (a === "look") {
      apply(updateElement(level, s.id, (e) => ({ ...e, look: randomSeed() })));
      return toast(te("lookDone"));
    }
    if (a === "shape") {
      apply(updateElement(level, s.id, (e) => ({ ...e, shape: randomSeed() })));
      return toast(te("shapeDone"));
    }
    if (a === "kind") {
      const e = level.elements[elIndex(level, s.id)];
      const k = nextLineKind(e.kind);
      apply(updateElement(level, s.id, (x) => ({ ...x, kind: k, p: modern.cleanParams(k, x.p) }) as Element));
      return toast(te("kindDone", kindName(k)));
    }
    if (a === "flip") apply(updateElement(level, s.id, (x) => ({ ...x, p: modern.cleanParams(x.kind, { ...x.p, pts: [...(x.p as { pts: Point[] }).pts].reverse() }) }) as Element));
  }

  // ---------------------------------------------------------------- tool options

  const curTool = $derived(TOOLS[tool]);
  const curRow = $derived(ROWS[curTool.row]);
  let optsVersion = $state(0);
  const opts = $derived.by(() => {
    void optsVersion;
    const st = rowState[curTool.row];
    return { range: st.range ? [...st.range] : null, brush: brushState[tool], o: st.o, w: st.w };
  });
  function setRange(i: 0 | 1, v: number) {
    const st = rowState[curTool.row];
    if (!st.range) return;
    st.range[i] = v;
    if (i === 0 && st.range[1] < v) st.range[1] = v;
    if (i === 1 && st.range[0] > v) st.range[0] = v;
    saveTools();
    optsVersion++;
  }
  function setOpt(k: "brush" | "o" | "w", v: number) {
    if (k === "brush") brushState[tool] = v;
    else rowState[curTool.row][k] = v;
    saveTools();
    optsVersion++;
    requestRender();
  }

  // ---------------------------------------------------------------- level settings

  let sizeX = $state(0);
  let sizeY = $state(0);
  $effect(() => {
    sizeX = level.size.x;
    sizeY = level.size.y;
  });
  function applySize() {
    const L = modern.MODERN_LIMITS;
    const x = Math.round(clamp(sizeX || L.minWidth, L.minWidth, L.maxSide));
    const y = Math.round(clamp(sizeY || L.minHeight, L.minHeight, L.maxSide));
    if (x === level.size.x && y === level.size.y) return;
    apply({ ...level, size: { x, y } });
    fit();
  }
  function setName(v: string) {
    const name = v.slice(0, modern.MODERN_LIMITS.nameLength);
    if (name !== level.name) apply({ ...level, name });
  }
  function setGold(i: number, v: number) {
    if (!Number.isFinite(v)) return;
    const t = [...level.timeForGold] as [number, number, number];
    t[i] = Math.round(clamp(v, 1, modern.MODERN_LIMITS.maxGold));
    apply({ ...level, timeForGold: t });
  }
  /** a 2010 level, copied 1:1 in place of this one (D36); the name and id stay, it can be undone */
  function copy2010(n: number) {
    const src = classic.levels[n - 1];
    if (!src) return;
    const l = modern.convertClassicLevel(src, catalog).level;
    apply({ ...l, id: level.id, name: level.name }, null);
    fit();
  }

  function showIssue(i: modern.ModernIssue) {
    const r = i.ref;
    let s: Sel | null = null;
    if (r?.element !== undefined) s = { t: "el", id: r.element };
    else if (r?.animal !== undefined) s = { t: "animal", i: r.animal };
    else if (r?.dog !== undefined) s = { t: "dog", i: r.dog };
    if (s && exists(level, s)) {
      tool = "select";
      sel = s;
    }
    if (i.at) centreOn(i.at);
    if (!wideR) panelOpen = false;
  }

  function test() {
    if (errors.length) {
      toast(te("cannotPlay"));
      panelOpen = true;
      return;
    }
    testing = true;
  }

  function onGold(d: number, seconds: number) {
    setGold(d - 1, seconds);
  }

  async function back() {
    if (saveTimer) await flush();
    onBack();
  }

  // ---------------------------------------------------------------- keyboard (a shortcut on a PC, never needed)

  function keydown(e: KeyboardEvent) {
    if (testing) return;
    const target = e.target as HTMLElement;
    if ((target.tagName === "INPUT" && !["checkbox", "range"].includes((target as HTMLInputElement).type)) || target.tagName === "SELECT" || target.tagName === "TEXTAREA") return;
    const k = e.key;
    if (k === " ") {
      spaceDown = true;
      e.preventDefault();
      if (canvas) canvas.style.cursor = "grab";
      return;
    }
    if ((e.ctrlKey || e.metaKey) && (k === "z" || k === "Z")) {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && (k === "y" || k === "Y")) {
      e.preventDefault();
      redo();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (k === "Escape") {
      if (gesture) {
        gesture.cancelled = true;
        if (gesture.mode !== "draw" && gesture.mode !== "none") level = gesture.before;
        requestRender();
        return;
      }
      sel = null;
      return;
    }
    if (gesture) return;
    if ((k === "Delete" || k === "Backspace") && sel) {
      e.preventDefault();
      action("del");
    } else if ((k === "r" || k === "R") && sel) action(e.shiftKey ? "shape" : "look");
    else if ((k === "d" || k === "D") && sel) action("dup");
    else if (k === "v" || k === "V") setTool("select");
    else if (k === "h" || k === "H") setTool("hand");
    else if ((k === "[" || k === "]") && usesBrush(tool)) setOpt("brush", clamp(brushState[tool] + (k === "]" ? 10 : -10), 20, 240));
  }

  function keyup(e: KeyboardEvent) {
    if (e.key === " ") {
      spaceDown = false;
      if (canvas) canvas.style.cursor = "";
    }
  }

  // ---------------------------------------------------------------- setup

  onMount(() => {
    ctx = canvas!.getContext("2d", { alpha: false });
    const ro = new ResizeObserver(resizeCanvas);
    ro.observe(wrap!);
    resizeCanvas();
    const mqL = matchMedia("(min-width: 1024px)");
    const mqR = matchMedia("(min-width: 1280px)");
    const change = () => {
      wideL = mqL.matches;
      wideR = mqR.matches;
      if (wideL) paletteOpen = false;
      if (wideR) panelOpen = false;
    };
    change();
    mqL.addEventListener("change", change);
    mqR.addEventListener("change", change);
    sprites.onload = () => {
      spritesVersion++;
      requestRender();
    };
    void sprites.load().then(() => spritesVersion++);
    scheduleCheck();
    return () => {
      ro.disconnect();
      mqL.removeEventListener("change", change);
      mqR.removeEventListener("change", change);
      sprites.onload = null;
      cancelAnimationFrame(rq);
      clearTimeout(animTimer);
      clearTimeout(recache);
      clearTimeout(checkTimer);
      if (saveTimer) void flush();
    };
  });

  $effect(() => save("editor.footprint", showFp));

  const btn = "flex min-h-10 min-w-10 shrink-0 items-center justify-center gap-1 rounded-lg px-2 font-bold disabled:opacity-35";
  const isCow = $derived(sel?.t === "animal" && level.animals[sel.i]?.kind === "cow");
</script>

<svelte:window onkeydown={keydown} onkeyup={keyup} onblur={() => (spaceDown = false)} />

{#snippet toolOptions()}
  <section class="space-y-2">
    <h2 class="font-black text-grass">{curTool.mode === "select" || curTool.mode === "hand" ? te(curRow.name) : curTool.id === "flock" ? te("r_flock") : te(curRow.name)}</h2>
    <p class="text-xs leading-snug">{te(hintKey(curTool))}</p>
    {#if curTool.mode !== "select" && curTool.mode !== "hand"}<p class="text-xs text-ink/70">{te(curRow.fx)}</p>{/if}
    {#if opts.range && curRow.abs}
      <div class="space-y-1 rounded-lg bg-white/60 p-2 text-xs">
        <div class="flex justify-between font-bold"><span>{te("sizeRange")}</span><span class="tabular-nums">{opts.range[0]}–{opts.range[1]} pt</span></div>
        <label class="flex items-center gap-2">{te("min")}<input type="range" class="flex-1 accent-grass" min={curRow.abs[0]} max={curRow.abs[1]} step="1" value={opts.range[0]} oninput={(e) => setRange(0, +e.currentTarget.value)} /></label>
        <label class="flex items-center gap-2">{te("max")}<input type="range" class="flex-1 accent-grass" min={curRow.abs[0]} max={curRow.abs[1]} step="1" value={opts.range[1]} oninput={(e) => setRange(1, +e.currentTarget.value)} /></label>
        <p class="text-ink/70">{te("sizeHelp")}</p>
      </div>
    {/if}
    {#if opts.brush !== undefined}
      <label class="block space-y-1 rounded-lg bg-white/60 p-2 text-xs">
        <span class="flex justify-between font-bold"><span>{te("brush")}</span><span class="tabular-nums">{opts.brush} pt</span></span>
        <input type="range" class="w-full accent-grass" min="20" max="240" step="5" value={opts.brush} oninput={(e) => setOpt("brush", +e.currentTarget.value)} />
      </label>
    {/if}
    {#if curRow.gate && opts.o !== undefined}
      <label class="block space-y-1 rounded-lg bg-white/60 p-2 text-xs">
        <span class="flex justify-between font-bold"><span>{te("gateWidth")}</span><span class="tabular-nums">{opts.o} pt{opts.o < passW ? ` → ${passW}` : ""}</span></span>
        <input type="range" class="w-full accent-grass" min={curRow.gate[0]} max={curRow.gate[1]} step="2" value={opts.o} oninput={(e) => setOpt("o", +e.currentTarget.value)} />
        <span class="block text-ink/70">{te("gateHelp", passW)}</span>
      </label>
    {/if}
    {#if curRow.width && opts.w !== undefined}
      <label class="block space-y-1 rounded-lg bg-white/60 p-2 text-xs">
        <span class="flex justify-between font-bold"><span>{te("bridgeWidth")}</span><span class="tabular-nums">{opts.w} pt</span></span>
        <input type="range" class="w-full accent-grass" min={curRow.width[0]} max={curRow.width[1]} step="2" value={opts.w} oninput={(e) => setOpt("w", +e.currentTarget.value)} />
        <span class="block text-ink/70">{te("bridgeHelp")}</span>
      </label>
    {/if}
  </section>
{/snippet}

{#snippet levelPanel()}
  <div class="space-y-4 p-3 text-sm">
    {#if !wideR}
      <div class="flex justify-end"><button class="{btn} bg-white/80" onclick={() => (panelOpen = false)}>{te("closePanel")} ✕</button></div>
    {/if}
    {@render toolOptions()}

    <section class="space-y-2 border-t border-grass/20 pt-3">
      <h2 class="font-black text-grass">{te("issues")}</h2>
      {#if issues.length === 0}
        <p class="text-xs">{te("noIssues")}</p>
      {:else}
        <ul class="space-y-1" data-issues>
          {#each issues as i, n (n)}
            <li><button class="w-full rounded-lg px-2 py-1 text-left text-xs {i.severity === 'error' ? 'bg-barn/15 text-barn' : 'bg-sun/25'}" onclick={() => showIssue(i)}>
              {i.severity === "error" ? "⛔" : "⚠"} {issueText(i)}</button></li>
          {/each}
        </ul>
      {/if}
      <label class="flex items-center gap-2 font-bold"><input type="checkbox" class="h-5 w-5 accent-grass" bind:checked={showFp} />{te("showFootprint")}</label>
      {#if showFp}<p class="text-xs text-ink/70">{te("footprintHelp")}</p>{/if}
    </section>

    <section class="space-y-2 border-t border-grass/20 pt-3">
      <h2 class="font-black text-grass">{te("level")}</h2>
      <label class="block text-xs font-bold">{te("name")}
        <input class="mt-0.5 w-full rounded border border-grass/40 bg-white px-2 py-1.5 text-sm font-normal" value={level.name} maxlength={modern.MODERN_LIMITS.nameLength}
          onchange={(e) => setName(e.currentTarget.value)} /></label>
      <div class="flex items-end gap-2 text-xs font-bold">
        <label class="flex-1">{te("width")}<input type="number" class="mt-0.5 w-full rounded border border-grass/40 bg-white px-2 py-1.5 text-sm font-normal" min={modern.MODERN_LIMITS.minWidth} max={modern.MODERN_LIMITS.maxSide} step="10" bind:value={sizeX} /></label>
        <label class="flex-1">{te("height")}<input type="number" class="mt-0.5 w-full rounded border border-grass/40 bg-white px-2 py-1.5 text-sm font-normal" min={modern.MODERN_LIMITS.minHeight} max={modern.MODERN_LIMITS.maxSide} step="10" bind:value={sizeY} /></label>
        <button class="{btn} border border-grass text-grass" onclick={applySize}>{te("resize")}</button>
      </div>
      <label class="block text-xs font-bold">{te("music")}
        <select class="mt-0.5 w-full rounded border border-grass/40 bg-white px-2 py-1.5 text-sm font-normal" value={level.music}
          onchange={(e) => apply({ ...level, music: e.currentTarget.value })}>
          {#each modern.MODERN_MUSIC as m, i (m)}<option value={m}>{te("musicN", i + 1)}</option>{/each}
        </select></label>
      <div class="text-xs font-bold">{te("goldTimes")}
        <div class="mt-0.5 grid grid-cols-3 gap-1">
          {#each ["easy", "normal", "hard"] as d, i (d)}
            <label class="font-normal">{te(d as EditorTextKey)}<input type="number" class="w-full rounded border border-grass/40 bg-white px-1.5 py-1.5 text-sm" min="1" max={modern.MODERN_LIMITS.maxGold}
              value={level.timeForGold[i]} onchange={(e) => setGold(i, +e.currentTarget.value)} /></label>
          {/each}
        </div>
        <p class="mt-1 font-normal text-ink/70">{te("goldHelp")}</p>
      </div>
      <label class="block text-xs font-bold">{te("copy2010")}
        <select class="mt-0.5 w-full rounded border border-grass/40 bg-white px-2 py-1.5 text-sm font-normal" data-copy2010
          onchange={(e) => { const n = Number(e.currentTarget.value); e.currentTarget.value = ""; if (n) copy2010(n); }}>
          <option value="">{te("copy2010Pick")}</option>
          {#each classic.levels as l (l.number)}<option value={l.number}>{te("classicN", l.number)}</option>{/each}
        </select></label>
      <p class="text-xs text-ink/70">{te("copy2010Help")}</p>
      <p class="text-xs text-ink/60 tabular-nums">{te("stats", level.elements.length, level.animals.length, scene.footprint.capsules.length)}</p>
      <p class="hidden text-xs text-ink/60 lg:block">{te("keys")}</p>
    </section>
  </div>
{/snippet}

<!-- the counts are also attributes, for the browser tests of the site -->
<div class="flex h-[calc(100dvh-3.5rem)] flex-col bg-[#1b3320]" data-editor data-elements={level.elements.length} data-animals={level.animals.length} data-dogs={level.dogs.length}
  data-issues={issues.length} data-errors={errors.length}>
  <!-- the bar: back, undo and redo, zoom, test -->
  <div class="flex shrink-0 items-center gap-0.5 overflow-x-auto bg-paper px-1 py-1 text-sm text-ink shadow-sm sm:gap-1 sm:px-1.5 sm:text-base">
    <button class="{btn} text-grass" onclick={back} aria-label={te("back")} title={te("back")}>
      <svg viewBox="0 0 16 16" class="h-5 w-5" aria-hidden="true"><path d="M10 3 5 8l5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
      <span class="hidden sm:inline">{te("back")}</span></button>
    {#if !wideL}
      <button class="{btn} {paletteOpen ? 'bg-grass text-white' : 'bg-grass/15 text-grass'}" onclick={() => { paletteOpen = !paletteOpen; panelOpen = false; }} aria-expanded={paletteOpen} data-open-palette>{te("tools")}</button>
    {/if}
    <span class="hidden min-w-0 flex-1 truncate px-1 text-sm font-black sm:block" title={level.name}>{level.name || te("untitled")}</span>
    <span class="flex-1 sm:hidden"></span>
    <span class="hidden text-xs text-ink/60 sm:inline" role="status">{saving ? te("saving") : te("saved")}</span>
    <button class={btn} onclick={undo} disabled={!undoStack.length} aria-label={te("undo")} title={te("undo")} data-undo>
      <svg viewBox="0 0 16 16" class="h-5 w-5" aria-hidden="true"><path d="M5 3 2 6l3 3M2 6h7a4 4 0 0 1 0 8H6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" /></svg></button>
    <button class={btn} onclick={redo} disabled={!redoStack.length} aria-label={te("redo")} title={te("redo")} data-redo>
      <svg viewBox="0 0 16 16" class="h-5 w-5" aria-hidden="true"><path d="M11 3l3 3-3 3M14 6H7a4 4 0 0 0 0 8h3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" /></svg></button>
    <button class="{btn} hidden text-lg sm:flex" onclick={() => zoomAt({ x: cw / 2, y: ch / 2 }, 0.8)} aria-label={te("zoomOut")} title={te("zoomOut")}>−</button>
    <button class="{btn} text-xs" onclick={fit} title={te("zoomFit")}>{te("zoomFit")}</button>
    <button class="{btn} hidden text-lg sm:flex" onclick={() => zoomAt({ x: cw / 2, y: ch / 2 }, 1.25)} aria-label={te("zoomIn")} title={te("zoomIn")}>+</button>
    {#if !wideR}
      <button class="{btn} {panelOpen ? 'bg-grass text-white' : 'bg-grass/15 text-grass'} relative" onclick={() => { panelOpen = !panelOpen; paletteOpen = false; }} aria-expanded={panelOpen} data-open-panel>
        {te("panel")}{#if errors.length}<span class="absolute -top-1 -right-1 h-3 w-3 rounded-full bg-barn"></span>{/if}</button>
    {/if}
    <button class="{btn} bg-grass px-3 text-white" onclick={test} data-test aria-label={te("test")}>▶<span class="hidden sm:inline">{te("test")}</span></button>
  </div>

  <div class="relative flex min-h-0 flex-1">
    {#if wideL}
      <aside class="w-56 shrink-0 overflow-y-auto bg-paper/95">
        <Palette {tool} onTool={setTool} {spritesVersion} />
      </aside>
    {/if}

    <div class="relative min-w-0 flex-1 overflow-hidden" bind:this={wrap}>
      <canvas bind:this={canvas} class="absolute inset-0 block h-full w-full touch-none select-none" aria-label={level.name} data-map
        onpointerdown={pointerDown} onpointermove={pointerMove} onpointerup={pointerEnd} onpointercancel={pointerEnd}
        onpointerleave={(e) => { if (e.pointerType === "mouse" && !gesture) { hover = null; requestRender(); } }}
        oncontextmenu={(e) => e.preventDefault()} onwheel={wheel}></canvas>

      <!-- the actions on the selection, next to it (D44) -->
      <div bind:this={bar} class="absolute top-0 left-0 z-10 flex gap-0.5 rounded-xl bg-paper/95 p-1 text-ink shadow-lg" style="visibility: hidden" data-selbar>
        {#if sel}
          {#if sel.t === "el"}
            <button class="sel-btn" onclick={() => action("look")} data-a="look">
              <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1.5" y="1.5" width="13" height="13" rx="3" fill="none" stroke="currentColor" stroke-width="1.5" /><circle cx="5" cy="5" r="1.3" fill="currentColor" /><circle cx="11" cy="11" r="1.3" fill="currentColor" /><circle cx="8" cy="8" r="1.3" fill="currentColor" /><circle cx="11" cy="5" r="1.3" fill="currentColor" /><circle cx="5" cy="11" r="1.3" fill="currentColor" /></svg>
              <span>{te("a_look")}</span></button>
            <button class="sel-btn" onclick={() => action("shape")} data-a="shape">
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 9c0-4 3-6 6-6s4 3 4 5-2 5-5 5-5-1-5-4z" fill="none" stroke="currentColor" stroke-width="1.5" /><path d="M11 1.5l1.8 1.8L11 5" fill="none" stroke="currentColor" stroke-width="1.3" /></svg>
              <span>{te("a_shape")}</span></button>
          {/if}
          {#if isCow}
            <button class="sel-btn" onclick={() => action("coat")} data-a="coat">
              <svg viewBox="0 0 16 16" aria-hidden="true"><ellipse cx="8" cy="8" rx="6" ry="4.5" fill="none" stroke="currentColor" stroke-width="1.5" /><circle cx="6" cy="7" r="1.6" fill="currentColor" /><circle cx="10.5" cy="9" r="1.2" fill="currentColor" /></svg>
              <span>{te("a_coat")}</span></button>
          {/if}
          {#if sel.t !== "dog"}
            <button class="sel-btn" onclick={() => action("dup")} data-a="dup">
              <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1.5" y="4.5" width="9" height="9" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.5" /><rect x="5.5" y="1.5" width="9" height="9" rx="1.5" fill="#fbf8ef" stroke="currentColor" stroke-width="1.5" /></svg>
              <span>{te("a_dup")}</span></button>
          {/if}
          {#if selEl?.kind === "stream"}
            <button class="sel-btn" onclick={() => action("flip")} data-a="flip">
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 5h10l-3-3M14 11H4l3 3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" /></svg>
              <span>{te("a_flip")}</span></button>
          {/if}
          {#if selEl && isLineKind(selEl.kind)}
            <button class="sel-btn" onclick={() => action("kind")} data-a="kind">
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13 8a5 5 0 1 1-2-4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" /><path d="M11.5 1v3.3H8.2" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" /></svg>
              <span>{te("a_kind")}</span></button>
          {/if}
          <button class="sel-btn text-barn" onclick={() => action("del")} data-a="del">
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 4.5h10M6 4.5V2.8h4v1.7M4.5 4.5l.7 9h5.6l.7-9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" /></svg>
            <span>{te("a_del")}</span></button>
        {/if}
      </div>

      {#if sel && selName}
        <p class="pointer-events-none absolute top-2 left-2 rounded-lg bg-black/55 px-2 py-1 text-xs font-bold text-white">{selName}</p>
      {/if}
      {#if toastText}
        <p class="pointer-events-none absolute top-12 left-1/2 z-20 max-w-[90%] -translate-x-1/2 rounded-lg bg-black/75 px-3 py-2 text-sm text-white" role="status">{toastText}</p>
      {/if}
      {#if !hintHidden && !wideR}
        <div class="absolute inset-x-2 bottom-2 flex items-start gap-2 rounded-lg bg-black/60 px-2 py-1.5 text-xs text-white">
          <!-- three lines at most on a phone; a tap shows all of it -->
          <button class="flex-1 text-left {hintFull ? '' : 'line-clamp-3'}" onclick={() => (hintFull = !hintFull)}><b>{tool === "flock" ? te("r_flock") : te(curRow.name)}</b> · {te(hintKey(curTool))}</button>
          <button class="-my-1 px-2 text-base leading-none" onclick={() => (hintHidden = true)} aria-label={te("closePanel")}>✕</button>
        </div>
      {/if}

      {#if !wideL && paletteOpen}
        <aside class="absolute inset-y-0 left-0 z-30 w-[min(17rem,85%)] overflow-y-auto bg-paper/97 shadow-2xl">
          <Palette {tool} onTool={setTool} {spritesVersion} />
        </aside>
      {/if}
      {#if !wideR && panelOpen}
        <aside class="absolute inset-y-0 right-0 z-30 w-[min(20rem,92%)] overflow-y-auto bg-paper/97 text-ink shadow-2xl">
          {@render levelPanel()}
        </aside>
      {/if}
    </div>

    {#if wideR}
      <aside class="w-72 shrink-0 overflow-y-auto bg-paper/95 text-ink">
        {@render levelPanel()}
      </aside>
    {/if}
  </div>
</div>

{#if testing}
  <Player {level} {catalog} test onClose={() => (testing = false)} {onGold} />
{/if}

<style>
  .sel-btn {
    display: flex;
    min-height: 2.75rem;
    min-width: 2.75rem;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 1px;
    border-radius: 0.6rem;
    padding: 0.2rem 0.35rem;
    font-size: 0.68rem;
    font-weight: 700;
    line-height: 1.05;
    text-align: center;
    max-width: 4.6rem;
  }
  .sel-btn:hover {
    background: rgb(46 110 54 / 0.12);
  }
  .sel-btn :global(svg) {
    width: 1.15rem;
    height: 1.15rem;
  }
</style>
