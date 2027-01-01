<script lang="ts">
  // The 2010 game as the app was: launch screen, main menu, level choice,
  // help, credits and the game, rebuilt from MainWindow.xib and MainView.m.
  // Everything lives on a 320×480 stage (the iPhone screen in points),
  // scaled to the window with bands on the sides.
  import { onMount } from "svelte";
  import { fade, fly } from "svelte/transition";
  import { medalFor, type ControlType, type Difficulty, type LevelPack } from "@iflok/engine";
  import classicPack from "@iflok/engine/levels/classic.json";
  import Game from "./Game.svelte";
  import { audio } from "../audio.ts";
  import { bestTime, formatTime, progress, rememberLast, setControlSetting } from "../progress.ts";
  import { imageUrl } from "../renderer.ts";
  import { i18n } from "../i18n.svelte.ts";
  import { pwa } from "../pwa.svelte.ts";
  import { requestTilt, tiltAvailable } from "./tilt.ts";
  import { HELVETICA, MENU, SIZE, TYPEWRITER, centred, fitSize, frame } from "./ui.ts";

  let { onLeave }: { onLeave: () => void } = $props();

  const pack = classicPack as unknown as LevelPack;
  const count = pack.levels.length;
  // ?all in the address unlocks every level (for testing)
  const unlockAll = new URLSearchParams(location.search).has("all");

  type View = "launch" | "main" | "choose" | "credits" | "help" | "game";
  let view = $state<View>("launch");
  let helpPage = $state(1);
  let difficulty = $state<Difficulty>(progress.last.difficulty);
  let baseLevel = $state(0);
  let control = $state<ControlType>(progress.control === "tilt" && !tiltAvailable() ? "touch" : progress.control);
  let audioOn = $state(audio.enabled);
  let playing = $state<{ index: number; difficulty: Difficulty; key: number } | null>(null);
  let notice = $state("");
  let version = $state(0); // refreshes the records after a game

  // ---- stage ----
  let width = $state(320);
  let height = $state(480);
  const scale = $derived(Math.max(0.1, Math.min(width / 320, height / 480)));

  // ---- MainView ----
  function showMainMenu() {
    view = "main";
    playMenuMusic();
  }

  function playMenuMusic() {
    if (audio.unlocked && audio.enabled) audio.playMusic("menu");
  }

  /** the first tap unlocks the audio, and the menu music can start */
  function firstTouch() {
    if (!audio.unlocked && audio.unlock() && view !== "game" && view !== "launch") playMenuMusic();
  }

  async function startLevel(levelNumber: number) {
    if (control === "tilt" && !(await requestTilt())) {
      setControl("dpad");
      notice = i18n.t("tiltDenied");
    }
    audio.unlock();
    audio.stopMusic();
    rememberLast(levelNumber, difficulty);
    playing = { index: levelNumber - 1, difficulty, key: (playing?.key ?? 0) + 1 };
    view = "game";
  }

  function menuPlay() {
    difficulty = progress.last.difficulty;
    void startLevel(progress.last.level);
  }

  function goBack() {
    playing = null;
    version++;
    showMainMenu();
  }

  function menuChooseShow() {
    baseLevel = Math.floor((progress.last.level - 1) / 5) * 5;
    view = "choose";
  }

  function moveBase(delta: number) {
    baseLevel = Math.max(0, Math.min(count - 5, baseLevel + delta));
  }

  function menuChooseStart(position: number) {
    if (!rows[position - 1].locked) void startLevel(baseLevel + position);
  }

  function menuHelpHide() {
    if (helpPage < 3) helpPage++;
    else view = "main";
  }

  function setAudio(on: boolean) {
    audio.unlock();
    audioOn = on;
    audio.setEnabled(on);
    if (on) playMenuMusic();
  }

  function setControl(c: ControlType) {
    control = c;
    setControlSetting(c);
  }

  /** the button shows the current control; a tap moves to the next: touch → tilt → d-pad → touch */
  async function nextControl() {
    if (control === "touch") {
      if (tiltAvailable() && (await requestTilt())) setControl("tilt");
      else setControl("dpad");
    } else if (control === "tilt") setControl("dpad");
    else setControl("touch");
  }

  // updateChooseMenu
  const rows = $derived.by(() => {
    void version;
    const next = unlockAll ? count : progress.next[difficulty];
    return [0, 1, 2, 3, 4].map((i) => {
      const n = baseLevel + i + 1;
      const locked = !(baseLevel + i < next);
      const record = bestTime(difficulty, n);
      const medal = record === null ? null : medalFor(record / pack.levels[n - 1].timeForGold[difficulty - 1], difficulty);
      const label = record !== null ? formatTime(record) : locked ? null : "...";
      return { locked, medal, label };
    });
  });

  // frames of the choose view
  const lockedFrames: [number, number][] = [[137, 10], [137, 71], [134, 135], [142, 198], [135, 261]];
  const medalFrames: [number, number][] = [[210, 2], [211, 68], [206, 129], [206, 196], [209, 256]];
  const recordFrames: [number, number][] = [[139, 29], [142, 87], [137, 152], [136, 217], [138, 282]];
  const chooseButtons: [number, number, number, number][] = [[102, 17, 119, 46], [101, 79, 123, 46], [92, 137, 129, 57], [95, 205, 135, 53], [88, 270, 144, 55]];
  const groups = ["1-5", "6-10", "11-15", "16-20", "21-25", "26-30", "31-35", "36-40"];
  const recordStyle = (text: string) =>
    `font: bold ${fitSize(text, TYPEWRITER, "bold", 20, 10, 71)}px ${TYPEWRITER}; color: rgb(241,241,241); text-shadow: 1px 1px 0 #000`;

  // images of the menus, loaded while the launch screen is shown
  const menuImages = ["main", "mainMenu", "choose-level-multi", "choose-level-back", "choose-level-forward", "credits",
    "help1", "control_touch", "control_dpad", "control_accel", "audio_on", "audio_off", "tick", "locked", ...groups.map((g) => `choose-level-${g}`)];

  onMount(() => {
    const timer = setTimeout(() => showMainMenu(), 4000); // never stay on the launch screen
    void Promise.all(menuImages.map((n) => {
      const img = new Image();
      img.src = imageUrl(n);
      return img.decode().catch(() => undefined);
    })).then(() => {
      clearTimeout(timer);
      if (view === "launch") showMainMenu();
    });
    return () => {
      clearTimeout(timer);
      audio.stopAll();
    };
  });

  const inMenus = $derived(view !== "game" && view !== "launch");

  $effect(() => {
    if (!notice) return;
    const t = setTimeout(() => (notice = ""), 6000);
    return () => clearTimeout(t);
  });
