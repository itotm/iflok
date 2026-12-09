<script lang="ts">
  // Plays a modern level (ModernWorld, F5), on the 320×480 screen of the
  // 2010 game scaled to the window, with its camera and indicators, and
  // simple menus of the site instead of the 2010 ones. The three controls of 2010
  // (touch, d-pad, tilt) and the keyboard. In the editor, at the end of a
  // game the time can become the gold time.
  import { onMount } from "svelte";
  import {
    DISPLAY, medalFor, modern,
    type Catalog, type ControlType, type Difficulty, type Point,
  } from "@iflok/engine";
  import { Images, imageUrl } from "../renderer.ts";
  import { ModernRenderer } from "../modern/renderer.ts";
  import { sprites } from "../modern/sprites.ts";
  import { audio } from "../audio.ts";
  import { StepClock, canvasPixelsPerPoint, isMoveKey, stepInput } from "../play.ts";
  import { formatTime, progress } from "../progress.ts";
  import { load, save } from "../storage.ts";
  import { i18n } from "../i18n.svelte.ts";
  import { Tilt, requestTilt, tiltAvailable } from "../classic/tilt.ts";
  import { te } from "./texts.ts";

  let { level, catalog, test = false, onClose, onGold }: {
    level: modern.ModernLevel;
    catalog: Catalog;
    test?: boolean;
    onClose: () => void;
    onGold?: (d: Difficulty, seconds: number) => void;
  } = $props();

  type Phase = "choose" | "loading" | "playing" | "paused" | "won" | "lost";
  let phase = $state<Phase>("choose");
  let difficulty = $state<Difficulty>(2);
  const canTilt = tiltAvailable();
  const savedControl = load<ControlType>("play.control", progress.control);
  let control = $state<ControlType>(savedControl === "tilt" && !canTilt ? "touch" : savedControl);
  let notice = $state("");
  let result = $state({ time: 0, medal: null as string | null });
  let goldDone = $state(false);
  let pressed = $state(false);
  let width = $state(320);
  let height = $state(480);
  const scale = $derived(Math.max(0.1, Math.min(width / DISPLAY.width, (height - 8) / DISPLAY.height)));

  let canvas = $state<HTMLCanvasElement>();
  let world: modern.ModernWorld | null = null;
  let renderer: ModernRenderer | null = null;
  let pointer: Point | null = null;
  const keys = new Set<string>();
  let tilt: Tilt | null = null;
  let raf = 0;
  const clock = new StepClock();
  let scene: modern.Scene | null = null;
  let imagesReady: Promise<void> | null = null;
  let images: Images | null = null;

  const DIFFICULTIES: [Difficulty, "easy" | "normal" | "hard"][] = [[1, "easy"], [2, "normal"], [3, "hard"]];
  const CONTROLS: [ControlType, "ctlTouch" | "ctlDpad" | "ctlTilt"][] = [["touch", "ctlTouch"], ["dpad", "ctlDpad"], ["tilt", "ctlTilt"]];

  function resize() {
    if (!canvas) return;
    const k = canvasPixelsPerPoint(scale);
    canvas.width = Math.round(DISPLAY.width * k);
    canvas.height = Math.round(DISPLAY.height * k);
    const ctx = canvas.getContext("2d", { alpha: false })!;
    ctx.setTransform(canvas.width / DISPLAY.width, 0, 0, canvas.height / DISPLAY.height, 0, 0);
    renderer?.cache();
    renderer?.draw();
  }
  $effect(() => {
    void scale;
    resize();
  });

  /** a new game, drawn at its first step */
  async function prepare(d: Difficulty) {
    difficulty = d;
    // the scene is built once: every game of this level shares it
    scene ??= modern.buildScene(level, catalog);
    const w = new modern.ModernWorld(level, catalog, d, control, (Math.random() * 2 ** 32) >>> 0, { scene });
    world = w;
    images ??= new Images();
    // a second start while the first is still loading waits for the same images:
    // the 2010 indicators and the bone; the animals are the modern sprites
    imagesReady ??= Promise.all([
      images.load([...Object.values(w.level.style.images), ...w.bonuses.flatMap((b) => w.catalog.animations[b.animation].frames)]),
      sprites.load(),
    ]).then(() => undefined);
    await imagesReady;
    if (world !== w) return;
    // the canvas has its size before the renderer caches the scenery at that resolution
    renderer = null;
    resize();
    renderer = new ModernRenderer(canvas!.getContext("2d", { alpha: false })!, images, w);
    renderer.draw();
  }

  async function start(d: Difficulty) {
    audio.unlock();
    if (control === "tilt" && !(await requestTilt())) {
      setControl("dpad");
      notice = i18n.t("tiltDenied");
    }
    tilt?.stop();
    tilt = control === "tilt" ? new Tilt() : null;
    tilt?.start();
    phase = "loading";
    await prepare(d);
    const w = world!;
    audio.preload([...new Set([...w.sheep, ...w.dogs].flatMap((a) => a.sounds))].filter(Boolean).concat([w.level.style.sounds.timer, "bonus1", "bonus1off"]));
    audio.playMusic(level.music);
    goldDone = false;
    phase = "playing";
    tilt?.calibrate();
    clock.reset();
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(loop);
  }

  function setControl(c: ControlType) {
    control = c;
    save("play.control", c);
  }

  /** as Game.svelte: the keyboard drives the dog through the chosen control */
  function loop(now: number) {
    raf = requestAnimationFrame(loop);
    if (phase !== "playing" || !world || !renderer) return;
    const w = world;
    if (!clock.advance(now, w, renderer, () => stepInput(w, control, keys, pointer, tilt))) return;
    renderer.draw();
    if (world.outcome !== "playing") end();
  }

  function end() {
    cancelAnimationFrame(raf);
    audio.stopAll();
    pointer = null;
    pressed = false;
    const w = world!;
    if (w.outcome === "success") {
      result = { time: w.seconds, medal: medalFor(w.seconds / w.timeForGold, difficulty) };
      phase = "won";
    } else phase = "lost";
  }

  function pause() {
    if (phase !== "playing") return;
    cancelAnimationFrame(raf);
    audio.pauseMusic();
    audio.stopSounds();
    pointer = null;
    pressed = false;
    phase = "paused";
  }

  function resume() {
    phase = "playing";
    audio.resumeMusic();
    tilt?.calibrate();
    clock.reset();
    raf = requestAnimationFrame(loop);
  }

  function close() {
    cancelAnimationFrame(raf);
    tilt?.stop();
    audio.stopAll();
    onClose();
  }

  function toPoint(e: PointerEvent): Point {
    const r = canvas!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * DISPLAY.width, y: ((e.clientY - r.top) / r.height) * DISPLAY.height };
  }

  function down(e: PointerEvent) {
    audio.unlock();
    if (phase !== "playing" || control === "tilt") return;
    canvas!.setPointerCapture(e.pointerId);
    pointer = toPoint(e);
    pressed = true;
    e.preventDefault();
  }

  function up() {
    pointer = null;
    pressed = false;
  }

  function keydown(e: KeyboardEvent) {
    if (e.key === "Escape" || e.key === "p" || e.key === "P") {
      e.preventDefault();
      if (phase === "playing") pause();
      else if (phase === "paused") resume();
      else if (phase === "choose") close();
      return;
    }
    if (isMoveKey(e.key)) {
      keys.add(e.key);
      e.preventDefault();
    }
  }

  onMount(() => {
    void prepare(2);
    const visibility = () => document.hidden && pause();
    document.addEventListener("visibilitychange", visibility);
    return () => {
      cancelAnimationFrame(raf);
      tilt?.stop();
      audio.stopAll();
      document.removeEventListener("visibilitychange", visibility);
    };
  });

  const goldLabel = $derived(te(DIFFICULTIES[difficulty - 1][1]).toLowerCase());
