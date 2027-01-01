// The 40 levels of the modern campaign, as they are designed: each one is a
// short list of gestures, the same ones the editor has. modern-levels.ts
// turns them into packages/engine/levels/modern.json.
//
// Each level has something the ones before it do not have, and the field
// grows from one screen to the largest one. The seeds of the shapes come from
// the number of the level and of the element, so the result is always the same.
// The flowers on the grass are scattered at the end, where nothing else is.

import { modern, type Point } from "../packages/engine/src/index.ts";

type Kind = modern.ElementKind;
type Xy = [number, number];
const rad = (deg: number): number => (deg * Math.PI) / 180;
const pts = (l: Xy[]): Point[] => l.map(([x, y]) => ({ x, y }));

/** directions, in degrees: where the entrance of a pen is, where an animal looks */
export const E = 0;
export const S = 90;
export const W = 180;
export const N = 270;

export class Field {
  elements: unknown[] = [];
  animals: { kind: modern.AnimalKind; x: number; y: number; a: number; v?: number; pen?: boolean }[] = [];
  dogs: { x: number; y: number; a: number }[] = [];
  bonuses: { points: Point[] }[] = [];
  readonly n: number;
  constructor(n: number) {
    this.n = n;
  }

  add(kind: Kind, p: Record<string, unknown>, shape?: number): this {
    const id = this.elements.length + 1;
    this.elements.push({ id, kind, shape: shape ?? this.n * 1009 + id * 37, look: this.n * 503 + id * 91, p });
    return this;
  }

  pen(x: number, y: number, r: number, towards: number, o = 60) { return this.add("pen", { x, y, r, a: rad(towards), o }); }
  tree(sp: modern.TreeSpecies, ...list: [number, number, number][]) {
    for (const [x, y, r] of list) this.add("tree", { x, y, r, sp });
    return this;
  }
  wood(sp: modern.TreeSpecies, line: Xy[], w: number, rmin = 18, rmax = 32) { return this.add("wood", { pts: pts(line), w, rmin, rmax, sp, gap: 30 }); }
  rock(...list: [number, number, number][]) {
    for (const [x, y, r] of list) this.add("rock", { x, y, r });
    return this;
  }
  rocks(line: Xy[], w = 50, rmin = 6, rmax = 22) { return this.add("rocks", { pts: pts(line), w, rmin, rmax, gap: 30 }); }
  flowers(line: Xy[], w = 60) { return this.add("flowers", { pts: pts(line), w, rmin: 3, rmax: 7 }); }
  wall(...line: Xy[]) { return this.add("wall", { pts: pts(line), sharp: true, w: 22 }); }
  fence(...line: Xy[]) { return this.add("fence", { pts: pts(line), sharp: true }); }
  hedge(...line: Xy[]) { return this.add("hedge", { pts: pts(line), sharp: true }); }
  /** a hedge, a wall or a fence drawn freehand */
  curve(kind: "wall" | "fence" | "hedge", ...line: Xy[]) { return this.add(kind, { pts: pts(line), ...(kind === "wall" ? { w: 22 } : {}) }); }
  stream(force: number, ...line: Xy[]) { return this.add("stream", { pts: pts(line), force }); }
  pond(x: number, y: number, r: number) { return this.add("pond", { x, y, r }); }
  ponds(line: Xy[], w: number) { return this.add("pond", { pts: pts(line), w }); }
  mud(x: number, y: number, r: number) { return this.add("mud", { x, y, r }); }
  muds(line: Xy[], w: number) { return this.add("mud", { pts: pts(line), w }); }
  /** hay the flock is greedy for */
  food(x: number, y: number, r = 16) { return this.add("hay", { x, y, r, food: 20 }); }
  /** hay for show: only before the level where the players learn that it draws the flock */
  hay(...list: [number, number, number][]) {
    if (this.n >= 8) return this;
    for (const [x, y, r] of list) this.add("hay", { x, y, r });
    return this;
  }
  round(kind: "mill" | "barn" | "well" | "trough" | "cart" | "scarecrow" | "sign", x: number, y: number, r: number, turn = 0) { return this.add(kind, { x, y, r, rot: rad(turn) }); }
  bridge(a: Xy, b: Xy, w = 54) { return this.add("bridge", { pts: pts([a, b]), w }); }
  log(a: Xy, b: Xy) { return this.add("log", { pts: pts([a, b]) }); }
  washing(a: Xy, b: Xy) { return this.add("washing", { pts: pts([a, b]) }); }
  hives(...line: Xy[]) { return this.add("hives", { pts: pts(line), rmin: 9, rmax: 11 }); }
  pumpkins(line: Xy[], w = 50) { return this.add("pumpkins", { pts: pts(line), w, rmin: 8, rmax: 12 }); }

  one(kind: modern.AnimalKind, x: number, y: number, a = 0, more: { v?: number; pen?: boolean } = {}) {
    this.animals.push({ kind, x, y, a: rad(a), ...more });
    return this;
  }
  /** n animals close together round a point */
  flock(kind: modern.AnimalKind, n: number, x: number, y: number, gap = 27, more: { v?: number; pen?: boolean } = {}) {
    for (let i = 0; i < n; i++) {
      const d = gap * Math.sqrt(i) * 0.95;
      const t = i * 2.39996 + this.n;
      this.one(kind, Math.round(x + d * Math.cos(t)), Math.round(y + d * Math.sin(t)), (this.n * 47 + i * 83) % 360, more);
    }
    return this;
  }
  dog(x: number, y: number, a = N) {
    this.dogs.push({ x, y, a: rad(a) });
    return this;
  }
  bone(...five: Xy[]) {
    this.bonuses.push({ points: pts(five) });
    return this;
  }
}

export interface Design {
  /** the name and a line about what is new, in Italian and in English */
  it: [string, string];
  en: [string, string];
  size: Xy;
  music: number;
  make: (f: Field) => unknown;
}

const wolf = (f: Field, x: number, y: number, hungry = false) => f.one("wolf", x, y, W, { v: hungry ? 1 : 0 });

