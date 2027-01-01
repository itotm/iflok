<script lang="ts">
  // Start page: the iFlok project of 2009-2010, how the flock works, and the
  // way to the game, the editor, the modern version and the sources.
  // The story comes from the outline the authors wrote for a talk about the
  // project (in the archive), the dates from the App Store.
  import { i18n } from "./i18n.svelte.ts";
  import { pwa } from "./pwa.svelte.ts";
  import FlockDemo from "./FlockDemo.svelte";
  import ForceChart from "./ForceChart.svelte";
  import classicPack from "@iflok/engine/levels/classic.json";
  import type { LevelPack } from "@iflok/engine";

  let { go }: { go: (page: string) => void } = $props();

  const SOURCES = "https://github.com/itotm/iflok";

  // the videos are loaded only on request: no contact with YouTube before a click
  const videos = [
    { id: "b1hXuGhnxJc", title: "iFlok 2.0" },
    { id: "LiFkW43F0GQ", title: "iFlok" },
  ];
  let playing = $state<string | null>(null);

  // the force laws of the classic sheep and dog, normal difficulty
  const pack = classicPack as unknown as LevelPack;
  const sheep = pack.catalog.sheep["1"].params![1];
  const dog = pack.catalog.dogs["1"];
  const R = pack.catalog.sheep["1"].r + dog.r;
  const dogPush = (d: number) => (d > dog.effectDistance ? 0 : (sheep.dogMultiplier * dog.multiplier) / Math.max(0.5, d - R) ** dog.exponent);
  const flock = (d: number) => sheep.flockMultiplier * sheep.flockWeight
    * (sheep.nearFlockCoefficient / Math.max(0.5, d) ** sheep.nearFlockExponent + sheep.farFlockCoefficient / Math.max(0.5, d) ** sheep.farFlockExponent);

  const T = {
    it: {
      tagline: "Un cane, un gregge, un recinto. Il gioco per iPhone del 2010, rifatto per il browser.",
      play: "Gioca la versione 2010", editor: "Editor dei livelli", modern: "Gioca la versione moderna",
      storyTitle: "La storia",
      storyIntro: "iFlok è nato da quattro amici che volevano provare a fare un'app: perché no, per fare un'esperienza nuova, e magari per guadagnarci qualcosa. Su una ventina di idee hanno scelto la più immediata: un cane da pastore che porta le pecore nel recinto, un gioco per tutti, bambini compresi. Il giocatore tocca lo schermo, il cane corre verso il dito, le pecore scappano dal cane e si muovono in gruppo; bisogna portarle tutte nel recinto prima che finisca il tempo.",
      timeline: [
        ["2009", "L'idea e il piano: come funziona il gioco, quali animali, quanti livelli, tre difficoltà, una versione gratuita. L'obiettivo era pubblicare entro tre mesi; ci è voluto un anno e mezzo."],
        ["2009", "Prima un editor e un simulatore su PC, in C#, in circa tre mesi: ogni oggetto attira o respinge gli altri con una legge simile alla gravità, e le pecore hanno più di quaranta parametri di comportamento. Flessibile, ma difficile da tarare."],
        ["2009-2010", "Poi il porting su iPhone, in Objective-C con OpenGL ES e SQLite. Doveva girare anche sugli iPhone più vecchi: l'obiettivo di 50 fotogrammi al secondo è sceso a 30 con una ventina di animali, e gli strati di ogni livello da cinque a due."],
        ["15 giugno 2010", "iFlok 1.0 sull'App Store, con 20 livelli."],
        ["Novembre 2010", "iFlok 2.0: 40 livelli, medaglie a tempo, il bonus dell'osso, ponti, fango, ruscelli, mucche e la pecora nera. Accanto, iFlok Free: gratuita, con i primi 10 livelli."],
        ["2026", "iFlok torna nel browser, con il codice aperto: il gioco del 2010 com'era, un editor dei livelli e una versione nuova."],
      ],
      lookBack: "Rileggendo il progetto, gli autori segnavano come errori la difficoltà, troppo alta, e il nome; come punti di forza la grafica, l'icona e la posizione nello store.",
      artTitle: "La grafica",
      art: "Stile cartoon, semplice, perché su uno schermo piccolo troppi dettagli confondono. I personaggi sono disegnati in vettoriale e divisi in tre parti (ombra, corpo e testa), così si girano e si sovrappongono bene; dalla stessa pecora nascono il montone, l'agnello e la pecora nera, dallo stesso cane il lupo. I paesaggi sono composti da elementi vettoriali (recinti, muretti, laghetti); il 3D è rimasto solo per il mulino animato. Le schermate di fine livello hanno il timbro rosso, il sole per la vittoria e il temporale per la sconfitta.",
      authorsTitle: "Gli autori",
      authors: [["Fabrizio Ferrari", "sviluppo"], ["Giuseppe Neri", "sviluppo"], ["Gianluca Guarini", "grafica"], ["Tiziana Pinciroli", "grafica"]],
      shot: "Schermata di iFlok, 2010",
      pressTitle: "Dicevano di noi",
      review: "iFlok – La recensione completa di iPhoneItalia",
      videosTitle: "I video",
      presentation: "La presentazione del 2010: una partita nel simulatore dell'iPhone, i menu, i livelli con il fiume e i muretti.",
      ytLoad: "Il video viene caricato da YouTube solo dopo il clic.",
      ytOpen: "Apri su YouTube",
      howTitle: "Come funziona il gregge",
      how1: "Non c'è un percorso scritto: ogni pecora, a ogni passo (30 al secondo), somma delle spinte e si muove nella direzione che ne risulta. Ogni spinta segue una legge del tipo k / dⁿ, come la gravità: forte da vicino, debole da lontano, e nulla oltre una certa distanza.",
      how2: "Le spinte sono: un po' di caso e l'inerzia del passo precedente; la fuga dal cane; le altre pecore, che respingono se troppo vicine e attirano fino a 150 punti di distanza; muri, sassi e bordi; il cibo; il centro del recinto; la corrente dei ruscelli. La pecora però non può fare più di circa 4 punti per passo né girare più di 11 gradi per passo, e sotto una spinta minima sta ferma. Ogni animale ha i parametri variati del ±10%, quindi nessuna pecora è uguale a un'altra.",
      how3: "La pecora nera ha due soli numeri diversi: teme il cane la metà, e il coefficiente del gregge lontano è positivo invece che negativo, quindi le altre pecore la respingono invece di attirarla. Per questo va per conto suo.",
      chartDog: "La spinta del cane su una pecora",
      chartDogNote: "Dentro i 120 punti il cane spinge sempre più forte di quanto la pecora possa correre: la pecora scappa alla velocità massima. Oltre, il cane non c'è.",
      chartFlock: "La spinta di un'altra pecora",
      chartFlockNote: "Sopra lo zero respinge, sotto attira. Due pecore si respingono solo quando quasi si toccano; poi si attirano, sempre meno, fino a 150 punti.",
      distCentres: "distanza tra i centri (punti)",
      distGap: "spazio tra le due pecore (punti)",
      maxSpeed: "velocità massima: 4 punti per passo",
      tipDog: (d: number, v: number) => `${d.toFixed(0)} punti: ${v === 0 ? "nessuna spinta" : `spinta ${v.toFixed(v < 10 ? 1 : 0)}`}`,
      tipFlock: (d: number, v: number) => `${d.toFixed(1)} punti: ${v > 0 ? "respinge" : "attira"} ${Math.abs(v).toFixed(2)}`,
      linksTitle: "Da qui",
      links: [["classic", "Gioca la versione 2010", "I 40 livelli originali, anche installata sul telefono e senza rete."], ["modern", "Gioca la versione moderna", "In arrivo: livelli grandi, il lupo, le galline, il multigiocatore in rete locale. Il paesaggio nuovo si prova già nell'editor."], ["editor", "Editor dei livelli", "Disegnare livelli con il paesaggio nuovo e gli animali nuovi, provarli subito e condividerli con un file, un link o un QR code. Prima versione, da rifinire."]],
      sources: "Il codice sorgente", sourcesNote: "GNU GPL 3 o successiva, su GitHub.",
      creditsTitle: "Crediti (2010)", dev: "Sviluppo", graphics: "Grafica", sounds: "Suoni", from: "da", licence: "licenza",
    },
    en: {
      tagline: "A dog, a flock, a pen. The 2010 iPhone game, remade for the browser.",
      play: "Play the 2010 version", editor: "Level editor", modern: "Play the modern version",
      storyTitle: "The story",
      storyIntro: "iFlok was made by four friends who wanted to try making an app: why not, for a new experience, and maybe to earn something. Out of some twenty ideas they picked the most immediate one: a sheepdog bringing sheep into a pen, a game for everyone, children included. You touch the screen, the dog runs towards your finger, the sheep run away from the dog and move as a flock; you have to bring them all into the pen before time runs out.",
      timeline: [
        ["2009", "The idea and the plan: how the game works, which animals, how many levels, three difficulties, a free version. The goal was to publish within three months; it took a year and a half."],
        ["2009", "First an editor and a simulator on the PC, in C#, in about three months: every object attracts or repels the others with a gravity-like law, and the sheep have more than forty behaviour parameters. Flexible, but hard to tune."],
        ["2009-2010", "Then the port to the iPhone, in Objective-C with OpenGL ES and SQLite. It had to run on the oldest iPhones too: the 50 frames per second target came down to 30 with about twenty animals, and the layers of each level from five to two."],
        ["15 June 2010", "iFlok 1.0 on the App Store, with 20 levels."],
        ["November 2010", "iFlok 2.0: 40 levels, time medals, the bone bonus, bridges, mud, streams, cows and the black sheep. Alongside it, iFlok Free: free, with the first 10 levels."],
        ["2026", "iFlok comes back in the browser, as open source: the 2010 game as it was, a level editor and a new version."],
      ],
      lookBack: "Looking back, the authors listed the difficulty, too high, and the name as mistakes; the graphics, the icon and the placement in the store as strengths.",
      artTitle: "The graphics",
      art: "A simple cartoon style, because on a small screen too much detail is confusing. The characters are drawn as vectors and split into three parts (shadow, body and head), so they turn and overlap well; the same sheep gave the ram, the lamb and the black sheep, the same dog gave the wolf. The landscapes are made of vector pieces (fences, walls, ponds); 3D stayed only for the animated windmill. The end-of-level screens have the red stamp, the sun for a win and the storm for a loss.",
      authorsTitle: "The authors",
      authors: [["Fabrizio Ferrari", "development"], ["Giuseppe Neri", "development"], ["Gianluca Guarini", "graphics"], ["Tiziana Pinciroli", "graphics"]],
      shot: "Screenshot of iFlok, 2010",
      pressTitle: "Press",
      review: "iFlok – La recensione completa di iPhoneItalia (in Italian)",
      videosTitle: "Videos",
      presentation: "The 2010 presentation: a game in the iPhone simulator, the menus, the levels with the river and the walls.",
      ytLoad: "The video is loaded from YouTube only after the click.",
      ytOpen: "Open on YouTube",
      howTitle: "How the flock works",
      how1: "There is no scripted path: at every step (30 per second) each sheep adds up a set of pushes and moves in the resulting direction. Each push follows a law like k / dⁿ, as gravity does: strong up close, weak far away, and nothing beyond a certain distance.",
      how2: "The pushes are: a bit of chance and the momentum of the previous step; fleeing the dog; the other sheep, which repel when too close and attract up to 150 points away; walls, rocks and borders; food; the centre of the pen; the current of the streams. But a sheep cannot move more than about 4 points per step or turn more than 11 degrees per step, and below a minimum push it stands still. Every animal has its parameters varied by ±10%, so no two sheep are alike.",
      how3: "The black sheep differs by just two numbers: it fears the dog half as much, and its far-flock coefficient is positive instead of negative, so the other sheep push it away instead of pulling it in. That is why it goes its own way.",
      chartDog: "The dog's push on a sheep",
      chartDogNote: "Within 120 points the dog always pushes harder than the sheep can run: the sheep flees at full speed. Beyond that, the dog does not exist.",
      chartFlock: "The push of another sheep",
      chartFlockNote: "Above zero it repels, below it attracts. Two sheep repel only when they almost touch; then they attract, less and less, up to 150 points.",
      distCentres: "distance between centres (points)",
      distGap: "gap between the two sheep (points)",
      maxSpeed: "top speed: 4 points per step",
      tipDog: (d: number, v: number) => `${d.toFixed(0)} points: ${v === 0 ? "no push" : `push ${v.toFixed(v < 10 ? 1 : 0)}`}`,
      tipFlock: (d: number, v: number) => `${d.toFixed(1)} points: ${v > 0 ? "repels" : "attracts"} ${Math.abs(v).toFixed(2)}`,
      linksTitle: "From here",
      links: [["classic", "Play the 2010 version", "The 40 original levels, also installed on your phone and offline."], ["modern", "Play the modern version", "Coming soon: large levels, the wolf, the hens, multiplayer on the local network. The new scenery can already be tried in the editor."], ["editor", "Level editor", "Draw levels with the new scenery and the new animals, try them at once and share them with a file, a link or a QR code. A first version, still to be polished."]],
      sources: "The source code", sourcesNote: "GNU GPL 3 or later, on GitHub.",
      creditsTitle: "Credits (2010)", dev: "Development", graphics: "Graphics", sounds: "Sounds", from: "from", licence: "licence",
    },
  };
  const t = $derived(T[i18n.lang]);
  const ccBySa = $derived(`https://creativecommons.org/licenses/by-sa/4.0/${i18n.lang === "it" ? "deed.it" : ""}`);
