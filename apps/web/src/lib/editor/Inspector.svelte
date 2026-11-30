<script lang="ts">
  // The panel on the right of the editor: the properties of the selected
  // element (or of the whole selection), those of the level when nothing is
  // selected, and the checks.
  import { untrack } from "svelte";
  import { LIMITS, MUSIC, type Catalog, type Difficulty, type Issue, type LevelPack, type Point, type RockLook, type WallLook } from "@iflok/engine";
  import { i18n } from "../i18n.svelte.ts";
  import type { EditorDoc } from "./doc.svelte.ts";
  import { isCircleKind, isSegmentKind, makeFence, type Ref } from "./model.ts";
  import { issueText, te, type EditorTextKey } from "./texts.ts";

  let { doc, catalog, classic, issues, onFit, onDuplicate, onTransform, onShowIssue }: {
    doc: EditorDoc;
    catalog: Catalog;
    classic: LevelPack;
    issues: Issue[];
    /** the whole level in view, after a resize */
    onFit: () => void;
    onDuplicate: () => void;
    /** turns and scales the selected decorations */
    onTransform: (dAngle: number, kScale: number) => void;
    /** selects the elements of a problem and shows them */
    onShowIssue: (refs: Ref[]) => void;
  } = $props();

  const ANIMALS = Object.entries(untrack(() => catalog).sheep).filter(([, t]) => t.params).map(([id]) => id);
  const DECOR = Object.entries(untrack(() => catalog).decorations ?? {});
  let fenceSide = $state(1); // 0 east, 1 south, 2 west, 3 north (y grows downwards)
  let sizeDraft = $state({ x: 0, y: 0 });
  // follows the level, also on undo
  $effect(() => {
    sizeDraft = { x: doc.level.size.x, y: doc.level.size.y };
  });
  const single = $derived(doc.selection.length === 1 ? doc.selection[0] : null);

  function setField(r: Ref, field: string, value: unknown) {
    doc.change((l) => {
      ((l[r.kind] as unknown[])[r.i] as Record<string, unknown>)[field] = value;
    });
  }

  function setPoint(r: Ref, x: number, y: number) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    doc.change((l) => {
      if (r.kind === "bonuses") l.bonuses[r.i].points[r.p ?? 0] = { x, y };
      else {
        const o = (l[r.kind] as unknown[])[r.i] as Point;
        o.x = x;
        o.y = y;
      }
    });
  }

  function setNumber(r: Ref, field: string, raw: string, min = -LIMITS.maxSide, max = 2 * LIMITS.maxSide) {
    const v = Number(raw);
    if (Number.isFinite(v)) setField(r, field, Math.min(max, Math.max(min, v)));
  }

  /** a new picture for a decoration: it has an effect in the game if its type has one */
  function setDecorType(r: Ref, type: string) {
    doc.change((l) => {
      const d = l.decorations[r.i];
      d.type = type;
      d.solid = (catalog.decorations?.[type]?.effects.length ?? 0) > 0;
    });
  }

  function reverseStream(r: Ref) {
    doc.change((l) => {
      const s = l.sliders[r.i];
      [s.x1, s.y1, s.x2, s.y2] = [s.x2, s.y2, s.x1, s.y1];
    });
  }

  function addFence(r: Ref) {
    const pen = doc.level.objectives[r.i];
    const segs = makeFence(pen, (fenceSide * Math.PI) / 2);
    const before = doc.level.linearObstacles.length;
    doc.change((l) => {
      for (const s of segs) l.linearObstacles.push({ ...s, type: "1", upper: false, look: "fence" });
    });
    doc.selection = segs.map((_, k) => ({ kind: "linearObstacles", i: before + k }));
  }

  function applySize() {
    const x = Math.round(Math.min(LIMITS.maxSide, Math.max(LIMITS.minWidth, sizeDraft.x || 0)));
    const y = Math.round(Math.min(LIMITS.maxSide, Math.max(LIMITS.minHeight, sizeDraft.y || 0)));
    sizeDraft = { x, y };
    doc.change((l) => { l.size = { x, y }; });
    onFit();
  }

  function setBackground(value: string) {
    const n = Number(value);
    const src = n ? classic.levels[n - 1] : null;
    doc.change((l) => { l.images = src ? { ...src.images } : { background: "", top: "" }; });
  }

  const backgroundValue = $derived(String(classic.levels.find((c) => c.images.background && c.images.background === doc.level.images.background)?.number ?? 0));

  /** the same problem once, with the elements it concerns */
  const issueGroups = $derived.by(() => {
    const groups = new Map<string, { issue: Issue; refs: Ref[] }>();
    for (const i of issues) {
      const g = groups.get(i.code) ?? { issue: i, refs: [] };
      if (i.ref) g.refs.push(i.ref.kind === "bonuses" ? { kind: i.ref.kind, i: i.ref.index, p: i.ref.point ?? 0 } : { kind: i.ref.kind, i: i.ref.index });
      groups.set(i.code, g);
    }
    return [...groups.values()];
  });

  const kindLabel: Record<string, EditorTextKey> = {
    sheep: "t_animal", dogs: "t_dog", linearObstacles: "t_wall", circularObstacles: "t_rock", foods: "t_hay", muds: "t_mud",
    objectives: "t_pen", sliders: "t_stream", gates: "t_gate", statics: "t_windmill", bonuses: "t_bone", decorations: "t_decor",
  };
  const label = (r: Ref): string => {
    const l = doc.level;
    if (r.kind === "muds") return te(l.muds[r.i]?.underwater ? "t_water" : "t_mud");
    if (r.kind === "linearObstacles") return te(l.linearObstacles[r.i]?.look === "fence" ? "t_fence" : "t_wall");
    if (r.kind === "circularObstacles") return te(l.circularObstacles[r.i]?.look === "tree" ? "t_tree" : "t_rock");
    if (r.kind === "sheep") return te(`animal_${l.sheep[r.i]?.type}` as EditorTextKey);
    if (r.kind === "decorations") return catalog.decorations?.[l.decorations[r.i]?.type]?.name[i18n.lang] ?? te("t_decor");
    return te(kindLabel[r.kind]);
  };
  const num = "w-full rounded border border-grass/40 bg-white px-1.5 py-0.5 text-sm tabular-nums";
  const sel = "w-full rounded border border-grass/40 bg-white px-1 py-0.5 text-sm";
