<script lang="ts">
  // A small line chart of one force law, weight against distance, with a
  // crosshair and the value under the pointer.
  let { title, f, xMax, yMin, yMax, log = false, ticks, xLabel, color, refs = [], format }: {
    title: string;
    f: (d: number) => number;
    xMax: number;
    yMin: number;
    yMax: number;
    log?: boolean;
    ticks: number[];
    xLabel: string;
    color: string;
    /** horizontal reference lines with their label */
    refs?: { y: number; label: string }[];
    format: (d: number, v: number) => string;
  } = $props();

  const Wd = 320;
  const Ht = 200;
  const m = { l: 44, r: 10, t: 10, b: 32 };
  const pw = Wd - m.l - m.r;
  const ph = Ht - m.t - m.b;

  const sx = (d: number) => m.l + (d / xMax) * pw;
  const sy = $derived((v: number) => {
    const t = log ? (Math.log10(Math.max(v, yMin)) - Math.log10(yMin)) / (Math.log10(yMax) - Math.log10(yMin)) : (v - yMin) / (yMax - yMin);
    return m.t + ph - Math.max(0, Math.min(1, t)) * ph;
  });
  const path = $derived.by(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 160; i++) {
      const d = Math.max(0.5, (i / 160) * xMax);
      pts.push(`${i ? "L" : "M"}${sx(d).toFixed(1)},${sy(f(d)).toFixed(1)}`);
    }
    return pts.join("");
  });
  const xTicks = $derived(Array.from({ length: 6 }, (_, i) => (i * xMax) / 5));

  let hover = $state<number | null>(null);
  function move(e: PointerEvent) {
    const svg = e.currentTarget as SVGSVGElement;
    const r = svg.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * Wd;
    hover = Math.max(0.5, Math.min(xMax, ((x - m.l) / pw) * xMax));
  }
</script>

<figure class="space-y-1">
  <figcaption class="text-sm font-bold">{title}</figcaption>
  <div class="relative">
    <svg viewBox="0 0 {Wd} {Ht}" class="w-full touch-pan-y" role="img" aria-label={title}
      onpointermove={move} onpointerdown={move} onpointerleave={() => (hover = null)}>
      {#each ticks as t (t)}
        <line x1={m.l} x2={Wd - m.r} y1={sy(t)} y2={sy(t)} stroke="currentColor" stroke-opacity={t === 0 ? 0.45 : 0.12} />
        <text x={m.l - 6} y={sy(t)} dy="0.32em" text-anchor="end" class="fill-current text-[10px] opacity-70">{t.toLocaleString(undefined, { maximumFractionDigits: 2 })}</text>
      {/each}
      {#each xTicks as t (t)}
        <text x={sx(t)} y={Ht - m.b + 14} text-anchor="middle" class="fill-current text-[10px] opacity-70">{t}</text>
      {/each}
      <text x={m.l + pw / 2} y={Ht - 4} text-anchor="middle" class="fill-current text-[10px] opacity-70">{xLabel}</text>
      {#each refs as r (r.label)}
        <line x1={m.l} x2={Wd - m.r} y1={sy(r.y)} y2={sy(r.y)} stroke="currentColor" stroke-dasharray="4 3" stroke-opacity="0.6" />
        <text x={m.l + 4} y={sy(r.y) - 4} class="fill-current text-[10px]">{r.label}</text>
      {/each}
      <path d={path} fill="none" stroke={color} stroke-width="2" stroke-linejoin="round" />
      {#if hover !== null}
        <line x1={sx(hover)} x2={sx(hover)} y1={m.t} y2={m.t + ph} stroke="currentColor" stroke-opacity="0.35" />
        <circle cx={sx(hover)} cy={sy(f(hover))} r="4" fill={color} stroke="white" stroke-width="2" />
      {/if}
    </svg>
    {#if hover !== null}
      <div class="pointer-events-none absolute top-1 rounded bg-ink px-2 py-1 text-xs whitespace-nowrap text-white"
        style="{sx(hover) > Wd / 2 ? 'right' : 'left'}: {sx(hover) > Wd / 2 ? ((Wd - sx(hover)) / Wd) * 100 + 2 : (sx(hover) / Wd) * 100 + 2}%">
        {format(hover, f(hover))}
      </div>
    {/if}
  </div>
</figure>
