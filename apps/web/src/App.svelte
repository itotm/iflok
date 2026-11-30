<script lang="ts">
  import Home from "./lib/Home.svelte";
  import ClassicApp from "./lib/classic/ClassicApp.svelte";
  import Placeholder from "./lib/Placeholder.svelte";
  import EditorApp from "./lib/editor/EditorApp.svelte";
  import { i18n, type Lang, type TextKey } from "./lib/i18n.svelte.ts";
  import { pwa } from "./lib/pwa.svelte.ts";

  // routes: #home (start page), #classic, #editor (#editor/<level id>), #l/<level> (a level
  // received with a link or a QR code, handled by the editor page), #modern
  type Page = "home" | "classic" | "editor" | "modern";
  const parse = (h: string): Page => {
    const p = h.replace(/^#/, "");
    if (p === "editor" || p.startsWith("editor/") || p.startsWith("l/")) return "editor";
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

  const nav: { id: Page; label: TextKey }[] = [
    { id: "home", label: "navHome" },
    { id: "classic", label: "navClassic" },
    { id: "editor", label: "navEditor" },
    { id: "modern", label: "navModern" },
  ];
  const t = i18n.t;
</script>

<svelte:window onpopstate={follow} onhashchange={follow} />

{#if page === "classic"}
  <ClassicApp onLeave={() => go("home")} />
{:else}
  <header class="sticky top-0 z-40 flex h-12 items-stretch gap-0.5 border-b border-grass/30 bg-paper px-2">
    {#each nav as n (n.id)}
      <a href="#{n.id}" class="flex items-center px-2 text-sm font-bold whitespace-nowrap sm:px-3 sm:text-base {page === n.id ? 'text-grass underline decoration-4 underline-offset-8' : 'text-ink'}"
        onclick={(e) => { e.preventDefault(); go(n.id); }}>{t(n.label)}</a>
    {/each}
    <div class="ml-auto flex items-center">
      {#each ["it", "en"] as l (l)}
        <button class="px-2 py-1 text-xs font-bold tracking-widest {i18n.lang === l ? 'text-grass underline underline-offset-4' : 'text-ink/60'}"
          onclick={() => i18n.set(l as Lang)} aria-pressed={i18n.lang === l}>{l.toUpperCase()}</button>
      {/each}
    </div>
  </header>

  <main>
    {#if page === "home"}
      <Home {go} />
    {:else if page === "editor"}
      <EditorApp {route} {go} />
    {:else}
      <Placeholder title={t("modernTitle")}>{t("modernText")}</Placeholder>
    {/if}
  </main>

  {#if pwa.updateReady}
    <div class="fixed inset-x-2 bottom-2 z-50 mx-auto flex max-w-md items-center gap-3 rounded-lg bg-ink p-3 text-white shadow-lg" role="status">
      <span class="flex-1 text-sm">{t("updateReady")}</span>
      <button class="rounded-lg bg-hay px-3 py-1 font-bold text-ink" onclick={() => pwa.update()}>{t("updateNow")}</button>
    </div>
  {/if}
{/if}
