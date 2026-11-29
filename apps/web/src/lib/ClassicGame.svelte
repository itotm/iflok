<script lang="ts">
  // One level of the classic game: canvas, 30 Hz loop, touch/mouse/keyboard
  // input, sounds, pause and the end screens.
  import { onMount } from "svelte";
  import { World, DISPLAY, STEPS_PER_SECOND, medalFor, type Difficulty, type LevelPack, type Point } from "@iflok/engine";
  import { Images, Renderer, levelImages } from "./renderer.ts";
  import { audio } from "./audio.ts";
  import { bestTime, formatTime, recordWin, rememberLast } from "./progress.ts";

  let { pack, levelIndex, difficulty, onExit, onLevel }: {
    pack: LevelPack;
    levelIndex: number;
    difficulty: Difficulty;
    onExit: () => void;
    onLevel: (index: number) => void;
  } = $props();

  let canvas: HTMLCanvasElement;
  let box: HTMLDivElement;
  let scale = $state(1);
  let loading = $state(true);
  let paused = $state(false);
  // the pause button fades out while the dog is in the bottom right corner (GlView.doCycle)
  let pauseHidden = $state(false);
  let result = $state<{ win: boolean; time: number; medal: string | null; record: boolean } | null>(null);

  const level = $derived(pack.levels[levelIndex]);

  let world: World;
  let renderer: Renderer;
  let pointer: Point | null = null;
  const keys = new Set<string>();
  let raf = 0;
  let last = 0;
  let acc = 0;

  function fit() {
    const s = Math.min(box.clientWidth / DISPLAY.width, box.clientHeight / DISPLAY.height);
    scale = s;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(DISPLAY.width * s * dpr);
    canvas.height = Math.round(DISPLAY.height * s * dpr);
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(s * dpr, 0, 0, s * dpr, 0, 0);
    ctx.imageSmoothingQuality = "high";
  }

  async function start() {
    loading = true;
    result = null;
    paused = false;
    pauseHidden = false;
    rememberLast(levelIndex + 1, difficulty);
    world = new World(level, pack.catalog, difficulty, "touch", (Math.random() * 2 ** 32) >>> 0);
    const hd = scale * (window.devicePixelRatio || 1) > 1.2;
    const images = new Images(hd);
    await images.load(levelImages(world));
    renderer = new Renderer(canvas.getContext("2d")!, images);
    audio.preload([...new Set([...world.sheep, ...world.dogs].flatMap((a) => a.sounds)), world.level.style.sounds.timer, "bonus1", "bonus1off", "stamp"]);
    audio.playMusic(level.sounds.background);
    loading = false;
    last = performance.now();
    acc = 0;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(loop);
  }

  function input() {
    if (pointer) return { pressed: true, screen: pointer };
    if (keys.size) {
      // keyboard: the dog walks towards a point ahead of it
      const d = world.dogs[0];
      let dx = 0;
      let dy = 0;
      if (keys.has("ArrowLeft") || keys.has("a")) dx -= 1;
      if (keys.has("ArrowRight") || keys.has("d")) dx += 1;
      if (keys.has("ArrowUp") || keys.has("w")) dy -= 1;
      if (keys.has("ArrowDown") || keys.has("s")) dy += 1;
      if (dx || dy) return { pressed: true, screen: { x: d.position.x + world.offset.x + dx * 60, y: d.position.y + world.offset.y + dy * 60 } };
    }
    return { pressed: false };
  }

  function loop(now: number) {
    raf = requestAnimationFrame(loop);
    if (paused || result) {
      last = now;
      return;
    }
    acc += Math.min(250, now - last);
    last = now;
    const dt = 1000 / STEPS_PER_SECOND;
    while (acc >= dt && world.outcome === "playing") {
      acc -= dt;
      for (const e of world.step(input())) audio.play(e.sound, e.actor >= 0 ? `a${e.actor}` : e.sound);
      renderer.tick();
    }
    renderer.draw(world);
    updatePauseButton();
    if (world.outcome !== "playing") finish();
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

  function finish() {
    audio.stopAll();
    audio.unlock();
    audio.play("stamp");
    const win = world.outcome === "success";
    const time = world.seconds;
    let record = false;
    let medal: string | null = null;
    if (win) {
      const previous = bestTime(difficulty, level.number);
      record = recordWin(difficulty, level.number, time, pack.levels.length) && previous !== null;
      medal = medalFor(time / world.timeForGold, difficulty);
    }
    result = { win, time, medal, record };
  }

  function toPoint(e: PointerEvent): Point {
    const r = canvas.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * DISPLAY.width, y: ((e.clientY - r.top) / r.height) * DISPLAY.height };
  }

  function down(e: PointerEvent) {
    audio.unlock();
    if (paused || result) return;
    canvas.setPointerCapture(e.pointerId);
    pointer = toPoint(e);
    e.preventDefault();
  }
  function move(e: PointerEvent) {
    if (pointer) pointer = toPoint(e);
  }
  function up() {
    pointer = null;
  }

  function keydown(e: KeyboardEvent) {
    if (e.key === "Escape" || e.key === "p") {
      paused = !paused;
      return;
    }
    if (e.key.startsWith("Arrow") || "wasd".includes(e.key)) {
      keys.add(e.key);
      audio.unlock();
      e.preventDefault();
    }
  }

  function setPaused(p: boolean) {
    paused = p;
    if (p) audio.stopAll();
    else audio.playMusic(level.sounds.background);
  }

  onMount(() => {
    fit();
    void start();
    const ro = new ResizeObserver(() => fit());
    ro.observe(box);
    const hide = () => { if (document.hidden && !result) setPaused(true); };
    document.addEventListener("visibilitychange", hide);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      document.removeEventListener("visibilitychange", hide);
      audio.stopAll();
    };
  });

  // a different level from the end screen: restart
  let shown = -1;
  $effect(() => {
    if (shown !== -1 && shown !== levelIndex) void start();
    shown = levelIndex;
  });

  const medalImage = (m: string) => `./classic/img/medal_${m}.png`;
