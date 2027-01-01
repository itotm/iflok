<script lang="ts">
  // Plays a modern level (ModernWorld, F5) on the whole screen, better held
  // sideways (D83), with the indicators of 2010 and
  // simple menus of the site instead of the 2010 ones. The three controls of 2010
  // (touch, d-pad, tilt) and the keyboard. In the editor, at the end of a
  // game the time can become the gold time; in the campaign (`campaign`) the
  // records are kept and the next level follows.
  import { onMount } from "svelte";
  import {
    medalFor, modern,
    type Catalog, type ControlType, type Difficulty, type Point,
  } from "@iflok/engine";
  import { Images, imageUrl } from "../renderer.ts";
  import { ModernRenderer } from "../modern/renderer.ts";
  import { sprites } from "../modern/sprites.ts";
  import { audio } from "../audio.ts";
  import { StepClock, canvasPixelsPerPoint, isMoveKey, modernView, stepInput } from "../play.ts";
  import { formatTime, progress } from "../progress.ts";
  import { load, save } from "../storage.ts";
  import { i18n } from "../i18n.svelte.ts";
  import { Tilt, requestTilt, tiltAvailable } from "../classic/tilt.ts";
  import { te } from "./texts.ts";

  let { level, catalog, test = false, campaign, onClose, onGold }: {
    level: modern.ModernLevel;
    catalog: Catalog;
    test?: boolean;
    campaign?: {
      number: number;
      hint: string;
      difficulty: Difficulty;
      open: (d: Difficulty) => boolean;
      best: (d: Difficulty) => number | null;
      /** keeps the time; true when it is a record */
      won: (d: Difficulty, seconds: number, medal: string | null) => boolean;
      next?: () => void;
    };
    onClose: () => void;
    onGold?: (d: Difficulty, seconds: number) => void;
  } = $props();

  type Phase = "choose" | "loading" | "playing" | "paused" | "won" | "lost";
  let phase = $state<Phase>("choose");
  // svelte-ignore state_referenced_locally
  let difficulty = $state<Difficulty>(campaign?.difficulty ?? 2);
  const canTilt = tiltAvailable();
  const savedControl = load<ControlType>("play.control", progress.control);
  let control = $state<ControlType>(savedControl === "tilt" && !canTilt ? "touch" : savedControl);
  let notice = $state("");
  let result = $state({ time: 0, medal: null as string | null, eaten: 0, record: false, noGold: false });
  let lostToWolf = $state(false);
  let goldDone = $state(false);
  let pressed = $state(false);
  let width = $state(320);
  let height = $state(480);
  const fitted = $derived(modernView(width, height));
  const scale = $derived(fitted.scale);
  /** a phone held upright: the game works, but sideways it shows the field better */
  const upright = $derived(height > width * 1.2 && width < 600);

  let screenEl = $state<HTMLDivElement>();
  let probe = $state<HTMLDivElement>();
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
    const { view } = fitted;
    const k = canvasPixelsPerPoint(scale);
    canvas.width = Math.round(view.x * k);
    canvas.height = Math.round(view.y * k);
    canvas.getContext("2d", { alpha: false })!.setTransform(k, 0, 0, k, 0, 0);
    world?.setView(view);
    if (renderer) {
      renderer.inset = inset();
      renderer.cache();
      renderer.draw();
    }
  }
  $effect(() => {
    void fitted;
    resize();
  });

  /** the notch of a phone held sideways, in points */
  function inset(): Point {
    return { x: (probe?.offsetWidth ?? 0) / scale, y: 0 };
  }

  // the whole screen, sideways where the browser allows it (not on iPhone: there
  // the installed app is already on the whole screen)
  async function enterFullscreen() {
    if (!matchMedia("(pointer: coarse)").matches || document.fullscreenElement) return;
    try {
      await screenEl?.requestFullscreen?.({ navigationUI: "hide" });
      await (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.("landscape");
    } catch {
      // refused or missing: it is played in the page
    }
  }
  function leaveFullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  }

  /** a new game, drawn at its first step */
  async function prepare(d: Difficulty) {
    difficulty = d;
    // the scene is built once: every game of this level shares it
    scene ??= modern.buildScene(level, catalog);
    const w = new modern.ModernWorld(level, catalog, d, control, (Math.random() * 2 ** 32) >>> 0, { scene, view: fitted.view });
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
    renderer.inset = inset();
    renderer.draw();
  }

  async function start(d: Difficulty) {
    audio.unlock();
    // not awaited: iPhone and iPad ask for the motion sensors only straight from the tap
    void enterFullscreen();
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
      const earned = medalFor(w.seconds / w.timeForGold, difficulty);
      // the gold is for a whole flock: whoever let the wolf eat gets the silver at most
      const noGold = earned === "gold" && w.eaten > 0;
      const medal = noGold ? "silver" : earned;
      result = { time: w.seconds, medal, eaten: w.eaten, record: campaign?.won(difficulty, w.seconds, medal) ?? false, noGold };
      phase = "won";
    } else {
      result = { time: w.seconds, medal: null, eaten: w.eaten, record: false, noGold: false };
      lostToWolf = w.eaten >= w.eatenToLose;
      phase = "lost";
    }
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
    leaveFullscreen();
    onClose();
  }

  function toPoint(e: PointerEvent): Point {
    const r = canvas!.getBoundingClientRect();
    const p = { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale };
    if (control !== "dpad") return p;
    // the engine knows the d-pad of 2010, centred at (160, 400): the finger is given from the centre of the nearest pad
    const { view } = fitted;
    const cx = p.x < view.x / 2 ? PAD : view.x - PAD;
    const cy = view.y - PAD;
    return { x: 160 + (p.x - cx), y: 400 + Math.max(-150, p.y - cy) };
  }
  /** distance of the centres of the two pads from the edges, in points: one under each thumb */
  const PAD = 74;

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
    void prepare(difficulty);
    const visibility = () => document.hidden && pause();
    document.addEventListener("visibilitychange", visibility);
    return () => {
      cancelAnimationFrame(raf);
      tilt?.stop();
      audio.stopAll();
      leaveFullscreen();
      document.removeEventListener("visibilitychange", visibility);
    };
  });

  const goldLabel = $derived(te(DIFFICULTIES[difficulty - 1][1]).toLowerCase());
