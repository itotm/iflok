<script lang="ts">
  let { title, children }: { title: string; children: import("svelte").Snippet } = $props();
</script>

<section class="mx-auto max-w-3xl p-4">
  <h1 class="text-2xl font-black text-grass">{title}</h1>
  <div class="mt-2 rounded-lg border-2 border-dashed border-grass/40 p-4">
    <p class="font-bold">In arrivo.</p>
    <div class="mt-2 text-sm">{@render children()}</div>
  </div>
</section>
