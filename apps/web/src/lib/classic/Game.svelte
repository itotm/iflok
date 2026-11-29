<script lang="ts">
  // One level of the 2010 game, as GlView.m: the canvas at 30 steps per
  // second, touch / d-pad / tilt control, the pause button, and the pause,
  // success, fail and "all levels unlocked" screens with their animations.
  import { onMount, untrack } from "svelte";
  import { fade, fly } from "svelte/transition";
  import { World, DISPLAY, STEPS_PER_SECOND, medalFor, type ControlType, type Difficulty, type LevelPack, type Point, type Input } from "@iflok/engine";
  import { Images, Renderer, imageUrl, levelImages } from "../renderer.ts";
  import { audio } from "../audio.ts";
  import { formatTime, progress, recordWin, rememberLast } from "../progress.ts";
  import { i18n } from "../i18n.svelte.ts";
  import { Tilt } from "./tilt.ts";
  import { MENU, SIZE, TYPEWRITER, centred, fitSize, frame } from "./ui.ts";

  let { pack, levelIndex, difficulty, control, scale, onExit }: {
    pack: LevelPack;
    levelIndex: number;
    difficulty: Difficulty;
    control: ControlType;
    scale: number;
    onExit: () => void;
  } = $props();

  type Phase = "loading" | "starting" | "playing" | "paused" | "resuming" | "success" | "fail" | "allUnlocked";
  let phase = $state<Phase>("loading");
  let index = $state(untrack(() => levelIndex));
  const level = $derived(pack.levels[index]);
  // the stamp, the labels and the sliding menu appear when the end screen has faded in
  let stamped = $state(false);
  let result = $state<{ time: number; medal: string | null; record: boolean }>({ time: 0, medal: null, record: false });
  // the pause button fades out while the dog is in the bottom right corner (GlView.doCycle)
  let pauseHidden = $state(false);
  let pressed = $state(false);
  let leaving = $state(false);

  let canvas: HTMLCanvasElement;
  let world: World;
  let renderer: Renderer | null = null;
  let pointer: Point | null = null;
  const keys = new Set<string>();
  const tilt = untrack(() => control) === "tilt" ? new Tilt() : null;
  let raf = 0;
  let last = 0;
  let acc = 0;
  let timers: ReturnType<typeof setTimeout>[] = [];
  let wakeLock: { release(): Promise<void> } | null = null;

  const later = (ms: number, f: () => void) => timers.push(setTimeout(f, ms));

  // The canvas reaches one point beyond the screen on every side (the stage
  // clips it): scaled by a fractional factor, a canvas of exactly 320×480 gets
  // edges blended with transparency, and a thin line of what is under it shows.
  const OVERSCAN = 1;

  function resize() {
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round((DISPLAY.width + 2 * OVERSCAN) * scale * dpr);
    canvas.height = Math.round((DISPLAY.height + 2 * OVERSCAN) * scale * dpr);
    const kx = canvas.width / (DISPLAY.width + 2 * OVERSCAN);
    const ky = canvas.height / (DISPLAY.height + 2 * OVERSCAN);
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(kx, 0, 0, ky, OVERSCAN * kx, OVERSCAN * ky);
    ctx.imageSmoothingQuality = "high";
    if (renderer && world) renderer.draw(world);
  }
  $effect(() => {
    void scale;
    untrack(resize);
  });

  /** initializeLevel + drawSingleView; the game starts after the menus have moved away */
  async function load(i: number, delay: number) {
    const started = performance.now();
    phase = "loading";
    index = i;
    pauseHidden = false;
    rememberLast(level.number, difficulty);
    world = new World(level, pack.catalog, difficulty, control, (Math.random() * 2 ** 32) >>> 0);
    const images = new Images();
    await images.load(levelImages(world));
    renderer = new Renderer(canvas.getContext("2d")!, images);
    renderer.draw(world);
    audio.preload([...new Set([...world.sheep, ...world.dogs].flatMap((a) => a.sounds)), level.style.sounds.timer, "bonus1", "bonus1off", "stamp", level.sounds.background]);
    phase = "starting";
    later(Math.max(0, delay - (performance.now() - started)), start);
  }

  function start() {
    stamped = false;
    phase = "playing";
    audio.stopSounds();
    audio.playMusic(level.sounds.background);
    void keepAwake();
    last = performance.now();
    acc = 0;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(loop);
  }

  function input(): Input {
    const t = tilt?.step();
    const d = world.dogs[0];
    let dx = 0;
    let dy = 0;
    if (keys.has("ArrowLeft") || keys.has("a")) dx -= 1;
    if (keys.has("ArrowRight") || keys.has("d")) dx += 1;
    if (keys.has("ArrowUp") || keys.has("w")) dy -= 1;
    if (keys.has("ArrowDown") || keys.has("s")) dy += 1;
    if ((dx || dy) && d) {
      // keyboard, for a PC: the same movement through the chosen control
      if (control === "touch") return { pressed: true, screen: { x: d.position.x + world.offset.x + dx * 60, y: d.position.y + world.offset.y + dy * 60 } };
      if (control === "dpad") return { pressed: true, screen: { x: 160 + dx * 75, y: 400 + dy * 75 } };
      return { pressed: true, tilt: { x: dx * 0.5, y: -dy * 0.5 } };
    }
    if (control === "tilt") return { pressed: tilt!.active, tilt: t };
    return pointer ? { pressed: true, screen: pointer } : { pressed: false };
  }

  function loop(now: number) {
    raf = requestAnimationFrame(loop);
    if (phase !== "playing") return;
    acc += Math.min(250, now - last);
    last = now;
    const dt = 1000 / STEPS_PER_SECOND;
    let stepped = false;
    while (acc >= dt && world.outcome === "playing") {
      acc -= dt;
      for (const e of world.step(input())) audio.play(e.sound, e.actor >= 0 ? `a${e.actor}` : e.sound);
      renderer!.tick();
      stepped = true;
    }
    if (!stepped) return; // 30 frames per second, as in 2010
    renderer!.draw(world);
    updatePauseButton();
    if (world.outcome === "success") showSuccess();
    else if (world.outcome !== "playing") showFail();
  }

  // BUTTON_PAUSE_MIN = 100 and BUTTON_PAUSE_MAX = 120 points from the corner
  function updatePauseButton() {
    for (const d of world.dogs) {
      const x = d.position.x + world.offset.x;
      const y = d.position.y + world.offset.y;
      if (!pauseHidden && x > DISPLAY.width - 100 && y > DISPLAY.height - 100) pauseHidden = true;
      if (pauseHidden && (x < DISPLAY.width - 120 || y < DISPLAY.height - 120)) pauseHidden = false;
    }
  }

  function endLevel() {
    cancelAnimationFrame(raf);
    audio.stopAll();
    pointer = null;
    pressed = false;
  }

  function showSuccess() {
    endLevel();
    const time = world.seconds;
    const record = recordWin(difficulty, level.number, time, pack.levels.length);
    result = { time, record, medal: medalFor(time / world.timeForGold, difficulty) };
    stamped = false;
    phase = "success";
    later(MENU.duration, () => {
      stamped = true;
      audio.play("stamp");
    });
  }

  function showFail() {
    endLevel();
    stamped = false;
    phase = "fail";
    later(MENU.duration, () => {
      stamped = true;
      audio.play("stamp");
    });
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
    phase = "resuming";
    later(MENU.duration, () => {
      phase = "playing";
      audio.resumeMusic();
      last = performance.now();
      acc = 0;
      raf = requestAnimationFrame(loop);
    });
  }

  /** restart and next: the overlays fade out while the level is prepared again */
  function restart() {
    rememberLast(level.number, difficulty);
    void load(index, MENU.duration);
  }

  function next() {
    if (level.number === pack.levels.length) {
      audio.play("allunlocked");
      phase = "allUnlocked";
      return;
    }
    void load(progress.last.level - 1, MENU.duration);
  }

  /** goBack: the game view fades away (a default UIView animation, 0.2 s), then the main menu */
  function goBack() {
    leaving = true;
    endLevel();
    later(200, onExit);
  }

  async function keepAwake() {
    try {
      wakeLock ??= await (navigator as unknown as { wakeLock?: { request(t: "screen"): Promise<{ release(): Promise<void> }> } }).wakeLock?.request("screen") ?? null;
      (wakeLock as unknown as EventTarget | null)?.addEventListener?.("release", () => (wakeLock = null));
    } catch {
      /* not supported, or not allowed now */
    }
  }

  function toPoint(e: PointerEvent): Point {
    const r = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * (DISPLAY.width + 2 * OVERSCAN) - OVERSCAN,
      y: ((e.clientY - r.top) / r.height) * (DISPLAY.height + 2 * OVERSCAN) - OVERSCAN,
    };
  }

  // touchesBegan / touchesMoved / touchesEnded; with tilt the screen is not used
  function down(e: PointerEvent) {
    audio.unlock();
    if (control === "tilt" || phase !== "playing") return;
    canvas.setPointerCapture(e.pointerId);
    pointer = toPoint(e);
    pressed = true;
    e.preventDefault();
  }
  function move(e: PointerEvent) {
    if (pointer) pointer = toPoint(e);
  }
  function up() {
    pointer = null;
    pressed = false;
  }

  function keydown(e: KeyboardEvent) {
    if (e.key === "Escape" || e.key === "p" || e.key === "P") {
      if (phase === "playing") pause();
      else if (phase === "paused") resume();
      return;
    }
    if (e.key.startsWith("Arrow") || "wasd".includes(e.key)) {
      keys.add(e.key);
      audio.unlock();
      e.preventDefault();
    }
  }

  onMount(() => {
    resize();
    tilt?.start();
    void load(index, MENU.duration);
    const visibility = () => {
      if (document.hidden) pause();
      else if (phase === "playing") void keepAwake();
    };
    document.addEventListener("visibilitychange", visibility);
    return () => {
      cancelAnimationFrame(raf);
      timers.forEach(clearTimeout);
      tilt?.stop();
      document.removeEventListener("visibilitychange", visibility);
      void wakeLock?.release().catch(() => undefined);
      audio.stopAll();
    };
  });

  const grey = $derived(phase === "paused" || phase === "success" || phase === "fail" || phase === "allUnlocked");
  // labels of the stamps: AmericanTypewriter-Bold 20, red, turned by -0.29 rad
  const stampLabel = (text: string, w: number) =>
    `font: bold ${fitSize(text, TYPEWRITER, "bold", 20, 10, w)}px ${TYPEWRITER}; color: rgb(227,27,38); transform: rotate(-0.29rad)`;
