<script lang="ts">
  // Receives levels with the camera: the QR code of a link, or the sequence
  // of QR codes shown by "Share" on another screen, read in any order.
  import { onDestroy, onMount } from "svelte";
  import { FrameCollector, LevelError, decodeLevelLink, type Catalog, type Level } from "@iflok/engine";
  import { qrReader } from "./qr.ts";
  import { errorText, te } from "./texts.ts";

  let { catalog, onLevels, onClose }: {
    catalog: Catalog;
    /** the levels received, with a text that tells the same sending again */
    onLevels: (levels: Level[], source: string) => void;
    onClose: () => void;
  } = $props();

  let video = $state<HTMLVideoElement>();
  let dialog: HTMLDialogElement;
  let stream: MediaStream | null = null;
  let error = $state("");
  let have = $state<boolean[]>([]);
  let busy = false;
  let stopped = false;
  const collector = new FrameCollector();

  onMount(() => {
    dialog.showModal();
    void start();
  });

  onDestroy(stop);

  function stop() {
    stopped = true;
    for (const t of stream?.getTracks() ?? []) t.stop();
    stream = null;
  }

  async function start() {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
    } catch {
      error = te("cameraDenied");
      return;
    }
    if (stopped) return stop();
    video!.srcObject = stream;
    await video!.play().catch(() => undefined);
    const read = await qrReader();
    const loop = async () => {
      if (stopped) return;
      if (!busy) {
        busy = true;
        try {
          for (const text of await read(video!)) await handle(text);
        } catch {
          /* a picture that could not be read */
        }
        busy = false;
      }
      setTimeout(loop, 60);
    };
    void loop();
  }

  async function handle(text: string) {
    if (stopped) return;
    const at = text.indexOf("#l/");
    if (at >= 0) {
      const code = text.slice(at + 3);
      try {
        finish([await decodeLevelLink(code, catalog)], code);
      } catch (e) {
        error = errorText(e instanceof LevelError ? e.code : "badLink");
      }
      return;
    }
    if (!collector.add(text)) return;
    error = "";
    have = collector.progress.have;
    if (!collector.complete) return;
    try {
      finish(await collector.levels(catalog), `qr:${collector.checksum}`);
    } catch (e) {
      // the collector starts over: the next loop of the codes reads them again
      have = collector.progress.have;
      error = errorText(e instanceof LevelError ? e.code : "badLink");
    }
  }

  function finish(levels: Level[], source: string) {
    stop();
    onLevels(levels, source);
    dialog.close();
  }

  const count = $derived(have.filter(Boolean).length);
</script>

<dialog bind:this={dialog} class="m-auto max-h-[96dvh] w-[min(30rem,96vw)] overflow-y-auto rounded-xl bg-paper p-0 text-ink shadow-2xl backdrop:bg-black/60" onclose={() => { stop(); onClose(); }}>
  <div class="space-y-3 p-4">
    <div class="flex items-start gap-3">
      <h2 class="flex-1 text-lg font-black text-grass">{te("scanTitle")}</h2>
      <button class="rounded px-2 text-xl leading-none" onclick={() => dialog.close()} aria-label={te("close")}>×</button>
    </div>
    <!-- svelte-ignore a11y_media_has_caption -->
    <video bind:this={video} class="aspect-[4/3] w-full rounded-lg bg-black object-cover" playsinline muted></video>
    {#if error}
      <p class="rounded-lg bg-barn/15 p-2 text-sm text-barn" role="alert">{error}</p>
    {:else if have.length > 1}
      <div class="flex flex-wrap gap-1" aria-hidden="true">
        {#each have as h, i (i)}<span class="h-3 w-3 rounded-sm {h ? 'bg-grass' : 'bg-ink/15'}"></span>{/each}
      </div>
      <p class="text-sm tabular-nums" role="status">{te("scanProgress", count, have.length)}</p>
    {:else}
      <p class="text-sm">{te("scanHelp")}</p>
    {/if}
  </div>
</dialog>
