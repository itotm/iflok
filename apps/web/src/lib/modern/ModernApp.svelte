<script lang="ts">
  // The modern campaign: the list of its levels, with the medals of each
  // difficulty, and the game (the Player of the editor, with the records).
  import type { Difficulty } from "@iflok/engine";
  import { catalog } from "../catalog.ts";
  import { formatTime } from "../progress.ts";
  import { i18n, type TextKey } from "../i18n.svelte.ts";
  import Player from "../editor/Player.svelte";
  import Preview from "../editor/Preview.svelte";
  import { campaign } from "./campaign.ts";
  import { OPEN_LEVELS, isOpen, lastDifficulty, recordModernWin, recordOf } from "./progress.ts";

  const t = i18n.t;
  const DIFFICULTIES: Difficulty[] = [1, 2, 3];
  const MEDALS: Record<string, string> = { gold: "#f2b91d", silver: "#b9c2c9", bronze: "#c07a3e" };

  // ?all in the address unlocks every level, as for the 2010 game (for testing)
  const unlockAll = new URLSearchParams(location.search).has("all");
  const open = (d: Difficulty, n: number): boolean => unlockAll || isOpen(d, n);

  let playing = $state<number | null>(null);
  /** the records are not reactive: this counts the games */
  let games = $state(0);

  const list = $derived.by(() => {
    void games;
    return campaign.map((e, i) => ({
      ...e,
      number: i + 1,
      open: DIFFICULTIES.some((d) => open(d, i + 1)),
      records: DIFFICULTIES.map((d) => recordOf(d, e.id)),
    }));
  });
  const current = $derived(playing === null ? null : campaign[playing]);

  const medalText = (r: { time: number; medal: string | null } | null): string =>
    (r ? `${t(r.medal ? (`medal_${r.medal}` as TextKey) : "wonNoMedal")} ${formatTime(r.time).trim()}` : t("noMedal"));
</script>

<section class="mx-auto max-w-5xl p-4 pb-10">
  <h1 class="text-2xl font-black text-grass">{t("modernTitle")}</h1>
  <p class="mt-1 max-w-2xl text-sm">{t("modernText", OPEN_LEVELS)}</p>
  <ol class="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5" data-levels>
    {#each list as l (l.id)}
      {const name = $derived(l[i18n.lang][0])}
      <li>
        <button class="flex h-full w-full flex-col overflow-hidden rounded-lg border border-line bg-white text-left shadow-sm transition-shadow enabled:hover:shadow-md disabled:cursor-not-allowed"
          disabled={!l.open} onclick={() => (playing = l.number - 1)} data-level={l.number}
          aria-label={l.open ? t("levelOf", l.number, name) : t("modernLocked", l.number, l.number - 1)}>
          <span class="relative flex w-full justify-center overflow-hidden bg-[#1b211b]">
            <span class={l.open ? "" : "opacity-35 grayscale"}><Preview level={l.level} {catalog} width={190} height={128} /></span>
            {#if !l.open}
              <svg viewBox="0 0 24 24" class="absolute top-1/2 left-1/2 h-9 w-9 -translate-x-1/2 -translate-y-1/2 text-white" fill="currentColor" aria-hidden="true">
                <path d="M7 10V7.5a5 5 0 0 1 10 0V10h1a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 18 21H6a1.5 1.5 0 0 1-1.5-1.5v-8A1.5 1.5 0 0 1 6 10Zm2.2 0h5.600V7.5a2.8 2.8 0 0 0-5.600 0Z" />
              </svg>
            {/if}
          </span>
          <span class="flex w-full flex-1 items-start gap-2 p-2">
            <span class="font-display text-lg leading-none font-black text-grass tabular-nums">{l.number}</span>
            <span class="min-w-0 flex-1 text-sm leading-tight font-bold">{name}</span>
            <span class="flex shrink-0 gap-0.5 pt-0.5" role="img" aria-label="{t('medals')}: {l.records.map(medalText).join(', ')}" title="{t('medals')}: {l.records.map(medalText).join(', ')}">
              {#each l.records as r, i (i)}
                <span class="h-3 w-3 rounded-full border {r ? 'border-ink/50' : 'border-ink/25'}" style="background: {r ? (r.medal ? MEDALS[r.medal] : 'var(--color-grass)') : 'transparent'}"></span>
              {/each}
            </span>
          </span>
        </button>
      </li>
    {/each}
  </ol>
</section>

{#if current && playing !== null}
  {const n = $derived(playing + 1)}
  {#key current.id}
    <Player level={{ ...current.level, name: current[i18n.lang][0] }} {catalog} onClose={() => (playing = null)}
      campaign={{
        number: n,
        hint: current[i18n.lang][1],
        difficulty: lastDifficulty(),
        open: (d) => open(d, n),
        best: (d) => recordOf(d, current.id)?.time ?? null,
        won: (d, seconds, medal) => {
          const record = recordModernWin(d, current.id, n, seconds, medal);
          games++;
          return record;
        },
        next: n < campaign.length ? () => (playing = n) : undefined,
      }} />
  {/key}
{/if}
