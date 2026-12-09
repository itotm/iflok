<script lang="ts">
  // The palette of the editor (D43): Select and Move view on top, then the
  // groups, one open at a time (the one with the current tool opens by
  // itself). A row is a kind: its picture and name choose the half used
  // last; the two halves on the right are "one" and "many" (or "straight"
  // and "freehand" for the lines). The animals are a grid of pictures.
  import { load, save } from "../storage.ts";
  import { GROUPS, ROWS, TOOLS, groupOfRow, rowState, saveTools } from "./tools.ts";
  import { drawFlockThumb, drawThumb } from "./thumbs.ts";
  import { te, type EditorTextKey } from "./texts.ts";

  let { tool, onTool, spritesVersion = 0 }: { tool: string; onTool: (t: string) => void; spritesVersion?: number } = $props();

  let openGroup = $state(load<string>("editor.group", "trees"));
  // the group of a tool chosen elsewhere (keyboard, a selection) opens by itself
  $effect(() => {
    const g = groupOfRow(TOOLS[tool]?.row ?? "");
    if (g) openGroup = g;
  });

  function toggle(g: string) {
    openGroup = openGroup === g ? "" : g;
    save("editor.group", openGroup);
  }

  function choose(t: string) {
    rowState[TOOLS[t].row].last = t;
    saveTools();
    onTool(t);
  }

  /** draws a row's picture, again when the animal pictures arrive */
  function thumb(canvas: HTMLCanvasElement, arg: { row: string; s: number; v: number }) {
    const paint = (a: typeof arg) => (a.row === "flock" ? drawFlockThumb(canvas, a.s) : drawThumb(canvas, a.row, a.s));
    paint(arg);
    return { update: paint };
  }

  const variantKey = (t: string): EditorTextKey => `v_${TOOLS[t].variant ?? "one"}` as EditorTextKey;
  const currentRow = $derived(TOOLS[tool]?.row ?? "");
</script>