export const DESIGNS: Design[] = [
  {
    it: ["Il primo prato", "Corri dietro alle pecore: scappano dal cane. Portale tutte nel recinto."],
    en: ["The First Meadow", "Run behind the sheep: they flee from the dog. Get them all into the pen."],
    size: [320, 480], music: 1,
    make: (f) => f.pen(250, 92, 58, 60, 58).tree("broad", [42, 52, 26], [90, 90, 20], [30, 290, 22], [292, 340, 24])
      .flowers([[60, 220], [110, 200]], 50).flowers([[230, 260], [280, 240]], 40)
      .flock("sheep", 4, 85, 385).dog(225, 430),
  },
  {
    it: ["Di lato", "L'entrata del recinto non è sempre dalla tua parte."],
    en: ["Side Gate", "The gate of the pen is not always on your side."],
    size: [320, 480], music: 1,
    make: (f) => f.pen(232, 120, 62, W, 62).log([60, 232], [128, 248]).tree("broad", [40, 60, 28], [285, 250, 24], [262, 282, 20], [30, 420, 24])
      .flowers([[180, 250], [220, 320]], 40).round("sign", 120, 205, 20)
      .flock("sheep", 5, 130, 335).dog(250, 425),
  },
  {
    it: ["Sassi", "I sassi non si attraversano: girateci intorno."],
    en: ["Stones", "Nobody goes through the stones: go round them."],
    size: [480, 480], music: 1,
    make: (f) => f.pen(390, 105, 62, 135, 62).rocks([[120, 200], [270, 260]], 46, 8, 22).rock([345, 330, 24], [378, 352, 15], [60, 330, 16], [210, 70, 20])
      .tree("broad", [40, 40, 28], [440, 250, 24], [30, 440, 26])
      .flowers([[250, 380], [300, 420]], 50)
      .flock("sheep", 5, 120, 110).dog(240, 420),
  },
  {
    it: ["Tra gli alberi", "Sotto le chiome si passa, attraverso i tronchi no."],
    en: ["Through the Trees", "You can go under the crowns, but not through the trunks."],
    size: [480, 560], music: 1,
    make: (f) => f.pen(240, 100, 64, S, 62).wood("broad", [[10, 265], [165, 285]], 80).wood("broad", [[320, 280], [475, 262]], 80)
      .tree("broad", [60, 60, 30], [425, 70, 28], [440, 480, 26]).flowers([[60, 380], [140, 360]], 50).log([330, 400], [390, 380])
      .flock("sheep", 6, 210, 430).dog(60, 510),
  },
  {
    it: ["Lo steccato", "Una sola apertura: spingi il gregge piano, che non si sparpagli."],
    en: ["The Fence", "Only one opening: push the flock gently, so it does not scatter."],
    size: [480, 640], music: 2,
    make: (f) => f.pen(372, 115, 64, 120, 62).fence([0, 325], [190, 325]).fence([280, 325], [480, 325]).round("sign", 165, 352, 20)
      .tree("broad", [50, 60, 30], [110, 90, 24], [430, 590, 28], [36, 590, 24]).rock([60, 240, 16], [84, 256, 11]).hay([430, 270, 15])
      .flowers([[130, 210], [230, 190]], 60)
      .flock("sheep", 6, 130, 500).dog(390, 540),
  },
  {
    it: ["Pozzanghere", "Nel fango si va piano, anche il cane."],
    en: ["Puddles", "Everybody is slow in the mud, the dog too."],
    size: [560, 560], music: 2,
    make: (f) => f.pen(460, 105, 64, 135, 62).mud(205, 290, 62).mud(330, 210, 46).muds([[370, 360], [450, 400]], 70)
      .tree("broad", [50, 60, 28], [90, 110, 22], [520, 520, 26]).rocks([[250, 470], [320, 490]], 40, 6, 18).flowers([[60, 200], [110, 170]], 50)
      .flock("sheep", 6, 105, 455).dog(40, 330),
  },
  {
    it: ["Il muretto", "Muri di pietra: la strada fa una curva."],
    en: ["The Stone Wall", "Stone walls: the way has a bend in it."],
    size: [560, 640], music: 2,
    make: (f) => f.pen(92, 108, 62, E, 62).wall([0, 235], [370, 235]).wall([200, 425], [560, 425]).tree("broad", [500, 60, 30], [460, 110, 22], [40, 300, 22], [520, 500, 24])
      .rock([300, 330, 18], [322, 346, 12]).round("well", 300, 90, 19).flowers([[420, 300], [500, 330]], 60)
      .flock("sheep", 6, 400, 545).dog(60, 580),
  },
  {
    it: ["Profumo di fieno", "Il fieno attira il gregge, che poi non vuole più andarsene."],
    en: ["The Smell of Hay", "Hay draws the flock, and then it does not want to leave."],
    size: [640, 560], music: 2,
    make: (f) => f.pen(545, 110, 66, 135, 62).food(250, 190).food(420, 390).food(120, 130, 13).round("cart", 330, 470, 24, 70).hay([585, 500, 16], [558, 522, 12])
      .fence([230, 300], [330, 300]).tree("broad", [40, 40, 26], [600, 300, 28], [40, 520, 26]).flowers([[440, 250], [520, 270]], 50)
      .flock("sheep", 7, 130, 380).dog(60, 250),
  },
  {
    it: ["Il ruscello", "La corrente trascina chi lo attraversa."],
    en: ["The Brook", "The current carries away those who cross it."],
    size: [640, 560], music: 3,
    make: (f) => f.pen(520, 105, 66, 150, 62).stream(1, [-20, 330], [160, 290], [330, 310], [480, 270], [660, 285])
      .tree("broad", [60, 60, 30], [110, 100, 24], [590, 420, 28], [560, 460, 22]).rocks([[330, 430], [390, 450]], 40, 6, 18).rock([250, 160, 20])
      .flowers([[200, 220], [300, 210]], 50).log([410, 380], [470, 360])
      .flock("sheep", 7, 130, 450).dog(300, 520),
  },
  {
    it: ["Il ponte", "Un torrente così forte è meglio passarlo sul ponte."],
    en: ["The Bridge", "A torrent this strong is better crossed on the bridge."],
    size: [640, 640], music: 3,
    make: (f) => f.pen(530, 120, 66, 120, 62).stream(3, [350, -20], [320, 160], [335, 330], [310, 500], [330, 660]).bridge([272, 335], [394, 330], 62)
      .rocks([[250, 220], [262, 265]], 30, 8, 18).rocks([[250, 410], [256, 450]], 30, 8, 18).tree("broad", [60, 60, 30], [120, 90, 24], [590, 560, 30], [540, 590, 22])
      .wood("fir", [[440, 470], [500, 440]], 60, 16, 26).flowers([[90, 200], [160, 240]], 60)
      .flock("sheep", 7, 115, 440).dog(60, 590),
  },
  {
    it: ["La chioccia", "Galline e pulcini: piccoli, e sempre in giro."],
    en: ["Mother Hen", "Hens and chicks: small, and always wandering."],
    size: [560, 640], music: 3,
    make: (f) => f.pen(440, 130, 58, 150, 44).round("barn", 250, 80, 42).hives([60, 90], [130, 90]).fence([190, 300], [360, 300]).fence([360, 300], [360, 400])
      .pumpkins([[90, 210], [140, 230]], 50).round("trough", 250, 380, 20).tree("broad", [500, 560, 30], [50, 590, 26]).flowers([[420, 440], [500, 420]], 60)
      .flock("hen-white", 3, 150, 440, 24).flock("hen-brown", 2, 250, 480, 24).one("rooster", 90, 480).flock("chick", 4, 190, 540, 15).dog(420, 590),
  },
  {
    it: ["Lo stagno delle anatre", "Le anatre nuotano, le pecore e il cane arrancano."],
    en: ["Duck Pond", "Ducks swim; the sheep and the dog wade."],
    size: [720, 640], music: 3,
    make: (f) => f.pen(600, 120, 62, 135, 58).pond(340, 320, 120).ponds([[440, 420], [500, 480]], 70).rocks([[200, 200], [240, 190]], 40, 6, 20).tree("broad", [60, 60, 30], [660, 420, 30], [630, 470, 22])
      .wood("broad", [[60, 300], [50, 380]], 60, 16, 26).round("sign", 240, 470, 20).flowers([[430, 130], [500, 160]], 60).log([560, 330], [620, 300])
      .flock("duck", 5, 200, 420, 22).flock("sheep", 3, 130, 540).dog(330, 580),
  },
  {
    it: ["Il porcile", "I maiali amano il fango: lì sono più veloci di te."],
    en: ["The Pigsty", "Pigs love the mud: in there they are faster than you."],
    size: [720, 640], music: 4,
    make: (f) => f.pen(600, 130, 78, 150, 72).muds([[250, 260], [380, 330]], 120).mud(150, 440, 60).round("trough", 420, 100, 24).round("barn", 80, 90, 46)
      .fence([470, 400], [470, 560]).fence([470, 400], [600, 400]).food(190, 180, 14).tree("broad", [670, 590, 30], [630, 560, 22], [300, 590, 24])
      .flowers([[550, 300], [640, 320]], 50).flock("pig", 3, 200, 500, 36).flock("pig-spotted", 3, 330, 460, 36).dog(60, 590),
  },
  {
    it: ["La pecora nera", "Le pecore nere non stanno con le altre: vanno prese una per una."],
    en: ["The Black Sheep", "Black sheep keep away from the others: fetch them one by one."],
    size: [720, 720], music: 4,
    make: (f) => f.pen(360, 110, 70, S, 66).curve("wall", [120, 250], [190, 290], [250, 300]).curve("wall", [470, 300], [540, 290], [600, 250]).rocks([[330, 430], [400, 450]], 50, 8, 22)
      .tree("broad", [50, 50, 30], [670, 60, 30], [60, 660, 30], [650, 650, 28], [620, 690, 22]).log([540, 480], [600, 510]).flowers([[130, 430], [200, 420]], 60)
      .flock("sheep", 5, 360, 580).one("blacksheep", 110, 400).one("blacksheep", 620, 420, W).one("blacksheep", 560, 130, W).dog(200, 660),
  },
  {
    it: ["Mucche al pascolo", "Le mucche non vanno spostate: il gregge deve girarci intorno."],
    en: ["Cows in the Way", "The cows are not to be moved: take the flock round them."],
    size: [800, 640], music: 4,
    make: (f) => f.pen(690, 120, 68, 150, 64).fence([300, 0], [300, 190]).fence([300, 430], [300, 640]).rocks([[560, 420], [620, 400]], 50, 8, 22)
      .tree("broad", [60, 60, 30], [740, 560, 32], [700, 590, 22], [100, 100, 22]).round("trough", 420, 540, 26).flowers([[480, 200], [560, 240]], 60)
      .one("cow", 370, 300, W, { v: 0 }).one("cow", 470, 380, N, { v: 1 }).one("cow", 520, 280, E, { v: 2 }).one("cow", 430, 180, S, { v: 0 })
      .flock("sheep", 7, 130, 460).dog(60, 590),
  },
  {
    it: ["Il cortile", "Mulino, fienile, pozzo e panni stesi: c'è poco spazio."],
    en: ["The Farmyard", "Mill, barn, well and washing: there is little room."],
    size: [800, 720], music: 5,
    make: (f) => f.pen(680, 120, 70, 135, 64).round("mill", 180, 150, 32).round("barn", 420, 110, 50).round("well", 330, 330, 20).round("trough", 520, 300, 24, 20).round("cart", 200, 420, 26, 30)
      .washing([420, 450], [560, 430]).hay([500, 190, 15], [352, 190, 13]).hives([40, 300], [40, 380]).fence([620, 320], [800, 320]).fence([300, 560], [460, 560]).round("scarecrow", 660, 520, 30)
      .pumpkins([[700, 480], [740, 560]], 60).tree("broad", [50, 50, 28], [750, 670, 30], [560, 660, 24])
      .flowers([[90, 250], [130, 290]], 50).flock("sheep", 5, 150, 590).flock("lamb", 3, 230, 640, 22).dog(60, 680),
  },
  {
    it: ["Conigli nell'orto", "Un coniglio è più veloce di una pecora e non segue nessuno."],
    en: ["Rabbits in the Garden", "A rabbit is faster than a sheep and follows nobody."],
    size: [720, 720], music: 5,
    make: (f) => f.pen(360, 110, 66, S, 54).hedge([0, 260], [230, 260]).hedge([490, 260], [720, 260]).pumpkins([[120, 420], [240, 440]], 70).pumpkins([[480, 440], [600, 420]], 70)
      .round("scarecrow", 360, 420, 34).round("well", 110, 120, 20).round("cart", 610, 120, 24, 100).tree("broad", [50, 660, 28], [670, 660, 28]).hives([560, 620], [620, 600])
      .flowers([[300, 560], [420, 560]], 60).flock("rabbit", 2, 160, 540, 30).flock("rabbit", 2, 560, 530, 30).one("rabbit", 360, 540).dog(360, 660),
  },
  {
    it: ["Due recinti", "Due greggi, due recinti: scegli tu chi va dove."],
    en: ["Two Pens", "Two flocks, two pens: you choose who goes where."],
    size: [960, 640], music: 1,
    make: (f) => f.pen(120, 110, 66, 60, 62).pen(840, 110, 66, 120, 62).stream(2, [480, -20], [470, 180], [500, 340], [480, 660]).rocks([[250, 300], [320, 320]], 50, 8, 22).rocks([[640, 320], [710, 300]], 50, 8, 22)
      .tree("broad", [300, 80, 28], [660, 70, 28], [60, 580, 28], [900, 580, 30], [860, 610, 22]).wood("broad", [[400, 560], [410, 480]], 60, 16, 26).flowers([[580, 200], [640, 200]], 60)
      .flock("sheep", 5, 200, 500).flock("sheep", 5, 740, 500).dog(400, 380),
  },
  {
    it: ["L'osso", "Dopo mezzo minuto compare un osso: prendilo, vale un minuto in più."],
    en: ["The Bone", "After half a minute a bone appears: take it, it is worth one more minute."],
    size: [960, 720], music: 2,
    make: (f) => f.pen(860, 110, 70, 135, 62).wall([250, 0], [250, 430]).wall([500, 250], [500, 720]).wall([500, 250], [610, 250]).fence([730, 400], [960, 400]).mud(370, 560, 60)
      .tree("broad", [60, 60, 30], [110, 40, 22], [380, 90, 28], [900, 660, 30], [420, 330, 24]).rocks([[620, 560], [680, 590]], 50, 8, 22).round("sign", 300, 480, 20).flowers([[80, 300], [150, 330]], 60)
      .flock("sheep", 8, 120, 180).dog(60, 640).bone([180, 560], [380, 220], [600, 640], [840, 560], [620, 120]),
  },
  {
    it: ["Il giardino delle siepi", "Un giardino di siepi, con un solo cancello alla volta."],
    en: ["The Hedge Garden", "A garden of hedges, one gate at a time."],
    size: [880, 800], music: 3,
    make: (f) => f.pen(440, 400, 76, S, 64).hedge([240, 200], [640, 200], [640, 600], [500, 600]).hedge([240, 200], [240, 600], [380, 600]).hedge([0, 400], [150, 400]).hedge([730, 400], [880, 400])
      .tree("broad", [60, 60, 30], [820, 60, 30], [60, 740, 30], [820, 740, 30]).round("well", 440, 90, 22).flowers([[300, 260], [380, 270]], 50).flowers([[520, 270], [590, 260]], 50).flowers([[300, 530], [320, 440]], 40)
      .round("sign", 400, 660, 20).flock("sheep", 5, 130, 180).flock("sheep", 4, 750, 180).dog(440, 740).bone([440, 150], [80, 500], [800, 500], [440, 690], [190, 680]),
  },
  {
    it: ["Capre tra le rocce", "Le capre corrono, e ognuna per conto suo."],
    en: ["Goats on the Rocks", "Goats run, and each one goes its own way."],
    size: [960, 800], music: 4,
    make: (f) => f.pen(840, 130, 74, 135, 64).rocks([[200, 190], [330, 260], [420, 230]], 70, 10, 34).rocks([[560, 420], [640, 520]], 80, 10, 36).rocks([[260, 520], [330, 600]], 70, 10, 30).rock([560, 150, 34], [600, 190, 20], [820, 430, 30], [780, 660, 28])
      .tree("fir", [60, 60, 28], [110, 50, 22], [900, 720, 30], [860, 750, 24], [60, 430, 24]).flowers([[430, 380], [470, 340]], 50).log([690, 300], [740, 330])
      .flock("goat", 4, 130, 640, 34).flock("goat", 3, 420, 680, 34).dog(60, 750).bone([110, 330], [480, 120], [450, 480], [700, 620], [720, 220]),
  },
  {
    it: ["L'asino testardo", "L'asino teme poco il cane: bisogna andargli vicino."],
    en: ["The Stubborn Donkey", "The donkey is hardly afraid of the dog: get close to it."],
    size: [960, 800], music: 5,
    make: (f) => f.pen(830, 660, 92, W, 92).wall([330, 0], [330, 300]).wall([330, 420], [330, 800]).fence([600, 250], [600, 540]).food(470, 180).round("trough", 150, 120, 28).round("cart", 760, 150, 28, 40).round("barn", 880, 90, 48)
      .tree("broad", [60, 60, 28], [60, 740, 30], [440, 740, 28], [480, 760, 20]).mud(460, 560, 64).flowers([[720, 330], [820, 360]], 70)
      .one("donkey", 130, 330).one("donkey", 200, 480, N).flock("sheep", 4, 120, 620).dog(60, 200).bone([240, 180], [470, 340], [480, 660], [720, 440], [900, 300]),
  },
  {
    it: ["A casa le mucche", "Questa volta anche le mucche vanno nel recinto, che è più grande."],
    en: ["Cows Come Home", "This time the cows go to the pen too, and it is a bigger one."],
    size: [1040, 800], music: 1,
    make: (f) => f.pen(890, 150, 118, 135, 110).fence([420, 0], [420, 280]).fence([420, 440], [420, 800]).pond(640, 560, 80).round("trough", 200, 120, 30).round("barn", 560, 90, 54).hay([640, 60, 16], [650, 92, 12])
      .tree("broad", [60, 60, 30], [60, 740, 30], [110, 750, 22], [980, 740, 32]).rocks([[840, 560], [900, 600]], 50, 8, 24).flowers([[520, 330], [600, 350]], 60)
      .one("cow", 200, 340, E, { v: 0, pen: true }).one("cow", 130, 500, N, { v: 1, pen: true }).one("cow", 270, 560, E, { v: 2, pen: true }).flock("sheep", 4, 130, 220).dog(60, 640)
      .bone([320, 180], [330, 700], [520, 450], [760, 700], [960, 420]),
  },
  {
    it: ["Occhi nel bosco", "Il lupo spaventa il gregge e lo disperde. Ma ha paura del cane."],
    en: ["Eyes in the Wood", "The wolf frightens the flock and scatters it. But it is afraid of the dog."],
    size: [1040, 840], music: 2,
    make: (f) => f.pen(520, 120, 78, S, 66).wood("fir", [[0, 300], [240, 330], [360, 300]], 110, 18, 34).wood("fir", [[690, 300], [820, 330], [1040, 300]], 110, 18, 34).wood("fir", [[900, 560], [960, 700]], 90, 18, 32)
      .tree("fir", [60, 60, 30], [120, 90, 24], [980, 60, 30], [920, 100, 22]).rocks([[300, 560], [370, 590]], 60, 8, 26).log([600, 520], [670, 550]).flowers([[460, 420], [560, 400]], 60)
      .flock("sheep", 8, 190, 690).flock("lamb", 2, 280, 740, 22).dog(60, 560)
      .bone([520, 260], [140, 440], [520, 760], [760, 640], [900, 450])
      && wolf(f, 780, 740),
  },
  {
    it: ["Rami spogli", "D'inverno tra i rami si vede, ma i tronchi ci sono. E i montoni pesano."],
    en: ["Bare Branches", "In winter you can see through the branches, but the trunks are there. And rams are big."],
    size: [1040, 960], music: 3,
    make: (f) => f.pen(130, 130, 80, 45, 68).wood("bare", [[300, 60], [330, 260], [280, 400]], 90, 20, 36).wood("bare", [[40, 520], [200, 560]], 90, 20, 34).wood("bare", [[560, 420], [760, 380], [900, 420]], 100, 20, 36).wood("bare", [[500, 760], [620, 820]], 90, 20, 34)
      .log([430, 560], [500, 600]).log([820, 230], [890, 200]).log([380, 860], [330, 800]).rocks([[690, 130], [760, 160]], 60, 8, 28).stream(1, [1060, 620], [860, 600], [700, 640], [720, 800], [680, 980])
      .flowers([[460, 160], [540, 200]], 60).tree("bare", [980, 70, 34], [60, 900, 32], [960, 900, 32])
      .flock("sheep", 7, 880, 780).flock("ram", 3, 860, 300, 30).dog(980, 680).bone([500, 300], [180, 420], [420, 700], [620, 560], [940, 520]),
  },
  {
    it: ["Oche controcorrente", "Le oche stanno unite e non hanno paura dell'acqua."],
    en: ["Geese Upstream", "Geese stick together and do not mind the water."],
    size: [1120, 840], music: 4,
    make: (f) => f.pen(130, 130, 78, 45, 62).stream(2, [-20, 360], [220, 400], [480, 350], [700, 420], [900, 400], [1140, 450]).ponds([[640, 420], [760, 430]], 130).pond(330, 640, 86).bridge([260, 318], [272, 448], 60)
      .tree("broad", [420, 70, 30], [460, 110, 22], [1060, 70, 32], [60, 780, 30], [1060, 780, 30]).wood("broad", [[880, 180], [980, 220]], 80, 18, 30).rocks([[520, 170], [600, 210]], 60, 8, 26).round("sign", 200, 480, 20)
      .flowers([[760, 250], [820, 290]], 60).flock("goose-white", 5, 900, 640, 24).flock("goose-grey", 4, 700, 700, 24).dog(1040, 560).bone([330, 220], [700, 300], [120, 560], [500, 560], [960, 330]),
  },
  {
    it: ["Il toro", "Il toro e le sue mucche occupano il passaggio."],
    en: ["The Bull", "The bull and its cows take up the passage."],
    size: [1200, 840], music: 5,
    make: (f) => f.pen(1060, 150, 84, 135, 68).wall([400, 0], [400, 330]).wall([400, 540], [400, 840]).wall([760, 0], [760, 270]).wall([760, 480], [760, 840]).food(580, 640).round("trough", 580, 120, 30).mud(960, 560, 70)
      .tree("broad", [60, 60, 32], [110, 110, 22], [60, 780, 30], [1140, 770, 32], [1090, 800, 24], [500, 60, 26]).rocks([[200, 300], [270, 330]], 60, 8, 26).round("sign", 350, 360, 22).flowers([[880, 330], [960, 360]], 70)
      .one("bull", 580, 400, W).one("cow", 500, 500, N, { v: 1 }).one("cow", 660, 300, S, { v: 2 }).one("cow", 640, 480, E, { v: 0 })
      .flock("sheep", 9, 180, 590).dog(60, 430).bone([120, 200], [500, 220], [620, 740], [900, 700], [880, 130]),
  },
  {
    it: ["Tutti a casa", "Ogni animale ha il suo carattere, e vanno tutti a dormire."],
    en: ["Everyone Home", "Every animal has its own nature, and they all go to bed."],
    size: [1200, 960], music: 1,
    make: (f) => f.pen(140, 140, 84, 45, 70).pen(1050, 800, 96, W + 30, 84).round("barn", 420, 110, 54).round("mill", 1060, 170, 36).round("well", 640, 420, 22).pond(330, 560, 90).mud(800, 620, 80).round("trough", 760, 330, 26)
      .fence([560, 200], [560, 330]).fence([560, 200], [720, 200]).hedge([880, 380], [1080, 380]).washing([620, 90], [760, 90]).hives([1140, 420], [1140, 500]).pumpkins([[560, 860], [660, 880]], 60).round("scarecrow", 480, 840, 32).food(600, 620)
      .tree("broad", [60, 420, 28], [60, 900, 30], [110, 860, 22], [1140, 60, 30]).rocks([[820, 820], [870, 870]], 50, 8, 22).flowers([[250, 340], [330, 360]], 60)
      .flock("sheep", 3, 420, 720).one("blacksheep", 950, 500).one("lamb", 380, 760).one("lamb", 460, 765).flock("hen-white", 2, 500, 480, 22).one("rooster", 470, 440).flock("duck", 2, 200, 640, 22).flock("goose-white", 2, 240, 730, 24)
      .one("pig", 760, 740).one("pig-spotted", 700, 700).one("goat", 900, 260).one("rabbit", 820, 470).one("donkey", 660, 540).dog(600, 760)
      .bone([320, 250], [90, 700], [620, 300], [960, 620], [860, 110]),
  },
  {
    it: ["Fame da lupo", "Questo lupo mangia chi resta indietro: se ne perdi più di un quarto hai perso."],
    en: ["Hungry as a Wolf", "This wolf eats the stragglers: lose more than a quarter and it is over."],
    size: [1120, 960], music: 2,
    make: (f) => f.pen(980, 140, 84, 135, 68).wood("fir", [[420, 340], [560, 420], [700, 400]], 100, 18, 34).wood("fir", [[100, 420], [240, 400]], 90, 18, 32).wood("fir", [[860, 640], [1000, 600]], 90, 18, 32).stream(2, [500, 980], [520, 800], [440, 640], [300, 560], [-20, 580])
      .bridge([350, 656], [426, 562], 62).rocks([[620, 180], [700, 210]], 60, 8, 28).tree("fir", [60, 60, 30], [120, 80, 24], [1060, 880, 32], [1010, 900, 24], [360, 90, 26]).log([760, 800], [830, 780]).flowers([[820, 330], [900, 370]], 60)
      .flock("sheep", 9, 190, 790).dog(60, 680).bone([220, 200], [560, 250], [640, 620], [720, 880], [940, 480])
      && wolf(f, 700, 90, true),
  },
  {
    it: ["Il labirinto", "Un labirinto di muri: prima guarda la mappa."],
    en: ["The Maze", "A maze of walls: look at the map first."],
    size: [1120, 1120], music: 3,
    make: (f) => f.pen(560, 560, 84, N, 70)
      .wall([400, 400], [500, 400]).wall([620, 400], [720, 400], [720, 720], [400, 720], [400, 400])
      .wall([240, 240], [880, 240], [880, 500]).wall([880, 620], [880, 880], [240, 880], [240, 240]).wall([880, 560], [1120, 560]).wall([0, 400], [110, 400]).wall([560, 1000], [560, 1120]).wall([560, 0], [560, 110]).wall([720, 410], [880, 410])
      .tree("broad", [60, 60, 30], [1060, 60, 30], [60, 1060, 30], [1060, 1060, 30]).hay([330, 820, 15], [356, 808, 11]).round("well", 300, 300, 20).rock([800, 320, 20], [822, 336, 13]).round("sign", 930, 520, 20)
      .flowers([[300, 560], [320, 660]], 50).flowers([[780, 760], [820, 820]], 50).flock("sheep", 8, 130, 900).dog(300, 1040).bone([120, 200], [960, 180], [960, 980], [320, 460], [800, 780]),
  },
  {
    it: ["Tre ponti", "Tre torrenti, uno più forte dell'altro."],
    en: ["Three Bridges", "Three streams, each one stronger than the last."],
    size: [1400, 840], music: 4,
    make: (f) => f.pen(1270, 130, 84, 135, 68).stream(1, [360, -20], [330, 200], [370, 420], [340, 640], [360, 860]).stream(2, [700, 860], [720, 640], [680, 420], [710, 200], [690, -20]).stream(3, [1040, -20], [1060, 200], [1020, 420], [1050, 640], [1030, 860])
      .bridge([292, 620], [396, 626], 60).bridge([652, 210], [764, 206], 60).bridge([974, 500], [1092, 496], 62).wood("broad", [[500, 400], [540, 520]], 90, 18, 32).wood("broad", [[860, 200], [880, 320]], 80, 18, 30).rocks([[500, 720], [570, 740]], 60, 8, 26).rocks([[860, 640], [900, 700]], 60, 8, 26)
      .tree("broad", [60, 60, 32], [110, 110, 22], [1340, 780, 32], [1290, 790, 24], [60, 780, 28]).wall([1180, 420], [1400, 420]).hay([180, 120, 15]).flowers([[160, 260], [240, 300]], 70)
      .flock("sheep", 9, 150, 560).flock("lamb", 2, 90, 660, 22).dog(60, 430).bone([220, 200], [520, 220], [800, 740], [930, 120], [1200, 660]),
  },
  {
    it: ["La palude", "Fango e acqua dappertutto: cercate la terra asciutta."],
    en: ["The Swamp", "Mud and water everywhere: look for dry land."],
    size: [1400, 1040], music: 5,
    make: (f) => f.pen(1250, 150, 92, 135, 76).muds([[300, 200], [420, 320], [380, 470]], 130).muds([[620, 620], [800, 560], [920, 640]], 140).muds([[980, 260], [1100, 360]], 110).ponds([[580, 180], [700, 260], [820, 240]], 130).ponds([[200, 700], [320, 780]], 120).ponds([[1080, 780], [1200, 720]], 130).pond(560, 880, 80)
      .tree("bare", [60, 60, 34], [520, 420, 28], [940, 450, 30], [1340, 980, 34], [1290, 560, 28], [60, 980, 32], [760, 920, 30]).log([440, 600], [500, 650]).log([860, 420], [800, 400]).rocks([[100, 420], [160, 460]], 60, 8, 26).round("sign", 250, 560, 20)
      .flowers([[700, 440], [760, 470]], 60).flock("sheep", 7, 150, 590).flock("pig", 3, 420, 900, 38).flock("duck", 4, 860, 860, 22).dog(60, 760).bone([180, 300], [520, 520], [880, 80], [960, 940], [1180, 520]),
  },
  {
    it: ["L'abetaia", "Dentro il bosco ci sono due sentieri, e un lupo."],
    en: ["The Fir Forest", "There are two paths in the forest, and a wolf."],
    size: [1400, 1200], music: 2,
    make: (f) => f.pen(700, 140, 94, S, 74).wood("fir", [[40, 420], [240, 470], [440, 420]], 170, 20, 38).wood("fir", [[620, 440], [800, 480]], 170, 20, 38).wood("fir", [[980, 420], [1180, 470], [1360, 420]], 170, 20, 38).wood("fir", [[300, 760], [480, 720]], 120, 18, 34).wood("fir", [[840, 760], [1080, 720]], 120, 18, 34)
      .tree("fir", [60, 60, 32], [130, 100, 26], [1340, 60, 32], [1270, 110, 24], [60, 1140, 30], [1340, 1140, 32], [1280, 1150, 24]).rocks([[620, 920], [720, 960]], 60, 8, 28).log([180, 640], [110, 620]).log([1180, 880], [1250, 910]).flowers([[640, 620], [740, 640]], 70)
      .flock("sheep", 7, 220, 1020).flock("sheep", 5, 1180, 1030).flock("ram", 2, 420, 1060, 30).dog(60, 900).bone([300, 220], [1100, 220], [90, 720], [680, 820], [1240, 680])
      && wolf(f, 760, 1100),
  },
  {
    it: ["Due lupi", "Uno fa paura, l'altro ha fame. Il recinto più vicino è il più sicuro."],
    en: ["Two Wolves", "One is scary, the other is hungry. The nearest pen is the safest."],
    size: [1400, 1200], music: 3,
    make: (f) => f.pen(160, 160, 88, 45, 70).pen(1240, 1040, 88, W + 45, 70).fence([420, 0], [420, 260]).fence([420, 400], [420, 620], [640, 620]).fence([780, 620], [980, 620], [980, 860]).fence([980, 1000], [980, 1200]).wood("fir", [[900, 200], [1080, 260], [1200, 220]], 120, 18, 36).wood("fir", [[120, 760], [260, 820]], 110, 18, 34)
      .rocks([[640, 320], [720, 360]], 70, 8, 30).pond(700, 900, 90).tree("fir", [1340, 60, 32], [1340, 420, 28], [60, 1140, 32], [120, 1150, 24], [560, 80, 28]).round("barn", 600, 160, 48).flowers([[760, 480], [860, 460]], 70)
      .flock("sheep", 7, 1100, 480).flock("sheep", 6, 420, 940).dog(520, 780).bone([300, 340], [760, 300], [1140, 640], [820, 1080], [300, 1060])
      && wolf(f, 90, 480) && wolf(f, 860, 80, true),
  },
  {
    it: ["Il grande gregge", "Più di quaranta bestie, tutte insieme."],
    en: ["The Great Flock", "More than forty animals, all together."],
    size: [1500, 1120], music: 4,
    make: (f) => f.pen(1300, 200, 150, 135, 110).fence([560, 0], [560, 360]).fence([560, 620], [560, 1120]).wall([960, 380], [960, 800]).pond(760, 900, 90).food(760, 220, 18).food(1180, 820, 18).round("mill", 760, 90, 38)
      .tree("broad", [60, 60, 32], [120, 110, 24], [60, 1060, 32], [1440, 1060, 34], [1380, 1070, 24], [640, 60, 26]).rocks([[1160, 560], [1240, 600]], 70, 8, 30).round("sign", 500, 400, 22).flowers([[700, 480], [820, 500]], 80).flowers([[160, 300], [260, 260]], 80)
      .flock("sheep", 32, 260, 680, 27).flock("ram", 3, 260, 420, 32).flock("lamb", 6, 260, 900, 22).dog(60, 520).bone([300, 180], [480, 980], [700, 640], [860, 180], [1380, 760]),
  },
  {
    it: ["Transumanza", "Un lungo viaggio verso i pascoli: guado, mucche, ponte e poi casa."],
    en: ["The Long Drive", "A long way to the pastures: a ford, cows, a bridge, and then home."],
    size: [2048, 640], music: 5,
    make: (f) => f.pen(1920, 320, 96, W, 76).wall([330, 0], [330, 240]).wall([330, 400], [330, 640]).stream(1, [560, -20], [540, 200], [580, 420], [560, 660]).fence([760, 0], [760, 160]).fence([760, 330], [760, 640]).stream(3, [1230, 660], [1260, 440], [1220, 220], [1250, -20]).bridge([1180, 330], [1296, 334], 66)
      .hedge([1480, 0], [1480, 340]).hedge([1660, 300], [1660, 640]).mud(1390, 520, 60).rocks([[640, 480], [690, 520]], 50, 8, 24).wood("broad", [[980, 60], [1080, 80]], 70, 18, 30).wood("broad", [[960, 580], [1060, 570]], 70, 18, 30)
      .tree("broad", [60, 60, 30], [60, 580, 30], [1980, 60, 32], [1980, 580, 32], [1560, 560, 26], [1580, 80, 24]).round("sign", 290, 210, 22).flowers([[420, 300], [480, 340]], 60).flowers([[1760, 160], [1840, 130]], 60)
      .one("cow", 900, 260, W, { v: 0 }).one("cow", 980, 380, N, { v: 1 }).one("cow", 880, 440, E, { v: 2 }).one("bull", 1080, 280, W)
      .flock("sheep", 12, 160, 400).flock("lamb", 3, 180, 250, 22).dog(50, 190).bone([240, 120], [660, 260], [1120, 480], [1400, 180], [1570, 440]),
  },
  {
    it: ["Giorno di mercato", "Tre recinti e animali di ogni tipo sparsi tra i carretti."],
    en: ["Market Day", "Three pens, and animals of every kind among the carts."],
    size: [1600, 1280], music: 1,
    make: (f) => f.pen(170, 170, 100, 45, 84).pen(1430, 170, 120, 135, 110).pen(800, 1110, 100, N, 84).round("cart", 560, 420, 28, 20).round("cart", 760, 360, 28, 100).round("cart", 960, 440, 28, 200).round("cart", 860, 640, 28, 300).round("well", 740, 540, 24).round("barn", 800, 110, 58).round("barn", 120, 700, 54)
      .hedge([320, 620], [320, 880]).hedge([1260, 520], [1260, 820]).fence([480, 900], [620, 900]).fence([980, 900], [1120, 900]).washing([1060, 130], [1200, 130]).hives([60, 420], [60, 520]).pumpkins([[1440, 900], [1500, 1000]], 80).round("scarecrow", 1360, 980, 34).round("trough", 460, 200, 28).food(660, 720).food(1080, 640)
      .pond(1400, 620, 90).mud(330, 1060, 90).stream(1, [1620, 1150], [1380, 1120], [1180, 1180], [1140, 1300]).tree("broad", [60, 1220, 32], [120, 1200, 24], [1540, 1220, 32], [1540, 420, 30], [360, 60, 28]).rocks([[560, 1120], [620, 1160]], 60, 8, 26).flowers([[520, 560], [600, 620]], 70)
      .flock("sheep", 5, 420, 480).flock("goat", 3, 1060, 800, 34).one("cow", 980, 250, W, { v: 0, pen: true }).one("cow", 620, 260, E, { v: 2, pen: true }).flock("hen-brown", 4, 220, 820, 24).one("rooster", 200, 900).flock("duck", 3, 1420, 760, 22).flock("pig-spotted", 3, 440, 1040, 38).one("donkey", 1120, 420, W).flock("rabbit", 2, 1440, 860, 30).one("blacksheep", 700, 820)
      .dog(740, 760).bone([360, 340], [1160, 320], [180, 1000], [1040, 1060], [1500, 760]),
  },
  {
    it: ["La notte dei lupi", "Due lupi affamati: non perdere mai di vista il gregge."],
    en: ["Night of the Wolves", "Two hungry wolves: never lose sight of the flock."],
    size: [1600, 1280], music: 2,
    make: (f) => f.pen(1440, 160, 104, 135, 80).wood("fir", [[460, 200], [560, 360], [500, 520]], 130, 20, 38).wood("fir", [[900, 560], [1080, 640], [1060, 800]], 130, 20, 38).wood("bare", [[1240, 420], [1360, 500]], 100, 20, 36).wood("bare", [[100, 480], [240, 520]], 100, 20, 34).stream(2, [760, -20], [740, 200], [800, 420], [700, 640], [740, 880], [700, 1300])
      .bridge([650, 790], [780, 764], 64).bridge([724, 300], [824, 278], 64).rocks([[300, 760], [380, 800]], 70, 8, 30).rocks([[1180, 200], [1240, 260]], 60, 8, 28).wall([1120, 1000], [1420, 1000]).log([940, 320], [1010, 350]).log([480, 980], [550, 950])
      .tree("fir", [60, 60, 34], [130, 120, 26], [1540, 1220, 34], [1470, 1230, 26], [60, 1220, 32], [940, 1200, 30], [900, 80, 30]).flowers([[940, 440], [1020, 470]], 70)
      .flock("sheep", 13, 230, 1040).flock("lamb", 3, 130, 920, 22).dog(60, 800).bone([260, 260], [620, 660], [900, 960], [1060, 130], [1480, 720])
      && wolf(f, 1000, 160, true) && wolf(f, 1300, 1160, true),
  },
  {
    it: ["Le rapide", "Acqua forte e ponti stretti, con l'asino che non vuole saperne."],
    en: ["The Rapids", "Strong water and narrow bridges, and a donkey that will not hear of it."],
    size: [1800, 1360], music: 3,
    make: (f) => f.pen(1620, 1180, 112, W + 45, 92).stream(3, [500, -20], [540, 220], [460, 460], [560, 700], [480, 960], [500, 1180], [500, 1380]).stream(2, [1820, 380], [1560, 420], [1320, 360], [1120, 460], [900, 420], [640, 480], [480, 500]).stream(3, [1120, 450], [1200, 700], [1120, 900], [1200, 1120], [1205, 1380])
      .bridge([446, 610], [594, 574], 76).bridge([440, 1080], [564, 1096], 76).bridge([1100, 1020], [1224, 986], 76).bridge([1400, 322], [1386, 446], 76).ponds([[760, 760], [860, 840]], 140).pond(1500, 760, 100).rocks([[700, 560], [760, 600]], 60, 8, 28).rocks([[940, 1140], [1000, 1200]], 70, 8, 30).rocks([[1340, 620], [1380, 660]], 50, 8, 26)
      .wood("broad", [[200, 180], [320, 260]], 110, 20, 36).wood("fir", [[760, 140], [900, 200]], 120, 20, 36).wood("fir", [[1580, 160], [1700, 200]], 110, 20, 36).tree("broad", [60, 60, 32], [60, 1300, 32], [120, 1310, 24], [1740, 1300, 34], [760, 1290, 30]).wall([1340, 900], [1340, 1100]).log([240, 760], [310, 730]).round("sign", 400, 640, 22)
      .flowers([[700, 960], [800, 1000]], 80).flock("sheep", 9, 220, 980).flock("goose-white", 5, 1200, 220, 24).one("donkey", 180, 560).dog(80, 820).bone([300, 420], [680, 320], [660, 1180], [960, 700], [1660, 620]),
  },
  {
    it: ["La grande fattoria", "Tutto quello che hai imparato, in un solo campo."],
    en: ["The Big Farm", "Everything you have learned, in one field."],
    size: [2048, 2048], music: 5,
    make: (f) => f.pen(235, 235, 170, 45, 120).pen(1790, 1790, 190, W + 45, 120).pen(1830, 230, 110, 135, 84)
      .stream(3, [1000, -20], [1040, 260], [960, 520], [1040, 800], [1000, 1040]).ponds([[960, 1080], [1080, 1120]], 200).stream(1, [1040, 1200], [980, 1420], [1040, 1700], [1000, 2070]).bridge([936, 420], [1056, 440], 78).bridge([968, 860], [1092, 848], 78)
      .round("mill", 600, 160, 44).round("barn", 420, 560, 62).round("barn", 1560, 130, 58).round("well", 620, 420, 26).round("trough", 720, 560, 30).round("cart", 300, 720, 30, 30).round("cart", 1500, 1560, 30, 210).washing([420, 380], [560, 360]).hives([60, 560], [60, 700]).hay([520, 600, 18], [548, 570, 13])
      .wall([0, 900], [360, 900]).wall([540, 900], [820, 900], [820, 680]).wall([1240, 620], [1240, 1000], [1500, 1000]).wall([1680, 1000], [2048, 1000]).fence([1300, 1300], [1300, 1620]).fence([1300, 1300], [1600, 1300]).hedge([300, 1260], [700, 1260], [700, 1500]).hedge([300, 1260], [300, 1560])
      .wood("fir", [[1380, 420], [1560, 480], [1700, 440]], 150, 20, 40).wood("broad", [[120, 1700], [320, 1800], [300, 1940]], 150, 20, 40).wood("bare", [[1700, 1180], [1860, 1260]], 130, 20, 38).muds([[520, 1700], [680, 1760]], 150).mud(1440, 780, 90).pond(1740, 760, 100).food(820, 1400, 18).food(1700, 1560, 18)
      .rocks([[780, 1120], [840, 1180]], 80, 8, 32).rocks([[1180, 1760], [1260, 1820]], 80, 8, 32).pumpkins([[420, 1380], [560, 1420]], 90).round("scarecrow", 500, 1340, 36).log([1160, 1480], [1230, 1510]).log([820, 1860], [890, 1830]).round("sign", 420, 950, 24)
      .tree("broad", [60, 60, 32], [1980, 60, 34], [60, 1980, 34], [1980, 1980, 34], [820, 60, 30], [1980, 620, 30], [1460, 1940, 32], [1400, 1960, 24]).flowers([[560, 1060], [660, 1080]], 90).flowers([[1500, 1160], [1560, 1120]], 70).flowers([[620, 260], [720, 300]], 70)
      .flock("sheep", 10, 520, 1600).flock("lamb", 3, 400, 1480, 22).flock("ram", 2, 720, 1620, 32).one("blacksheep", 860, 1560).flock("goat", 3, 1380, 1760, 36).flock("hen-white", 3, 300, 620, 24).flock("hen-brown", 2, 260, 800, 24).one("rooster", 200, 660).flock("chick", 3, 330, 830, 15)
      .flock("duck", 3, 1180, 1160, 22).flock("goose-grey", 3, 1640, 860, 24).flock("pig", 3, 700, 1860, 38).one("donkey", 1420, 1160, W).flock("rabbit", 2, 1440, 1440, 34).one("cow", 700, 760, W, { v: 0, pen: true }).one("cow", 860, 1260, N, { v: 1 }).one("bull", 1560, 680, W).one("cow", 1400, 660, N, { v: 2 })
      .dog(1180, 1380).bone([120, 440], [860, 260], [1120, 660], [1560, 1700], [960, 1900]).bone([440, 1040], [1300, 220], [1900, 560], [1160, 1620], [160, 1420])
      && wolf(f, 1900, 1500) && wolf(f, 1300, 140, true),
  },
];