</script>

<!-- The hero: a sky with the sunburst of the 2010 site header, rolling hills
     and the sheep and the dog of that header (vector drawings from the archive)
     looking at each other over the meadow. It slides under the floating bar. -->
<section class="hero relative -mt-14 overflow-hidden pt-14">
  <div class="hero-rays pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true"><div></div></div>
  <svg class="hero-cloud hero-cloud-a pointer-events-none absolute" viewBox="0 0 120 50" aria-hidden="true">
    <path d="M18 44h86a14 14 0 0 0 0-28 22 22 0 0 0-40-8A18 18 0 0 0 34 20 12 12 0 0 0 18 44Z" />
  </svg>
  <svg class="hero-cloud hero-cloud-b pointer-events-none absolute" viewBox="0 0 120 50" aria-hidden="true">
    <path d="M14 44h88a12 12 0 0 0 0-24 20 20 0 0 0-36-6 16 16 0 0 0-28 6 12 12 0 0 0-24 24Z" />
  </svg>

  <div class="relative z-10 mx-auto flex max-w-3xl flex-col items-center px-5 pt-8 text-center sm:pt-12">
    <!-- the brush lettering of the 2010 title, splash screen and site sign -->
    <h1 class="hero-title"><img src="./classic/site/lettering.svg" alt="iFlok" /></h1>
    <p class="mt-3 max-w-xl font-display text-lg leading-snug font-medium text-ink sm:text-2xl">{t.tagline}</p>
    <div class="mt-6 flex flex-wrap justify-center gap-3">
      <button class="btn-chunky btn-sun" onclick={() => go("classic")}>
        <svg viewBox="0 0 24 24" class="h-5 w-5" aria-hidden="true"><path fill="currentColor" d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" /></svg>
        {t.play}
      </button>
      <button class="btn-chunky btn-white" onclick={() => go("modern")}>{t.modern}</button>
      <button class="btn-chunky btn-white" onclick={() => go("editor")}>{t.editor}</button>
    </div>
    {#if pwa.canInstall}
      <p class="mt-4 text-sm text-ink/80"><button class="mr-1 rounded-full bg-ink px-3 py-1 font-bold text-white" onclick={() => pwa.install()}>{i18n.t("install")}</button>
        {i18n.t("installHint")}</p>
    {:else if pwa.iosHint}
      <p class="mt-4 text-sm text-ink/80">{i18n.t("installIos")}</p>
    {/if}
  </div>

  <div class="hero-meadow relative" aria-hidden="true">
    <div class="hero-sun absolute"></div>
    <svg class="absolute inset-0 h-full w-full" viewBox="0 0 1440 240" preserveAspectRatio="none">
      <path fill="#a8d982" d="M0 96C220 80 420 110 600 134s420 10 560-22 230-30 280-26v158H0Z" />
    </svg>
    <img src="./classic/site/hero-sheep.svg" alt="" class="hero-sheep absolute" />
    <img src="./classic/site/hero-dog.svg" alt="" class="hero-dog absolute" />
    <svg class="absolute inset-0 h-full w-full" viewBox="0 0 1440 240" preserveAspectRatio="none">
      <path fill="#66b24e" d="M0 128C150 116 320 124 440 150S640 192 760 190s300-34 420-56 220-16 260-14v120H0Z" />
      <path fill="var(--color-paper)" d="M0 222c300-30 640-12 900 4s400-6 540-20v34H0Z" />
    </svg>
  </div>
</section>

<div class="mx-auto max-w-3xl space-y-10 p-4 pb-12">
  <section class="space-y-4">
    <h2 class="text-2xl font-black text-grass">{t.storyTitle}</h2>
    <p>{t.storyIntro}</p>
    <ol class="relative space-y-4 border-l-4 border-grass/30 pl-5">
      {#each t.timeline as [when, what], i (i)}
        <li class="relative">
          <span class="absolute top-1.5 -left-[29px] h-3.5 w-3.5 rounded-full border-4 border-paper bg-grass"></span>
          <div class="text-sm font-black text-grass">{when}</div>
          <p>{what}</p>
        </li>
      {/each}
    </ol>
    <p class="text-sm italic">{t.lookBack}</p>
    <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {#each [1, 2, 3, 4] as i (i)}
        <img src="./classic/site/screenshot{i}.png" alt={t.shot} class="w-full rounded-lg shadow" loading="lazy" />
      {/each}
    </div>
  </section>

  <section class="space-y-3">
    <h2 class="text-2xl font-black text-grass">{t.authorsTitle}</h2>
    <ul class="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {#each t.authors as [name, role] (name)}
        <li class="rounded-lg bg-hay/50 p-3"><div class="font-bold">{name}</div><div class="text-sm">{role}</div></li>
      {/each}
    </ul>
    <h3 class="pt-2 text-lg font-black text-grass">{t.artTitle}</h3>
    <p>{t.art}</p>
  </section>

  <section class="space-y-4">
    <h2 class="text-2xl font-black text-grass">{t.howTitle}</h2>
    <div class="grid gap-6 md:grid-cols-[1fr_320px]">
      <div class="space-y-3">
        <p>{t.how1}</p>
        <p>{t.how2}</p>
        <p>{t.how3}</p>
      </div>
      <FlockDemo />
    </div>
    <div class="grid gap-6 sm:grid-cols-2">
      <div class="space-y-1">
        <ForceChart title={t.chartDog} f={dogPush} xMax={150} yMin={0.1} yMax={100000} log ticks={[0.1, 1, 10, 100, 1000, 10000, 100000]}
          xLabel={t.distCentres} color="#b3412f" refs={[{ y: sheep.modulusSaturation, label: t.maxSpeed }]} format={t.tipDog} />
        <p class="text-sm">{t.chartDogNote}</p>
      </div>
      <div class="space-y-1">
        <ForceChart title={t.chartFlock} f={flock} xMax={40} yMin={-30} yMax={30} ticks={[-30, -20, -10, 0, 10, 20, 30]}
          xLabel={t.distGap} color="#2e6e36" format={t.tipFlock} />
        <p class="text-sm">{t.chartFlockNote}</p>
      </div>
    </div>
  </section>

  <section class="space-y-3">
    <h2 class="text-2xl font-black text-grass">{t.videosTitle}</h2>
    <figure class="space-y-1">
      <!-- served by this site: nothing is loaded before the click on play; no speech, so no captions -->
      <!-- svelte-ignore a11y_media_has_caption -->
      <video class="aspect-[4/3] w-full rounded-lg bg-black" controls preload="none" playsinline
        poster="./classic/site/presentazione.jpg" src="./classic/site/presentazione.mp4"></video>
      <figcaption class="text-sm">{t.presentation}</figcaption>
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
              <span class="px-2 text-xs opacity-70">{t.ytLoad}</span>
            </button>
          {/if}
          <figcaption class="text-sm">
            <a class="text-grass underline" href="https://www.youtube.com/watch?v={v.id}" target="_blank" rel="noopener noreferrer">{t.ytOpen}</a>
          </figcaption>
        </figure>
      {/each}
    </div>
    <h3 class="pt-2 text-lg font-black text-grass">{t.pressTitle}</h3>
    <p><a class="font-bold text-grass underline" href="https://www.iphoneitalia.com/?p=121025" target="_blank" rel="noopener noreferrer">{t.review}</a> (2010)</p>
  </section>

  <section class="space-y-3">
    <h2 class="text-2xl font-black text-grass">{t.linksTitle}</h2>
    <ul class="grid gap-2 sm:grid-cols-2">
      {#each t.links as [page, title, note] (page)}
        <li>
          <a href="#{page}" class="block h-full rounded-lg border-2 border-grass/30 p-3 hover:border-grass" onclick={(e) => { e.preventDefault(); go(page); }}>
            <div class="font-bold text-grass">{title}</div><div class="text-sm">{note}</div>
          </a>
        </li>
      {/each}
      <li>
        <a href={SOURCES} target="_blank" rel="noopener noreferrer" class="block h-full rounded-lg border-2 border-grass/30 p-3 hover:border-grass">
          <div class="font-bold text-grass">{t.sources}</div><div class="text-sm">{t.sourcesNote}</div>
        </a>
      </li>
    </ul>
  </section>

  <section class="space-y-3">
    <h2 class="text-2xl font-black text-grass">{t.creditsTitle}</h2>
    <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
      <dt class="font-bold">{t.dev}</dt><dd>Fabrizio Ferrari, Giuseppe Neri</dd>
      <dt class="font-bold">{t.graphics}</dt>
      <dd>Gianluca Guarini, Tiziana Pinciroli, {t.licence}
        <a class="text-grass underline" href={ccBySa} target="_blank" rel="noopener noreferrer">Creative Commons BY-SA 4.0</a></dd>
      <dt class="font-bold">{t.sounds}</dt>
      <dd>{t.from} <a class="text-grass underline" href="https://freesound.org/people/dobroide/" target="_blank" rel="noopener noreferrer">freesound.org</a> (dobroide),
        {t.licence} <a class="text-grass underline" href="https://creativecommons.org/licenses/sampling+/1.0/" target="_blank" rel="noopener noreferrer">Creative Commons Sampling Plus 1.0</a></dd>
    </dl>
  </section>
</div>

<style>
  .hero {
    --meadow: clamp(150px, 22vw, 270px);
    background: linear-gradient(180deg, #8fd1f3 0%, #c4e8f7 55%, #eaf6ee 100%);
  }
  /* the sunburst of 2010, soft: pale rays from the sun behind the hills, in a
     very slow turn. A square around the sun, large enough for the corners of
     the sky however it is turned; the fade stays still, on the parent */
  .hero-rays {
    mask-image: linear-gradient(180deg, transparent 0%, black 45%, black 100%);
  }
  .hero-rays div {
    position: absolute;
    left: 52%;
    bottom: calc(var(--meadow) * 0.26);
    width: max(240vw, 2400px);
    aspect-ratio: 1;
    translate: -50% 50%;
    border-radius: 50%;
    background: repeating-conic-gradient(from -3deg, rgb(255 246 200 / 0.55) 0deg 6deg, transparent 6deg 15deg);
    animation: hero-rays 360s linear infinite;
  }
  @keyframes hero-rays {
    to { rotate: 1turn; }
  }
  .hero-sun {
    left: 52%;
    bottom: 26%;
    width: clamp(110px, 14vw, 190px);
    aspect-ratio: 1;
    transform: translate(-50%, 50%);
    border-radius: 50%;
    background: radial-gradient(circle at 50% 45%, #ffe680, #f7c948 70%);
    box-shadow: 0 0 0 14px rgb(255 236 150 / 0.45), 0 0 60px 30px rgb(255 236 150 / 0.5);
  }
  .hero-title img {
    width: clamp(250px, 68vw, 470px);
    aspect-ratio: 988 / 358;
    /* white as on the 2010 splash screen; a soft shadow keeps it readable
       over the pale rays */
    filter: drop-shadow(0 3px 6px rgb(29 42 31 / 0.45));
  }
  .hero-meadow {
    height: var(--meadow);
    /* room for the heads under the buttons, which on a narrow screen take two rows */
    margin-top: clamp(8px, 86px - 5.5vw, 44px);
  }
  /* both peek over the green hill: their lower edge is hidden behind it */
  .hero-sheep {
    left: max(-10px, 3vw);
    bottom: 42%;
    width: clamp(140px, 27vw, 340px);
    transform-origin: 70% 100%;
    animation: hero-peek 7s ease-in-out infinite;
  }
  .hero-dog {
    right: max(-4px, 6vw);
    bottom: 42%;
    width: clamp(105px, 19vw, 240px);
    transform-origin: 40% 100%;
    animation: hero-peek 7s ease-in-out -3.5s infinite;
  }
  @keyframes hero-peek {
    0%, 70%, 100% { transform: translateY(0) rotate(0); }
    80% { transform: translateY(-3%) rotate(-1.5deg); }
    90% { transform: translateY(0) rotate(1deg); }
  }
  .hero-cloud {
    fill: white;
    opacity: 0.9;
    animation: hero-drift 90s linear infinite;
  }
  .hero-cloud-a { top: 18%; left: 6%; width: clamp(70px, 9vw, 130px); }
  .hero-cloud-b { top: 30%; left: 72%; width: clamp(60px, 7vw, 110px); opacity: 0.75; animation-duration: 120s; animation-delay: -40s; }
  @keyframes hero-drift {
    from { transform: translateX(-30vw); }
    to { transform: translateX(30vw); }
  }
  @media (prefers-reduced-motion: reduce) {
    .hero-sheep, .hero-dog, .hero-cloud, .hero-rays div { animation: none; }
  }
</style>
