<script lang="ts">
  import Home from "./lib/Home.svelte";
  import ClassicApp from "./lib/classic/ClassicApp.svelte";
  import { i18n, type Lang, type TextKey } from "./lib/i18n.svelte.ts";
  import { pwa } from "./lib/pwa.svelte.ts";

  // the editor and the modern levels are files of their own, loaded the first time they are opened (D91); offline they come from the cache as the rest
  let editorApp: Promise<typeof import("./lib/editor/EditorApp.svelte")> | null = null;
  const loadEditor = () => (editorApp ??= import("./lib/editor/EditorApp.svelte").catch((e) => {
    editorApp = null;
    throw e;
  }));
  let modernApp: Promise<typeof import("./lib/modern/ModernApp.svelte")> | null = null;
  const loadModern = () => (modernApp ??= import("./lib/modern/ModernApp.svelte").catch((e) => {
    modernApp = null;
    throw e;
  }));

  // routes: #home (start page), #classic, #editor (#editor/<level id>), #m/<level> (a level
  // received with a link or a QR code, handled by the editor page; #l/<level> is the
  // link of the first editor, still opened), #modern
  type Page = "home" | "classic" | "editor" | "modern";
  const parse = (h: string): Page => {
    const p = h.replace(/^#/, "");
    if (p === "editor" || p.startsWith("editor/") || p.startsWith("m/") || p.startsWith("l/")) return "editor";
    return p === "classic" || p === "modern" ? p : "home";
  };
  let route = $state(location.hash.replace(/^#/, ""));
  const page = $derived(parse(route));

  function go(p: string, replace = false) {
    if (replace) history.replaceState(null, "", "#" + p);
    else history.pushState(null, "", "#" + p);
    const before = page;
    route = p;
    if (!replace && parse(p) !== before) window.scrollTo(0, 0);
  }
  const follow = () => (route = location.hash.replace(/^#/, ""));

  // the start page is reached from the logo
  const nav: { id: Page; label: TextKey }[] = [
    { id: "classic", label: "navClassic" },
    { id: "modern", label: "navModern" },
    { id: "editor", label: "navEditor" },
  ];
  const t = i18n.t;
  let scrollY = $state(0);
</script>

{#snippet failed()}
  <div class="space-y-3 p-8 text-center" role="alert">
    <p>{t("loadFailed")}</p>
    <button class="rounded-lg bg-grass px-4 py-2 font-bold text-white" onclick={() => location.reload()}>{t("reload")}</button>
  </div>
{/snippet}

<svelte:window onpopstate={follow} onhashchange={follow} bind:scrollY />

{#if page === "classic"}
  <ClassicApp onLeave={() => go("home")} />
{:else}
  <!-- On the start page the bar floats over the sky of the hero and takes its
       frosted background only once the page scrolls; elsewhere it has it always. -->
  <header class="sticky top-0 z-40 transition-[background-color,box-shadow,backdrop-filter] duration-300
    {page !== 'home' || scrollY > 8 ? 'bg-paper/85 shadow-[0_1px_0_rgb(29_42_31/0.08),0_6px_20px_-12px_rgb(29_42_31/0.35)] backdrop-blur-md' : 'bg-transparent'}">
    <div class="mx-auto flex h-14 max-w-6xl items-center gap-1 px-2 sm:gap-2 sm:px-4">
      <a href="#home" class="mr-1 flex shrink-0 items-center gap-2 rounded-full py-1 pr-2 pl-1 sm:mr-3" aria-label="iFlok"
        onclick={(e) => { e.preventDefault(); go("home"); }}>
        <img src="./classic/site/icon-128.png" alt="" class="h-9 w-9 rounded-[0.7rem] shadow-[0_2px_0_rgb(29_42_31/0.25)]" />
        <span class="lettering hidden h-6 w-[4.15rem] bg-[#e3001b] min-[440px]:block"></span>
      </a>
      <nav class="flex min-w-0 items-center gap-0.5 sm:gap-1">
        {#each nav as n (n.id)}
          <a href="#{n.id}" aria-current={page === n.id ? "page" : undefined}
            class="rounded-full px-1.5 py-1.5 font-display text-sm font-semibold whitespace-nowrap transition-colors min-[400px]:px-2.5 min-[400px]:text-[0.95rem] sm:px-3.5 sm:text-base
              {page === n.id ? 'bg-grass text-white shadow-[0_2px_0_var(--color-grass-dark)]' : 'text-ink hover:bg-ink/8'}"
            onclick={(e) => { e.preventDefault(); go(n.id); }}>{t(n.label)}</a>
        {/each}
      </nav>
      <div class="ml-auto flex shrink-0 rounded-full bg-ink/8 p-0.5" role="group" aria-label="Language">
        {#each ["it", "en"] as l (l)}
          <button class="rounded-full px-2 py-1 text-xs font-bold tracking-wider transition-colors sm:px-2.5 {i18n.lang === l ? 'bg-white text-grass shadow-sm' : 'text-ink/60 hover:text-ink'}"
            onclick={() => i18n.set(l as Lang)} aria-pressed={i18n.lang === l}>{l.toUpperCase()}</button>
        {/each}
      </div>
    </div>
  </header>

  <main>
    {#if page === "home"}
      <Home {go} />
    {:else if page === "editor"}
      {#await loadEditor()}
        <p class="p-8 text-center" role="status">{t("loading")}</p>
      {:then { default: EditorApp }}
        <EditorApp {route} {go} />
      {:catch}
        {@render failed()}
      {/await}
    {:else}
      {#await loadModern()}
        <p class="p-8 text-center" role="status">{t("loading")}</p>
      {:then { default: ModernApp }}
        <ModernApp />
      {:catch}
        {@render failed()}
      {/await}
    {/if}
  </main>

  <!-- not over the tools of a level being edited: it waits for the list -->
  {#if pwa.updateReady && !route.startsWith("editor/")}
    <div class="fixed inset-x-2 bottom-2 z-50 mx-auto flex max-w-md items-center gap-3 rounded-lg bg-ink p-3 text-white shadow-lg" role="status">
      <span class="flex-1 text-sm">{t("updateReady")}</span>
      <button class="rounded-lg bg-hay px-3 py-1 font-bold text-ink" onclick={() => pwa.update()}>{t("updateNow")}</button>
    </div>
  {/if}
{/if}
