<script lang="ts">
  // A live flock on the start page: the real 2010 engine on an empty field,
  // drawn with plain shapes. The dog runs towards the pointer (or the finger).
  import { onMount } from "svelte";
  import { World, STEPS_PER_SECOND, type Level, type LevelPack, type Point } from "@iflok/engine";
  import classicPack from "@iflok/engine/levels/classic.json";
  import { i18n } from "./i18n.svelte.ts";

  const pack = classicPack as unknown as LevelPack;
  const W = 320;
  const H = 480;

  let count = $state(20);
  let black = $state(true);
  let showFields = $state(true);

  let canvas: HTMLCanvasElement;
  let world: World;
  let pointer: Point | null = null;
  let visible = false;
  let raf = 0;
  let last = 0;
  let acc = 0;
  const trail = new Map<number, Point>();

  const L = $derived(i18n.lang === "it"
    ? { sheep: "Pecore", black: "Pecora nera", fields: "Mostra i campi", hint: "Muovi il mouse o il dito sul prato: il cane corre lì.", reset: "Ricomincia",
        label: "Simulazione del gregge: un cane segue il puntatore e le pecore scappano" }
    : { sheep: "Sheep", black: "Black sheep", fields: "Show the fields", hint: "Move the mouse or your finger over the field: the dog runs there.", reset: "Restart",
        label: "Flock simulation: a dog follows the pointer and the sheep run away" });

  /** an empty level with the sheep scattered in the lower half and the dog at the top */
  function makeWorld(): World {
    const base = pack.levels[0];
    const seed = (Math.random() * 2 ** 32) >>> 0;
    let s = seed;
    const rnd = () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) | 0) >>> 0) / 2 ** 32;
    const sheep = Array.from({ length: count }, (_, i) => ({
      x: 60 + rnd() * 200, y: 250 + rnd() * 180, type: black && i === 0 ? "2" : "1", upper: false,
    }));
    const level: Level = {
      ...base, objectives: [], sheep, dogs: [{ x: 160, y: 60, type: "1", upper: false }],
      timeForGold: [1e6, 1e6, 1e6], bonuses: [], statics: [],
    };
    trail.clear();
    return new World(level, pack.catalog, 2, "touch", seed);
  }

  function draw() {
    const c = canvas.getContext("2d")!;
    c.fillStyle = "#3f8a3a";
    c.fillRect(0, 0, W, H);
    const dog = world.dogs[0];
    if (showFields) {
      // the dog is felt within 120 points; the flock attracts up to 150
      c.save();
      c.setLineDash([4, 4]);
      c.strokeStyle = "rgba(255,255,255,0.55)";
      c.lineWidth = 1.5;
      c.beginPath();
      c.arc(dog.position.x, dog.position.y, dog.t.effectDistance, 0, 2 * Math.PI);
      c.stroke();
      c.restore();
    }
    for (const [i, s] of world.sheep.entries()) {
      const prev = trail.get(i);
      if (showFields && prev) {
        // where the sheep is going: its last move, enlarged
        const dx = (s.position.x - prev.x) * 6;
        const dy = (s.position.y - prev.y) * 6;
        c.strokeStyle = "rgba(255,240,150,0.9)";
        c.lineWidth = 2;
        c.beginPath();
        c.moveTo(s.position.x, s.position.y);
        c.lineTo(s.position.x + dx, s.position.y + dy);
        c.stroke();
      }
      const isBlack = s.images.body.startsWith("black");
      c.fillStyle = isBlack ? "#222" : "#f4f4f0";
      c.strokeStyle = "#1d2a1f";
      c.lineWidth = 1.5;
      c.beginPath();
      c.arc(s.position.x, s.position.y, s.r, 0, 2 * Math.PI);
      c.fill();
      c.stroke();
      c.fillStyle = "#1d2a1f";
      c.beginPath();
      c.arc(s.position.x + Math.cos(s.orientation) * s.r * 0.7, s.position.y + Math.sin(s.orientation) * s.r * 0.7, 3.5, 0, 2 * Math.PI);
      c.fill();
    }
    c.fillStyle = "#6b3f24";
    c.strokeStyle = "#1d2a1f";
    c.beginPath();
    c.arc(dog.position.x, dog.position.y, dog.r, 0, 2 * Math.PI);
    c.fill();
    c.stroke();
  }

  function loop(now: number) {
    raf = requestAnimationFrame(loop);
    if (!visible) {
      last = now;
      return;
    }
    acc += Math.min(200, now - last);
    last = now;
    const dt = 1000 / STEPS_PER_SECOND;
    let stepped = false;
    while (acc >= dt - 4) { // up to 4 ms early, for a regular rhythm (StepClock in play.ts)
      acc -= dt;
      world.sheep.forEach((s, i) => trail.set(i, { ...s.position }));
      world.step(pointer ? { pressed: true, screen: pointer } : { pressed: false });
      stepped = true;
    }
    if (stepped) draw();
  }

  function toPoint(e: PointerEvent): Point {
    const r = canvas.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  }

  function reset() {
    world = makeWorld();
    draw();
  }

  onMount(() => {
    // the canvas is at most 320 CSS pixels wide: 2 pixels per point are sharp
    // enough on any screen (3 on a phone would be over twice the pixels to fill)
    const k = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = W * k;
    canvas.height = H * k;
    canvas.getContext("2d", { alpha: false })!.setTransform(k, 0, 0, k, 0, 0);
    reset();
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(canvas);
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
    };
  });
</script>

<figure class="space-y-2">
  <canvas bind:this={canvas} class="mx-auto block aspect-[2/3] w-full max-w-[320px] cursor-crosshair touch-none rounded-lg shadow" aria-label={L.label}
    onpointermove={(e) => (pointer = toPoint(e))} onpointerdown={(e) => { canvas.setPointerCapture(e.pointerId); pointer = toPoint(e); }}
    onpointerleave={(e) => { if (e.pointerType === "mouse") pointer = null; }} onpointerup={(e) => { if (e.pointerType !== "mouse") pointer = null; }}
    onpointercancel={() => (pointer = null)}></canvas>
  <figcaption class="mx-auto max-w-[320px] space-y-2 text-sm">
    <p>{L.hint}</p>
    <div class="flex flex-wrap items-center gap-x-4 gap-y-1">
      <label class="flex items-center gap-2">{L.sheep}
        <select class="rounded border border-grass/40 bg-white px-1" bind:value={count} onchange={reset}>
          {#each [5, 10, 20, 40] as n (n)}<option value={n}>{n}</option>{/each}
        </select></label>
      <label class="flex items-center gap-1"><input type="checkbox" bind:checked={black} onchange={reset} /> {L.black}</label>
      <label class="flex items-center gap-1"><input type="checkbox" bind:checked={showFields} /> {L.fields}</label>
      <button class="rounded border border-grass px-2 text-grass" onclick={reset}>{L.reset}</button>
    </div>
  </figcaption>
</figure>