{#snippet icon(kind: string)}
  {#if kind === "select"}
    <svg viewBox="0 0 24 24" class="h-6 w-6" aria-hidden="true"><path d="M6 3v16l4-4 3 6 3-1.4-3-6h5z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round" /></svg>
  {:else if kind === "hand"}
    <svg viewBox="0 0 24 24" class="h-6 w-6" aria-hidden="true"><path d="M8 11V5.5a1.5 1.5 0 0 1 3 0V10m0-.5V4a1.5 1.5 0 0 1 3 0v6m0-1V5.5a1.5 1.5 0 0 1 3 0V14c0 4-2.5 7-6 7-3 0-4.5-1.5-6.5-4.5L3.3 13a1.5 1.5 0 0 1 2.4-1.8L8 14" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" /></svg>
  {:else if kind === "one"}
    <svg viewBox="0 0 24 24" class="h-5 w-5" aria-hidden="true"><circle cx="12" cy="12" r="5.5" fill="currentColor" /></svg>
  {:else if kind === "many"}
    <svg viewBox="0 0 24 24" class="h-5 w-5" aria-hidden="true"><circle cx="7" cy="15" r="3.6" fill="currentColor" /><circle cx="16" cy="16" r="3" fill="currentColor" /><circle cx="12" cy="7.5" r="3.3" fill="currentColor" /></svg>
  {:else if kind === "straight"}
    <svg viewBox="0 0 24 24" class="h-5 w-5" aria-hidden="true"><path d="M5 18 19 6" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" /><circle cx="5" cy="18" r="2.4" fill="currentColor" /><circle cx="19" cy="6" r="2.4" fill="currentColor" /></svg>
  {:else}
    <svg viewBox="0 0 24 24" class="h-5 w-5" aria-hidden="true"><path d="M4 17c3-9 6 3 9-4s5-6 7-7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" /></svg>
  {/if}
{/snippet}

<nav class="space-y-1 p-2 text-sm select-none" aria-label={te("tools")}>
  <div class="grid grid-cols-2 gap-1">
    {#each ["select", "hand"] as t (t)}
      <button class="flex min-h-11 items-center gap-1.5 rounded-lg border-2 px-2 py-1 text-left font-bold {tool === t ? 'border-grass bg-grass/15 text-grass' : 'border-transparent bg-white/70'}"
        data-tool={t} aria-pressed={tool === t} onclick={() => onTool(t)}>
        {@render icon(t)}<span class="leading-tight">{te(ROWS[t].name)}</span></button>
    {/each}
  </div>

  {#each GROUPS as g (g.id)}
    {@const open = openGroup === g.id}
    <div class="rounded-lg {g.rows.includes(currentRow) ? 'bg-grass/8' : ''}">
      <button class="flex min-h-10 w-full items-center gap-2 rounded-lg px-2 py-1 text-left font-black text-grass" data-group={g.id} aria-expanded={open} onclick={() => toggle(g.id)}>
        <span class="flex-1">{te(g.name)}</span>
        {#if !open}
          <span class="flex gap-0.5" aria-hidden="true">
            {#each g.rows.slice(0, 4) as r (r)}<canvas use:thumb={{ row: r, s: 20, v: spritesVersion }} class="h-5 w-5 rounded"></canvas>{/each}
          </span>
        {/if}
        <span aria-hidden="true">{open ? "▾" : "▸"}</span>
      </button>
      {#if open && g.id === "animals"}
        <div class="grid grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-1 p-1">
          {#each g.rows as r (r)}
            {#each ROWS[r].tools as t (t)}
              <button class="relative flex aspect-square items-center justify-center rounded-lg border-2 {tool === t ? 'border-grass ring-2 ring-grass/40' : 'border-transparent'}"
                data-tool={t} title={t === "flock" ? te("r_flock") : te(ROWS[r].name)} aria-label={t === "flock" ? te("r_flock") : te(ROWS[r].name)} aria-pressed={tool === t}
                onclick={() => choose(t)}>
                <canvas use:thumb={{ row: t === "flock" ? "flock" : r, s: 40, v: spritesVersion }} class="h-10 w-10 rounded"></canvas>
                {#if t === "flock"}<span class="absolute right-0 bottom-0 rounded-full bg-white/90 text-grass">{@render icon("many")}</span>{/if}
              </button>
            {/each}
          {/each}
        </div>
        <p class="px-2 pb-1 text-xs text-ink/70">{g.rows.includes(currentRow) ? (tool === "flock" ? te("r_flock") : te(ROWS[currentRow].name)) : te("touchAnimal")}</p>
      {:else if open}
        <div class="space-y-0.5 p-1">
          {#each g.rows as r (r)}
            {@const R = ROWS[r]}
            {@const pair = R.tools.length === 2}
            <div class="flex items-stretch gap-1 rounded-lg {currentRow === r ? 'bg-grass/15 ring-2 ring-grass' : 'bg-white/60'}" data-row={r}>
              <button class="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg px-1.5 py-1 text-left font-bold" data-tool={pair ? undefined : R.tools[0]}
                title={pair ? `${te(R.name)}: ${te(variantKey(rowState[r].last))}` : te(R.name)} onclick={() => choose(rowState[r].last)}>
                <canvas use:thumb={{ row: r, s: 36, v: spritesVersion }} class="h-9 w-9 shrink-0 rounded"></canvas>
                <span class="leading-tight">{te(R.name)}</span>
              </button>
              {#if pair}
                <span class="flex shrink-0 overflow-hidden rounded-lg border border-grass/30">
                  {#each R.tools as t (t)}
                    <button class="flex w-10 items-center justify-center {tool === t ? 'bg-grass text-white' : 'text-grass'}" data-tool={t}
                      title="{te(R.name)}: {te(variantKey(t))}" aria-label="{te(R.name)}: {te(variantKey(t))}" aria-pressed={tool === t} onclick={() => choose(t)}>
                      {@render icon(TOOLS[t].variant ?? "one")}</button>
                  {/each}
                </span>
              {/if}
            </div>
          {/each}
        </div>
      {/if}
    </div>
  {/each}
</nav>
