// Texts of the site in Italian and English. The 2010 game keeps its own
// screens, drawn in English as they were.

import { load, save } from "./storage.ts";

export type Lang = "it" | "en";

const DICT = {
  it: {
    navHome: "iFlok", navClassic: "Gioca 2010", navEditor: "Editor", navModern: "Moderno",
    backToSite: "Torna al sito",
    loading: "Caricamento…",
    tiltDenied: "Senza il permesso per i sensori di movimento l'inclinazione non funziona: uso il d-pad.",
    editorTitle: "Editor dei livelli",
    editorText: "Un editor nel browser per disegnare livelli: recinti, ostacoli, fango, ruscelli, ponti, animali e decorazioni, con prova immediata, esportazione in file e condivisione.",
    modernTitle: "iFlok moderno",
    modernText: "Una versione nuova con la grafica mai usata (il lupo, le galline, il toro, gli animali sott'acqua), livelli più grandi e la possibilità di giocare i livelli creati con l'editor.",
    comingSoon: "In arrivo.",
    updateReady: "C'è una nuova versione di iFlok.", updateNow: "Aggiorna",
    install: "Installa l'app",
    installHint: "Si installa sul telefono, sul tablet o sul PC e funziona anche senza rete.",
    installIos: "Per installarla su iPhone o iPad: tocca Condividi, poi «Aggiungi alla schermata Home». Funziona anche senza rete.",
  },
  en: {
    navHome: "iFlok", navClassic: "Play 2010", navEditor: "Editor", navModern: "Modern",
    backToSite: "Back to the site",
    loading: "Loading…",
    tiltDenied: "Tilt needs permission for the motion sensors: switching to the d-pad.",
    editorTitle: "Level editor",
    editorText: "An editor in the browser to draw levels: pens, obstacles, mud, streams, bridges, animals and decorations, with instant testing, export to a file and sharing.",
    modernTitle: "Modern iFlok",
    modernText: "A new version with the artwork that was never used (the wolf, the hens, the bull, the animals under water), larger levels and the levels made with the editor.",
    comingSoon: "Coming soon.",
    updateReady: "A new version of iFlok is available.", updateNow: "Update",
    install: "Install the app",
    installHint: "It installs on phones, tablets and PCs, and works offline too.",
    installIos: "To install it on iPhone or iPad: tap Share, then “Add to Home Screen”. It works offline too.",
  },
} satisfies Record<Lang, Record<string, string>>;

export type TextKey = keyof (typeof DICT)["it"];

function initialLang(): Lang {
  const saved = load<string | null>("lang", null);
  if (saved === "it" || saved === "en") return saved;
  return typeof navigator !== "undefined" && !navigator.language.toLowerCase().startsWith("it") ? "en" : "it";
}

class I18n {
  lang = $state<Lang>(initialLang());

  t = (key: TextKey, ...args: (string | number)[]): string =>
    DICT[this.lang][key].replace(/\{(\d+)\}/g, (_, i) => String(args[Number(i)] ?? ""));

  set(lang: Lang): void {
    this.lang = lang;
    save("lang", lang);
    document.documentElement.lang = lang;
  }
}

export const i18n = new I18n();
if (typeof document !== "undefined") document.documentElement.lang = i18n.lang;