</script>

<svelte:window onkeydown={keydown} onkeyup={(e) => keys.delete(e.key)} onblur={() => keys.clear()} />

<div class="game-screen fixed inset-x-0 bottom-0 z-50 touch-none bg-[#1f4d26] select-none" bind:this={screenEl} bind:clientWidth={width} bind:clientHeight={height}
  role="dialog" aria-modal="true" aria-label={level.name} data-player={phase}>
  <div bind:this={probe} class="pointer-events-none absolute h-0" style="width: env(safe-area-inset-left, 0px)"></div>
  <div class="absolute inset-0 overflow-hidden bg-[rgb(46,109,54)]">
    <canvas bind:this={canvas} class="absolute inset-0 block h-full w-full touch-none"
      onpointerdown={down} onpointermove={(e) => { if (pointer) pointer = toPoint(e); }} onpointerup={up} onpointercancel={up}></canvas>

    {#if control === "dpad" && phase === "playing"}
      <!-- two pads, as the two circles of 2010, one under each thumb; faint while the finger is on the screen -->
      {#each ["left", "right"] as side (side)}
        <div class="pointer-events-none absolute flex items-center justify-center rounded-full border-2 border-white/60 bg-black/15 text-white/80 transition-opacity duration-500 {pressed ? 'opacity-30' : ''}"
          style="{side}: {(PAD - 56) * scale}px; bottom: {(PAD - 56) * scale}px; width: {112 * scale}px; height: {112 * scale}px" aria-hidden="true">
          <svg viewBox="0 0 24 24" class="h-3/5 w-3/5" fill="currentColor"><path d="M12 2l3 4H9zM12 22l3-4H9zM2 12l4-3v6zM22 12l-4-3v6z" /><circle cx="12" cy="12" r="1.6" /></svg>
        </div>
      {/each}
    {/if}

    {#if phase === "playing"}
      <!-- next to the timer, away from the thumbs -->
      <div class="absolute flex gap-2" style="left: calc({62 * scale}px + env(safe-area-inset-left, 0px)); top: {30 * scale - 22}px">
      <button class="flex h-11 w-11 items-center justify-center rounded-full bg-black/35 text-lg font-black text-white"
        onclick={pause} aria-label={te("pause")}>❚❚</button>
      {#if control === "tilt"}
        <!-- the way the device is held now becomes the neutral position of the tilt -->
        <button class="flex h-11 w-11 items-center justify-center rounded-full bg-black/35 text-white"
          onclick={() => tilt?.calibrate()} aria-label={te("tiltCentre")} title={te("tiltCentre")}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
            <circle cx="12" cy="12" r="6" /><path d="M12 2v5M12 17v5M2 12h5M17 12h5" /><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
          </svg>
        </button>
      {/if}
      </div>
    {/if}

    {#if phase !== "playing" && phase !== "loading"}
      <div class="absolute inset-0 flex touch-auto overflow-y-auto bg-black/55 p-3">
        <div class="m-auto w-full max-w-[20rem] space-y-3 rounded-lg border border-line bg-paper p-4 text-center text-ink">
          <h2 class="text-lg leading-tight font-black text-grass">{campaign ? `${campaign.number}. ` : ""}{level.name || te("untitled")}</h2>
          {#if campaign && phase === "choose"}<p class="text-sm">{campaign.hint}</p>{/if}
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
            {#if upright}<p class="rounded bg-hay/60 p-2 text-xs font-bold">{te("turnPhone")}</p>{/if}
            <div class="grid grid-cols-3 gap-2">
              {#each DIFFICULTIES as [d, key] (d)}
                {const open = $derived(campaign?.open(d) ?? true)}
                {const best = $derived(campaign?.best(d) ?? null)}
                <button class="min-h-11 rounded-lg px-1 py-2 text-sm font-bold disabled:opacity-40 {d === difficulty ? 'bg-grass text-white' : 'border-2 border-grass text-grass'}" disabled={!open}
                  title={open ? undefined : te("locked")} onclick={() => start(d)}>{te(key)}
                  {#if best !== null}<span class="block text-xs font-normal tabular-nums" aria-label={te("best", formatTime(best))}>{formatTime(best)}</span>{/if}</button>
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
            <p class="font-bold">{phase === "won" ? te("won") : te(lostToWolf ? "lostWolf" : "lost")}</p>
            {#if phase === "won"}
              <p class="text-2xl font-black tabular-nums">{formatTime(result.time)}</p>
              {#if result.medal}<p class="text-sm">{te(`medal_${result.medal}` as "medal_gold")}</p>{/if}
              {#if result.record}<p class="text-sm font-bold text-grass">{te("newRecord")}</p>{/if}
              {#if result.eaten}<p class="text-sm">{te("eaten", result.eaten)}{#if result.noGold}. {te("noGold")}{/if}</p>{/if}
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
              {#if phase === "won" && campaign?.next}
                <button class="rounded-lg bg-grass px-3 py-2 font-bold text-white" onclick={campaign.next}>{te("nextLevel")}</button>
                <button class="rounded-lg border-2 border-grass px-3 py-2 font-bold text-grass" onclick={() => start(difficulty)}>{te("restart")}</button>
              {:else}
                <button class="rounded-lg bg-grass px-3 py-2 font-bold text-white" onclick={() => start(difficulty)}>{te("restart")}</button>
              {/if}
              <button class="rounded-lg border-2 border-ink/30 px-3 py-2 font-bold" onclick={close}>{te(campaign ? "levelList" : "close")}</button>
            </div>
          {/if}
        </div>
      </div>
    {/if}
  </div>
</div>
