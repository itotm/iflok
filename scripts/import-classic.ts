// Imports the 2010 game from the archive repository (iflok-archivio):
// - converts the level database (progetto/iFlok.db) into
//   packages/engine/levels/classic.json, keeping every value unchanged;
// - converts the images of the levels and menus to WebP (Retina size, level
//   pictures cropped) and the sounds to MP3 in apps/web/public/classic/;
// - converts the 2010 presentation video to MP4 for the start page.
//
//   node scripts/import-classic.ts [path of iflok-archivio]
//
// Default path: ../iflok-archivio next to this repository, or $IFLOK_ARCHIVE.
// Needs Node.js >= 22.18 (node:sqlite), ImageMagick (magick) for the images
// and ffmpeg for sounds and video.

import { DatabaseSync } from "node:sqlite";
import { copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { ActorImages, Catalog, Level, LevelPack, SheepParams } from "../packages/engine/src/level.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const archive = resolve(process.argv[2] ?? process.env.IFLOK_ARCHIVE ?? join(root, "..", "iflok-archivio"));
const project = join(archive, "progetto");
if (!existsSync(join(project, "iFlok.db"))) {
  console.error(`iFlok.db not found in ${project}: pass the path of iflok-archivio`);
  process.exit(1);
}

type Row = Record<string, string | number | null>;
const db = new DatabaseSync(join(project, "iFlok.db"), { readOnly: true });
const all = (sql: string, ...params: (string | number)[]): Row[] => db.prepare(sql).all(...params) as Row[];
const num = (v: unknown): number => (v === null || v === undefined || v === "" ? 0 : Number(v));
const str = (v: unknown): string => (v === null || v === undefined ? "" : String(v));
const id = (v: unknown): string => String(num(v));

// ---- catalog -------------------------------------------------------------

const images = (r: Row): ActorImages => ({
  body: str(r.ImageBody), bodyUnderwater: str(r.ImageBodyUnderwater), head: str(r.ImageHead), shadow: str(r.ImageShadow),
});

const paramsOf = (r: Row): SheepParams => ({
  randomMultiplier: num(r.RandomMultiplier), modulusVariance: num(r.ModulusVariance),
  modulusSaturation: num(r.ModulusSaturation), modulusThreshold: num(r.ModulusThreshold),
  speedMultiplier: num(r.SpeedMultiplier), inertiaMultiplier: num(r.InertiaMultiplier),
  orientationVariance: num(r.OrientationVariance), orientationSaturation: num(r.OrientationSaturation),
  orientationThreshold: num(r.OrientationThreshold), orientationSpeedMultiplier: num(r.OrientationSpeedMultiplier),
  dogMultiplier: num(r.DogMultiplier), flockWeight: num(r.FlockWeight), flockMultiplier: num(r.FlockMultiplier),
  nearFlockCoefficient: num(r.NearFlockCoefficient), nearFlockExponent: num(r.NearFlockExponent),
  nearFlockEffectDistance: num(r.NearFlockEffectDistance), farFlockCoefficient: num(r.FarFlockCoefficient),
  farFlockExponent: num(r.FarFlockExponent), farFlockEffectDistance: num(r.FarFlockEffectDistance),
  wolfMultiplier: num(r.WolfMultiplier), dangerMultiplier: num(r.DangerMultiplier),
  foodMultiplier: num(r.FoodMultiplier), obstacleMultiplier: num(r.ObstacleMultiplier),
});

const catalog: Catalog = {
  sheep: {}, dogs: {}, obstacles: {}, foods: {}, dangers: {}, muds: {}, sliders: {},
  objectiveMultiplier: [0, 0, 0], animations: {},
};

for (const r of all("SELECT * FROM SheepType ORDER BY ID")) {
  const rows = all("SELECT * FROM SheepParameter WHERE SheepType = ? ORDER BY Difficulty", num(r.ID));
  const byDiff = [1, 2, 3].map((d) => rows.find((p) => num(p.Difficulty) === d));
  catalog.sheep[id(r.ID)] = {
    name: str(r.Name), r: num(r.R), big: num(r.FlagBig) === 1, movingObstacle: num(r.FlagMovingObstacle) === 1,
    images: images(r), sounds: [str(r.Sound1), str(r.Sound2), str(r.Sound3)],
    playSoundProbability: num(r.PlaySoundProbability), playSoundNearDogProbability: num(r.PlaySoundNearDogProbability),
    soundNearDogDistance: num(r.SoundNearDogDistance),
    params: byDiff.every(Boolean) ? (byDiff.map((p) => paramsOf(p!)) as [SheepParams, SheepParams, SheepParams]) : null,
  };
}
for (const r of all("SELECT * FROM DogType ORDER BY ID")) {
  catalog.dogs[id(r.ID)] = {
    name: str(r.Name), r: num(r.R), multiplier: num(r.Multiplier), exponent: num(r.Exponent),
    linearSpeed: num(r.LinearSpeed), angularSpeed: num(r.AngularSpeed), effectDistance: num(r.EffectDistance),
    images: images(r), sounds: [str(r.Sound1), str(r.Sound2), str(r.Sound3)],
    playSoundProbability: num(r.PlaySoundProbability), playSoundNearSheepProbability: num(r.PlaySoundNearSheepProbability),
    soundNearSheepDistance: num(r.SoundNearSheepDistance),
  };
}
const fields = (table: string, target: Record<string, { multiplier: number; exponent: number; effectDistance: number }>) => {
  for (const r of all(`SELECT * FROM ${table}`)) {
    target[id(r.ID)] = { multiplier: num(r.Multiplier), exponent: num(r.Exponent), effectDistance: num(r.EffectDistance) };
  }
};
fields("ObstacleType", catalog.obstacles);
fields("FoodType", catalog.foods);
fields("DangerType", catalog.dangers);
for (const r of all("SELECT * FROM MudType")) catalog.muds[id(r.ID)] = { speedMultiplier: num(r.SpeedMultiplier) };
for (const r of all("SELECT * FROM SliderType")) catalog.sliders[id(r.ID)] = { strength: num(r.Strength), effectDistance: num(r.EffectDistance) };
for (const r of all("SELECT * FROM ObjectiveType")) catalog.objectiveMultiplier[num(r.Difficulty) - 1] = num(r.Multiplier);
for (const a of all("SELECT * FROM Animation")) {
  catalog.animations[id(a.ID)] = {
    size: { x: num(a.SizeX), y: num(a.SizeY) },
    frames: all("SELECT Image FROM Frame WHERE Animation = ? ORDER BY FrameOrder", num(a.ID)).map((f) => str(f.Image)),
  };
}

// ---- levels ---------------------------------------------------------------

const levels: Level[] = [];
for (const r of all("SELECT Level.*, LevelType.* , Level.ID AS LID, Level.Name AS LName FROM Level JOIN LevelType ON Level.LevelType = LevelType.ID ORDER BY LevelNumber")) {
  const L = num(r.LID);
  const rows = (table: string) => all(`SELECT * FROM ${table} WHERE Level = ? ORDER BY ID`, L);
  const upper = (x: Row) => num(x.FlagUpper) === 1;
  const seg = (x: Row) => ({ x1: num(x.X1), y1: num(x.Y1), x2: num(x.X2), y2: num(x.Y2) });
  levels.push({
    id: id(L),
    number: num(r.LevelNumber),
    name: str(r.LName),
    size: { x: num(r.SizeX), y: num(r.SizeY) },
    offset: { x: num(r.OffsetX), y: num(r.OffsetY) },
    images: { background: str(r.ImageBackground), top: str(r.ImageTop) },
    sounds: { background: str(r.SoundBackground) },
    timeForGold: [num(r.TimeForGold1), num(r.TimeForGold2), num(r.TimeForGold3)],
    shadowOffset: { x: num(r.ShadowOffsetX), y: num(r.ShadowOffsetY) },
    rain: { enabled: num(r.RainEnabled) === 1, density: num(r.RainDensity) },
    style: {
      borderExponent: num(r.BorderExponent), borderMultiplier: num(r.BorderMultiplier), borderEffectDistance: num(r.BorderEffectDistance),
      images: { timer: str(r.ImageTimer), sheepArrow: str(r.ImageSheepArrow), objectiveArrow: str(r.ImageObjectiveArrow) },
      sounds: { timer: str(r.SoundTimer) },
      timer: {
        x: num(r.TimerX), y: num(r.TimerY), totalR: num(r.TimerTotalTimeR), totalWidth: num(r.TimerTotalTimeWidth),
        objectiveR: num(r.TimerObjectiveTimeR), objectiveWidth: num(r.TimerObjectiveTimeWidth),
      },
    },
    sheep: rows("Sheep").map((x) => ({ x: num(x.X), y: num(x.Y), type: id(x.SheepType), upper: upper(x) })),
    dogs: rows("Dog").map((x) => ({ x: num(x.X), y: num(x.Y), type: id(x.DogType), upper: upper(x) })),
    linearObstacles: rows("LinearObstacle").map((x) => ({ ...seg(x), type: id(x.ObstacleType), upper: upper(x) })),
    circularObstacles: rows("CircularObstacle").map((x) => ({ x: num(x.X), y: num(x.Y), r: num(x.R), type: id(x.ObstacleType), upper: upper(x) })),
    dangers: rows("Danger").map((x) => ({ ...seg(x), type: id(x.DangerType), upper: upper(x) })),
    foods: rows("Food").map((x) => ({ x: num(x.X), y: num(x.Y), r: num(x.R), type: id(x.FoodType), upper: upper(x) })),
    muds: rows("Mud").map((x) => ({ x: num(x.X), y: num(x.Y), r: num(x.R), type: id(x.MudType), upper: upper(x), underwater: num(x.FlagUnderwater) === 1 })),
    objectives: rows("Objective").map((x) => ({ x: num(x.X), y: num(x.Y), r: num(x.R) })),
    sliders: rows("Slider").map((x) => ({ ...seg(x), type: id(x.SliderType), upper: upper(x), underwater: num(x.FlagUnderwater) === 1 })),
    gates: rows("Gate").map(seg),
    statics: rows("StaticObject").map((x) => ({ x: num(x.X), y: num(x.Y), z: num(x.ZIndex) as 0 | 1 | 2, animation: id(x.Animation) })),
    bonuses: rows("Bonus").map((x) => ({
      upper: upper(x), type: num(x.BonusType), showProbability: num(x.ShowProbability), animation: id(x.Animation),
      points: [1, 2, 3, 4, 5].map((i) => ({ x: num(x[`X${i}`]), y: num(x[`Y${i}`]) })),
    })),
    decorations: [],
  });
}

const pack: LevelPack = { format: "iflok-levels", version: 1, name: "iFlok 2.0 (2010)", catalog, levels };
const out = join(root, "packages", "engine", "levels", "classic.json");
writeFileSync(out, JSON.stringify(pack) + "\n");
console.log(`${levels.length} levels -> ${out}`);

// ---- assets ---------------------------------------------------------------

// the images of the game and of its menus (MainWindow.xib), sounds included
const menuImages = [
  "Default", "main", "mainMenu", "credits", "pauseMenu", "help1", "help2", "help3", "allunlocked", "dpad_indicator",
  "choose-level-multi", "choose-level-back", "choose-level-forward",
  ...["1-5", "6-10", "11-15", "16-20", "21-25", "26-30", "31-35", "36-40"].map((r) => `choose-level-${r}`),
  "success", "success_menu", "success_stamp", "fail", "fail_menu", "fail_stamp", "newrecord",
  "medal_success_gold", "medal_success_silver", "medal_success_bronze", "medal_gold", "medal_silver", "medal_bronze",
  "locked", "tick", "pause", "restart", "audio_on", "audio_off", "control_touch", "control_dpad", "control_accel",
  "iflok_site", "twitter", "facebook", "youtube",
];
const imageNames = new Set<string>(menuImages.map((n) => `${n}.png`));
const soundNames = new Set<string>(["stamp", "bonus1", "bonus1off", "menu", "allunlocked"]);
const addActor = (t: { images: ActorImages; sounds: string[] }) => {
  for (const v of Object.values(t.images)) if (v) imageNames.add(v);
  for (const s of t.sounds) if (s) soundNames.add(s);
};
Object.values(catalog.sheep).forEach(addActor);
Object.values(catalog.dogs).forEach(addActor);
for (const a of Object.values(catalog.animations)) a.frames.forEach((f) => imageNames.add(f));
// level images are power-of-two textures with the level in the top-left corner: they are cropped to the level
const levelSize = new Map<string, { x: number; y: number }>();
for (const l of levels) {
  for (const v of [l.images.background, l.images.top]) {
    if (!v) continue;
    const old = levelSize.get(v);
    levelSize.set(v, { x: Math.max(old?.x ?? 0, l.size.x), y: Math.max(old?.y ?? 0, l.size.y) });
  }
  for (const v of [l.images.background, l.images.top, ...Object.values(l.style.images)]) if (v) imageNames.add(v);
  for (const v of [l.sounds.background, l.style.sounds.timer]) if (v) soundNames.add(v);
}

const imgDir = join(root, "apps", "web", "public", "classic", "img");
const sndDir = join(root, "apps", "web", "public", "classic", "snd");
rmSync(imgDir, { recursive: true, force: true }); // generated: only what is imported now stays
mkdirSync(imgDir, { recursive: true });
mkdirSync(sndDir, { recursive: true });

const find = (name: string, dirs: string[]): string | null => {
  for (const d of dirs) {
    const p = join(project, d, name);
    if (existsSync(p)) return p;
  }
  return null;
};
// Only the Retina (@2x) images, in WebP: every phone and tablet has a dense
// screen, and on a PC the 320×480 game is drawn enlarged anyway. Drawings with
// few colours (sprites, icons, buttons) stay lossless; level pictures and the
// large menu drawings are lossy, at a quality where no difference shows.
const lossy = (name: string) => levelSize.has(name) || /^(Default|main|mainMenu|credits|pauseMenu|help\d|allunlocked|success|fail|choose-level-(multi|back|forward)|windmill\d+)\.png$/.test(name);
const missing: string[] = [];
for (const name of [...imageNames].sort()) {
  const src = find(name.replace(/\.png$/, "@2x.png"), ["Usate/Resized", "Usate"]);
  if (!src) {
    missing.push(name);
    continue;
  }
  const size = levelSize.get(name);
  const args = [src, ...(size ? ["-crop", `${size.x * 2}x${size.y * 2}+0+0`, "+repage"] : []),
    ...(lossy(name) ? ["-quality", "84", "-define", "webp:method=6"] : ["-define", "webp:lossless=true", "-define", "webp:method=6"]),
    join(imgDir, name.replace(/\.png$/, ".webp"))];
  execFileSync("magick", args);
}
for (const name of [...soundNames].sort()) {
  const dest = join(sndDir, `${name}.mp3`);
  const mp3 = find(`${name}.mp3`, ["Suoni", "Usate"]);
  const wav = find(`${name}.wav`, ["Suoni"]);
  if (mp3) copyFileSync(mp3, dest);
  else if (wav) execFileSync("ffmpeg", ["-v", "error", "-y", "-i", wav, "-codec:a", "libmp3lame", "-q:a", "4", dest]);
  else missing.push(`${name} (sound)`);
}
// icons and the pictures of the 2010 site, for the start page and the installed app
const siteDir = join(root, "apps", "web", "public", "classic", "site");
mkdirSync(siteDir, { recursive: true });
const extra: [string, string][] = [
  ["icone/icon_128.png", "icon-128.png"],
  ["icone/icon_big.png", "icon-512.png"],
  ["icone/logo-gioco-512x512-v2.png", "logo.png"],
  ...[1, 2, 3, 4].map((i): [string, string] => [`Sito/SitoDefinitivo_1.0/screenshot${i}.png`, `screenshot${i}.png`]),
  ["Sito/SitoDefinitivo_1.0/header2.png", "header.png"],
];
for (const [src, dest] of extra) {
  const p = join(project, src);
  if (existsSync(p)) copyFileSync(p, join(siteDir, dest));
  else missing.push(src);
}
// icons of the installed app: 192 for Android, 180 for iOS, and a "maskable"
// one where the sheep stays inside the safe circle (80%) on the same green
const icon = join(siteDir, "icon-512.png");
if (existsSync(icon)) {
  execFileSync("magick", [icon, "-resize", "192x192", join(siteDir, "icon-192.png")]);
  execFileSync("magick", [icon, "-resize", "180x180", join(siteDir, "apple-touch-icon.png")]);
  execFileSync("magick", [icon, "-resize", "384x384", "-background", "srgb(101,157,55)", "-gravity", "center", "-extent", "512x512",
    join(siteDir, "icon-maskable-512.png")]);
}

// the 2010 presentation video (gameplay in the iPhone simulator), for the start page:
// H.264 + AAC in MP4, playable everywhere, and its first frame as poster
const video = join(archive, "grafica", "Gianlu", "presentazione", "iFLok presentazione.mov");
if (existsSync(video)) {
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", video, "-c:v", "libx264", "-preset", "slow", "-crf", "26",
    "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", join(siteDir, "presentazione.mp4")]);
  execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", "1", "-i", video, "-frames:v", "1", "-q:v", "4",
    join(siteDir, "presentazione.jpg")]);
} else missing.push("iFLok presentazione.mov");

console.log(`${imageNames.size} images, ${soundNames.size} sounds -> apps/web/public/classic`);
if (missing.length) console.log(`missing: ${missing.join(", ")}`);
