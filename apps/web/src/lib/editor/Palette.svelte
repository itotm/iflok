<script lang="ts">
  // The shelf of the editor (D95): a column of categories at the left edge
  // and, beside it, the drawings of the open one as cards with a large picture
  // and a name. A tap on the open category closes the shelf. A card is a kind:
  // one or many, straight or freehand are chosen in the options of the tool.
  // Where there is room the shelf stands beside the level; on a phone held
  // upright it opens over it and closes when a card is chosen.
  import { untrack } from "svelte";
  import { load, save } from "../storage.ts";
  import { GROUPS, ROWS, TOOLS, rowState } from "./tools.ts";
  import { thumb } from "./thumbs.ts";
  import { te } from "./texts.ts";

  let { tool, onTool, docked, spritesVersion = 0 }: { tool: string; onTool: (t: string) => void; docked: boolean; spritesVersion?: number } = $props();

  const known = (id: string): string => (GROUPS.some((g) => g.id === id) ? id : "nature");
  let group = $state(known(load<string>("editor.group", "nature")));
  let open = $state(load<boolean>("editor.shelf", true));
  // over the level the shelf starts closed, and what happens there is not remembered
  $effect(() => {
    open = docked ? load<boolean>("editor.shelf", true) : false;
  });

  const row = $derived(TOOLS[tool].row);
  // the category of a tool chosen elsewhere opens by itself
  $effect(() => {
    const r = row;
    untrack(() => {
      if (r === "select" || GROUPS.find((g) => g.id === group)!.rows.includes(r)) return;
      group = GROUPS.find((g) => g.rows.includes(r))?.id ?? group;
    });
  });

  function toggle(id: string) {
    open = !(open && group === id);
    group = id;
    save("editor.group", group);
    if (docked) save("editor.shelf", open);
  }

  /** a tap on the card in use puts it down */
  function choose(r: string) {
    onTool(r === row ? "select" : rowState[r].last);
    if (!docked) open = false;
  }
</script>

<nav class="rail" aria-label={te("categories")}>
  {#each GROUPS as g (g.id)}
    {@const on = open && group === g.id}
    <button class="cat" class:on data-group={g.id} aria-expanded={on} onclick={() => toggle(g.id)}>
      <canvas use:thumb={{ row: g.icon, s: 44, v: spritesVersion }} aria-hidden="true"></canvas>
      <span>{te(g.name)}</span>
    </button>
  {/each}
</nav>
{#if open}
  <div class="shelf" class:over={!docked} data-shelf={group}>
    {#key group}
      <div class="cards" role="group" aria-label={te(GROUPS.find((g) => g.id === group)!.name)}>
        {#each GROUPS.find((g) => g.id === group)!.rows as r (r)}
          <button class="card" class:on={row === r} data-row={r} aria-pressed={row === r} onclick={() => choose(r)}>
            <canvas use:thumb={{ row: r, s: 80, v: spritesVersion }} aria-hidden="true"></canvas>
            <span>{te(ROWS[r].name)}</span>
          </button>
        {/each}
      </div>
    {/key}
  </div>
{/if}

<style>
  .rail, .shelf {
    --card: 80px;
    flex: none;
    background: var(--color-paper);
    border-right: 1px solid var(--color-line);
    overflow-y: auto;
    user-select: none;
    -webkit-user-select: none;
  }
  .rail {
    display: flex;
    width: 92px;
    flex-direction: column;
    gap: 6px;
    padding: 8px 6px;
    scrollbar-width: none;
  }
  .cat, .card {
    border: 1px solid var(--color-line);
    border-radius: 8px;
    background: white;
    font-family: var(--font-display);
    font-weight: 600;
    line-height: 1.1;
  }
  .cat {
    display: flex;
    flex: none;
    flex-direction: column;
    align-items: center;
    gap: 3px;
    padding: 6px 2px;
    font-size: 14px;
  }
  .cat canvas {
    width: 44px;
    height: 44px;
    border-radius: 4px;
  }
  .shelf {
    padding: 10px;
    scrollbar-width: thin;
  }
  .shelf.over {
    position: absolute;
    inset: 0 auto 0 72px;
    z-index: 30;
  }
  .cards {
    display: grid;
    grid-template-columns: repeat(2, var(--card));
    gap: 10px;
  }
  .card {
    display: flex;
    flex-direction: column;
    overflow: hidden;
    font-size: 13px;
  }
  .card canvas {
    display: block;
    width: 100%;
    aspect-ratio: 1;
  }
  .card span {
    display: flex;
    width: 100%;
    min-height: 34px;
    flex: 1;
    align-items: center;
    justify-content: center;
    padding: 3px 2px;
    text-align: center;
  }
  .cat.on, .card.on {
    border-color: var(--color-grass);
    background: var(--color-grass);
    color: white;
  }
  .card.on {
    outline: 2px solid var(--color-grass);
  }
  /* phones: smaller pictures, so that the six categories fit a phone held sideways */
  @media (max-width: 700px), (max-height: 500px) {
    .rail, .shelf {
      --card: 64px;
    }
    .rail {
      width: 72px;
      gap: 3px;
      padding: 4px;
    }
    .cat {
      gap: 1px;
      padding: 3px 0;
      font-size: 13px;
    }
    .cat canvas {
      width: 30px;
      height: 30px;
    }
    .shelf {
      padding: 6px;
    }
    .cards {
      gap: 6px;
    }
    .card {
      font-size: 12px;
    }
  }
</style>