</script>

<div class="game-screen fixed inset-x-0 bottom-0 z-50 touch-none overflow-hidden bg-[#1f4d26] select-none" bind:clientWidth={width} bind:clientHeight={height}
  role="presentation" onpointerdowncapture={firstTouch}>
  <div class="absolute top-1/2 left-1/2 h-[480px] w-[320px] overflow-hidden"
    style="transform: translate(-50%, -50%) scale({scale}); font-family: {HELVETICA}">

    <!-- mainView -->
    <img src={imageUrl("main")} alt="" draggable="false" class="absolute inset-0 h-[480px] w-[320px]" />

    {#if playing}
      {#key playing.key}
        <Game {pack} levelIndex={playing.index} difficulty={playing.difficulty} {control} {scale} onExit={goBack} />
      {/key}
    {/if}

    <!-- greyView -->
    <div class="pointer-events-none absolute inset-0 bg-black transition-opacity duration-500 {inMenus ? 'opacity-50' : 'opacity-0'}"></div>

    <!-- menuView: slides up from the bottom, and down when another view comes in -->
    <div class="absolute inset-0 transition-transform duration-500 ease-in-out {view === 'main' ? '' : 'pointer-events-none'}"
      style="transform: translateY({view === 'main' ? 0 : 480}px)" inert={view !== "main"}>
      <img src={imageUrl("mainMenu")} alt="" draggable="false" class="absolute inset-0 h-[480px] w-[320px]" />
      <button class="absolute" style={frame(93, 71, 129, 57)} onclick={menuPlay} aria-label="Play"></button>
      <button class="absolute" style={frame(93, 170, 118, 60)} onclick={menuChooseShow} aria-label="Choose level"></button>
      <button class="absolute" style={frame(93, 268, 129, 60)} onclick={() => { helpPage = 1; view = "help"; }} aria-label="How to"></button>
      <button class="absolute" style={frame(86, 362, 142, 57)} onclick={() => (view = "credits")} aria-label="Credits"></button>
      <button class="absolute" style={frame(0, 430, 50, 50)} onclick={nextControl} aria-label="Control: {control}">
        <img src={imageUrl(control === "touch" ? "control_touch" : control === "tilt" ? "control_accel" : "control_dpad")} alt="" draggable="false"
          class="absolute" style={centred([0, 0, 50, 50], SIZE.control)} />
      </button>
      <button class="absolute" style={frame(270, 430, 50, 50)} onclick={() => setAudio(!audioOn)} aria-label={audioOn ? "Audio off" : "Audio on"}>
        <img src={imageUrl(audioOn ? "audio_on" : "audio_off")} alt="" draggable="false" class="absolute" style={centred([0, 0, 50, 50], SIZE.audio)} />
      </button>
      <!-- not in the 2010 app: the way back to the site -->
      <button class="absolute flex items-center justify-center rounded-full bg-black/35 text-lg leading-none text-white" style={frame(6, 6, 30, 30)}
        onclick={onLeave} aria-label={i18n.t("backToSite")} title={i18n.t("backToSite")}>‹</button>
    </div>

    {#if view === "choose"}
      <div class="absolute inset-0" transition:fly={{ y: -480, ...MENU }}>
        {#if baseLevel > 0}
          <img src={imageUrl("choose-level-back")} alt="" draggable="false" class="absolute inset-0 h-[480px] w-[320px]" />
        {/if}
        {#if baseLevel + 5 < count}
          <img src={imageUrl("choose-level-forward")} alt="" draggable="false" class="absolute inset-0 h-[480px] w-[320px]" />
        {/if}
        <img src={imageUrl("choose-level-multi")} alt="" draggable="false" class="absolute inset-0 h-[480px] w-[320px]" />
        <img src={imageUrl(`choose-level-${groups[baseLevel / 5]}`)} alt="" draggable="false" class="absolute inset-0 h-[480px] w-[320px]" />
        {#if baseLevel > 0}
          <button class="absolute" style={frame(5, 137, 58, 56)} onclick={() => moveBase(-5)} aria-label="Previous levels"></button>
          <button class="absolute" style={frame(8, 212, 58, 53)} onclick={() => moveBase(-20)} aria-label="20 levels back"></button>
        {/if}
        {#if baseLevel + 5 < count}
          <button class="absolute" style={frame(252, 135, 64, 56)} onclick={() => moveBase(5)} aria-label="Next levels"></button>
          <button class="absolute" style={frame(245, 209, 64, 56)} onclick={() => moveBase(20)} aria-label="20 levels forward"></button>
        {/if}
        <button class="absolute" style={frame(29, 345, 75, 52)} onclick={() => (difficulty = 1)} aria-label="Easy" aria-pressed={difficulty === 1}></button>
        <button class="absolute" style={frame(107, 345, 114, 53)} onclick={() => (difficulty = 2)} aria-label="Normal" aria-pressed={difficulty === 2}></button>
        <button class="absolute" style={frame(223, 349, 76, 55)} onclick={() => (difficulty = 3)} aria-label="Hard" aria-pressed={difficulty === 3}></button>
        <button class="absolute" style={frame(141, 415, 60, 57)} onclick={() => (view = "main")} aria-label="Back"></button>
        <!-- the tick of easy fills its frame (aspect fit), the other two are centred -->
        {#if difficulty === 1}
          <img src={imageUrl("tick")} alt="" draggable="false" class="pointer-events-none absolute object-contain" style={frame(48, 354, 36, 33)} />
        {:else if difficulty === 2}
          <img src={imageUrl("tick")} alt="" draggable="false" class="pointer-events-none absolute" style={centred([145, 355, 36, 33], SIZE.tick)} />
        {:else}
          <img src={imageUrl("tick")} alt="" draggable="false" class="pointer-events-none absolute" style={centred([238, 360, 36, 33], SIZE.tick)} />
        {/if}
        {#each rows as r, i (i)}
          {#if r.label !== null}
            <div class="pointer-events-none absolute flex items-center justify-center whitespace-pre"
              style="{frame(recordFrames[i][0], recordFrames[i][1], 71, 26)}; {recordStyle(r.label)}">{r.label}</div>
          {/if}
          {#if r.locked}
            <img src={imageUrl("locked")} alt="" draggable="false" class="pointer-events-none absolute" style={centred([lockedFrames[i][0], lockedFrames[i][1], 47, 59], SIZE.locked)} />
          {/if}
          {#if r.medal}
            <img src={imageUrl(`medal_${r.medal}`)} alt={r.medal} draggable="false" class="pointer-events-none absolute" style={centred([medalFrames[i][0], medalFrames[i][1], 38, 52], SIZE.medal)} />
          {/if}
          <button class="absolute" style={frame(...chooseButtons[i])} onclick={() => menuChooseStart(i + 1)}
            aria-label="Level {baseLevel + i + 1}{r.locked ? ' (locked)' : ''}"></button>
        {/each}
      </div>
    {/if}

    {#if view === "credits"}
      <div class="absolute inset-0 text-white" transition:fly={{ x: -320, ...MENU }}>
        <img src={imageUrl("credits")} alt="" draggable="false" class="absolute inset-0 h-[480px] w-[320px]" />
        <div class="absolute flex items-center text-[18px] font-bold" style={frame(251, 101, 29, 22)}>2.0</div>
        <div class="absolute flex items-center text-[13px]" style={frame(47, 134, 60, 21)}>Designers</div>
        <div class="absolute flex items-center text-[14px] font-bold whitespace-nowrap" style={frame(130, 125, 114, 21)}>Gianluca Guarini</div>
        <div class="absolute flex items-center text-[14px] font-bold whitespace-nowrap" style={frame(130, 144, 108, 21)}>Tiziana Pinciroli</div>
        <div class="absolute flex items-center text-[13px]" style={frame(47, 177, 66, 21)}>Developers</div>
        <div class="absolute flex items-center text-[14px] font-bold whitespace-nowrap" style={frame(130, 168, 103, 21)}>Fabrizio Ferrari</div>
        <div class="absolute flex items-center text-[14px] font-bold whitespace-nowrap" style={frame(130, 188, 96, 21)}>Giuseppe Neri</div>
        <!-- the 2010 mail address no longer exists: shown, not linked -->
        <div class="absolute flex items-center justify-center text-[14px] font-bold text-[#000081]" style={frame(78, 213, 145, 25)}>game@iflokapp.com</div>
        <div class="absolute flex items-center text-[13px] whitespace-nowrap" style={frame(67, 237, 75, 21)}>sounds from</div>
        <a class="absolute flex items-center justify-center text-[13px] text-[#000081]" style={frame(135, 233, 109, 30)}
          href="https://freesound.org/people/dobroide/" target="_blank" rel="noopener noreferrer">freesounds.org</a>
        <div class="absolute flex items-center text-[13px] whitespace-nowrap" style={frame(54, 252, 88, 21)}>licensed under</div>
        <a class="absolute flex items-center justify-center text-[13px] text-[#000081]" style={frame(135, 246, 132, 37)}
          href="https://creativecommons.org/licenses/sampling+/1.0/" target="_blank" rel="noopener noreferrer">Creative Commons</a>
        <div class="absolute flex items-center justify-center text-[13px]" style={frame(120, 277, 67, 21)}>follow us</div>
        <!-- the 2010 site is now this site; Twitter and Facebook pages are gone: shown, not linked -->
        <button class="absolute" style={frame(27, 302, 57, 57)} onclick={onLeave} aria-label={i18n.t("backToSite")}>
          <img src={imageUrl("iflok_site")} alt="" draggable="false" class="h-full w-full" />
        </button>
        <img src={imageUrl("twitter")} alt="Twitter" draggable="false" class="absolute" style={frame(92, 302, 57, 57)} />
        <img src={imageUrl("facebook")} alt="Facebook" draggable="false" class="absolute" style={frame(157, 303, 57, 57)} />
        <a class="absolute" style={frame(222, 302, 57, 57)} href="https://www.youtube.com/user/iflokapp" target="_blank" rel="noopener noreferrer" aria-label="YouTube">
          <img src={imageUrl("youtube")} alt="" draggable="false" class="h-full w-full" />
        </a>
        <button class="absolute" style={frame(120, 400, 67, 58)} onclick={() => (view = "main")} aria-label="Back"></button>
      </div>
    {/if}

    {#if view === "help"}
      <button class="absolute inset-0 overflow-hidden" onclick={menuHelpHide} aria-label="How to play, page {helpPage} of 3">
        {#key helpPage}
          <img src={imageUrl(`help${helpPage}`)} alt="" draggable="false" class="absolute inset-0 h-[480px] w-[320px]"
            in:fly={{ x: 320, ...MENU }} out:fly|global={{ x: -320, ...MENU }} />
        {/key}
      </button>
    {/if}

    {#if view === "launch"}
      <img src={imageUrl("Default")} alt={i18n.t("loading")} draggable="false" class="absolute inset-0 h-[480px] w-[320px]" out:fade={{ duration: 200 }} />
    {/if}

    {#if pwa.updateReady && view === "main"}
      <!-- a new version is applied only from the main menu, never during a game -->
      <button class="absolute top-[8px] left-[44px] rounded-full bg-black/60 px-3 py-[6px] text-[11px] text-white" onclick={() => pwa.update()}
        transition:fade={{ duration: 200 }}>{i18n.t("updateReady")} <b class="underline">{i18n.t("updateNow")}</b></button>
    {/if}

    {#if notice}
      <button class="absolute inset-x-4 top-4 rounded-lg bg-black/75 p-3 text-left text-[13px] text-white" onclick={() => (notice = "")}
        transition:fade={{ duration: 200 }}>{notice}</button>
    {/if}
  </div>
</div>
