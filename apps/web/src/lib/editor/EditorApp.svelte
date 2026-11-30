<script lang="ts">
  // The editor page: the list of the user's levels (play, share, open files
  // and links), and the editor itself on PCs and tablets. Routes:
  // #editor (the list), #editor/<id> (editing a level), #l/<data> (a level
  // received with a link or a QR code: it is added to the list).
  import { onMount } from "svelte";
  import {
    LevelError, copyLevel, decodeLevelLink, newLevel, randomId, readPackFile,
    type Level,
  } from "@iflok/engine";
  import { catalog, classic } from "../catalog.ts";
  import Editor from "./Editor.svelte";
  import Player from "./Player.svelte";
  import Preview from "./Preview.svelte";
  import ShareDialog from "./ShareDialog.svelte";
  import ScanDialog from "./ScanDialog.svelte";
  import { deleteLevel, listLevels, persistent, putLevel, type SavedLevel } from "./store.ts";
  import { errorText, te } from "./texts.ts";
  import { i18n } from "../i18n.svelte.ts";

  let { route, go }: { route: string; go: (p: string, replace?: boolean) => void } = $props();


  let levels = $state<SavedLevel[]>([]);
  let loaded = $state(false);
  let playing = $state<Level | null>(null);
  let sharing = $state<{ levels: Level[]; title: string } | null>(null);
  let message = $state<{ text: string; error: boolean } | null>(null);
  let highlight = $state<string | null>(null);
  let dragging = $state(false);
  let scanning = $state(false);
  const hasCamera = typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
  let canEdit = $state(true);
  let fileInput = $state<HTMLInputElement>();

  const editId = $derived(route.startsWith("editor/") ? route.slice(7) : null);
  const editing = $derived(editId && canEdit ? (levels.find((l) => l.id === editId) ?? null) : null);

  async function refresh() {
    levels = await listLevels();
    loaded = true;
  }

  function save(level: Level, source?: string): SavedLevel {
    const now = Date.now();
    const s: SavedLevel = { id: level.id, level, created: now, updated: now, source };
    void putLevel(s);
    levels = [s, ...levels.filter((l) => l.id !== s.id)];
    return s;
  }

  function create() {
    const s = save(newLevel(te("newLevelName")));
    go(`editor/${s.id}`);
  }

  function copyClassic(n: number) {
    const s = save(copyLevel(classic.levels[n - 1], te("copyName", n)));
    go(`editor/${s.id}`);
  }

  function duplicate(s: SavedLevel) {
    const copy = copyLevel(s.level, `${s.level.name} (2)`);
    save(copy);
    highlight = copy.id;
  }

  async function remove(s: SavedLevel) {
    if (!confirm(te("confirmDelete", s.level.name || te("untitled")))) return;
    await deleteLevel(s.id);
    levels = levels.filter((l) => l.id !== s.id);
  }

  function fail(e: unknown) {
    message = { text: e instanceof LevelError ? errorText(e.code) : errorText("notPack"), error: true };
  }

  async function openFiles(files: FileList | File[]) {
    let count = 0;
    for (const f of files) {
      try {
        const pack = await readPackFile(new Uint8Array(await f.arrayBuffer()), catalog);
        for (const level of pack.levels) {
          if (levels.some((l) => l.id === level.id)) level.id = randomId();
          save(level);
          highlight = level.id;
          count++;
        }
      } catch (e) {
        fail(e);
        return;
      }
    }
    message = { text: te("imported", count), error: false };
  }

  /** a level from a link: added once, opened again the next times */
  async function receive(code: string) {
    try {
      const known = (await listLevels()).find((l) => l.source === code);
      const s = known ?? save(await decodeLevelLink(code, catalog), code);
      highlight = s.id;
      message = { text: te("received", s.level.name || te("untitled")), error: false };
    } catch (e) {
      fail(e);
    }
    go("editor", true);
  }

  /** levels read by the camera: one sending is added once */
  async function received(list: Level[], source: string) {
    const known = await listLevels();
    const saved = list.map((level, i) => {
      const key = list.length > 1 ? `${source}:${i}` : source;
      return known.find((l) => l.source === key) ?? save(level, key);
    });
    highlight = saved[0]?.id ?? null;
    message = { text: list.length === 1 ? te("received", list[0].name || te("untitled")) : te("receivedMany", list.length), error: false };
  }

  function exportAll() {
    sharing = { levels: levels.map((l) => l.level), title: `iflok-${new Date().toISOString().slice(0, 10)}` };
  }

  onMount(() => {
    const mq = matchMedia("(min-width: 768px) and (min-height: 500px)");
    canEdit = mq.matches;
    const change = () => (canEdit = mq.matches);
    mq.addEventListener("change", change);
    void refresh();
    return () => mq.removeEventListener("change", change);
  });

  // a level received with a link, also while the page is open
  $effect(() => {
    if (loaded && route.startsWith("l/")) void receive(route.slice(2));
  });

  const date = (t: number) => new Date(t).toLocaleDateString(i18n.lang === "it" ? "it-IT" : "en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const sheepCount = (l: Level) => l.sheep.filter((s) => !catalog.sheep[s.type]?.movingObstacle).length;
</script>

{#if editing}
  {#key editing.id}
    <Editor saved={editing} {catalog} {classic} onBack={() => go("editor")}
      onSaved={(s) => (levels = levels.map((l) => (l.id === s.id ? s : l)))} />
  {/key}
{:else}
  <section class="mx-auto max-w-4xl space-y-4 p-4"
    ondragover={(e) => { e.preventDefault(); dragging = true; }} ondragleave={() => (dragging = false)}
    ondrop={(e) => { e.preventDefault(); dragging = false; if (e.dataTransfer?.files.length) void openFiles(e.dataTransfer.files); }}
    aria-label={te("myLevels")}>
    <h1 class="text-2xl font-black text-grass">{te("myLevels")}</h1>
    <p>{te("intro")}</p>
    {#if !canEdit}
      <p class="rounded-lg bg-hay/60 p-3 text-sm">{te("phoneNote")}</p>
    {/if}
    {#if loaded && !persistent}
      <p class="rounded-lg bg-barn/15 p-3 text-sm">{te("noStorage")}</p>
    {/if}

    <div class="flex flex-wrap items-center gap-2">
      {#if canEdit}
        <button class="rounded-lg bg-grass px-3 py-2 font-bold text-white" onclick={create}>+ {te("newLevel")}</button>
        <select class="rounded-lg border-2 border-grass bg-white px-2 py-2 font-bold text-grass" aria-label={te("copyClassic")}
          onchange={(e) => { const n = Number(e.currentTarget.value); e.currentTarget.value = ""; if (n) copyClassic(n); }}>
          <option value="">{te("copyClassic")}…</option>
          {#each classic.levels as l (l.number)}<option value={l.number}>{te("chooseClassic").replace("…", "")} {l.number}</option>{/each}
        </select>
      {/if}
      <button class="rounded-lg border-2 border-grass px-3 py-2 font-bold text-grass" onclick={() => fileInput?.click()}>{te("openFile")}</button>
      {#if hasCamera}
        <button class="rounded-lg border-2 border-grass px-3 py-2 font-bold text-grass" onclick={() => (scanning = true)}>📷 {te("receiveCamera")}</button>
      {/if}
      <input bind:this={fileInput} type="file" class="hidden" multiple accept=".iflok,.json,.zip,application/zip,application/json"
        onchange={(e) => { const f = e.currentTarget.files; if (f?.length) void openFiles([...f]); e.currentTarget.value = ""; }} />
      {#if levels.length > 1}
        <button class="rounded-lg px-3 py-2 font-bold text-grass underline" onclick={exportAll}>{te("exportAll")}</button>
      {/if}
    </div>

    {#if message}
      <p class="rounded-lg p-3 text-sm {message.error ? 'bg-barn/15 text-barn' : 'bg-grass/15'}" role="status">{message.text}</p>
    {/if}
    {#if dragging}
      <p class="rounded-lg border-2 border-dashed border-grass p-6 text-center font-bold text-grass">{te("dropHere")}</p>
    {/if}

    {#if loaded && levels.length === 0}
      <p class="rounded-lg border-2 border-dashed border-grass/40 p-6 text-center">{canEdit ? te("empty") : te("emptyPhone")}</p>
    {/if}

    <ul class="grid gap-3 sm:grid-cols-2">
      {#each levels as s (s.id)}
        <li class="flex gap-3 rounded-lg border bg-white/60 p-2 {highlight === s.id ? 'border-grass ring-2 ring-grass' : 'border-grass/30'}">
          <Preview level={s.level} {catalog} />
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <h2 class="truncate font-black">{s.level.name || te("untitled")}</h2>
            <p class="text-xs text-ink/70">{s.level.size.x}×{s.level.size.y} · {te("sheepCount", sheepCount(s.level))} · {te("updatedAt", date(s.updated))}</p>
            <div class="mt-auto flex flex-wrap gap-1 text-sm">
              <button class="rounded bg-grass px-2 py-1 font-bold text-white" onclick={() => (playing = s.level)}>▶ {te("play")}</button>
              {#if canEdit}
                <button class="rounded border border-grass px-2 py-1 font-bold text-grass" onclick={() => go(`editor/${s.id}`)}>{te("edit")}</button>
              {/if}
              <button class="rounded border border-grass px-2 py-1 text-grass" onclick={() => (sharing = { levels: [s.level], title: s.level.name || te("untitled") })}>{te("share")}</button>
              <button class="rounded px-2 py-1 text-grass" onclick={() => duplicate(s)}>{te("duplicate")}</button>
              <button class="rounded px-2 py-1 text-barn" onclick={() => remove(s)}>{te("delete")}</button>
            </div>
          </div>
        </li>
      {/each}
    </ul>
  </section>
{/if}

{#if playing}
  <Player level={playing} {catalog} onClose={() => (playing = null)} />
{/if}
{#if scanning}
  <ScanDialog {catalog} onLevels={received} onClose={() => (scanning = false)} />
{/if}
{#if sharing}
  <ShareDialog levels={sharing.levels} title={sharing.title} onClose={() => (sharing = null)} />
{/if}