</script>

<svelte:window onkeydown={keydown} onkeyup={(e) => keys.delete(e.key)} onblur={() => keys.clear()} />

<!-- opaque like glView (cleared to the green of the field): what is under the game never shows
     through, not even in a column left uncovered when the scaled canvas is rasterized -->
<div class="absolute inset-0 bg-[rgb(46,110,54)] transition-opacity duration-200 {leaving ? 'opacity-0' : ''}">
  <canvas bind:this={canvas} class="absolute block touch-none"
    style="left: {-OVERSCAN}px; top: {-OVERSCAN}px; width: {DISPLAY.width + 2 * OVERSCAN}px; height: {DISPLAY.height + 2 * OVERSCAN}px"
    onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up}></canvas>

  {#if control === "dpad"}
    <!-- the two circles of the d-pad, hidden while the finger is on the screen -->
    <img src={imageUrl("dpad_indicator")} alt="" draggable="false"
      class="pointer-events-none absolute inset-0 h-[480px] w-[320px] transition-opacity duration-500 {pressed ? 'opacity-0' : ''}" />
  {/if}

  {#if phase === "playing" || phase === "starting" || phase === "loading"}
    <button class="absolute flex items-center justify-center transition-opacity duration-250 {pauseHidden ? 'pointer-events-none opacity-0' : ''}"
      style={frame(270, 430, 50, 50)} disabled={pauseHidden} onclick={pause} aria-label="Pause">
      <img src={imageUrl("pause")} alt="" draggable="false" style="width: {SIZE.pause[0]}px; height: {SIZE.pause[1]}px" />
    </button>
  {/if}

  {#if phase === "loading"}
    <div class="pointer-events-none absolute inset-0 flex items-center justify-center" transition:fade={{ duration: 150 }}>
      <div class="h-8 w-8 animate-spin rounded-full border-4 border-white/30 border-t-white" role="status" aria-label={i18n.t("loading")}></div>
    </div>
  {/if}

  <!-- greyView -->
  <div class="pointer-events-none absolute inset-0 bg-black transition-opacity duration-500 {grey ? 'opacity-50' : 'opacity-0'}"></div>

  {#if phase === "paused"}
    <div class="absolute inset-0" transition:fly={{ y: 480, ...MENU }}>
      <img src={imageUrl("pauseMenu")} alt="" draggable="false" class="absolute inset-0 h-[480px] w-[320px]" />
      <button class="absolute" style={frame(23, 173, 141, 50)} onclick={restart} aria-label="Restart"></button>
      <button class="absolute" style={frame(192, 175, 97, 52)} onclick={goBack} aria-label="Exit"></button>
      <button class="absolute" style={frame(270, 430, 50, 50)} onclick={resume} aria-label="Resume">
        <img src={imageUrl("restart")} alt="" draggable="false" class="absolute" style={centred([0, 0, 50, 50], SIZE.restart)} />
      </button>
    </div>
  {/if}

  {#if phase === "success"}
    <div class="absolute inset-0" transition:fade={MENU}>
      <img src={imageUrl("success")} alt="" draggable="false" class="absolute inset-0 h-[480px] w-[320px]" />
      {#if stamped}
        {#if result.medal}
          <img src={imageUrl(`medal_success_${result.medal}`)} alt={result.medal} draggable="false" class="absolute inset-0 h-[480px] w-[320px]" />
        {/if}
        <img src={imageUrl("success_menu")} alt="" draggable="false" class="absolute inset-0 h-[480px] w-[320px]" in:fly={{ x: -320, ...MENU }} />
        <img src={imageUrl("success_stamp")} alt="" draggable="false" class="absolute inset-0 h-[480px] w-[320px]" />
        <div class="absolute flex items-center justify-center whitespace-pre" style="{frame(104, 76, 30, 26)}; {stampLabel(String(level.number), 30)}">{level.number}</div>
        <div class="absolute flex items-center justify-center whitespace-pre" style="{frame(211, 115, 71, 26)}; {stampLabel(formatTime(result.time), 71)}">{formatTime(result.time)}</div>
        {#if result.record}
          <img src={imageUrl("newrecord")} alt="New record" draggable="false" class="absolute" style={frame(157, 5, 100, 100)} />
        {/if}
      {/if}
      <button class="absolute" style={frame(14, 224, 100, 53)} onclick={next} aria-label="Next"></button>
      <button class="absolute" style={frame(20, 305, 100, 52)} onclick={restart} aria-label="Retry"></button>
      <button class="absolute" style={frame(14, 380, 100, 54)} onclick={goBack} aria-label="Exit"></button>
    </div>
  {/if}

  {#if phase === "fail"}
    <div class="absolute inset-0" transition:fade={MENU}>
      <img src={imageUrl("fail")} alt="" draggable="false" class="absolute inset-0 h-[480px] w-[320px]" />
      {#if stamped}
        <img src={imageUrl("fail_menu")} alt="" draggable="false" class="absolute inset-0 h-[480px] w-[320px]" in:fly={{ x: 320, ...MENU }} />
        <img src={imageUrl("fail_stamp")} alt="" draggable="false" class="absolute inset-0 h-[480px] w-[320px]" />
        <div class="absolute flex items-center justify-center whitespace-pre" style="{frame(195, 80, 31, 26)}; {stampLabel(String(level.number), 31)}">{level.number}</div>
      {/if}
      <button class="absolute" style={frame(220, 338, 92, 44)} onclick={restart} aria-label="Retry"></button>
      <button class="absolute" style={frame(214, 410, 89, 47)} onclick={goBack} aria-label="Exit"></button>
    </div>
  {/if}

  {#if phase === "allUnlocked"}
    <button class="absolute inset-0" transition:fade={MENU} onclick={goBack} aria-label="All levels unlocked">
      <img src={imageUrl("allunlocked")} alt="" draggable="false" class="absolute inset-0 h-[480px] w-[320px]" />
    </button>
  {/if}
</div>
