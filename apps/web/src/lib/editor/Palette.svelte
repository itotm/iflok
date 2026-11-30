<script lang="ts">
  // The palette on the left of the editor: "Select" and what is chosen now,
  // with everything about it, then the elements in groups that open one at
  // a time, each entry with its picture.
  import { tick, untrack } from "svelte";
  import type { Catalog } from "@iflok/engine";
  import { i18n } from "../i18n.svelte.ts";
  import { SHORTCUTS, effectKeys, itemId, paletteSections, paletteTiles, type PaletteItem, type Tool } from "./palette.ts";
  import { te, type EditorTextKey } from "./texts.ts";

  let { catalog, tool, decorType, animalType, streamType = $bindable(), bridgeWidth = $bindable(), drafting, onPick, onFinishDraft }: {
    catalog: Catalog;
    tool: Tool;
    decorType: string;
    animalType: string;
    streamType: string;
    bridgeWidth: number;
    drafting: boolean;
    onPick: (tool: Tool, variant?: string) => void;
    onFinishDraft: () => void;
  } = $props();

  const sections = paletteSections(untrack(() => catalog));
  let tiles = $state<Record<string, string>>({});
  void paletteTiles(sections, untrack(() => catalog)).then((t) => (tiles = t));

  const current = $derived(itemId(tool, tool === "decor" ? decorType : tool === "animal" ? animalType : undefined));
  let open = $state<string>("animals");

  // a tool chosen with its letter opens its group
  $effect(() => {
    const id = current;
    const s = sections.find((x) => x.items.some((i) => i.id === id));
    if (!s) return;
    untrack(() => (open = s.id));
    void tick().then(() => document.getElementById(`palette-group-${s.id}`)?.scrollIntoView({ block: "start" }));
  });

  const name = (item: PaletteItem): string => {
    if (item.tool === "decor") return catalog.decorations?.[item.variant!]?.name[i18n.lang] ?? item.variant!;
    if (item.tool === "animal") return te(`animal_${item.variant}` as EditorTextKey);
    return te(`t_${item.tool}` as EditorTextKey);
  };
  const shortcut = (item: PaletteItem): string => (item.tool === "animal" ? item.variant! : item.tool === "decor" ? "" : (SHORTCUTS[item.tool] ?? "")).toUpperCase();

  const info = $derived.by(() => {
    if (tool === "decor") {
      const t = catalog.decorations?.[decorType];
      const fx = t ? effectKeys(t.effects) : [];
      return {
        name: t?.name[i18n.lang] ?? "",
        tag: te("imageTag"),
        size: t ? `${Math.round(t.size.x)} × ${Math.round(t.size.y)}` : "",
        key: "E",
        how: te("h_decor"),
        game: [...(fx.length ? fx.map((k) => te(k)) : [te("noEffect")]), te(t?.layer === "above" ? "layerAbove" : "layerBelow"), ...(fx.length ? [te("solidNote")] : [])],
      };
    }
    const cow = tool === "animal" && catalog.sheep[animalType]?.movingObstacle;
    return {
      name: tool === "animal" ? te(`animal_${animalType}` as EditorTextKey) : te(`t_${tool}` as EditorTextKey),
      tag: SIZED.includes(tool) ? te("drawnTag") : "",
      size: "",
      key: tool === "animal" ? `N, ${animalType}` : (SHORTCUTS[tool] ?? "").toUpperCase(),
      how: te(`h_${tool}` as EditorTextKey),
      game: tool === "select" ? [] : [te(cow ? "f_cow" : (`f_${tool}` as EditorTextKey))],
    };
  });
  /** pictures from the 2010 levels, at their size */
  const PICTURE = (i: PaletteItem) => i.tool === "decor" || i.tool === "windmill";
  /** the tools drawn at the size the user chooses */
  const SIZED: Tool[] = ["pen", "wall", "fence", "rock", "tree", "water", "mud", "stream", "bridge", "gate", "hay"];
  const sel = "w-full rounded border border-grass/40 bg-white px-1 py-0.5 text-sm";
</script>

