<script lang="ts">
  // The editor page: the list of the user's levels (play, share, open files
  // and links) and the editor of the modern levels (F5). Routes: #editor (the
  // list), #editor/<id> (editing a level), #m/<data> (a level received with a
  // link or a QR code: it is added to the list), #l/<data> (the same with a
  // link of the previous editor, converted).
  import { onMount } from "svelte";
  import { LevelError, modern, randomId } from "@iflok/engine";
  import { catalog, classic } from "../catalog.ts";
  import Editor from "./Editor.svelte";
  import Player from "./Player.svelte";
  import Preview from "./Preview.svelte";
  import ShareDialog from "./ShareDialog.svelte";
  import ScanDialog from "./ScanDialog.svelte";
  import { deleteLevel, listLevels, migrateOldLevels, persistent, putLevel, type SavedLevel } from "./store.ts";
  import { decodeAnyLink, readAnyPackFile } from "./share.ts";
  import { translate } from "./edit.ts";
  import { errorText, te } from "./texts.ts";
  import { campaign } from "../modern/campaign.ts";
  import { i18n } from "../i18n.svelte.ts";

  type ModernLevel = modern.ModernLevel;

  let { route, go }: { route: string; go: (p: string, replace?: boolean) => void } = $props();

  // raw: the levels are replaced, never changed in place, and a deep proxy would slow down every drawing of them
  let levels = $state.raw<SavedLevel[]>([]);
  let loaded = $state(false);
  let playing = $state.raw<ModernLevel | null>(null);
  let sharing = $state.raw<{ levels: ModernLevel[]; title: string } | null>(null);
  let message = $state<{ text: string; error: boolean } | null>(null);
  let highlight = $state<string | null>(null);
  let dragging = $state(false);
  let scanning = $state(false);
  const hasCamera = typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
  let fileInput = $state<HTMLInputElement>();

  const editId = $derived(route.startsWith("editor/") ? route.slice(7) : null);
  const editing = $derived(editId ? (levels.find((l) => l.id === editId) ?? null) : null);

  async function refresh() {
    const converted = await migrateOldLevels();
    levels = await listLevels();
    loaded = true;
    if (converted) message = { text: te("converted", converted), error: false };
  }

  function save(level: ModernLevel, source?: string): SavedLevel {
    const now = Date.now();
    const s: SavedLevel = { id: level.id, level, created: now, updated: now, source };
    void putLevel(s);
    levels = [s, ...levels.filter((l) => l.id !== s.id)];
    return s;
  }

  /** a level received or read from a file gets a new id when the list has one with the same id */
  function fresh(level: ModernLevel): ModernLevel {
    return levels.some((l) => l.id === level.id) ? { ...level, id: randomId() } : level;
  }

  // the new-level panel: an empty meadow of the chosen size, or the starter
  // of the first editor (a pen, five sheep, the dog) moved to its centre
  const SIZES = [
    { key: "sizeScreen", x: 320, y: 480 },
    { key: "sizeTall", x: 320, y: 960 },
    { key: "sizeWide", x: 640, y: 480 },
    { key: "sizeBig", x: 640, y: 960 },
    { key: "sizeHuge", x: 1280, y: 1440 },
  ] as const;
  let creating = $state(false);
  let sizeChoice = $state<number>(0); // index in SIZES, or -1 for custom
  let customX = $state(800);
  let customY = $state(800);
  let starter = $state(false);

  function create() {
    const L = modern.MODERN_LIMITS;
    const pick = sizeChoice >= 0 ? SIZES[sizeChoice] : null;
    const clampSide = (v: number, min: number) => Math.round(Math.min(L.maxSide, Math.max(min, Number.isFinite(v) ? v : min)));
    const x = pick ? pick.x : clampSide(customX, L.minWidth);
    const y = pick ? pick.y : clampSide(customY, L.minHeight);
    const base = modern.newModernLevel(te("newLevelName"));
    let level: ModernLevel;
    if (starter) {
      // newModernLevel lays its starter out on one 320×480 screen
      const dx = (x - base.size.x) / 2;
      const dy = (y - base.size.y) / 2;
      level = { ...base, size: { x, y } };
      for (const e of base.elements) level = translate(level, { t: "el", id: e.id }, dx, dy);
      for (let i = 0; i < base.animals.length; i++) level = translate(level, { t: "animal", i }, dx, dy);
      for (let i = 0; i < base.dogs.length; i++) level = translate(level, { t: "dog", i }, dx, dy);
    } else level = { ...base, size: { x, y }, elements: [], animals: [], dogs: [], bonuses: [] };
    const s = save(level);
    creating = false;
    go(`editor/${s.id}`);
  }

  /** a 2010 level copied 1:1 (D36) */
  function copyClassic(n: number) {
    const level = modern.convertClassicLevel(classic.levels[n - 1], catalog).level;
    const s = save({ ...level, id: randomId(), name: te("copyName", n) });
    go(`editor/${s.id}`);
  }

  /** a level of the modern campaign, to change as one likes */
  function copyModern(n: number) {
    const src = campaign[n - 1];
    const s = save({ ...structuredClone(src.level), id: randomId(), name: te("copyOf", src[i18n.lang][0]) });
    go(`editor/${s.id}`);
  }

  function duplicate(s: SavedLevel) {
    const copy: ModernLevel = { ...structuredClone(s.level), id: randomId(), name: `${s.level.name} (2)` };
    save(copy);
    highlight = copy.id;
  }

  async function remove(s: SavedLevel) {
    if (!confirm(te("confirmDelete", s.level.name || te("untitled")))) return;
    await deleteLevel(s.id);
    levels = levels.filter((l) => l.id !== s.id);
  }

  function fail(e: unknown) {
    message = { text: e instanceof modern.ModernLevelError ? errorText("newer") : e instanceof LevelError ? errorText(e.code) : errorText("notPack"), error: true };
  }

  async function openFiles(files: FileList | File[]) {
    let count = 0;
    for (const f of files) {
      try {
        for (const level of await readAnyPackFile(new Uint8Array(await f.arrayBuffer()))) {
          const s = save(fresh(level));
          highlight = s.id;
          count++;
        }
      } catch (e) {
        fail(e);
        return;
      }
    }
    message = { text: te("imported", count), error: false };
  }

  /** a level from a link (#m/… or #l/…): added once, opened again the next times */
  async function receive(r: string) {
    const source = r.replace("/", ":");
    try {
      const known = (await listLevels()).find((l) => l.source === source);
      const s = known ?? save(fresh(await decodeAnyLink(r)), source);
      highlight = s.id;
      message = { text: te("received", s.level.name || te("untitled")), error: false };
    } catch (e) {
      fail(e);
    }
    go("editor", true);
  }

  /** levels read by the camera: one sending is added once */
  async function received(list: ModernLevel[], source: string) {
    const known = await listLevels();
    const saved = list.map((level, i) => {
      const key = list.length > 1 ? `${source}:${i}` : source;
      return known.find((l) => l.source === key) ?? save(fresh(level), key);
    });
    highlight = saved[0]?.id ?? null;
    message = { text: list.length === 1 ? te("received", list[0].name || te("untitled")) : te("receivedMany", list.length), error: false };
  }

  function exportAll() {
    sharing = { levels: levels.map((l) => l.level), title: `iflok-${new Date().toISOString().slice(0, 10)}` };
  }

  onMount(() => {
    void refresh();
  });

  // a level received with a link, also while the page is open
  $effect(() => {
    if (loaded && (route.startsWith("m/") || route.startsWith("l/"))) void receive(route);
  });

  const date = (t: number) => new Date(t).toLocaleDateString(i18n.lang === "it" ? "it-IT" : "en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const herded = (l: ModernLevel) => l.animals.filter(modern.isPenned).length;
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
    <p class="rounded-lg bg-hay/60 p-3 text-sm">{te("firstVersion")}</p>
    {#if loaded && !persistent}
      <p class="rounded-lg bg-barn/15 p-3 text-sm">{te("noStorage")}</p>
    {/if}

    <div class="flex flex-wrap items-center gap-2">
      <button class="rounded-lg bg-grass px-3 py-2 font-bold text-white" onclick={() => (creating = !creating)} aria-expanded={creating}>+ {te("newLevel")}</button>
      <select class="max-w-full rounded-lg border-2 border-grass bg-white px-2 py-2 font-bold text-grass" aria-label={te("copyModern")} data-copy-modern
        onchange={(e) => { const n = Number(e.currentTarget.value); e.currentTarget.value = ""; if (n) copyModern(n); }}>
        <option value="">{te("copyModern")}…</option>
        {#each campaign as l, i (l.id)}<option value={i + 1}>{i + 1}. {l[i18n.lang][0]}</option>{/each}
      </select>
      <select class="rounded-lg border-2 border-grass bg-white px-2 py-2 font-bold text-grass" aria-label={te("copyClassic")}
        onchange={(e) => { const n = Number(e.currentTarget.value); e.currentTarget.value = ""; if (n) copyClassic(n); }}>
        <option value="">{te("copyClassic")}…</option>
        {#each classic.levels as l (l.number)}<option value={l.number}>{te("classicN", l.number)}</option>{/each}
      </select>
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

    {#if creating}
      <form class="space-y-3 rounded-lg border-2 border-grass bg-white/70 p-3" aria-label={te("newLevelTitle")} novalidate
        onsubmit={(e) => { e.preventDefault(); create(); }}>
        <fieldset class="space-y-1">
          <legend class="font-black text-grass">{te("newSize")}</legend>
          {#each SIZES as s, i (s.key)}
            <label class="flex items-center gap-2 py-0.5">
              <input type="radio" name="size" class="h-5 w-5 accent-grass" checked={sizeChoice === i} onchange={() => (sizeChoice = i)} />
              <span>{te(s.key)} <span class="text-sm text-ink/60">{s.x}×{s.y}</span></span>
            </label>
          {/each}
          <label class="flex flex-wrap items-center gap-2 py-0.5">
            <input type="radio" name="size" class="h-5 w-5 accent-grass" checked={sizeChoice === -1} onchange={() => (sizeChoice = -1)} />
            <span>{te("sizeCustom")}</span>
            <input type="number" class="w-24 rounded border border-grass/40 bg-white px-2 py-1" aria-label={te("width")} step="10"
              min={modern.MODERN_LIMITS.minWidth} max={modern.MODERN_LIMITS.maxSide} bind:value={customX} onfocus={() => (sizeChoice = -1)} />
            <span>×</span>
            <input type="number" class="w-24 rounded border border-grass/40 bg-white px-2 py-1" aria-label={te("height")} step="10"
              min={modern.MODERN_LIMITS.minHeight} max={modern.MODERN_LIMITS.maxSide} bind:value={customY} onfocus={() => (sizeChoice = -1)} />
          </label>
          <p class="text-xs text-ink/70">{te("meadowHelp", modern.MODERN_LIMITS.minWidth, modern.MODERN_LIMITS.minHeight, modern.MODERN_LIMITS.maxSide)}</p>
        </fieldset>
        <label class="flex items-center gap-2">
          <input type="checkbox" class="h-5 w-5 accent-grass" bind:checked={starter} />
          <span>{te("newStarter")}</span>
        </label>
        <div class="flex gap-2">
          <button type="submit" class="rounded-lg bg-grass px-4 py-2 font-bold text-white">{te("createLevel")}</button>
          <button type="button" class="rounded-lg border-2 border-grass px-3 py-2 font-bold text-grass" onclick={() => (creating = false)}>{te("cancelNew")}</button>
        </div>
      </form>
    {/if}

    {#if message}
      <p class="rounded-lg p-3 text-sm {message.error ? 'bg-barn/15 text-barn' : 'bg-grass/15'}" role="status">{message.text}</p>
    {/if}
    {#if dragging}
      <p class="rounded-lg border-2 border-dashed border-grass p-6 text-center font-bold text-grass">{te("dropHere")}</p>
    {/if}

    {#if loaded && levels.length === 0}
      <p class="rounded-lg border-2 border-dashed border-grass/40 p-6 text-center">{te("empty")}</p>
    {/if}

    <ul class="grid gap-3 sm:grid-cols-2">
      {#each levels as s (s.id)}
        <li class="flex gap-3 rounded-lg border bg-white/60 p-2 {highlight === s.id ? 'border-grass ring-2 ring-grass' : 'border-grass/30'}" data-level={s.id}>
          <Preview level={s.level} {catalog} />
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <h2 class="truncate font-black">{s.level.name || te("untitled")}</h2>
            <p class="text-xs text-ink/70">{s.level.size.x}×{s.level.size.y} · {te("sheepCount", herded(s.level))} · {te("updatedAt", date(s.updated))}</p>
            <div class="mt-auto flex flex-wrap gap-1 text-sm">
              <button class="rounded bg-grass px-2 py-1 font-bold text-white" onclick={() => (playing = s.level)}>▶ {te("play")}</button>
              <button class="rounded border border-grass px-2 py-1 font-bold text-grass" onclick={() => go(`editor/${s.id}`)}>{te("edit")}</button>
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
  <ScanDialog onLevels={received} onClose={() => (scanning = false)} />
{/if}
{#if sharing}
  <ShareDialog levels={sharing.levels} title={sharing.title} onClose={() => (sharing = null)} />
{/if}