</script>

<aside class="flex w-64 shrink-0 flex-col overflow-y-auto xl:w-72 border-l border-grass/30 text-sm">
    {#if doc.selection.length > 1}
      <section class="space-y-2 border-b border-grass/20 p-3">
        <h2 class="font-black text-grass">{te("selection")}</h2>
        <p>{te("selected", doc.selection.length)}</p>
        <div class="flex gap-2">
          <button class="rounded border border-grass px-2 py-0.5 text-grass" onclick={onDuplicate}>{te("duplicateSel")}</button>
          <button class="rounded border border-barn px-2 py-0.5 text-barn" onclick={() => doc.remove(doc.selection)}>{te("deleteSel")}</button>
        </div>
      </section>
    {:else if single && doc.exists(single)}
      {@const r = single}
      {@const item = (doc.level[r.kind] as unknown as Record<string, unknown>[])[r.i]}
      <section class="space-y-2 border-b border-grass/20 p-3">
        <h2 class="font-black text-grass">{label(r)}</h2>
        {#if r.kind === "bonuses"}
          {@const b = doc.level.bonuses[r.i]}
          {@const pt = b.points[r.p ?? 0]}
          <p class="text-xs">{te("bonusPoint", (r.p ?? 0) + 1)}</p>
          <div class="grid grid-cols-2 gap-2">
            <label>{te("x")}<input class={num} type="number" value={pt.x} onchange={(e) => setPoint(r, +e.currentTarget.value, pt.y)} /></label>
            <label>{te("y")}<input class={num} type="number" value={pt.y} onchange={(e) => setPoint(r, pt.x, +e.currentTarget.value)} /></label>
          </div>
          <label class="flex items-center gap-2"><input type="checkbox" checked={b.upper} onchange={(e) => setField(r, "upper", e.currentTarget.checked)} /> {te("upper")}</label>
        {:else if isSegmentKind(r.kind)}
          <div class="grid grid-cols-2 gap-2">
            {#each ["x1", "y1", "x2", "y2"] as f (f)}
              <label>{f}<input class={num} type="number" value={item[f]} onchange={(e) => setNumber(r, f, e.currentTarget.value)} /></label>
            {/each}
          </div>
        {:else}
          <div class="grid grid-cols-3 gap-2">
            <label>{te("x")}<input class={num} type="number" value={item.x} onchange={(e) => setNumber(r, "x", e.currentTarget.value)} /></label>
            <label>{te("y")}<input class={num} type="number" value={item.y} onchange={(e) => setNumber(r, "y", e.currentTarget.value)} /></label>
            {#if isCircleKind(r.kind)}
              <label>{te("r")}<input class={num} type="number" min="2" value={Math.round((item.r as number) * 10) / 10} onchange={(e) => setNumber(r, "r", e.currentTarget.value, 2, LIMITS.maxSide)} /></label>
            {/if}
          </div>
        {/if}

        {#if r.kind === "sheep"}
          <label class="block">{te("animalType")}
            <select class={sel} value={item.type} onchange={(e) => setField(r, "type", e.currentTarget.value)}>
              {#each ANIMALS as a (a)}<option value={a}>{te(`animal_${a}` as EditorTextKey)}</option>{/each}
            </select></label>
        {:else if r.kind === "linearObstacles"}
          <label class="block">{te("look")}
            <select class={sel} value={item.look ?? "wall"} onchange={(e) => setField(r, "look", e.currentTarget.value as WallLook)}>
              {#each ["wall", "fence", "none"] as l (l)}<option value={l}>{te(`look_${l}` as EditorTextKey)}</option>{/each}
            </select></label>
        {:else if r.kind === "circularObstacles"}
          <label class="block">{te("look")}
            <select class={sel} value={item.look ?? "rock"} onchange={(e) => setField(r, "look", e.currentTarget.value as RockLook)}>
              {#each ["rock", "tree", "none"] as l (l)}<option value={l}>{te(`look_${l}` as EditorTextKey)}</option>{/each}
            </select></label>
        {:else if r.kind === "sliders"}
          <label class="block">{te("strength")}
            <select class={sel} value={item.type} onchange={(e) => setField(r, "type", e.currentTarget.value)}>
              {#each ["1", "2", "3"] as s (s)}<option value={s}>{te(`strength${s}` as EditorTextKey)}</option>{/each}
            </select></label>
          <button class="rounded border border-grass px-2 py-0.5 text-grass" onclick={() => reverseStream(r)}>⇄ {te("reverse")}</button>
        {:else if r.kind === "decorations"}
          {@const d = doc.level.decorations[r.i]}
          {@const t = catalog.decorations?.[d.type]}
          <label class="block">{te("decorType")}
            <select class={sel} value={d.type} onchange={(e) => setDecorType(r, e.currentTarget.value)}>
              {#each DECOR as [id, dt] (id)}<option value={id}>{dt.name[i18n.lang]}</option>{/each}
            </select></label>
          <div class="grid grid-cols-2 gap-2">
            <label>{te("angle")}<input class={num} type="number" step="15" value={d.angle}
              onchange={(e) => setNumber(r, "angle", String(((+e.currentTarget.value % 360) + 360) % 360), 0, 359.9)} /></label>
            <label>{te("scale")}<input class={num} type="number" min="0.25" max="4" step="0.05" value={d.scale}
              onchange={(e) => setNumber(r, "scale", e.currentTarget.value, 0.25, 4)} /></label>
          </div>
          <div class="flex gap-1">
            <button class="rounded border border-grass px-2 text-grass" onclick={() => onTransform(-15, 1)} title="[">⟲ 15°</button>
            <button class="rounded border border-grass px-2 text-grass" onclick={() => onTransform(15, 1)} title="]">⟳ 15°</button>
            <button class="rounded border border-grass px-2 text-grass" onclick={() => onTransform(0, 1 / 1.1)} title="-">−</button>
            <button class="rounded border border-grass px-2 text-grass" onclick={() => onTransform(0, 1.1)} title="+">+</button>
          </div>
          {#if t?.effects.length}
            <label class="flex items-center gap-2"><input type="checkbox" checked={d.solid} onchange={(e) => setField(r, "solid", e.currentTarget.checked)} /> {te("solid")}</label>
            <p class="text-xs text-ink/70">{te("solidHelp")}</p>
          {:else}
            <p class="text-xs text-ink/70">{te("noEffect")}</p>
          {/if}
        {:else if r.kind === "statics"}
          <label class="block">{te("layer")}
            <select class={sel} value={item.z} onchange={(e) => setField(r, "z", Number(e.currentTarget.value))}>
              {#each [0, 1, 2] as z (z)}<option value={z}>{te(`layer${z}` as EditorTextKey)}</option>{/each}
            </select></label>
        {:else if r.kind === "objectives"}
          <div class="space-y-1 rounded border border-grass/20 p-2">
            <p class="font-bold">{te("fenceAround")}</p>
            <p class="text-xs">{te("fenceHelp")}</p>
            <label class="flex items-center gap-2">{te("opening")}
              <select class="rounded border border-grass/40 bg-white px-1" bind:value={fenceSide}>
                {#each [["dir_n", 3], ["dir_e", 0], ["dir_s", 1], ["dir_w", 2]] as [k, v] (v)}<option value={v}>{te(k as EditorTextKey)}</option>{/each}
              </select></label>
            <button class="rounded border border-grass px-2 py-0.5 text-grass" onclick={() => addFence(r)}>+ {te("t_fence")}</button>
          </div>
        {/if}
        {#if r.kind === "muds" || r.kind === "sliders"}
          <label class="flex items-center gap-2"><input type="checkbox" checked={item.underwater as boolean} onchange={(e) => setField(r, "underwater", e.currentTarget.checked)} /> {te("underwater")}</label>
        {/if}
        {#if r.kind !== "objectives" && r.kind !== "gates" && r.kind !== "statics" && r.kind !== "bonuses" && r.kind !== "decorations"}
          <label class="flex items-center gap-2"><input type="checkbox" checked={item.upper as boolean} onchange={(e) => setField(r, "upper", e.currentTarget.checked)} /> {te("upper")}</label>
        {/if}
        <div class="flex gap-2 pt-1">
          <button class="rounded border border-grass px-2 py-0.5 text-grass" onclick={onDuplicate}>{te("duplicateSel")}</button>
          <button class="rounded border border-barn px-2 py-0.5 text-barn" onclick={() => doc.remove(doc.selection)}>{te("deleteSel")}</button>
        </div>
      </section>
    {:else}
      <section class="space-y-2 border-b border-grass/20 p-3">
        <h2 class="font-black text-grass">{te("level")}</h2>
        <div class="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
          <label>{te("width")}<input class={num} type="number" min={LIMITS.minWidth} max={LIMITS.maxSide} bind:value={sizeDraft.x} /></label>
          <label>{te("height")}<input class={num} type="number" min={LIMITS.minHeight} max={LIMITS.maxSide} bind:value={sizeDraft.y} /></label>
          <button class="rounded border border-grass px-2 py-0.5 text-grass disabled:opacity-30"
            disabled={sizeDraft.x === doc.level.size.x && sizeDraft.y === doc.level.size.y} onclick={applySize}>{te("resize")}</button>
        </div>
        <label class="block">{te("background")}
          <select class={sel} value={backgroundValue} onchange={(e) => setBackground(e.currentTarget.value)}>
            <option value="0">{te("bgDrawn")}</option>
            {#each classic.levels as c (c.number)}<option value={String(c.number)}>{te("bgClassic", c.number)} ({c.size.x}×{c.size.y})</option>{/each}
          </select></label>
        <label class="block">{te("music")}
          <select class={sel} value={doc.level.sounds.background} onchange={(e) => { const v = e.currentTarget.value; doc.change((l) => { l.sounds.background = v; }); }}>
            {#each MUSIC as m, i (m)}<option value={m}>{te("musicN", i + 1)}</option>{/each}
          </select></label>
        <div>
          <p>{te("goldTimes")}</p>
          <div class="grid grid-cols-3 gap-2">
            {#each [[1, "easy"], [2, "normal"], [3, "hard"]] as [d, k] (d)}
              <label class="text-xs">{te(k as EditorTextKey)}<input class={num} type="number" min="1" max={LIMITS.maxGold} value={doc.level.timeForGold[(d as number) - 1]}
                onchange={(e) => doc.setGold(d as Difficulty, +e.currentTarget.value)} /></label>
            {/each}
          </div>
          <p class="mt-1 text-xs text-ink/70">{te("goldHelp")}</p>
        </div>
        <p class="text-xs text-ink/70">{te("startView")}</p>
      </section>
    {/if}

    <section class="space-y-1 p-3">
      <h2 class="font-black text-grass">{te("issues")}</h2>
      {#if issues.length === 0}
        <p class="text-grass">✓ {te("noIssues")}</p>
      {:else}
        <ul class="space-y-1">
          {#each issueGroups as { issue, refs } (issue.code)}
            <li>
              <button class="flex w-full gap-1.5 rounded px-1 py-0.5 text-left hover:bg-grass/10 {refs.length ? '' : 'cursor-default'}" onclick={() => onShowIssue(refs)}>
                <span class="font-bold {issue.severity === 'error' ? 'text-barn' : 'text-amber-700'}">{issue.severity === "error" ? "✖" : "⚠"}</span>
                <span class="flex-1">{issueText(issue.code)}</span>
                {#if refs.length > 1}<span class="text-xs text-ink/60">×{refs.length}</span>{/if}
              </button>
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  </aside>
