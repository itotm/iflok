<script lang="ts">
  import Home from "./lib/Home.svelte";
  import Classic from "./lib/Classic.svelte";
  import Placeholder from "./lib/Placeholder.svelte";

  // routes: #home (start page), #classic, #editor, #modern
  type Page = "home" | "classic" | "editor" | "modern";
  const parse = (h: string): Page => {
    const p = h.replace(/^#/, "");
    return p === "classic" || p === "editor" || p === "modern" ? p : "home";
  };
  let page = $state<Page>(parse(location.hash));

  function go(p: string) {
    history.pushState(null, "", "#" + p);
    page = parse("#" + p);
    window.scrollTo(0, 0);
  }

  const nav: { id: Page; label: string }[] = [
    { id: "home", label: "iFlok" },
    { id: "classic", label: "Gioca 2010" },
    { id: "editor", label: "Editor" },
    { id: "modern", label: "Moderno" },
  ];
</script>

<svelte:window onpopstate={() => (page = parse(location.hash))} onhashchange={() => (page = parse(location.hash))} />

<header class="sticky top-0 z-40 flex h-12 items-stretch gap-1 border-b border-grass/30 bg-paper px-2">
  {#each nav as n (n.id)}
    <a href="#{n.id}" class="flex items-center px-3 font-bold {page === n.id ? 'text-grass underline decoration-4 underline-offset-8' : 'text-ink'}"
      onclick={(e) => { e.preventDefault(); go(n.id); }}>{n.label}</a>
  {/each}
</header>

<main>
  {#if page === "home"}
    <Home {go} />
  {:else if page === "classic"}
    <Classic />
  {:else if page === "editor"}
    <Placeholder title="Editor dei livelli">
      Un editor nel browser per disegnare livelli: recinti, ostacoli, fango, ruscelli, ponti, animali e decorazioni,
      con prova immediata, esportazione in file e link da condividere.
    </Placeholder>
  {:else}
    <Placeholder title="iFlok moderno">
      Una versione nuova con la grafica mai usata (il lupo, le galline, il toro, gli animali sott'acqua), livelli più
      grandi e la possibilità di giocare i livelli creati con l'editor.
    </Placeholder>
  {/if}
</main>
