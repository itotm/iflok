<script lang="ts">
  // Sharing without a server: the .iflok file (download, or the share sheet
  // of the phone); for one small level a link and its QR code, which the
  // system camera of a phone opens; for any level, and for several, a
  // sequence of QR codes in a loop, read with "Receive with the camera".
  // Everything is written in the modern format (share.ts).
  import { onDestroy, onMount, tick } from "svelte";
  import { FILE_EXTENSION, FILE_TYPE, type modern } from "@iflok/engine";
  import { drawQr } from "./qr.ts";
  import { encodeModernFrames, linkFor, writeModernPackFile } from "./share.ts";
  import { te } from "./texts.ts";

  let { levels, title, onClose }: { levels: modern.ModernLevel[]; title: string; onClose: () => void } = $props();

  /** a QR code read from a screen is reliable up to about 1.4 KB */
  const QR_LIMIT = 1400;
  const SPEEDS = [2, 3, 4, 6, 8];

  let link = $state("");
  let copied = $state(false);
  let canShareFile = $state(false);
  let file: File | null = null;
  let mode = $state<"one" | "many">("one");
  let frames = $state<string[]>([]);
  let frame = $state(0);
  let fps = $state(4);
  let running = $state(true);
  let qrCanvas = $state<HTMLCanvasElement>();
  let dialog: HTMLDialogElement;
  let timer: ReturnType<typeof setInterval> | undefined;

  const fileName = $derived((title.replace(/[\\/:*?"<>|]+/g, " ").trim() || "iflok") + FILE_EXTENSION);
  const single = $derived(levels.length === 1);
  const fits = $derived(single && link.length > 0 && link.length <= QR_LIMIT);

  onMount(() => {
    dialog.showModal();
    void (async () => {
      const data = await writeModernPackFile(title, levels);
      file = new File([data as Uint8Array<ArrayBuffer>], fileName, { type: FILE_TYPE });
      canShareFile = !!navigator.canShare?.({ files: [file] });
      if (single) link = await linkFor(levels[0]);
      frames = await encodeModernFrames(levels);
      mode = fits ? "one" : "many";
      await show();
    })();
  });

  onDestroy(() => clearInterval(timer));

  /** draws the single code, or starts the loop of the frames */
  async function show() {
    clearInterval(timer);
    await tick();
    if (!qrCanvas) return;
    if (mode === "one") {
      await drawQr(qrCanvas, link, "Byte");
      return;
    }
    frame = 0;
    await drawQr(qrCanvas, frames[0], "Alphanumeric");
    if (frames.length > 1 && running) restart();
  }

  function restart() {
    clearInterval(timer);
    timer = setInterval(() => {
      frame = (frame + 1) % frames.length;
      if (qrCanvas) void drawQr(qrCanvas, frames[frame], "Alphanumeric");
    }, 1000 / fps);
  }

  function setMode(m: "one" | "many") {
    mode = m;
    void show();
  }

  function toggle() {
    running = !running;
    if (running) restart();
    else clearInterval(timer);
  }

  function download() {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  async function shareFile() {
    try {
      await navigator.share({ files: [file!], title });
    } catch {
      /* cancelled */
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      copied = true;
      setTimeout(() => (copied = false), 2000);
    } catch {
      /* no clipboard: the field can be selected by hand */
    }
  }

  const localOnly = location.hostname === "localhost" || /^\d+\.\d+\.\d+\.\d+$/.test(location.hostname) || location.hostname.endsWith(".local");
</script>

<dialog bind:this={dialog} class="m-auto max-h-[96dvh] w-[min(32rem,94vw)] overflow-y-auto rounded-lg border border-line bg-paper p-0 text-ink backdrop:bg-black/50" onclose={onClose}>
  <div class="space-y-4 p-5">
    <div class="flex items-start gap-3">
      <h2 class="flex-1 text-lg font-black text-grass">{single ? te("shareTitle", title) : te("shareAllTitle")}</h2>
      <button class="rounded px-2 text-xl leading-none" onclick={() => dialog.close()} aria-label={te("close")}>×</button>
    </div>

    <div class="flex flex-wrap gap-2">
      <button class="rounded-lg bg-grass px-3 py-2 font-bold text-white" onclick={download}>{te("download")}</button>
      {#if canShareFile}
        <button class="rounded-lg border-2 border-grass px-3 py-2 font-bold text-grass" onclick={shareFile}>{te("shareFile")}</button>
      {/if}
    </div>
    <p class="text-sm">{te("fileHelp")}</p>

    {#if single && link}
      <div class="space-y-2 border-t border-grass/20 pt-4">
        <label class="block text-sm font-bold" for="share-link">{te("link")}</label>
        <div class="flex gap-2">
          <input id="share-link" class="min-w-0 flex-1 rounded border border-grass/40 bg-white px-2 py-1 text-xs" readonly value={link} onfocus={(e) => e.currentTarget.select()} />
          <button class="rounded border border-grass px-2 text-sm font-bold text-grass" onclick={copyLink}>{copied ? te("copied") : te("copy")}</button>
        </div>
      </div>
    {/if}

    {#if frames.length}
      <div class="space-y-2 border-t border-grass/20 pt-4">
        <div class="flex items-center gap-2">
          <h3 class="flex-1 text-sm font-bold">QR code</h3>
          {#if fits}
            <div class="flex overflow-hidden rounded-lg border border-grass text-xs font-bold" role="radiogroup" aria-label="QR code">
              <button class="px-2 py-1 {mode === 'one' ? 'bg-grass text-white' : 'text-grass'}" role="radio" aria-checked={mode === "one"} onclick={() => setMode("one")}>{te("qrOne")}</button>
              <button class="px-2 py-1 {mode === 'many' ? 'bg-grass text-white' : 'text-grass'}" role="radio" aria-checked={mode === "many"} onclick={() => setMode("many")}>{te("qrMany")}</button>
            </div>
          {/if}
        </div>
        <canvas bind:this={qrCanvas} class="mx-auto block w-full max-w-[22rem] [image-rendering:pixelated]" aria-label="QR code"></canvas>
        {#if mode === "one"}
          <p class="text-sm">{te("qrHelp")}</p>
        {:else}
          {#if frames.length > 1}
            <div class="flex items-center justify-center gap-3 text-sm">
              <span class="tabular-nums">{te("qrFrame", frame + 1, frames.length)}</span>
              <button class="rounded border border-grass px-2 text-grass" onclick={toggle}>{running ? "❚❚" : "▶"}</button>
              <label class="flex items-center gap-1">{te("qrSpeed")}
                <select class="rounded border border-grass/40 bg-white px-1" bind:value={fps} onchange={() => running && restart()}>
                  {#each SPEEDS as s (s)}<option value={s}>{s}/s</option>{/each}
                </select></label>
            </div>
          {/if}
          <p class="text-sm">{te("qrManyHelp")}</p>
          {#if single && !fits}<p class="text-xs text-ink/70">{te("tooBigForQr")}</p>{/if}
        {/if}
        {#if localOnly && mode === "one"}
          <p class="text-xs text-ink/70">{te("localOnly")}</p>
        {/if}
      </div>
    {/if}
  </div>
</dialog>
