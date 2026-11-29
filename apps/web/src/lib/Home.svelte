<script lang="ts">
  // Start page: the project of 2010. Draft: texts, credits and quotes are
  // still to be confirmed (see docs/PIANO.md).
  import { i18n } from "./i18n.svelte.ts";
  import { pwa } from "./pwa.svelte.ts";
  let { go }: { go: (page: string) => void } = $props();

  // the videos are loaded only on request: no contact with YouTube before a click
  const videos = [
    { id: "b1hXuGhnxJc", title: "iFlok 2.0" },
    { id: "LiFkW43F0GQ", title: "iFlok" },
  ];
  let playing = $state<string | null>(null);
</script>

<section class="bg-grass text-white">
  <div class="mx-auto flex max-w-3xl flex-col items-center gap-4 p-6 text-center sm:flex-row sm:text-left">
    <img src="./classic/site/logo.png" alt="" class="h-32 w-32 rounded-3xl shadow-lg" />
    <div>
      <h1 class="text-4xl font-black">iFlok</h1>
      <p class="mt-1 text-lg">Un cane, un gregge, un recinto. Il gioco per iPhone del 2010, rifatto per il browser.</p>
      <div class="mt-3 flex flex-wrap justify-center gap-2 sm:justify-start">
        <button class="rounded-lg bg-hay px-4 py-2 font-bold text-ink" onclick={() => go("classic")}>Gioca la versione 2010</button>
        <button class="rounded-lg border-2 border-hay px-4 py-2 font-bold" onclick={() => go("editor")}>Editor dei livelli</button>
        <button class="rounded-lg border-2 border-hay px-4 py-2 font-bold" onclick={() => go("modern")}>iFlok moderno</button>
      </div>
      {#if pwa.canInstall}
        <p class="mt-3 text-sm"><button class="rounded-lg bg-white px-3 py-1 font-bold text-grass" onclick={() => pwa.install()}>{i18n.t("install")}</button>
          {i18n.t("installHint")}</p>
      {:else if pwa.iosHint}
        <p class="mt-3 text-sm">{i18n.t("installIos")}</p>
      {/if}
    </div>
  </div>
</section>

<section class="mx-auto max-w-3xl space-y-4 p-4">
  <h2 class="text-xl font-black text-grass">La storia</h2>
  <p>iFlok è nato nel 2009 come progetto di quattro amici: un gioco semplice e immediato, per tutti, bambini compresi.
    Il giocatore è un cane da pastore: tocca lo schermo e il cane corre verso il dito, le pecore scappano dal cane
    e si muovono in gruppo. Bisogna portarle tutte nel recinto prima che finisca il tempo.</p>
  <p>Dietro c'era un motore fatto in casa: ogni oggetto attira o respinge gli altri con una legge simile alla
    gravità, e ogni pecora ha più di quaranta parametri di comportamento. I livelli si disegnavano con un editor
    per PC, con un simulatore per provarli subito; il gioco usava SQLite e OpenGL ES.</p>
  <p>La prima versione è uscita sull'App Store il 15 giugno 2010 con 20 livelli; la 2.0, a novembre 2010, ne aveva 40,
    con fango, ruscelli, ponti, mucche, la pecora nera e il bonus dell'osso. Accanto c'era iFlok Free, gratuita, con i
    primi 10 livelli.</p>

  <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
    {#each [1, 2, 3, 4] as i (i)}
      <img src="./classic/site/screenshot{i}.png" alt="Schermata di iFlok, 2010" class="w-full rounded-lg shadow" loading="lazy" />
    {/each}
  </div>

  <h2 class="text-xl font-black text-grass">Dicevano di noi</h2>
  <blockquote class="border-l-4 border-grass pl-3">
    <p><a class="font-bold text-grass underline" href="https://www.iphoneitalia.com/?p=121025" target="_blank" rel="noopener noreferrer">
      iFlok – La recensione completa di iPhoneItalia</a> (2010)</p>
  </blockquote>

  <h2 class="text-xl font-black text-grass">I video</h2>
  <figure class="space-y-1">
    <!-- served by this site: nothing is loaded before the click on play; no speech, so no captions -->
    <!-- svelte-ignore a11y_media_has_caption -->
    <video class="aspect-[4/3] w-full rounded-lg bg-black" controls preload="none" playsinline
      poster="./classic/site/presentazione.jpg" src="./classic/site/presentazione.mp4"></video>
    <figcaption class="text-sm">La presentazione del 2010: una partita nel simulatore dell'iPhone.</figcaption>
  </figure>
  <div class="grid gap-4 sm:grid-cols-2">
    {#each videos as v (v.id)}
      <figure class="space-y-1">
        {#if playing === v.id}
          <div class="aspect-video w-full overflow-hidden rounded-lg bg-black">
            <iframe class="h-full w-full" src="https://www.youtube-nocookie.com/embed/{v.id}?autoplay=1" title={v.title}
              allow="autoplay; fullscreen; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>
          </div>
        {:else}
          <button class="flex aspect-video w-full flex-col items-center justify-center gap-2 rounded-lg bg-ink text-white" onclick={() => (playing = v.id)}>
            <span class="text-5xl">▶</span>
            <span>{v.title}</span>
            <span class="px-2 text-xs opacity-70">Il video viene caricato da YouTube solo dopo il clic.</span>
          </button>
        {/if}
        <figcaption class="text-sm">
          <a class="text-grass underline" href="https://www.youtube.com/watch?v={v.id}" target="_blank" rel="noopener noreferrer">Apri su YouTube</a>
        </figcaption>
      </figure>
    {/each}
  </div>

  <h2 class="text-xl font-black text-grass">Crediti (2010)</h2>
  <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
    <dt class="font-bold">Sviluppo</dt><dd>Fabrizio Ferrari, Giuseppe Neri</dd>
    <dt class="font-bold">Grafica</dt>
    <dd>Gianluca Guarini, Tiziana Pinciroli, licenza
      <a class="text-grass underline" href="https://creativecommons.org/licenses/by-sa/4.0/deed.it" target="_blank" rel="noopener noreferrer">Creative Commons BY-SA 4.0</a></dd>
    <dt class="font-bold">Suoni</dt>
    <dd>da <a class="text-grass underline" href="https://freesound.org/people/dobroide/" target="_blank" rel="noopener noreferrer">freesound.org</a>,
      licenza <a class="text-grass underline" href="https://creativecommons.org/licenses/sampling+/1.0/" target="_blank" rel="noopener noreferrer">Creative Commons Sampling Plus 1.0</a></dd>
  </dl>
</section>
