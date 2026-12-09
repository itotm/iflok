<script lang="ts">
  // A small picture of a modern level, for the list: the whole field, fitted
  // into the box, with the animals once their pictures have arrived.
  import { onMount } from "svelte";
  import { modern, type Catalog } from "@iflok/engine";
  import { ABOVE, BELOW, drawMeadow, drawScenery } from "../modern/draw.ts";
  import { drawSprites, levelSprites, sprites } from "../modern/sprites.ts";

  let { level, catalog, width = 96, height = 128 }: { level: modern.ModernLevel; catalog: Catalog; width?: number; height?: number } = $props();
  let canvas = $state<HTMLCanvasElement>();
  let spritesReady = $state(0);

  onMount(() => {
    void sprites.load().then(() => spritesReady++);
  });

  $effect(() => {
    void spritesReady;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    const c = canvas.getContext("2d")!;
    const k = Math.min(canvas.width / level.size.x, canvas.height / level.size.y);
    c.setTransform(k, 0, 0, k, (canvas.width - level.size.x * k) / 2, (canvas.height - level.size.y * k) / 2);
    const scene = modern.buildScene(level, catalog);
    drawMeadow(c, level.size.x, level.size.y);
    drawScenery(c, scene, BELOW);
    drawSprites(c, levelSprites(level));
    drawScenery(c, scene, ABOVE);
  });
</script>

<canvas bind:this={canvas} style="width: {width}px; height: {height}px" class="block rounded bg-[#1b211b]" aria-hidden="true"></canvas>
