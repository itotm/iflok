<script lang="ts">
  // The 2010 game: choice of level and difficulty, then the level.
  import type { Difficulty, LevelPack } from "@iflok/engine";
  import { medalFor } from "@iflok/engine";
  import ClassicGame from "./ClassicGame.svelte";
  import { audio } from "./audio.ts";
  import { bestTime, formatTime, progress } from "./progress.ts";
  import classicPack from "@iflok/engine/levels/classic.json";

  const pack = classicPack as unknown as LevelPack;
  // ?all in the address unlocks every level (for testing)
  const unlockAll = new URLSearchParams(location.search).has("all");

  let difficulty = $state<Difficulty>(progress.last.difficulty);
  let playing = $state<number | null>(null);
  let version = $state(0); // refreshes records after a game

  const names: Record<Difficulty, string> = { 1: "Facile", 2: "Normale", 3: "Difficile" };

  function play(index: number) {
    audio.unlock();
    playing = index;
  }

  function info(index: number) {
    void version;
    const n = index + 1;
    const best = bestTime(difficulty, n);
    const locked = !unlockAll && n > progress.next[difficulty];
    const medal = best === null ? null : medalFor(best / pack.levels[index].timeForGold[difficulty - 1], difficulty);
    return { n, best, locked, medal };
  }
</script>

{#if playing !== null}
  <ClassicGame {pack} levelIndex={playing} {difficulty}
    onExit={() => { playing = null; version++; }}
    onLevel={(i) => { playing = i; version++; }} />
{/if}

<section class="mx-auto max-w-3xl p-4">
  <h1 class="text-2xl font-black text-grass">iFlok 2010</h1>
  <p class="mt-1 text-sm">I 40 livelli della versione 2.0 per iPhone, con la grafica, i suoni e il comportamento delle pecore dell'epoca.
    Tieni il dito (o il mouse) sullo schermo: il cane corre verso il dito e le pecore scappano dal cane. Da tastiera: frecce o WASD, P per la pausa.</p>

  <div class="mt-4 flex flex-wrap items-center gap-2">
    {#each [1, 2, 3] as d (d)}
      <button class="rounded-full border-2 px-3 py-1 font-bold {difficulty === d ? 'border-grass bg-grass text-white' : 'border-grass text-grass'}"
        onclick={() => (difficulty = d as Difficulty)}>{names[d as Difficulty]}</button>
    {/each}
    <button class="ml-auto rounded-lg bg-barn px-4 py-2 font-bold text-white" onclick={() => play(Math.min(progress.last.level, pack.levels.length) - 1)}>
      Gioca (livello {progress.last.level})
    </button>
  </div>

  <ol class="mt-4 grid grid-cols-4 gap-2 sm:grid-cols-5 md:grid-cols-8">
    {#each pack.levels as _, i (i)}
      {@const l = info(i)}
      <li>
        <button class="flex aspect-square w-full flex-col items-center justify-center rounded-lg border-2 text-center
          {l.locked ? 'border-ink/20 text-ink/30' : 'border-grass bg-hay/50 hover:bg-hay'}" disabled={l.locked} onclick={() => play(i)}>
          <span class="text-lg font-black">{l.locked ? "🔒" : l.n}</span>
          {#if l.best !== null}
            <span class="text-[0.7rem]">{formatTime(l.best)}</span>
            {#if l.medal}<img class="h-4" src="./classic/img/medal_{l.medal}.png" alt={l.medal} />{/if}
          {/if}
        </button>
      </li>
    {/each}
  </ol>
</section>
