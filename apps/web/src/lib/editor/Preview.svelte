<script lang="ts">
  // A small picture of a level, for the list.
  import type { Catalog, Level } from "@iflok/engine";
  import { drawPreview } from "./draw.ts";

  let { level, catalog, width = 96, height = 128 }: { level: Level; catalog: Catalog; width?: number; height?: number } = $props();
  let canvas = $state<HTMLCanvasElement>();

  $effect(() => {
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    void drawPreview(canvas, level, catalog);
  });
</script>

<canvas bind:this={canvas} style="width: {width}px; height: {height}px" class="block rounded bg-[#1b211b]" aria-hidden="true"></canvas>
