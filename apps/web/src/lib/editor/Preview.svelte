<script lang="ts">
  // A small picture of a modern level, for the list: the whole field, fitted
  // into the box, with the animals once their pictures have arrived. It is
  // drawn when it comes into sight: the campaign has forty of them.
  import { onMount } from "svelte";
  import { modern, type Catalog } from "@iflok/engine";
  import { ABOVE, BELOW, drawMeadow, drawScenery } from "../modern/draw.ts";
  import { drawSprites, levelSprites, sprites } from "../modern/sprites.ts";

  let { level, catalog, width = 96, height = 128 }: { level: modern.ModernLevel; catalog: Catalog; width?: number; height?: number } = $props();
  let canvas = $state<HTMLCanvasElement>();
  let spritesReady = $state(0);
  let seen = $state(false);

  onMount(() => {
    void sprites.load().then(() => spritesReady++);
    const watch = new IntersectionObserver((list) => {
      if (!list.some((e) => e.isIntersecting)) return;
      seen = true;
      watch.disconnect();
    }, { rootMargin: "300px" });
    watch.observe(canvas!);
    return () => watch.disconnect();
  });

  $effect(() => {
    void spritesReady;
    if (!canvas || !seen) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    const c = canvas.getContext("2d")!;
    const k = Math.min(canvas.width / level.size.x, canvas.height / level.size.y);
    c.setTransform(k, 0, 0, k, (canvas.width - level.size.x * k) / 2, (canvas.height - level.size.y * k) / 2);
    const scene = modern.buildScene(level, catalog);
    // what goes past the edge (a stream) is not part of the field
    c.beginPath();
    c.rect(0, 0, level.size.x, level.size.y);
    c.clip();
    drawMeadow(c, level.size.x, level.size.y);
    drawScenery(c, scene, BELOW);
    drawSprites(c, levelSprites(level));
    drawScenery(c, scene, ABOVE);
  });
</script>

<canvas bind:this={canvas} style="width: {width}px; height: {height}px" class="block rounded bg-[#1b211b]" aria-hidden="true"></canvas>