<nav class="flex w-72 shrink-0 xl:w-[22rem] flex-col border-r border-grass/30 text-sm" aria-label={te("tools")}>
  <!-- select -->
  <div class="border-b border-grass/30 p-2">
    <button class="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left font-bold {tool === 'select' ? 'bg-grass text-white' : 'border border-grass/40 hover:bg-grass/10'}"
      aria-pressed={tool === "select"} onclick={() => onPick("select")}>
      <span class="w-5 text-center text-base" aria-hidden="true">↖</span>
      <span class="flex-1">{te("t_select")}</span>
      <kbd class="rounded border border-current/30 px-1 text-[10px] font-normal opacity-70">V</kbd>
    </button>
  </div>

  <!-- the elements, by group -->
  <div class="min-h-0 flex-1 overflow-y-auto">
    <h2 class="px-3 pt-2 pb-1 text-[11px] font-bold uppercase tracking-wide text-ink/60">{te("elements")}</h2>
    {#each sections as s (s.id)}
      {@const isOpen = open === s.id}
      {@const drawn = s.items.filter((i) => !PICTURE(i))}
      {@const pictures = s.items.filter(PICTURE)}
      <div class="scroll-mt-0 border-t border-grass/15" id="palette-group-{s.id}">
        <h3>
          <button class="flex w-full items-center gap-2 px-3 py-2 text-left font-bold hover:bg-grass/10 {isOpen ? 'text-grass' : ''}"
            aria-expanded={isOpen} aria-controls="palette-{s.id}" onclick={() => (open = isOpen ? "" : s.id)}>
            <span class="flex h-7 w-7 shrink-0 overflow-hidden rounded bg-[rgb(46,109,54)]" aria-hidden="true">
              {#if tiles[s.items[0].id]}<img src={tiles[s.items[0].id]} alt="" class="h-full w-full" />{/if}
            </span>
            <span class="flex-1">{te(`s_${s.id}` as EditorTextKey)}</span>
            {#if s.items.some((i) => i.id === current)}<span class="h-2 w-2 rounded-full bg-cyan-500" aria-hidden="true"></span>{/if}
            <span class="text-xs font-normal text-ink/50 tabular-nums">{s.items.length}</span>
            <span class="text-xs transition-transform {isOpen ? 'rotate-90' : ''}" aria-hidden="true">▶</span>
          </button>
        </h3>
        {#if isOpen}
          <div id="palette-{s.id}" class="space-y-2 px-2 pb-3">
            {#each [[drawn, "drawnTag"], [pictures, "imageTag"]] as const as [items, tag] (tag)}
              {#if items.length}
                {#if drawn.length && pictures.length}<p class="px-1 text-[11px] text-ink/60">{te(tag)}</p>{/if}
                <div class="grid grid-cols-3 gap-1.5 xl:grid-cols-4">
                  {#each items as item (item.id)}
                    {@const on = item.id === current}
                    <button class="group relative flex flex-col items-center gap-0.5 rounded-md p-1 text-center {on ? 'bg-grass/15 ring-2 ring-cyan-500' : 'hover:bg-grass/10'}"
                      aria-pressed={on} aria-label={name(item)} title={shortcut(item) ? `${name(item)} (${shortcut(item)})` : name(item)} onclick={() => onPick(item.tool, item.variant)}>
                      <span class="block aspect-square w-full overflow-hidden rounded bg-[rgb(46,109,54)]">
                        {#if tiles[item.id]}<img src={tiles[item.id]} alt="" class="h-full w-full" draggable="false" />{/if}
                      </span>
                      <span class="line-clamp-2 text-[11px] leading-tight">{name(item)}</span>
                      {#if shortcut(item)}<kbd class="absolute top-1.5 right-1.5 rounded bg-black/55 px-1 text-[10px] leading-4 text-white">{shortcut(item)}</kbd>{/if}
                    </button>
                  {/each}
                </div>
              {/if}
            {/each}
          </div>
        {/if}
      </div>
    {/each}
  </div>

  <!-- what is chosen now, with everything about it: at the bottom, so that the groups above do not move -->
  <div class="max-h-[45%] space-y-1.5 overflow-y-auto border-t border-grass/30 bg-white/70 p-2.5">
    <div class="flex gap-2.5">
      {#if tool !== "select"}
        <div class="h-20 w-20 shrink-0 overflow-hidden rounded-md bg-[rgb(46,109,54)]">
          {#if tiles[current]}<img src={tiles[current]} alt="" class="h-full w-full" draggable="false" />{/if}
        </div>
      {/if}
      <div class="min-w-0 flex-1">
        <h2 class="font-black leading-tight text-grass">{info.name}</h2>
        {#if info.tag}<p class="text-xs text-ink/70">{info.tag}</p>{/if}
        {#if info.size}<p class="text-xs tabular-nums text-ink/70">{info.size}</p>{/if}
        {#if info.key}<p class="mt-0.5 text-xs text-ink/70">{te("keyLabel")} <kbd class="rounded border border-ink/25 bg-white px-1 text-[10px]">{info.key}</kbd></p>{/if}
      </div>
    </div>
    <div>
      <p class="text-[11px] font-bold uppercase tracking-wide text-ink/60">{te("howTo")}</p>
      <p class="text-xs">{info.how}</p>
    </div>
    {#if info.game.length}
      <div>
        <p class="text-[11px] font-bold uppercase tracking-wide text-ink/60">{te("inGame")}</p>
        {#each info.game as g (g)}<p class="text-xs">{g}</p>{/each}
      </div>
    {/if}
    {#if tool === "stream"}
      <label class="block text-xs">{te("strength")}
        <select class={sel} bind:value={streamType}>
          {#each ["1", "2", "3"] as s (s)}<option value={s}>{te(`strength${s}` as EditorTextKey)}</option>{/each}
        </select></label>
    {:else if tool === "bridge"}
      <label class="block text-xs">{te("bridgeWidth")}
        <input class="w-full rounded border border-grass/40 bg-white px-1.5 py-0.5 text-sm tabular-nums" type="number" min="24" max="160" bind:value={bridgeWidth} /></label>
    {/if}
    {#if drafting}
      <button class="rounded border border-grass px-2 py-0.5 font-bold text-grass" onclick={onFinishDraft}>OK (Enter)</button>
    {/if}
  </div>
</nav>
