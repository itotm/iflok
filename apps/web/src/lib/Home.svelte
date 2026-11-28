<script lang="ts">
  // Start page: the project of 2010. Draft: texts, credits and quotes are
  // still to be confirmed (see docs/PIANO.md).
  let { go }: { go: (page: string) => void } = $props();

  // the video is loaded only on request: no contact with Vimeo before a click
  let showVideo = $state(false);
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
    </div>
  </div>
</section>

<section class="mx-auto max-w-3xl space-y-4 p-4">
  <h2 class="text-xl font-black text-grass">La storia</h2>
  <p>iFlok è nato nel 2009 come progetto di tre amici: un gioco semplice e immediato, per tutti, bambini compresi.
    Il giocatore è un cane da pastore: tocca lo schermo e il cane corre verso il dito, le pecore scappano dal cane
    e si muovono in gruppo. Bisogna portarle tutte nel recinto prima che finisca il tempo.</p>
  <p>Dietro c'era un motore fatto in casa: ogni oggetto attira o respinge gli altri con una legge simile alla
    gravità, e ogni pecora ha più di quaranta parametri di comportamento. I livelli si disegnavano con un editor
    per PC, con un simulatore per provarli subito; il gioco usava SQLite e OpenGL ES.</p>
  <p>La prima versione è uscita sull'App Store a giugno 2010 con 20 livelli; la 2.0, a novembre 2010, ne aveva 40,
    con fango, ruscelli, ponti, mucche, la pecora nera e il bonus dell'osso.</p>

  <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
    {#each [1, 2, 3, 4] as i (i)}
      <img src="./classic/site/screenshot{i}.png" alt="Schermata di iFlok, 2010" class="w-full rounded-lg shadow" loading="lazy" />
    {/each}
  </div>

  <h2 class="text-xl font-black text-grass">Dicevano di noi</h2>
  <blockquote class="border-l-4 border-grass pl-3">
    <p><a class="font-bold text-grass underline" href="https://www.iphoneitalia.com/?p=121025" target="_blank" rel="noopener noreferrer">
      iFlok – La recensione completa di iPhoneItalia</a> (2010): un gioco rapido e semplice, in cui si guida il cane
      da pastore toccando lo schermo; i primi livelli sono facili, poi il campo si allarga e radunare il gregge si complica.</p>
  </blockquote>

  <h2 class="text-xl font-black text-grass">Il video</h2>
  {#if showVideo}
    <div class="aspect-video w-full overflow-hidden rounded-lg bg-black">
      <iframe class="h-full w-full" src="https://player.vimeo.com/video/17757564?dnt=1" title="iFlok, video di presentazione"
        allow="fullscreen; picture-in-picture" allowfullscreen></iframe>
    </div>
  {:else}
    <button class="flex aspect-video w-full flex-col items-center justify-center gap-2 rounded-lg bg-ink text-white" onclick={() => (showVideo = true)}>
      <span class="text-5xl">▶</span>
      <span>Guarda il video su Vimeo</span>
      <span class="text-xs opacity-70">Il video viene caricato da vimeo.com solo dopo il clic.</span>
    </button>
  {/if}
</section>