</script>

<svelte:window onkeydown={keydown} onkeyup={(e) => keys.delete(e.key)} onblur={() => keys.clear()} />

<div class="game-screen fixed inset-x-0 bottom-0 z-50 flex touch-none items-center justify-center bg-[#1f4d26] select-none" bind:clientWidth={width} bind:clientHeight={height}
  role="dialog" aria-modal="true" aria-label={level.name}>
  <div class="relative overflow-hidden bg-[rgb(46,109,54)] shadow-2xl" style="width: {DISPLAY.width * scale}px; height: {DISPLAY.height * scale}px">
    <canvas bind:this={canvas} class="absolute inset-0 block h-full w-full touch-none"
      onpointerdown={down} onpointermove={(e) => { if (pointer) pointer = toPoint(e); }} onpointerup={up} onpointercancel={up}></canvas>

    {#if control === "dpad" && phase === "playing"}
      <!-- the two circles of the d-pad of 2010, hidden while the finger is on the screen -->
      <img src={imageUrl("dpad_indicator")} alt="" draggable="false"
        class="pointer-events-none absolute inset-0 h-full w-full transition-opacity duration-500 {pressed ? 'opacity-0' : ''}" />
    {/if}

    {#if phase === "playing"}
      <button class="absolute right-2 bottom-2 flex h-11 w-11 items-center justify-center rounded-full bg-black/35 text-lg font-black text-white"
        onclick={pause} aria-label={te("pause")}>❚❚</button>
      {#if control === "tilt"}
        <!-- the way the device is held now becomes the neutral position of the tilt -->
        <button class="absolute top-2 right-2 flex h-11 w-11 items-center justify-center rounded-full bg-black/35 text-white"
          onclick={() => tilt?.calibrate()} aria-label={te("tiltCentre")} title={te("tiltCentre")}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
            <circle cx="12" cy="12" r="6" /><path d="M12 2v5M12 17v5M2 12h5M17 12h5" /><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
          </svg>
        </button>
      {/if}
    {/if}

    {#if phase !== "playing" && phase !== "loading"}
      <div class="absolute inset-0 flex items-center justify-center bg-black/55 p-4">
        <div class="w-full max-w-[18rem] space-y-3 rounded-xl bg-paper p-4 text-center text-ink shadow-xl" style="zoom: {Math.min(1.4, Math.max(0.8, scale))}">
          <h2 class="text-lg leading-tight font-black text-grass">{level.name || te("untitled")}</h2>
          {#if notice}<p class="rounded bg-hay/60 p-2 text-xs">{notice}</p>{/if}
          {#if phase === "choose"}
            <div class="flex justify-center gap-1" role="radiogroup" aria-label={te("control")}>
              {#each CONTROLS as [c, key] (c)}
                {#if c !== "tilt" || canTilt}
                  <button class="flex flex-col items-center rounded-lg border-2 px-2 py-1 text-xs font-bold {control === c ? 'border-grass bg-grass/15 text-grass' : 'border-transparent'}"
                    role="radio" aria-checked={control === c} onclick={() => setControl(c)}>
                    <img src={imageUrl(`control_${c === "tilt" ? "accel" : c}`)} alt="" class="h-9 w-9" draggable="false" />{te(key)}</button>
                {/if}
              {/each}
            </div>
            <p class="text-xs">{te(control === "touch" ? "playHint" : control === "dpad" ? "playHintDpad" : "playHintTilt")}</p>
            <div class="grid gap-2">
              {#each DIFFICULTIES as [d, key] (d)}
                <button class="rounded-lg px-3 py-2 font-bold {d === 2 ? 'bg-grass text-white' : 'border-2 border-grass text-grass'}" onclick={() => start(d)}>{te(key)}</button>
              {/each}
            </div>
            <button class="text-sm underline" onclick={close}>{te("close")}</button>
          {:else if phase === "paused"}
            <div class="grid gap-2">
              <button class="rounded-lg bg-grass px-3 py-2 font-bold text-white" onclick={resume}>{te("resume")}</button>
              <button class="rounded-lg border-2 border-grass px-3 py-2 font-bold text-grass" onclick={() => start(difficulty)}>{te("restart")}</button>
              <button class="rounded-lg border-2 border-ink/30 px-3 py-2 font-bold" onclick={close}>{te("exit")}</button>
            </div>
          {:else}
            <p class="font-bold">{phase === "won" ? te("won") : te("lost")}</p>
            {#if phase === "won"}
              <p class="text-2xl font-black tabular-nums">{formatTime(result.time)}</p>
              {#if result.medal}<p class="text-sm">{te(`medal_${result.medal}` as "medal_gold")}</p>{/if}
              {#if test && onGold}
                {#if goldDone}
                  <p class="text-sm font-bold text-grass">{te("goldSet")}</p>
                {:else}
                  <button class="w-full rounded-lg bg-hay px-3 py-2 text-sm font-bold" onclick={() => { onGold!(difficulty, Math.ceil(result.time)); goldDone = true; }}>
                    {te("useAsGold", Math.ceil(result.time), goldLabel)}</button>
                {/if}
              {/if}
            {/if}
            <div class="grid gap-2">
              <button class="rounded-lg bg-grass px-3 py-2 font-bold text-white" onclick={() => start(difficulty)}>{te("restart")}</button>
              <button class="rounded-lg border-2 border-ink/30 px-3 py-2 font-bold" onclick={close}>{te("close")}</button>
            </div>
          {/if}
        </div>
      </div>
    {/if}
  </div>
</div>