</script>

<svelte:window onkeydown={keydown} onkeyup={(e) => keys.delete(e.key)} />

<div class="game-screen fixed inset-0 z-50 flex items-center justify-center bg-grass-dark select-none" bind:this={box}>
  <div class="relative" style="width: {DISPLAY.width * scale}px; height: {DISPLAY.height * scale}px">
    <canvas bind:this={canvas} class="block h-full w-full touch-none"
      onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up}></canvas>

    <!-- the sheep counter is drawn on the canvas, over the timer; the pause button is
         the 2010 one: a 50×50 button at (270, 430) with pause.png (44×43) centred -->
    <button class="absolute flex items-center justify-center transition-opacity duration-250 {pauseHidden ? 'pointer-events-none opacity-0' : ''}"
      style="left: {270 * scale}px; top: {430 * scale}px; width: {50 * scale}px; height: {50 * scale}px"
      disabled={pauseHidden} onclick={() => setPaused(true)} aria-label="Pausa">
      <img src="./classic/img/pause@2x.png" alt="" draggable="false" style="width: {44 * scale}px; height: {43 * scale}px" />
    </button>

    {#if loading}
      <div class="absolute inset-0 flex items-center justify-center bg-black/50 text-white">Caricamento…</div>
    {/if}

    {#if paused && !result}
      <div class="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/50">
        <button class="w-48 rounded-lg bg-hay px-4 py-2 font-bold" onclick={() => setPaused(false)}>Riprendi</button>
        <button class="w-48 rounded-lg bg-hay px-4 py-2 font-bold" onclick={() => start()}>Ricomincia</button>
        <button class="w-48 rounded-lg bg-hay px-4 py-2 font-bold" onclick={onExit}>Livelli</button>
        <label class="mt-2 flex items-center gap-2 text-white">
          <input type="checkbox" checked={audio.enabled} onchange={(e) => audio.setEnabled(e.currentTarget.checked)} /> Audio
        </label>
      </div>
    {/if}

    {#if result}
      <div class="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/50 text-center">
        <div class="w-60 -rotate-6 rounded-lg border-4 p-4 {result.win ? 'border-grass bg-paper' : 'border-barn bg-paper'}">
          <div class="text-sm uppercase">Livello {level.number}</div>
          <div class="text-2xl font-black {result.win ? 'text-grass' : 'text-barn'}">{result.win ? "Completato!" : "Tempo scaduto"}</div>
          {#if result.win}
            <div class="mt-1 text-xl font-bold">{formatTime(result.time)}</div>
            {#if result.medal}<img class="mx-auto mt-1 h-12" src={medalImage(result.medal)} alt={result.medal} />{/if}
            {#if result.record}<div class="font-bold text-barn">Nuovo record!</div>{/if}
          {/if}
        </div>
        {#if result.win && levelIndex + 1 < pack.levels.length}
          <button class="w-48 rounded-lg bg-hay px-4 py-2 font-bold" onclick={() => onLevel(levelIndex + 1)}>Livello successivo</button>
        {/if}
        <button class="w-48 rounded-lg bg-hay px-4 py-2 font-bold" onclick={() => start()}>Riprova</button>
        <button class="w-48 rounded-lg bg-hay px-4 py-2 font-bold" onclick={onExit}>Livelli</button>
      </div>
    {/if}
  </div>
</div>
